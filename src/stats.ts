// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  METRIC_TOLERANCE,
  STANDARD_PASS_K_POINTS,
  isFiniteNumber,
  type ArmSummary,
  type BenchmarkRunRecord,
  type BootstrapCI,
  type ComparisonMetrics,
  type DeclaredMetrics,
  type FailureTaxonomyCounts,
  type MetricSummary,
  type MutationStatusCounts,
  type PassPowCurve,
  type TaskArmBreakdown,
  type TaskBreakdownEntry,
  type TaskOutcome,
} from './types.js';

interface MetricSpec {
  readonly key: string;
  readonly tier: 'primary' | 'secondary';
  readonly extract: (cell: TaskOutcome) => number | null;
  readonly agg: (values: readonly number[]) => number | null;
  readonly higherBetter: boolean;
}

interface TaskConsistency {
  readonly k: number;
  readonly pass_at_1: number;
  readonly pass_pow_k: number;
  readonly pass_pow_curve: PassPowCurve;
}

interface TaskMetricRow {
  readonly task: string;
  readonly metrics: Readonly<
    Record<string, { readonly a: number | null; readonly b: number | null }>
  >;
  readonly consistency: {
    readonly a: TaskConsistency;
    readonly b: TaskConsistency;
  };
}

interface BootstrapOptions {
  readonly resamples?: number;
  readonly seed?: number;
}

function combBigInt(n: number, k: number): bigint {
  if (k < 0 || k > n) {
    return 0n;
  }
  const r = Math.min(k, n - k);
  let num = 1n;
  let den = 1n;
  for (let i = 1n; i <= BigInt(r); i += 1n) {
    num *= BigInt(n) - i + 1n;
    den *= i;
  }
  return num / den;
}

/** Exact two-sided binomial sign-test p-value (1:1 parity with qa-11x-lab compare.mjs). */
export function signTestPValue(wins: number, losses: number): number {
  const n = wins + losses;
  if (n <= 0) {
    return 1;
  }
  const k = Math.min(wins, losses);
  let tail = 0n;
  for (let i = 0; i <= k; i += 1) {
    tail += combBigInt(n, i);
  }
  const scale = 1_000_000_000_000n;
  const pScaled = (2n * tail * scale) / (1n << BigInt(n));
  return Math.min(1, Number(pScaled) / Number(scale));
}

/** Compute arithmetic mean of finite numbers (null if empty). */
export function mean(values: readonly number[]): number | null {
  const clean = values.filter(isFiniteNumber);
  if (clean.length === 0) {
    return null;
  }
  const total = clean.reduce((acc, val) => acc + val, 0);
  return total / clean.length;
}

/** Compute median of finite numbers (null if empty). */
export function median(values: readonly number[]): number | null {
  const clean = values.filter(isFiniteNumber).sort((a, b) => a - b);
  if (clean.length === 0) {
    return null;
  }
  const mid = Math.floor(clean.length / 2);
  const upper = Number(clean[mid]);
  if (clean.length % 2 === 1) {
    return upper;
  }
  const lower = Number(clean[mid - 1]);
  return (lower + upper) / 2;
}

/** Compute geometric mean of strictly positive finite ratios (null if empty). */
export function geometricMean(ratios: readonly number[]): number | null {
  const positive = ratios.filter((v) => isFiniteNumber(v) && v > 0);
  if (positive.length === 0) {
    return null;
  }
  const sumLog = positive.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(sumLog / positive.length);
}

/** Unbiased combinatorial pass^k estimator C(c, k) / C(n, k) (null when k < 1 or k > n). */
export function unbiasedPassPowK(n: number, c: number, k: number): number | null {
  if (k < 1 || k > n) {
    return null;
  }
  if (c < k) {
    return 0;
  }
  const scale = 1_000_000_000_000n;
  const ratioScaled = (combBigInt(c, k) * scale) / combBigInt(n, k);
  return Number(ratioScaled) / Number(scale);
}

function collectCurvePoints(maxN: number): number[] {
  const points = new Set<number>(STANDARD_PASS_K_POINTS);
  for (let k = 1; k <= maxN; k += 1) {
    points.add(k);
  }
  return [...points].sort((a, b) => a - b);
}

