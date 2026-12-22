// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { computeTaskBreakdown } from '../stats.js';
import {
  compareCodePoint,
  isNonEmptyString,
  isPlainRecord,
  isSafeRunId,
  isSha256Hex,
  type BenchmarkRunRecord,
  type ComparisonMetrics,
  type LeaderboardEntry,
  type MethodologicalWarning,
  type ResultsIndex,
} from '../types.js';
import {
  parseJsonNoDuplicateKeys,
  resolveContainedPath,
  validateRunPath,
  validateRunRecord,
  type ValidatePathOptions,
} from '../validator.js';

const LOCAL_HOME_PATTERNS: readonly RegExp[] = [
  /\/(?:home|Users)\/[A-Za-z0-9._-]+/g,
  /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+/g,
];

const SECRET_TOKEN_PATTERNS: readonly RegExp[] = [
  /-{5}BEGIN [A-Z0-9 ]{0,24}PRIVATE KEY-{5}[^-]{0,8192}-{5}END [A-Z0-9 ]{0,24}PRIVATE KEY-{5}/g,
  /-{5}BEGIN [A-Z0-9 ]{0,24}PRIVATE KEY-{5}/g,
  /\bBearer\s+[a-z0-9._~+/=-]{12,}/gi,
  /\bsk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{16,}/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_\w{20,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bya29\.[0-9A-Za-z_-]{20,256}/g,
  /\bnpm_[A-Za-z0-9]{20,128}/g,
  /\bxox[baprs]-[0-9A-Za-z-]{10,128}/g,
  /\b(?:glpat|gldt|glrt)-[0-9A-Za-z_-]{20,128}/g,
  /\b[a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:[^@\s/]+@/gi,
];

/** SEC-06 sanitization: redact local home paths and token-like secrets from strings. */
export function sanitizeString(input: string): string {
  let out = input;
  for (const pattern of LOCAL_HOME_PATTERNS) {
    out = out.replace(pattern, '<LOCAL_HOME>');
  }
  for (const pattern of SECRET_TOKEN_PATTERNS) {
    out = out.replace(pattern, '<REDACTED_TOKEN>');
  }
  return out;
}

function sanitizeUnknown(value: unknown): unknown {
  if (typeof value === 'string') {
    return sanitizeString(value);
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeUnknown);
  }
  if (!isPlainRecord(value)) {
    return value;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    cleaned[key] = sanitizeUnknown(item);
  }
  return cleaned;
}

/** Recursively sanitize a validated BenchmarkRunRecord before persisting snapshot. */
export function sanitizeRunRecord(record: BenchmarkRunRecord): BenchmarkRunRecord {
  return sanitizeUnknown(record) as BenchmarkRunRecord;
}

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJsonValue);
  }
  if (!isPlainRecord(value)) {
    return value;
  }
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort(compareCodePoint)) {
    sorted[key] = sortJsonValue(value[key]);
  }
  return sorted;
}

