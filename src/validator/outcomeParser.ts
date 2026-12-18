// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  isExecutionOrder,
  isFiniteNumber,
  isMutationStatus,
  isNonEmptyString,
  isPlainRecord,
  isSha256Hex,
  type DeclaredMetrics,
  type ExecutionOrder,
  type MutationRecord,
  type TaskOutcome,
} from '../types.js';

interface OutcomeIdentity {
  readonly task: string;
  readonly arm: string;
  readonly rep: number;
  readonly order: ExecutionOrder;
  readonly safePass: boolean;
}

function formatUnknownValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value) ?? 'undefined';
}

export function isPositiveSafeInt(value: unknown): value is number {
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

export function parseResultsArray(rawResults: unknown, errors: string[]): TaskOutcome[] {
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

export function parseArms(raw: unknown, errors: string[]): readonly [string, string] | null {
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

export function parseArmFingerprints(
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

export function parseDeclaredMetrics(raw: unknown, errors: string[]): DeclaredMetrics | undefined {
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