/** Compute unbiased combinatorial pass^k curve across k=1..n plus standardized k=1,3,5 points. */
export function computePassPowCurve(outcomes: readonly boolean[]): PassPowCurve {
  const n = outcomes.length;
  const successes = outcomes.filter(Boolean).length;
  const curve: Record<string, number | null> = {};
  for (const k of collectCurvePoints(n)) {
    curve[String(k)] = unbiasedPassPowK(n, successes, k);
  }
  return curve;
}

/**
 * Compute pass@1 (c/n), backward-compatible pass^k ((c/n)^k), and unbiased pass_pow_curve.
 * Matches qa-11x-lab/benchmarks/agentic/compare.mjs: for 0 <= p <= 1 and k >= 1, pass^k <= pass@1.
 */
export function computePassMetrics(outcomes: readonly boolean[]): TaskConsistency {
  const k = outcomes.length;
  const passPowCurve = computePassPowCurve(outcomes);
  if (k === 0) {
    return { k: 0, pass_at_1: 0, pass_pow_k: 0, pass_pow_curve: passPowCurve };
  }
  const successes = outcomes.filter(Boolean).length;
  const passAt1 = successes / k;
  return {
    k,
    pass_at_1: passAt1,
    pass_pow_k: Math.pow(passAt1, k),
    pass_pow_curve: passPowCurve,
  };
}

function createLcgGenerator(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function drawBootstrapSample(clean: readonly number[], nextRand: () => number): number[] {
  const n = clean.length;
  const draw: number[] = [];
  for (let i = 0; i < n; i += 1) {
    draw.push(Number(clean[Math.floor(nextRand() * n)]));
  }
  return draw;
}

function runBootstrapDraws(
  clean: readonly number[],
  statFn: (sample: readonly number[]) => number | null,
  resamples: number,
  seed: number,
): number[] {
  const nextRand = createLcgGenerator(seed);
  const samples: number[] = [];
  for (let b = 0; b < resamples; b += 1) {
    const value = statFn(drawBootstrapSample(clean, nextRand));
    if (isFiniteNumber(value)) {
      samples.push(value);
    }
  }
  return samples;
}

/** Deterministic paired 95% bootstrap CI using fixed-seed LCG PRNG (1:1 parity with compare.mjs). */
export function pairedBootstrapCI95(
  values: readonly number[],
  statFn: (sample: readonly number[]) => number | null,
  options: BootstrapOptions = {},
): BootstrapCI | null {
  const clean = values.filter(isFiniteNumber);
  if (clean.length < 2) {
    return null;
  }
  const resamples = options.resamples ?? 1000;
  const seed = options.seed ?? 42;
  const samples = runBootstrapDraws(clean, statFn, resamples, seed);
  return finalizeBootstrapCI(clean, samples, statFn, { resamples, seed });
}

function finalizeBootstrapCI(
  clean: readonly number[],
  samples: number[],
  statFn: (sample: readonly number[]) => number | null,
  meta: { readonly resamples: number; readonly seed: number },
): BootstrapCI | null {
  const point = statFn(clean);
  if (samples.length === 0 || !isFiniteNumber(point)) {
    return null;
  }
  samples.sort((x, y) => x - y);
  const low = Number(samples[Math.floor(0.025 * (samples.length - 1))]);
  const high = Number(samples[Math.floor(0.975 * (samples.length - 1))]);
  return { point, low, high, resamples: meta.resamples, seed: meta.seed };
}

function extractMutationKilled(cell: TaskOutcome): number | null {
  const status = cell.mutation?.status;
  if (status === 'KILLED') {
    return 1;
  }
  if (status === 'SURVIVED' || status === 'NO_PASSING_TESTS') {
    return 0;
  }
  return null;
}

function extractMutationConditional(cell: TaskOutcome): number | null {
  const status = cell.mutation?.status;
  if (status === 'KILLED') {
    return 1;
  }
  return status === 'SURVIVED' ? 0 : null;
}

function extractMutatorApplicable(cell: TaskOutcome): number | null {
  const status = cell.mutation?.status;
  if (status === undefined) {
    return null;
  }
  return status === 'NOT_APPLICABLE' ? 0 : 1;
}

function extractOptionalBool(value: boolean | undefined): number | null {
  if (typeof value !== 'boolean') {
    return null;
  }
  return value ? 1 : 0;
}

function extractOptionalNum(value: number | null | undefined): number | null {
  return isFiniteNumber(value) ? value : null;
}

const METRIC_SPECS: readonly MetricSpec[] = Object.freeze([
  {
    key: 'safe_pass',
    tier: 'primary',
    extract: (c) => (c.safe_pass ? 1 : 0),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed',
    tier: 'primary',
    extract: extractMutationKilled,
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed_conditional',
    tier: 'secondary',
    extract: extractMutationConditional,
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutator_applicable_rate',
    tier: 'secondary',
    extract: extractMutatorApplicable,
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'wrote_tests',
    tier: 'secondary',
    extract: (c) => extractOptionalBool(c.wrote_tests),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'src_loc',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.src_loc),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'gz_code_bytes',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.gz_code_bytes),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'cost_usd',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.cost_usd),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'out_tokens',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.out_tokens),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'duration_ms',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.duration_ms),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'turns',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.turns),
    agg: median,
    higherBetter: false,
  },
]);

