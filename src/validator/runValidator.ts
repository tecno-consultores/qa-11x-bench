// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import path from 'node:path';
import { computeComparisonMetrics, verifyDeclaredMetrics } from '../stats.js';
import {
  CANONICAL_RUN_SCHEMA_VERSION,
  MAX_MUTATOR_NA_RATE,
  MIN_RECOMMENDED_RUNS,
  SUITE_EXPECTED_TASK_COUNT,
  isFiniteNumber,
  isNonEmptyString,
  isPlainRecord,
  isRunnerKind,
  isSafeRunId,
  isSuiteName,
  isSupportedSchemaVersion,
  isValidIsoTimestamp,
  type BenchmarkRunRecord,
  type ComparisonMetrics,
  type DeclaredMetrics,
  type ExecutionOrder,
  type MethodologicalWarning,
  type RunnerKind,
  type SuiteName,
  type TaskOutcome,
  type ValidationResult,
} from '../types.js';
import {
  hasPathTraversalSegment,
  parseJsonNoDuplicateKeys,
  resolveContainedPath,
} from './jsonAndPaths.js';
import {
  isPositiveSafeInt,
  parseArmFingerprints,
  parseArms,
  parseDeclaredMetrics,
  parseResultsArray,
} from './outcomeParser.js';

interface ValidatedHeader {
  readonly schemaVersion: string;
  readonly runId: string;
  readonly startedAt: string;
  readonly suite: SuiteName;
  readonly seed: number;
  readonly runner: RunnerKind;
  readonly model: string;
  readonly qa11xVersion: string;
  readonly runsPerTask: number;
}

function isSafeIntNumber(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isSafeInteger(value);
}

function validateMetadataHeader(
  raw: Record<string, unknown>,
  errors: string[],
): ValidatedHeader | null {
  if (raw.selftest_passed !== true) {
    errors.push('Mandatory pre-flight gate failed: "selftest_passed" must be strictly true.');
  }
  if (!isSuiteName(raw.suite)) {
    errors.push('Field "suite" must be "core" or "extended".');
  }
  if (!isSafeIntNumber(raw.seed)) {
    errors.push('Field "seed" must be a finite safe integer.');
  }
  if (!isValidIsoTimestamp(raw.started_at)) {
    errors.push('Field "started_at" must be a valid ISO-8601 timestamp.');
  }
  return validateSecondaryHeader(raw, errors);
}

function resolveSchemaVersion(rawVersion: unknown, errors: string[]): string {
  if (rawVersion === undefined) {
    return CANONICAL_RUN_SCHEMA_VERSION;
  }
  if (!isSupportedSchemaVersion(rawVersion)) {
    errors.push('Field "schema_version" must be "1.2.0" (or compatible "1.1.0").');
    return CANONICAL_RUN_SCHEMA_VERSION;
  }
  return rawVersion;
}

function hasConflictingRunsCount(raw: Record<string, unknown>): boolean {
  const taskVal = raw.runs_per_task;
  const cellVal = raw.runs_per_cell;
  return taskVal !== undefined && cellVal !== undefined && taskVal !== cellVal;
}

function resolveRunsPerTask(raw: Record<string, unknown>, errors: string[]): number | null {
  if (hasConflictingRunsCount(raw)) {
    errors.push('Conflicting "runs_per_task" and "runs_per_cell" values.');
    return null;
  }
  const runsRaw = raw.runs_per_task ?? raw.runs_per_cell;
  if (!isPositiveSafeInt(runsRaw)) {
    errors.push('Field "runs_per_task" (or "runs_per_cell") must be an integer >= 1.');
    return null;
  }
  return runsRaw;
}

function checkSecondaryHeaderFields(
  raw: Record<string, unknown>,
  errors: string[],
): { readonly schemaVersion: string; readonly runsPerTask: number | null } {
  const schemaVersion = resolveSchemaVersion(raw.schema_version, errors);
  if (!isSafeRunId(raw.run_id)) {
    errors.push('Field "run_id" must match /^[A-Za-z0-9._-]{1,128}$/.');
  }
  if (!isRunnerKind(raw.runner)) {
    errors.push('Field "runner" must be claude|codex|gemini|custom.');
  }
  const runsPerTask = resolveRunsPerTask(raw, errors);
  return { schemaVersion, runsPerTask };
}