/** Deterministic sorted-key JSON serialization for reproducible SHA-256 digests. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortJsonValue(value));
}

export function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function computeIndexSha256(runs: readonly LeaderboardEntry[]): string {
  return sha256Hex(canonicalJson({ schema_version: '1.0.0', runs }));
}

export function computeEntrySha256(
  entryWithoutHash: Omit<LeaderboardEntry, 'entry_sha256'>,
  sanitizedSnapshot: BenchmarkRunRecord,
): string {
  return sha256Hex(canonicalJson({ entry: entryWithoutHash, snapshot: sanitizedSnapshot }));
}

export function createEmptyResultsIndex(generatedAt = '1970-01-01T00:00:00.000Z'): ResultsIndex {
  const runs: readonly LeaderboardEntry[] = [];
  return {
    schema_version: '1.0.0',
    generated_at: generatedAt,
    runs,
    index_sha256: computeIndexSha256(runs),
  };
}

function writeFileAtomic(targetPath: string, content: string): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const randSuffix = crypto.randomBytes(6).toString('hex');
  const tempPath = `${targetPath}.tmp.${process.pid}.${randSuffix}`;
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL;
  const fd = fs.openSync(tempPath, flags, 0o600);
  let committed = false;
  try {
    fs.writeFileSync(fd, content, 'utf8');
    fs.closeSync(fd);
    fs.renameSync(tempPath, targetPath);
    committed = true;
  } finally {
    if (!committed) {
      try {
        fs.closeSync(fd);
      } catch {
        // already closed
      }
      fs.rmSync(tempPath, { force: true });
    }
  }
}

function sortRunsDeterministic(runs: readonly LeaderboardEntry[]): LeaderboardEntry[] {
  return [...runs].sort((a, b) => {
    const timeDiff = compareCodePoint(b.started_at, a.started_at);
    return timeDiff !== 0 ? timeDiff : compareCodePoint(a.run_id, b.run_id);
  });
}

function assertIndexHeader(raw: Record<string, unknown>): {
  readonly generatedAt: string;
  readonly runs: LeaderboardEntry[];
  readonly indexSha256: string;
} {
  if (raw.schema_version !== '1.0.0' || !Array.isArray(raw.runs)) {
    throw new Error('results/index.json must declare schema_version "1.0.0" and runs array.');
  }
  if (!isNonEmptyString(raw.generated_at) || !isSha256Hex(raw.index_sha256)) {
    throw new Error('results/index.json requires valid generated_at and 64-hex index_sha256.');
  }
  return {
    generatedAt: raw.generated_at,
    runs: raw.runs as LeaderboardEntry[],
    indexSha256: raw.index_sha256,
  };
}

function parseResultsIndexObject(raw: unknown): ResultsIndex {
  if (!isPlainRecord(raw)) {
    throw new Error('results/index.json must be a JSON object.');
  }
  const { generatedAt, runs, indexSha256 } = assertIndexHeader(raw);
  const expectedSha = computeIndexSha256(runs);
  if (expectedSha !== indexSha256) {
    throw new Error(
      `results/index.json integrity mismatch: expected ${expectedSha}, got ${indexSha256}.`,
    );
  }
  return {
    schema_version: '1.0.0',
    generated_at: generatedAt,
    runs,
    index_sha256: indexSha256,
  };
}

/** Load and cryptographically verify results/index.json (returns Virgin index if absent). */
export function loadResultsIndex(resultsDir: string): ResultsIndex {
  const indexPath = resolveContainedPath(resultsDir, 'index.json');
  if (!fs.existsSync(indexPath)) {
    return createEmptyResultsIndex();
  }
  const rawText = fs.readFileSync(indexPath, 'utf8');
  const parsed = parseJsonNoDuplicateKeys(rawText);
  return parseResultsIndexObject(parsed);
}

interface BuildEntryInput {
  readonly record: BenchmarkRunRecord;
  readonly metrics: ComparisonMetrics;
  readonly warnings: readonly MethodologicalWarning[];
  readonly snapshotRelPath: string;
}

function buildLeaderboardEntry(input: BuildEntryInput): LeaderboardEntry {
  const baseEntry: Omit<LeaderboardEntry, 'entry_sha256'> = {
    run_id: input.record.run_id,
    started_at: input.record.started_at,
    suite: input.record.suite,
    runner: input.record.runner,
    model: input.record.model,
    qa11x_version: input.record.qa11x_version,
    synthetic_demo: input.record.synthetic_demo,
    task_count: input.metrics.task_count,
    runs_per_task: input.record.runs_per_task,
    seed: input.record.seed,
    arm_a: input.record.arms[0],
    arm_b: input.record.arms[1],
    arm_fingerprints: input.record.arm_fingerprints,
    metrics: input.metrics,
    task_breakdown: computeTaskBreakdown(input.record),
    warnings: input.warnings,
    snapshot_path: input.snapshotRelPath,
  };
  return {
    ...baseEntry,
    entry_sha256: computeEntrySha256(baseEntry, input.record),
  };
}

export interface IngestOptions extends ValidatePathOptions {
  readonly nowIso?: string;
}

export interface IngestSuccess {
  readonly ok: true;
  readonly entry: LeaderboardEntry;
  readonly index: ResultsIndex;
  readonly snapshotFile: string;
}

export interface IngestFailure {
  readonly ok: false;
  readonly errors: readonly string[];
}

export type IngestResult = IngestSuccess | IngestFailure;