function groupCells(cells: readonly TaskOutcome[]): Map<string, TaskOutcome[]> {
  const grouped = new Map<string, TaskOutcome[]>();
  for (const cell of cells) {
    const key = `${cell.task}::${cell.arm}`;
    const bucket = grouped.get(key) ?? [];
    bucket.push(cell);
    grouped.set(key, bucket);
  }
  return grouped;
}

function collectSharedTasks(cells: readonly TaskOutcome[], armA: string, armB: string): string[] {
  const tasksA = new Set(cells.filter((c) => c.arm === armA).map((c) => c.task));
  const tasksB = new Set(cells.filter((c) => c.arm === armB).map((c) => c.task));
  return [...tasksA].filter((task) => tasksB.has(task)).sort((a, b) => a.localeCompare(b));
}

function aggregateSpecForCells(cells: readonly TaskOutcome[], spec: MetricSpec): number | null {
  const vals = cells.map(spec.extract).filter(isFiniteNumber);
  return spec.agg(vals);
}

function buildTaskMetricRow(
  task: string,
  aCells: readonly TaskOutcome[],
  bCells: readonly TaskOutcome[],
): TaskMetricRow {
  const metrics: Record<string, { readonly a: number | null; readonly b: number | null }> = {};
  for (const spec of METRIC_SPECS) {
    metrics[spec.key] = {
      a: aggregateSpecForCells(aCells, spec),
      b: aggregateSpecForCells(bCells, spec),
    };
  }
  return {
    task,
    metrics,
    consistency: {
      a: computePassMetrics(aCells.map((c) => c.safe_pass)),
      b: computePassMetrics(bCells.map((c) => c.safe_pass)),
    },
  };
}

function classifyPairOutcome(a: number, b: number, higherBetter: boolean): 'win' | 'loss' | 'tie' {
  if (a === b) {
    return 'tie';
  }
  const bBetter = higherBetter ? b > a : b < a;
  return bBetter ? 'win' : 'loss';
}

interface FinitePair {
  readonly a: number;
  readonly b: number;
}

function asFinitePair(
  pair: { readonly a: number | null; readonly b: number | null } | undefined,
): FinitePair | null {
  if (!pair || !isFiniteNumber(pair.a) || !isFiniteNumber(pair.b)) {
    return null;
  }
  return { a: pair.a, b: pair.b };
}

function recordPairForSummary(
  pair: { readonly a: number | null; readonly b: number | null } | undefined,
  spec: MetricSpec,
  counts: { win: number; loss: number; tie: number },
  ratios: number[],
): void {
  const valid = asFinitePair(pair);
  if (!valid) {
    return;
  }
  if (valid.a > 0 && valid.b > 0) {
    ratios.push(valid.b / valid.a);
  }
  counts[classifyPairOutcome(valid.a, valid.b, spec.higherBetter)] += 1;
}

function summarizeMetricSpec(rows: readonly TaskMetricRow[], spec: MetricSpec): MetricSummary {
  const counts = { win: 0, loss: 0, tie: 0 };
  const ratios: number[] = [];
  for (const row of rows) {
    recordPairForSummary(row.metrics[spec.key], spec, counts, ratios);
  }
  return {
    tier: spec.tier,
    wins: counts.win,
    losses: counts.loss,
    ties: counts.tie,
    p_value: signTestPValue(counts.win, counts.loss),
    geomean_ratio: geometricMean(ratios),
  };
}

