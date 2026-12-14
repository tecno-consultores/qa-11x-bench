// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import path from 'node:path';
import { computeComparisonMetrics, verifyDeclaredMetrics } from './stats.js';
import {
  CANONICAL_RUN_SCHEMA_VERSION,
  MAX_MUTATOR_NA_RATE,
  MIN_RECOMMENDED_RUNS,
  SUITE_EXPECTED_TASK_COUNT,
  isExecutionOrder,
  isFiniteNumber,
  isMutationStatus,
  isNonEmptyString,
  isPlainRecord,
  isRunnerKind,
  isSafeRunId,
  isSha256Hex,
  isSuiteName,
  isSupportedSchemaVersion,
  isValidIsoTimestamp,
  type BenchmarkRunRecord,
  type ComparisonMetrics,
  type DeclaredMetrics,
  type ExecutionOrder,
  type MethodologicalWarning,
  type MutationRecord,
  type RunnerKind,
  type SuiteName,
  type TaskOutcome,
  type ValidationResult,
} from './types.js';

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

interface OutcomeIdentity {
  readonly task: string;
  readonly arm: string;
  readonly rep: number;
  readonly order: ExecutionOrder;
  readonly safePass: boolean;
}

interface JsonCursor {
  readonly src: string;
  index: number;
}

const WHITESPACE_CHARS = new Set([' ', '\t', '\r', '\n']);

function skipWs(cursor: JsonCursor): void {
  while (cursor.index < cursor.src.length) {
    const ch = cursor.src[cursor.index] ?? '';
    if (!WHITESPACE_CHARS.has(ch)) {
      return;
    }
    cursor.index += 1;
  }
}

function advanceEscape(cursor: JsonCursor): void {
  cursor.index += 1;
  const escaped = cursor.src[cursor.index];
  if (escaped === undefined) {
    throw new Error('Unterminated JSON string escape sequence.');
  }
  cursor.index += escaped === 'u' ? 5 : 1;
}

function readJsonString(cursor: JsonCursor): string {
  const start = cursor.index;
  if (cursor.src[start] !== '"') {
    throw new Error(`Expected JSON string at offset ${start}.`);
  }
  cursor.index += 1;
  while (cursor.index < cursor.src.length) {
    const ch = cursor.src[cursor.index];
    if (ch === '\\') {
      advanceEscape(cursor);
      continue;
    }
    if (ch === '"') {
      cursor.index += 1;
      return JSON.parse(cursor.src.slice(start, cursor.index)) as string;
    }
    cursor.index += 1;
  }
  throw new Error('Unterminated JSON string literal.');
}

function scanJsonPrimitive(cursor: JsonCursor): void {
  const delimiters = new Set([' ', '\t', '\r', '\n', ',', ']', '}']);
  const start = cursor.index;
  while (cursor.index < cursor.src.length) {
    const ch = cursor.src[cursor.index] ?? '';
    if (delimiters.has(ch)) {
      break;
    }
    cursor.index += 1;
  }
  if (cursor.index === start) {
    throw new Error(`Unexpected JSON token at offset ${start}.`);
  }
}

function expectChar(cursor: JsonCursor, expected: string): void {
  skipWs(cursor);
  if (cursor.src[cursor.index] !== expected) {
    throw new Error(`Expected '${expected}' at offset ${cursor.index}.`);
  }
  cursor.index += 1;
}

function scanJsonArray(cursor: JsonCursor): void {
  cursor.index += 1;
  skipWs(cursor);
  if (cursor.src[cursor.index] === ']') {
    cursor.index += 1;
    return;
  }
  while (cursor.index < cursor.src.length) {
    scanJsonValue(cursor);
    skipWs(cursor);
    const next = cursor.src[cursor.index];
    if (next === ']') {
      cursor.index += 1;
      return;
    }
    expectChar(cursor, ',');
  }
  throw new Error('Unterminated JSON array.');
}

