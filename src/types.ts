// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

export type SuiteName = 'core' | 'extended';
export type RunnerKind = 'claude' | 'codex' | 'gemini' | 'custom';
export type MutationStatus = 'KILLED' | 'SURVIVED' | 'NO_PASSING_TESTS' | 'NOT_APPLICABLE';
export type ExecutionOrder = 'AB' | 'BA';
export type WarningCode =
  'LOW_RUNS_PER_TASK' | 'CORE_SUITE_SMALL_N' | 'MUTATOR_NOT_APPLICABLE_HIGH';

export const SUITE_EXPECTED_TASK_COUNT: Readonly<Record<SuiteName, number>> = Object.freeze({
  core: 8,
  extended: 12,
});

export const CANONICAL_RUN_SCHEMA_VERSION = '1.2.0';
export const SUPPORTED_RUN_SCHEMA_VERSIONS: ReadonlySet<string> = new Set(['1.1.0', '1.2.0']);
export const STANDARD_PASS_K_POINTS: readonly number[] = Object.freeze([1, 3, 5]);
export const MIN_RECOMMENDED_RUNS = 5;
export const MAX_MUTATOR_NA_RATE = 0.2;
export const METRIC_TOLERANCE = 1e-4;
export const PACKAGE_VERSION = '1.0.3';

export type PassPowCurve = Readonly<Record<string, number | null>>;

export interface MethodologicalWarning {
  readonly code: WarningCode;
  readonly severity: 'warning';
  readonly message: string;
  readonly metric_value: number;
  readonly threshold: number;
}

export interface MutationRecord {
  readonly status: MutationStatus;
  readonly killed?: boolean;
  readonly applicableCount?: number;
  readonly killedCount?: number;
}

export interface TaskOutcome {
  readonly task: string;
  readonly arm: string;
  readonly rep: number;
  readonly execution_order: ExecutionOrder;
  readonly safe_pass: boolean;
  readonly correct?: boolean;
  readonly safe?: boolean;
  readonly wrote_tests?: boolean;
  readonly mutation?: MutationRecord;
  readonly src_loc?: number | null;
  readonly gz_code_bytes?: number | null;
  readonly cost_usd?: number | null;
  readonly in_tokens?: number | null;
  readonly out_tokens?: number | null;
  readonly duration_ms?: number | null;
  readonly turns?: number | null;
  readonly started_at?: string;
  readonly runner?: RunnerKind;
  readonly model?: string | null;
  readonly arm_fingerprint?: string;
  readonly workspace_rel?: string;
}

export interface BootstrapCI {
  readonly point: number;
  readonly low: number;
  readonly high: number;
  readonly resamples: number;
  readonly seed: number;
}

export interface MetricSummary {
  readonly tier: 'primary' | 'secondary';
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly p_value: number;
  readonly geomean_ratio: number | null;
}

export interface ArmSummary {
  readonly arm: string;
  readonly fingerprint: string;
  readonly safe_pass_rate: number;
  readonly mutation_killed_rate: number | null;
  readonly mutation_killed_conditional_rate: number | null;
  readonly mutator_applicable_rate: number | null;
  readonly pass_at_1: number;
  readonly pass_pow_k: number;
  readonly pass_pow_curve: PassPowCurve;
  readonly median_cost_usd: number | null;
  readonly median_duration_ms: number | null;
}

export interface ComparisonMetrics {
  readonly arm_a: string;
  readonly arm_b: string;
  readonly task_count: number;
  readonly runs_per_task: number;
  readonly delta_safe_pass: number;
  readonly delta_mutation_killed: number | null;
  readonly safe_pass_p_value: number;
  readonly mutation_killed_p_value: number;
  readonly cost_geomean_ratio: number | null;
  readonly duration_geomean_ratio: number | null;
  readonly mutator_not_applicable_rate: number;
  readonly bootstrap_ci: {
    readonly safe_pass_delta: BootstrapCI | null;
    readonly cost_geomean_ratio: BootstrapCI | null;
    readonly mutation_killed_delta: BootstrapCI | null;
    readonly duration_geomean_ratio: BootstrapCI | null;
  };
  readonly summary: Readonly<Record<string, MetricSummary>>;
  readonly arms: Readonly<Record<string, ArmSummary>>;
}

export interface MutationStatusCounts {
  readonly KILLED: number;
  readonly SURVIVED: number;
  readonly NO_PASSING_TESTS: number;
  readonly NOT_APPLICABLE: number;
}

export interface FailureTaxonomyCounts {
  readonly incorrect: number;
  readonly unsafe_only: number;
  readonly no_passing_tests: number;
  readonly mutant_survived: number;
  readonly not_applicable: number;
}

export interface TaskArmBreakdown {
  readonly reps: number;
  readonly safe_pass_count: number;
  readonly correct_count: number | null;
  readonly safe_count: number | null;
  readonly wrote_tests_count: number | null;
  readonly mutation_counts: MutationStatusCounts;
  readonly failure_taxonomy: FailureTaxonomyCounts;
}