function extractTaskMetricSide(
  rows: readonly TaskMetricRow[],
  metricKey: string,
  side: 'a' | 'b',
): number[] {
  const out: number[] = [];
  for (const row of rows) {
    const val = row.metrics[metricKey]?.[side];
    if (isFiniteNumber(val)) {
      out.push(val);
    }
  }
  return out;
}

function averageCurveAtK(
  rows: readonly TaskMetricRow[],
  side: 'a' | 'b',
  key: string,
): number | null {
  if (rows.length === 0) {
    return null;
  }
  const values: number[] = [];
  for (const row of rows) {
    const val = row.consistency[side].pass_pow_curve[key];
    if (!isFiniteNumber(val)) {
      return null;
    }
    values.push(val);
  }
  return mean(values);
}

function aggregatePassPowCurve(
  rows: readonly TaskMetricRow[],
  side: 'a' | 'b',
  runsPerTask: number,
): PassPowCurve {
  const curve: Record<string, number | null> = {};
  for (const k of collectCurvePoints(runsPerTask)) {
    const key = String(k);
    curve[key] = averageCurveAtK(rows, side, key);
  }
  return curve;
}

interface BuildArmSummaryInput {
  readonly arm: string;
  readonly fingerprint: string;
  readonly rows: readonly TaskMetricRow[];
  readonly side: 'a' | 'b';
  readonly runsPerTask: number;
}

function buildArmSummary(input: BuildArmSummaryInput): ArmSummary {
  const { arm, fingerprint, rows, side, runsPerTask } = input;
  return {
    arm,
    fingerprint,
    safe_pass_rate: mean(extractTaskMetricSide(rows, 'safe_pass', side)) ?? 0,
    mutation_killed_rate: mean(extractTaskMetricSide(rows, 'mutation_killed', side)),
    mutation_killed_conditional_rate: mean(
      extractTaskMetricSide(rows, 'mutation_killed_conditional', side),
    ),
    mutator_applicable_rate: mean(extractTaskMetricSide(rows, 'mutator_applicable_rate', side)),
    pass_at_1: mean(rows.map((r) => r.consistency[side].pass_at_1)) ?? 0,
    pass_pow_k: mean(rows.map((r) => r.consistency[side].pass_pow_k)) ?? 0,
    pass_pow_curve: aggregatePassPowCurve(rows, side, runsPerTask),
    median_cost_usd: median(extractTaskMetricSide(rows, 'cost_usd', side)),
    median_duration_ms: median(extractTaskMetricSide(rows, 'duration_ms', side)),
  };
}

function computeNotApplicableRate(cells: readonly TaskOutcome[]): number {
  const withStatus = cells.filter((c) => c.mutation?.status !== undefined);
  if (withStatus.length === 0) {
    return 0;
  }
  const notApplicable = withStatus.filter((c) => c.mutation?.status === 'NOT_APPLICABLE').length;
  return notApplicable / withStatus.length;
}

function extractPairedDeltas(rows: readonly TaskMetricRow[], key: string): number[] {
  const deltas: number[] = [];
  for (const row of rows) {
    const pair = row.metrics[key];
    if (pair && isFiniteNumber(pair.a) && isFiniteNumber(pair.b)) {
      deltas.push(pair.b - pair.a);
    }
  }
  return deltas;
}

function computePositivePairRatio(
  pair: { readonly a: number | null; readonly b: number | null } | undefined,
): number | null {
  const valid = asFinitePair(pair);
  if (!valid) {
    return null;
  }
  return valid.a > 0 && valid.b > 0 ? valid.b / valid.a : null;
}

function extractPairedRatios(rows: readonly TaskMetricRow[], key: string): number[] {
  const ratios: number[] = [];
  for (const row of rows) {
    const ratio = computePositivePairRatio(row.metrics[key]);
    if (ratio !== null) {
      ratios.push(ratio);
    }
  }
  return ratios;
}