function scanObjectEntry(cursor: JsonCursor, keys: Set<string>): void {
  skipWs(cursor);
  const key = readJsonString(cursor);
  if (keys.has(key)) {
    throw new Error(`Duplicate JSON key rejected: "${key}".`);
  }
  keys.add(key);
  expectChar(cursor, ':');
  scanJsonValue(cursor);
}

function scanJsonObject(cursor: JsonCursor): void {
  cursor.index += 1;
  skipWs(cursor);
  if (cursor.src[cursor.index] === '}') {
    cursor.index += 1;
    return;
  }
  const keys = new Set<string>();
  while (cursor.index < cursor.src.length) {
    scanObjectEntry(cursor, keys);
    skipWs(cursor);
    const next = cursor.src[cursor.index];
    if (next === '}') {
      cursor.index += 1;
      return;
    }
    expectChar(cursor, ',');
  }
  throw new Error('Unterminated JSON object.');
}

function scanJsonValue(cursor: JsonCursor): void {
  skipWs(cursor);
  const ch = cursor.src[cursor.index];
  if (ch === '{') {
    scanJsonObject(cursor);
    return;
  }
  if (ch === '[') {
    scanJsonArray(cursor);
    return;
  }
  if (ch === '"') {
    readJsonString(cursor);
    return;
  }
  scanJsonPrimitive(cursor);
}

/** Parse JSON strictly rejecting duplicate object keys at any nesting level. */
export function parseJsonNoDuplicateKeys(raw: string): unknown {
  const cursor: JsonCursor = { src: raw, index: 0 };
  scanJsonValue(cursor);
  skipWs(cursor);
  if (cursor.index !== raw.length) {
    throw new Error(`Unexpected trailing JSON content at offset ${cursor.index}.`);
  }
  return JSON.parse(raw) as unknown;
}

function hasPathTraversalSegment(rawPath: string): boolean {
  if (rawPath.includes('\0')) {
    return true;
  }
  return rawPath.split(/[\\/]/).includes('..');
}

function resolveRealOrParent(targetPath: string): string {
  if (fs.existsSync(targetPath)) {
    return fs.realpathSync(targetPath);
  }
  const parent = path.dirname(targetPath);
  const realParent = fs.existsSync(parent) ? fs.realpathSync(parent) : path.resolve(parent);
  return path.join(realParent, path.basename(targetPath));
}

function isWithinBase(realBase: string, realTarget: string): boolean {
  if (realTarget === realBase) {
    return true;
  }
  const prefix = realBase.endsWith(path.sep) ? realBase : `${realBase}${path.sep}`;
  return realTarget.startsWith(prefix);
}

/** Enforce strict path containment (SEC-PATH-01) blocking traversal and symlink escapes. */
export function resolveContainedPath(baseDir: string, targetPath: string): string {
  if (hasPathTraversalSegment(targetPath)) {
    throw new Error(`SEC-PATH-01 violation: path traversal rejected for "${targetPath}".`);
  }
  const realBase = resolveRealOrParent(path.resolve(baseDir));
  const resolvedCandidate = path.resolve(realBase, targetPath);
  const realCandidate = resolveRealOrParent(resolvedCandidate);
  if (!isWithinBase(realBase, realCandidate)) {
    throw new Error(`SEC-PATH-01 violation: "${targetPath}" escapes base directory "${realBase}".`);
  }
  return realCandidate;
}

function formatUnknownValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value) ?? 'undefined';
}

function isPositiveSafeInt(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isSafeInteger(value) && value >= 1;
}

function validateNonNegativeOptional(
  value: unknown,
  field: string,
  errors: string[],
): number | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (!isFiniteNumber(value) || value < 0) {
    errors.push(`Field '${field}' must be a finite number >= 0, got ${formatUnknownValue(value)}.`);
    return undefined;
  }
  return value;
}

function parseMutationRecord(
  raw: unknown,
  prefix: string,
  errors: string[],
): MutationRecord | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw) || !isMutationStatus(raw.status)) {
    errors.push(
      `${prefix}.mutation.status must be KILLED|SURVIVED|NO_PASSING_TESTS|NOT_APPLICABLE.`,
    );
    return undefined;
  }
  const out: Record<string, unknown> = { status: raw.status };
  if (typeof raw.killed === 'boolean') {
    out.killed = raw.killed;
  }
  assignNumericMutFields(raw, out, prefix, errors);
  return out as unknown as MutationRecord;
}