/** Validate, sanitize (SEC-06), archive snapshot, and atomically update results/index.json. */
export function ingestRun(
  inputPath: string,
  resultsDir: string,
  options: IngestOptions = {},
): IngestResult {
  const validation = validateRunPath(inputPath, options);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors };
  }
  const sanitized = sanitizeRunRecord(validation.record);
  const recheck = validateRunRecord(sanitized);
  if (!recheck.ok) {
    return { ok: false, errors: recheck.errors };
  }
  return persistSanitizedRun({
    record: recheck.record,
    metrics: recheck.metrics,
    warnings: recheck.warnings,
    resultsDir,
    nowIso: options.nowIso ?? new Date().toISOString(),
  });
}

interface PersistRunInput {
  readonly record: BenchmarkRunRecord;
  readonly metrics: ComparisonMetrics;
  readonly warnings: readonly MethodologicalWarning[];
  readonly resultsDir: string;
  readonly nowIso: string;
}

function persistSanitizedRun(input: PersistRunInput): IngestSuccess {
  const snapshotRelPath = `runs/${input.record.run_id}.json`;
  const snapshotAbs = resolveContainedPath(input.resultsDir, snapshotRelPath);
  const entry = buildLeaderboardEntry({
    record: input.record,
    metrics: input.metrics,
    warnings: input.warnings,
    snapshotRelPath,
  });
  writeFileAtomic(snapshotAbs, `${JSON.stringify(input.record, null, 2)}\n`);

  const current = loadResultsIndex(input.resultsDir);
  const filtered = current.runs.filter((item) => item.run_id !== entry.run_id);
  const sortedRuns = sortRunsDeterministic([...filtered, entry]);
  const updated: ResultsIndex = {
    schema_version: '1.0.0',
    generated_at: input.nowIso,
    runs: sortedRuns,
    index_sha256: computeIndexSha256(sortedRuns),
  };
  const indexAbs = resolveContainedPath(input.resultsDir, 'index.json');
  writeFileAtomic(indexAbs, `${JSON.stringify(updated, null, 2)}\n`);
  return { ok: true, entry, index: updated, snapshotFile: snapshotAbs };
}

export interface RegistryValidationResult {
  readonly ok: boolean;
  readonly run_count: number;
  readonly errors: readonly string[];
  readonly warnings: readonly MethodologicalWarning[];
}

function verifyArchivedEntry(
  entry: LeaderboardEntry,
  resultsDir: string,
  errors: string[],
  warnings: MethodologicalWarning[],
): void {
  const safeDisplayId = JSON.stringify(entry.run_id);
  if (!isSafeRunId(entry.run_id)) {
    errors.push(`Invalid run_id in index: ${safeDisplayId}.`);
    return;
  }
  const snapshotPath = resolveContainedPath(resultsDir, entry.snapshot_path);
  if (!fs.existsSync(snapshotPath)) {
    errors.push(`Missing archived snapshot for run "${entry.run_id}": ${entry.snapshot_path}`);
    return;
  }
  const raw = fs.readFileSync(snapshotPath, 'utf8');
  const parsed = parseJsonNoDuplicateKeys(raw);
  const validated = validateRunRecord(parsed);
  if (!validated.ok) {
    errors.push(`Snapshot "${entry.run_id}" failed audit: ${validated.errors.join('; ')}`);
    return;
  }
  verifyEntryDigest(entry, validated.record, errors);
  warnings.push(...validated.warnings);
}

function verifyEntryDigest(
  entry: LeaderboardEntry,
  record: BenchmarkRunRecord,
  errors: string[],
): void {
  const { entry_sha256: declaredSha, ...withoutHash } = entry;
  const expectedSha = computeEntrySha256(withoutHash, record);
  if (declaredSha !== expectedSha) {
    errors.push(
      `Entry SHA-256 mismatch for "${entry.run_id}": expected ${expectedSha}, got ${declaredSha}.`,
    );
  }
}

/** Cryptographically verify results/index.json and every archived run snapshot. */
export function validateRegistry(resultsDir: string): RegistryValidationResult {
  const errors: string[] = [];
  const warnings: MethodologicalWarning[] = [];
  try {
    const index = loadResultsIndex(resultsDir);
    for (const entry of index.runs) {
      verifyArchivedEntry(entry, resultsDir, errors, warnings);
    }
    return { ok: errors.length === 0, run_count: index.runs.length, errors, warnings };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, run_count: 0, errors: [message], warnings };
  }
}