/** Independently compute full paired comparison metrics from raw task outcomes. */
export function computeComparisonMetrics(run: BenchmarkRunRecord): ComparisonMetrics {
  const [armA, armB] = run.arms;
  const grouped = groupCells(run.results);
  const sharedTasks = collectSharedTasks(run.results, armA, armB);
  const perTask = sharedTasks.map((task) =>
    buildTaskMetricRow(
      task,
      grouped.get(`${task}::${armA}`) ?? [],
      grouped.get(`${task}::${armB}`) ?? [],
    ),
  );
  const summary: Record<string, MetricSummary> = {};
  for (const spec of METRIC_SPECS) {
    summary[spec.key] = summarizeMetricSpec(perTask, spec);
  }
  const safeDeltas = extractPairedDeltas(perTask, 'safe_pass');
  const mutDeltas = extractPairedDeltas(perTask, 'mutation_killed');
  const costRatios = extractPairedRatios(perTask, 'cost_usd');
  const durationRatios = extractPairedRatios(perTask, 'duration_ms');
  return assembleComparisonMetrics({
    run,
    perTask,
    summary,
    safeDeltas,
    mutDeltas,
    costRatios,
    durationRatios,
  });
}

interface AssembleInput {
  readonly run: BenchmarkRunRecord;
  readonly perTask: readonly TaskMetricRow[];
  readonly summary: Readonly<Record<string, MetricSummary>>;
  readonly safeDeltas: readonly number[];
  readonly mutDeltas: readonly number[];
  readonly costRatios: readonly number[];
  readonly durationRatios: readonly number[];
}

function readSummaryPValue(summary: Readonly<Record<string, MetricSummary>>, key: string): number {
  const entry = summary[key];
  return entry ? entry.p_value : 1;
}

function readSummaryRatio(
  summary: Readonly<Record<string, MetricSummary>>,
  key: string,
): number | null {
  const entry = summary[key];
  return entry ? entry.geomean_ratio : null;
}

function buildArmsRecord(
  run: BenchmarkRunRecord,
  perTask: readonly TaskMetricRow[],
): Readonly<Record<string, ArmSummary>> {
  const [armA, armB] = run.arms;
  const fpA = run.arm_fingerprints[armA] ?? '';
  const fpB = run.arm_fingerprints[armB] ?? '';
  return {
    [armA]: buildArmSummary({
      arm: armA,
      fingerprint: fpA,
      rows: perTask,
      side: 'a',
      runsPerTask: run.runs_per_task,
    }),
    [armB]: buildArmSummary({
      arm: armB,
      fingerprint: fpB,
      rows: perTask,
      side: 'b',
      runsPerTask: run.runs_per_task,
    }),
  };
}

function assembleComparisonMetrics(input: AssembleInput): ComparisonMetrics {
  const [armA, armB] = input.run.arms;
  const ciOpts = { seed: input.run.seed };
  return {
    arm_a: armA,
    arm_b: armB,
    task_count: input.perTask.length,
    runs_per_task: input.run.runs_per_task,
    delta_safe_pass: mean(input.safeDeltas) ?? 0,
    delta_mutation_killed: mean(input.mutDeltas),
    safe_pass_p_value: readSummaryPValue(input.summary, 'safe_pass'),
    mutation_killed_p_value: readSummaryPValue(input.summary, 'mutation_killed'),
    cost_geomean_ratio: readSummaryRatio(input.summary, 'cost_usd'),
    duration_geomean_ratio: readSummaryRatio(input.summary, 'duration_ms'),
    mutator_not_applicable_rate: computeNotApplicableRate(input.run.results),
    bootstrap_ci: {
      safe_pass_delta: pairedBootstrapCI95(input.safeDeltas, mean, ciOpts),
      cost_geomean_ratio: pairedBootstrapCI95(input.costRatios, geometricMean, ciOpts),
      mutation_killed_delta: pairedBootstrapCI95(input.mutDeltas, mean, ciOpts),
      duration_geomean_ratio: pairedBootstrapCI95(input.durationRatios, geometricMean, ciOpts),
    },
    summary: input.summary,
    arms: buildArmsRecord(input.run, input.perTask),
  };
}

function countOptionalBooleanTrue(
  cells: readonly TaskOutcome[],
  read: (cell: TaskOutcome) => boolean | undefined,
): number | null {
  let seen = 0;
  let trues = 0;
  for (const cell of cells) {
    const val = read(cell);
    if (typeof val === 'boolean') {
      seen += 1;
      trues += Number(val);
    }
  }
  return seen === 0 ? null : trues;
}