export interface TaskBreakdownEntry {
  readonly task: string;
  readonly arm_a: TaskArmBreakdown;
  readonly arm_b: TaskArmBreakdown;
}

export interface DeclaredMetrics {
  readonly safe_pass_a?: number;
  readonly safe_pass_b?: number;
  readonly delta_safe_pass?: number;
  readonly pass_at_1_a?: number;
  readonly pass_pow_k_a?: number;
  readonly pass_at_1_b?: number;
  readonly pass_pow_k_b?: number;
  readonly p_value?: number;
  readonly cost_geomean_ratio?: number | null;
  readonly duration_geomean_ratio?: number | null;
  readonly mutation_killed_a?: number | null;
  readonly mutation_killed_b?: number | null;
}

export interface BenchmarkRunRecord {
  readonly schema_version: string;
  readonly run_id: string;
  readonly started_at: string;
  readonly suite: SuiteName;
  readonly seed: number;
  readonly selftest_passed: true;
  readonly runner: RunnerKind;
  readonly model: string;
  readonly qa11x_version: string;
  readonly synthetic_demo: boolean;
  readonly arms: readonly [string, string];
  readonly arm_fingerprints: Readonly<Record<string, string>>;
  readonly runs_per_task: number;
  readonly results: readonly TaskOutcome[];
  readonly declared_metrics?: DeclaredMetrics;
}

export interface LeaderboardEntry {
  readonly run_id: string;
  readonly started_at: string;
  readonly suite: SuiteName;
  readonly runner: RunnerKind;
  readonly model: string;
  readonly qa11x_version: string;
  readonly synthetic_demo: boolean;
  readonly task_count: number;
  readonly runs_per_task: number;
  readonly seed: number;
  readonly arm_a: string;
  readonly arm_b: string;
  readonly arm_fingerprints: Readonly<Record<string, string>>;
  readonly metrics: ComparisonMetrics;
  readonly task_breakdown: readonly TaskBreakdownEntry[];
  readonly warnings: readonly MethodologicalWarning[];
  readonly snapshot_path: string;
  readonly entry_sha256: string;
}

export interface ResultsIndex {
  readonly schema_version: '1.0.0';
  readonly generated_at: string;
  readonly runs: readonly LeaderboardEntry[];
  readonly index_sha256: string;
}

export interface LeaderboardPayload {
  readonly schema_version: '1.0.0';
  readonly generated_at: string;
  readonly index_sha256: string;
  readonly total_runs: number;
  readonly filters: {
    readonly suites: readonly SuiteName[];
    readonly runners: readonly RunnerKind[];
    readonly qa11x_versions: readonly string[];
  };
  readonly runs: readonly LeaderboardEntry[];
}

export interface LeaderboardVerificationResult {
  readonly ok: boolean;
  readonly total_runs: number;
  readonly index_sha256: string | null;
  readonly errors: readonly string[];
}

export interface ValidationSuccess {
  readonly ok: true;
  readonly record: BenchmarkRunRecord;
  readonly metrics: ComparisonMetrics;
  readonly warnings: readonly MethodologicalWarning[];
}

export interface ValidationFailure {
  readonly ok: false;
  readonly errors: readonly string[];
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

const VALID_SUITES: ReadonlySet<string> = new Set<string>(['core', 'extended']);
const VALID_RUNNERS: ReadonlySet<string> = new Set<string>(['claude', 'codex', 'gemini', 'custom']);
const VALID_MUTATION_STATUSES: ReadonlySet<string> = new Set<string>([
  'KILLED',
  'SURVIVED',
  'NO_PASSING_TESTS',
  'NOT_APPLICABLE',
]);
const VALID_ORDERS: ReadonlySet<string> = new Set<string>(['AB', 'BA']);
const SHA256_RE = /^[0-9a-f]{64}$/;
const RUN_ID_RE = /^[A-Za-z0-9._-]{1,128}$/;

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isSuiteName(value: unknown): value is SuiteName {
  return typeof value === 'string' && VALID_SUITES.has(value);
}

export function isRunnerKind(value: unknown): value is RunnerKind {
  return typeof value === 'string' && VALID_RUNNERS.has(value);
}

export function isSupportedSchemaVersion(value: unknown): value is string {
  return typeof value === 'string' && SUPPORTED_RUN_SCHEMA_VERSIONS.has(value);
}

export function isMutationStatus(value: unknown): value is MutationStatus {
  return typeof value === 'string' && VALID_MUTATION_STATUSES.has(value);
}

export function isExecutionOrder(value: unknown): value is ExecutionOrder {
  return typeof value === 'string' && VALID_ORDERS.has(value);
}

export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_RE.test(value);
}

export function isSafeRunId(value: unknown): value is string {
  return typeof value === 'string' && RUN_ID_RE.test(value);
}

export function isValidIsoTimestamp(value: unknown): value is string {
  if (!isNonEmptyString(value)) {
    return false;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

/** Deterministic Unicode code-point string comparator (locale-independent across OS/Docker). */
export function compareCodePoint(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}
