// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  isFiniteNumber,
  type ArmSummary,
  type BenchmarkRunRecord,
  type ComparisonMetrics,
  type MetricSummary,
  type PassPowCurve,
  type TaskOutcome,
} from '../types.js';
import {
  collectCurvePoints,
  computePassMetrics,
  geometricMean,
  mean,
  median,
  pairedBootstrapCI95,
  signTestPValue,
  type TaskConsistency,
} from './coreMath.js';
import { METRIC_SPECS, type MetricSpec } from './metricSpecs.js';
import { collectSharedTasks, groupCells } from './taskBreakdown.js';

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