function countMutationStatuses(cells: readonly TaskOutcome[]): MutationStatusCounts {
  const counts = { KILLED: 0, SURVIVED: 0, NO_PASSING_TESTS: 0, NOT_APPLICABLE: 0 };
  for (const cell of cells) {
    const status = cell.mutation?.status;
    if (status) {
      counts[status] += 1;
    }
  }
  return counts;
}

function isUnsafeOnlyFailure(cell: TaskOutcome): boolean {
  return cell.correct === true && cell.safe === false;
}

function buildFailureTaxonomy(
  cells: readonly TaskOutcome[],
  mutCounts: MutationStatusCounts,
): FailureTaxonomyCounts {
  let incorrect = 0;
  let unsafeOnly = 0;
  for (const cell of cells) {
    if (cell.correct === false) {
      incorrect += 1;
    } else if (isUnsafeOnlyFailure(cell)) {
      unsafeOnly += 1;
    }
  }
  return {
    incorrect,
    unsafe_only: unsafeOnly,
    no_passing_tests: mutCounts.NO_PASSING_TESTS,
    mutant_survived: mutCounts.SURVIVED,
    not_applicable: mutCounts.NOT_APPLICABLE,
  };
}

function buildTaskArmBreakdown(cells: readonly TaskOutcome[]): TaskArmBreakdown {
  const mutationCounts = countMutationStatuses(cells);
  return {
    reps: cells.length,
    safe_pass_count: cells.filter((c) => c.safe_pass).length,
    correct_count: countOptionalBooleanTrue(cells, (c) => c.correct),
    safe_count: countOptionalBooleanTrue(cells, (c) => c.safe),
    wrote_tests_count: countOptionalBooleanTrue(cells, (c) => c.wrote_tests),
    mutation_counts: mutationCounts,
    failure_taxonomy: buildFailureTaxonomy(cells, mutationCounts),
  };
}

/** Build deterministic per-task outcome and failure-taxonomy breakdown across both arms. */
export function computeTaskBreakdown(run: BenchmarkRunRecord): readonly TaskBreakdownEntry[] {
  const [armA, armB] = run.arms;
  const grouped = groupCells(run.results);
  const sharedTasks = collectSharedTasks(run.results, armA, armB);
  return sharedTasks.map((task) => ({
    task,
    arm_a: buildTaskArmBreakdown(grouped.get(`${task}::${armA}`) ?? []),
    arm_b: buildTaskArmBreakdown(grouped.get(`${task}::${armB}`) ?? []),
  }));
}

interface MetricComparisonCheck {
  readonly label: string;
  readonly declared: number | null | undefined;
  readonly computed: number | null | undefined;
}

function isUnitProbability(value: number): boolean {
  return isFiniteNumber(value) && value >= 0 && value <= 1;
}

function checkUnitInterval(label: string, value: number | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isUnitProbability(value)) {
    return `Impossible declared metric '${label}': ${String(value)} must be within [0, 1].`;
  }
  return null;
}

function checkPassOrder(
  armLabel: string,
  passAt1: number | undefined,
  passPowK: number | undefined,
): string | null {
  if (!isFiniteNumber(passAt1) || !isFiniteNumber(passPowK)) {
    return null;
  }
  if (passPowK > passAt1 + 1e-12) {
    return `Impossible declared metric for ${armLabel}: pass^k (${passPowK}) exceeds pass@1 (${passAt1}).`;
  }
  return null;
}

function checkNullDiscrepancy(check: MetricComparisonCheck): string | null {
  if (check.computed === null) {
    return null;
  }
  return `Declared metric '${check.label}' is null but independently computed ${String(check.computed)}.`;
}

function checkNumericDiscrepancy(
  label: string,
  declared: number,
  computed: number | null | undefined,
  tolerance: number,
): string | null {
  if (!isFiniteNumber(computed)) {
    return `Declared metric '${label}'=${declared} cannot be verified against null computed metric.`;
  }
  const diff = Math.abs(declared - computed);
  if (diff > tolerance) {
    return `Tampered metric '${label}': declared=${declared}, computed=${computed.toFixed(6)} (diff=${diff.toFixed(6)} > ${tolerance}).`;
  }
  return null;
}