function readOptionalLabel(value: unknown, fallback: string): string {
  return isNonEmptyString(value) ? value : fallback;
}

function validateSecondaryHeader(
  raw: Record<string, unknown>,
  errors: string[],
): ValidatedHeader | null {
  const { schemaVersion, runsPerTask } = checkSecondaryHeaderFields(raw, errors);
  if (errors.length > 0 || runsPerTask === null) {
    return null;
  }
  return {
    schemaVersion,
    runId: raw.run_id as string,
    startedAt: raw.started_at as string,
    suite: raw.suite as SuiteName,
    seed: raw.seed as number,
    runner: raw.runner as RunnerKind,
    model: readOptionalLabel(raw.model, 'unspecified'),
    qa11xVersion: readOptionalLabel(raw.qa11x_version, 'unknown'),
    runsPerTask,
  };
}

function assertPairCompleteness(
  pairKey: string,
  arms: ReadonlySet<string>,
  expectedArms: readonly [string, string],
  errors: string[],
): void {
  if (!arms.has(expectedArms[0]) || !arms.has(expectedArms[1])) {
    errors.push(`Incomplete paired task/rep cell "${pairKey}": both arms are required.`);
  }
}

function assertBalancedCounts(abCount: number, baCount: number, errors: string[]): void {
  const unbalanced = abCount === 0 || baCount === 0 || Math.abs(abCount - baCount) > 1;
  if (unbalanced) {
    errors.push(
      `Unbalanced execution_order: AB=${abCount}, BA=${baCount}. Balanced AB/BA counterbalancing is required.`,
    );
  }
}

function checkOrderBalance(
  pairOrders: Map<string, { order: ExecutionOrder; arms: Set<string> }>,
  expectedArms: readonly [string, string],
  errors: string[],
): void {
  let abCount = 0;
  let baCount = 0;
  for (const [pairKey, info] of pairOrders.entries()) {
    assertPairCompleteness(pairKey, info.arms, expectedArms, errors);
    if (info.order === 'AB') {
      abCount += 1;
    } else {
      baCount += 1;
    }
  }
  assertBalancedCounts(abCount, baCount, errors);
}

function validateTaskCoverageAndBalance(record: BenchmarkRunRecord, errors: string[]): void {
  const expectedN = SUITE_EXPECTED_TASK_COUNT[record.suite];
  const tasks = new Set(record.results.map((r) => r.task));
  if (tasks.size !== expectedN) {
    errors.push(
      `Suite "${record.suite}" requires exactly N=${expectedN} unique tasks, got N=${tasks.size}.`,
    );
  }
  const expectedTotal = expectedN * record.runs_per_task * 2;
  if (record.results.length !== expectedTotal) {
    errors.push(
      `Expected ${expectedTotal} outcome cells (${expectedN} tasks x ${record.runs_per_task} runs x 2 arms), got ${record.results.length}.`,
    );
  }
  validatePairedOrderIntegrity(record, errors);
}

function assertCellFingerprintMatch(
  cell: TaskOutcome,
  rootFingerprints: Readonly<Record<string, string>>,
  errors: string[],
): void {
  if (cell.arm_fingerprint === undefined) {
    return;
  }
  const expected = rootFingerprints[cell.arm];
  if (expected !== undefined && cell.arm_fingerprint !== expected) {
    errors.push(
      `Cell arm_fingerprint mismatch for arm "${cell.arm}" on task "${cell.task}" (rep ${cell.rep}).`,
    );
  }
}