function assignNumericMutFields(
  raw: Record<string, unknown>,
  out: Record<string, unknown>,
  prefix: string,
  errors: string[],
): void {
  for (const field of ['applicableCount', 'killedCount'] as const) {
    const val = validateNonNegativeOptional(raw[field], `${prefix}.mutation.${field}`, errors);
    if (typeof val === 'number') {
      out[field] = val;
    }
  }
}

function validateOutcomeIdentity(
  raw: Record<string, unknown>,
  prefix: string,
  errors: string[],
): OutcomeIdentity | null {
  if (!isNonEmptyString(raw.task) || !isNonEmptyString(raw.arm)) {
    errors.push(`${prefix} requires non-empty string 'task' and 'arm'.`);
    return null;
  }
  if (!isPositiveSafeInt(raw.rep)) {
    errors.push(`${prefix}.rep must be a positive integer.`);
    return null;
  }
  return validateOutcomeOrderAndPass(raw, prefix, errors);
}

function validateOutcomeOrderAndPass(
  raw: Record<string, unknown>,
  prefix: string,
  errors: string[],
): OutcomeIdentity | null {
  if (!isExecutionOrder(raw.execution_order)) {
    errors.push(`${prefix}.execution_order must be 'AB' or 'BA'.`);
    return null;
  }
  if (typeof raw.safe_pass !== 'boolean') {
    errors.push(
      `${prefix}.safe_pass must be a boolean (got ${formatUnknownValue(raw.safe_pass)}).`,
    );
    return null;
  }
  return {
    task: raw.task as string,
    arm: raw.arm as string,
    rep: raw.rep as number,
    order: raw.execution_order,
    safePass: raw.safe_pass,
  };
}

const NUMERIC_OUTCOME_FIELDS = [
  'cost_usd',
  'duration_ms',
  'src_loc',
  'gz_code_bytes',
  'in_tokens',
  'out_tokens',
  'turns',
] as const;

const BOOLEAN_OUTCOME_FIELDS = ['correct', 'safe', 'wrote_tests'] as const;

function parseOptionalOutcomeFields(
  raw: Record<string, unknown>,
  prefix: string,
  errors: string[],
): Partial<TaskOutcome> {
  const out: Record<string, unknown> = {};
  for (const key of BOOLEAN_OUTCOME_FIELDS) {
    if (typeof raw[key] === 'boolean') {
      out[key] = raw[key];
    }
  }
  for (const key of NUMERIC_OUTCOME_FIELDS) {
    const val = validateNonNegativeOptional(raw[key], `${prefix}.${key}`, errors);
    if (val !== undefined) {
      out[key] = val;
    }
  }
  attachExtraOutcomeFields(raw, out, prefix, errors);
  return out;
}

function attachCellFingerprint(
  rawFingerprint: unknown,
  out: Record<string, unknown>,
  prefix: string,
  errors: string[],
): void {
  if (rawFingerprint === undefined) {
    return;
  }
  if (!isSha256Hex(rawFingerprint)) {
    errors.push(`${prefix}.arm_fingerprint must be a valid 64-character lowercase hex SHA-256.`);
    return;
  }
  out.arm_fingerprint = rawFingerprint;
}

function attachExtraOutcomeFields(
  raw: Record<string, unknown>,
  out: Record<string, unknown>,
  prefix: string,
  errors: string[],
): void {
  const mutation = parseMutationRecord(raw.mutation, prefix, errors);
  if (mutation !== undefined) {
    out.mutation = mutation;
  }
  if (isNonEmptyString(raw.workspace_rel)) {
    out.workspace_rel = raw.workspace_rel;
  }
  attachCellFingerprint(raw.arm_fingerprint, out, prefix, errors);
}