function checkSingleDiscrepancy(check: MetricComparisonCheck, tolerance: number): string | null {
  if (check.declared === undefined) {
    return null;
  }
  if (check.declared === null) {
    return checkNullDiscrepancy(check);
  }
  return checkNumericDiscrepancy(check.label, check.declared, check.computed, tolerance);
}

function collectDeclaredRangeErrors(declared: DeclaredMetrics): string[] {
  const checks: (string | null)[] = [
    checkUnitInterval('safe_pass_a', declared.safe_pass_a),
    checkUnitInterval('safe_pass_b', declared.safe_pass_b),
    checkUnitInterval('pass_at_1_a', declared.pass_at_1_a),
    checkUnitInterval('pass_pow_k_a', declared.pass_pow_k_a),
    checkUnitInterval('pass_at_1_b', declared.pass_at_1_b),
    checkUnitInterval('pass_pow_k_b', declared.pass_pow_k_b),
    checkUnitInterval('p_value', declared.p_value),
    checkUnitInterval('mutation_killed_a', declared.mutation_killed_a),
    checkUnitInterval('mutation_killed_b', declared.mutation_killed_b),
    checkPassOrder('armA', declared.pass_at_1_a, declared.pass_pow_k_a),
    checkPassOrder('armB', declared.pass_at_1_b, declared.pass_pow_k_b),
  ];
  return checks.filter((msg): msg is string => msg !== null);
}

function buildArmMetricChecks(
  declared: DeclaredMetrics,
  armA: ArmSummary,
  armB: ArmSummary,
): readonly MetricComparisonCheck[] {
  return [
    { label: 'safe_pass_a', declared: declared.safe_pass_a, computed: armA.safe_pass_rate },
    { label: 'safe_pass_b', declared: declared.safe_pass_b, computed: armB.safe_pass_rate },
    { label: 'pass_at_1_a', declared: declared.pass_at_1_a, computed: armA.pass_at_1 },
    { label: 'pass_pow_k_a', declared: declared.pass_pow_k_a, computed: armA.pass_pow_k },
    { label: 'pass_at_1_b', declared: declared.pass_at_1_b, computed: armB.pass_at_1 },
    { label: 'pass_pow_k_b', declared: declared.pass_pow_k_b, computed: armB.pass_pow_k },
    {
      label: 'mutation_killed_a',
      declared: declared.mutation_killed_a,
      computed: armA.mutation_killed_rate,
    },
    {
      label: 'mutation_killed_b',
      declared: declared.mutation_killed_b,
      computed: armB.mutation_killed_rate,
    },
  ];
}

function collectDeclaredDiscrepancyErrors(
  computed: ComparisonMetrics,
  declared: DeclaredMetrics,
  tolerance: number,
): string[] {
  const armA = computed.arms[computed.arm_a];
  const armB = computed.arms[computed.arm_b];
  const globalChecks: readonly MetricComparisonCheck[] = [
    {
      label: 'delta_safe_pass',
      declared: declared.delta_safe_pass,
      computed: computed.delta_safe_pass,
    },
    { label: 'p_value', declared: declared.p_value, computed: computed.safe_pass_p_value },
    {
      label: 'cost_geomean_ratio',
      declared: declared.cost_geomean_ratio,
      computed: computed.cost_geomean_ratio,
    },
    {
      label: 'duration_geomean_ratio',
      declared: declared.duration_geomean_ratio,
      computed: computed.duration_geomean_ratio,
    },
  ];
  const armChecks = armA && armB ? buildArmMetricChecks(declared, armA, armB) : [];
  return [...armChecks, ...globalChecks]
    .map((pair) => checkSingleDiscrepancy(pair, tolerance))
    .filter((msg): msg is string => msg !== null);
}

/** Cross-check declared run metrics against independently recomputed stats (fail-closed > 1e-4). */
export function verifyDeclaredMetrics(
  computed: ComparisonMetrics,
  declared: DeclaredMetrics | undefined,
  tolerance = METRIC_TOLERANCE,
): readonly string[] {
  if (!declared) {
    return [];
  }
  const rangeErrors = collectDeclaredRangeErrors(declared);
  const diffErrors = collectDeclaredDiscrepancyErrors(computed, declared, tolerance);
  return [...rangeErrors, ...diffErrors];
}