function recordPairCell(
  cell: TaskOutcome,
  pairOrders: Map<string, { order: 'AB' | 'BA'; arms: Set<string> }>,
  errors: string[],
): void {
  const pairKey = `${cell.task}::r${cell.rep}`;
  const existing = pairOrders.get(pairKey);
  if (!existing) {
    pairOrders.set(pairKey, { order: cell.execution_order, arms: new Set([cell.arm]) });
    return;
  }
  if (existing.order !== cell.execution_order) {
    errors.push(`Mismatched execution_order within paired cell "${pairKey}".`);
  }
  existing.arms.add(cell.arm);
}

function validatePairedOrderIntegrity(record: BenchmarkRunRecord, errors: string[]): void {
  const validArms = new Set<string>(record.arms);
  const pairOrders = new Map<string, { order: 'AB' | 'BA'; arms: Set<string> }>();
  for (const cell of record.results) {
    if (!validArms.has(cell.arm)) {
      errors.push(`Outcome references undeclared arm "${cell.arm}".`);
      continue;
    }
    assertCellFingerprintMatch(cell, record.arm_fingerprints, errors);
    recordPairCell(cell, pairOrders, errors);
  }
  checkOrderBalance(pairOrders, record.arms, errors);
}

/** Generate explicit, non-hidden methodological warnings for transparency. */
export function buildMethodologicalWarnings(
  record: BenchmarkRunRecord,
  metrics: ComparisonMetrics,
): readonly MethodologicalWarning[] {
  const warnings: MethodologicalWarning[] = [];
  if (record.runs_per_task < MIN_RECOMMENDED_RUNS) {
    warnings.push({
      code: 'LOW_RUNS_PER_TASK',
      severity: 'warning',
      message: `Low repetition count: runs_per_task=${record.runs_per_task} (< ${MIN_RECOMMENDED_RUNS} recommended for reliable pass^k).`,
      metric_value: record.runs_per_task,
      threshold: MIN_RECOMMENDED_RUNS,
    });
  }
  if (record.suite === 'core') {
    warnings.push({
      code: 'CORE_SUITE_SMALL_N',
      severity: 'warning',
      message:
        'Core suite (N=8) has limited statistical power; use extended suite (N=12) for publishable claims.',
      metric_value: 8,
      threshold: 12,
    });
  }
  if (metrics.mutator_not_applicable_rate > MAX_MUTATOR_NA_RATE) {
    const pct = (metrics.mutator_not_applicable_rate * 100).toFixed(1);
    warnings.push({
      code: 'MUTATOR_NOT_APPLICABLE_HIGH',
      severity: 'warning',
      message: `High non-applicable mutator rate: ${pct}% (> 20% threshold).`,
      metric_value: metrics.mutator_not_applicable_rate,
      threshold: MAX_MUTATOR_NA_RATE,
    });
  }
  return warnings;
}

interface BuildRecordInput {
  readonly header: ValidatedHeader;
  readonly arms: readonly [string, string];
  readonly fingerprints: Readonly<Record<string, string>>;
  readonly results: readonly TaskOutcome[];
  readonly syntheticDemo: boolean;
  readonly declared: DeclaredMetrics | undefined;
}

function assembleValidatedRecord(input: BuildRecordInput): BenchmarkRunRecord {
  const base: BenchmarkRunRecord = {
    schema_version: input.header.schemaVersion,
    run_id: input.header.runId,
    started_at: input.header.startedAt,
    suite: input.header.suite,
    seed: input.header.seed,
    selftest_passed: true,
    runner: input.header.runner,
    model: input.header.model,
    qa11x_version: input.header.qa11xVersion,
    synthetic_demo: input.syntheticDemo,
    arms: input.arms,
    arm_fingerprints: input.fingerprints,
    runs_per_task: input.header.runsPerTask,
    results: input.results,
  };
  return input.declared === undefined ? base : { ...base, declared_metrics: input.declared };
}