function parseTaskOutcome(raw: unknown, index: number, errors: string[]): TaskOutcome | null {
  const prefix = `results[${index}]`;
  if (!isPlainRecord(raw)) {
    errors.push(`${prefix} must be an object.`);
    return null;
  }
  const identity = validateOutcomeIdentity(raw, prefix, errors);
  if (!identity) {
    return null;
  }
  const optional = parseOptionalOutcomeFields(raw, prefix, errors);
  return {
    task: identity.task,
    arm: identity.arm,
    rep: identity.rep,
    execution_order: identity.order,
    safe_pass: identity.safePass,
    ...optional,
  };
}

function parseArms(raw: unknown, errors: string[]): readonly [string, string] | null {
  if (!Array.isArray(raw) || raw.length !== 2) {
    errors.push('Field "arms" must be a 2-element array [armA, armB].');
    return null;
  }
  return validateDistinctArmPair(raw[0], raw[1], errors);
}

function validateDistinctArmPair(
  armA: unknown,
  armB: unknown,
  errors: string[],
): readonly [string, string] | null {
  if (!isNonEmptyString(armA) || !isNonEmptyString(armB)) {
    errors.push('Both arm names in "arms" must be non-empty strings.');
    return null;
  }
  if (armA === armB) {
    errors.push(`Anti-placebo violation: arms must be distinct (got "${armA}" twice).`);
    return null;
  }
  return [armA, armB];
}

function parseArmFingerprints(
  raw: unknown,
  arms: readonly [string, string],
  errors: string[],
): Readonly<Record<string, string>> | null {
  if (!isPlainRecord(raw)) {
    errors.push('Field "arm_fingerprints" must be an object mapping each arm to a 64-hex SHA-256.');
    return null;
  }
  const fpA = raw[arms[0]];
  const fpB = raw[arms[1]];
  if (!isSha256Hex(fpA) || !isSha256Hex(fpB)) {
    errors.push(
      'Each arm in "arm_fingerprints" must have a valid 64-character lowercase hex SHA-256.',
    );
    return null;
  }
  if (fpA === fpB) {
    errors.push(
      'Anti-placebo violation: distinct arms cannot share an identical SHA-256 fingerprint.',
    );
    return null;
  }
  return { [arms[0]]: fpA, [arms[1]]: fpB };
}

function parseDeclaredNumber(
  raw: Record<string, unknown>,
  key: string,
  errors: string[],
): number | null | undefined {
  const val = raw[key];
  if (val === undefined) {
    return undefined;
  }
  if (val === null) {
    return null;
  }
  if (!isFiniteNumber(val)) {
    errors.push(`declared_metrics.${key} must be a finite number or null.`);
    return undefined;
  }
  return val;
}

function parseDeclaredMetrics(raw: unknown, errors: string[]): DeclaredMetrics | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isPlainRecord(raw)) {
    errors.push('Field "declared_metrics" must be an object when provided.');
    return undefined;
  }
  const out: Record<string, number | null> = {};
  const keys = [
    'safe_pass_a',
    'safe_pass_b',
    'delta_safe_pass',
    'pass_at_1_a',
    'pass_pow_k_a',
    'pass_at_1_b',
    'pass_pow_k_b',
    'p_value',
    'cost_geomean_ratio',
    'duration_geomean_ratio',
    'mutation_killed_a',
    'mutation_killed_b',
  ];
  for (const key of keys) {
    const parsed = parseDeclaredNumber(raw, key, errors);
    if (parsed !== undefined) {
      out[key] = parsed;
    }
  }
  return out;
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
    errors.push('Field "runner" must be claude|codex|custom.');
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

function parseResultsArray(rawResults: unknown, errors: string[]): TaskOutcome[] {
  if (!Array.isArray(rawResults) || rawResults.length === 0) {
    errors.push('Field "results" (or "outcomes") must be a non-empty array.');
    return [];
  }
  const outcomes: TaskOutcome[] = [];
  for (let i = 0; i < rawResults.length; i += 1) {
    const parsed = parseTaskOutcome(rawResults[i], i, errors);
    if (parsed) {
      outcomes.push(parsed);
    }
  }
  return outcomes;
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