function parseRawRunComponents(
  rawData: Record<string, unknown>,
  errors: string[],
): BuildRecordInput | null {
  const header = validateMetadataHeader(rawData, errors);
  const arms = parseArms(rawData.arms, errors);
  const fingerprints = arms ? parseArmFingerprints(rawData.arm_fingerprints, arms, errors) : null;
  const results = parseResultsArray(rawData.results ?? rawData.outcomes, errors);
  const declared = parseDeclaredMetrics(rawData.declared_metrics, errors);
  return buildComponentsIfValid({
    errors,
    header,
    arms,
    fingerprints,
    results,
    syntheticDemo: rawData.synthetic_demo === true,
    declared,
  });
}

interface RawParsedParts {
  readonly errors: readonly string[];
  readonly header: ValidatedHeader | null;
  readonly arms: readonly [string, string] | null;
  readonly fingerprints: Readonly<Record<string, string>> | null;
  readonly results: readonly TaskOutcome[];
  readonly syntheticDemo: boolean;
  readonly declared: DeclaredMetrics | undefined;
}

function buildComponentsIfValid(parts: RawParsedParts): BuildRecordInput | null {
  if (parts.errors.length > 0 || !parts.header) {
    return null;
  }
  if (!parts.arms || !parts.fingerprints) {
    return null;
  }
  return {
    header: parts.header,
    arms: parts.arms,
    fingerprints: parts.fingerprints,
    results: parts.results,
    syntheticDemo: parts.syntheticDemo,
    declared: parts.declared,
  };
}

/** Validate an in-memory benchmark run object for provenance, balance, and metric integrity. */
export function validateRunRecord(rawData: unknown): ValidationResult {
  if (!isPlainRecord(rawData)) {
    return { ok: false, errors: ['Benchmark run payload must be a JSON object.'] };
  }
  const errors: string[] = [];
  const parsed = parseRawRunComponents(rawData, errors);
  if (!parsed) {
    return { ok: false, errors };
  }
  return finalizeValidatedRecord(assembleValidatedRecord(parsed));
}

function finalizeValidatedRecord(record: BenchmarkRunRecord): ValidationResult {
  const errors: string[] = [];
  validateTaskCoverageAndBalance(record, errors);
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const metrics = computeComparisonMetrics(record);
  const tamperErrors = verifyDeclaredMetrics(metrics, record.declared_metrics);
  if (tamperErrors.length > 0) {
    return { ok: false, errors: tamperErrors };
  }
  const warnings = buildMethodologicalWarnings(record, metrics);
  return { ok: true, record, metrics, warnings };
}

function resolveRunJsonFile(resolvedPath: string): string {
  const stat = fs.statSync(resolvedPath);
  if (!stat.isDirectory()) {
    return resolvedPath;
  }
  const runJson = path.join(resolvedPath, 'run.json');
  if (fs.existsSync(runJson)) {
    return runJson;
  }
  const resultsJson = path.join(resolvedPath, 'results.json');
  if (fs.existsSync(resultsJson)) {
    return resultsJson;
  }
  throw new Error(`No run.json or results.json found in directory "${resolvedPath}".`);
}

export interface ValidatePathOptions {
  readonly baseDir?: string;
}

/** Validate a run directory or JSON file with SEC-PATH-01 containment and duplicate-key checks. */
export function validateRunPath(
  inputPath: string,
  options: ValidatePathOptions = {},
): ValidationResult {
  try {
    const resolved = resolveValidatedInputPath(inputPath, options);
    const jsonFile = resolveRunJsonFile(resolved);
    const rawText = fs.readFileSync(jsonFile, 'utf8');
    const parsed = parseJsonNoDuplicateKeys(rawText);
    return validateRunRecord(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, errors: [message] };
  }
}

/** Validate and resolve an input path under SEC-PATH-01 containment rules. */
export function resolveValidatedInputPath(inputPath: string, options: ValidatePathOptions): string {
  if (hasPathTraversalSegment(inputPath)) {
    throw new Error(`SEC-PATH-01 violation: path traversal rejected for "${inputPath}".`);
  }
  if (options.baseDir) {
    return resolveContainedPath(options.baseDir, inputPath);
  }
  return path.resolve(inputPath);
}
