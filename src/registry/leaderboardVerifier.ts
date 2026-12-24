// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import {
  compareCodePoint,
  isNonEmptyString,
  isPlainRecord,
  isRunnerKind,
  isSafeRunId,
  isSha256Hex,
  isSuiteName,
  isValidIsoTimestamp,
  type LeaderboardEntry,
  type LeaderboardVerificationResult,
} from '../types.js';
import {
  parseJsonNoDuplicateKeys,
  resolveValidatedInputPath,
  type ValidatePathOptions,
} from '../validator.js';
import { computeIndexSha256 } from './store.js';

function isMatchingStringArray(actual: unknown, expected: readonly string[]): boolean {
  if (!Array.isArray(actual) || actual.length !== expected.length) {
    return false;
  }
  return expected.every((val, idx) => actual[idx] === val);
}

function verifyLeaderboardHeader(raw: Record<string, unknown>, errors: string[]): void {
  if (raw.schema_version !== '1.0.0') {
    errors.push('Leaderboard schema_version must be "1.0.0".');
  }
  if (!isValidIsoTimestamp(raw.generated_at)) {
    errors.push('Leaderboard generated_at must be a valid ISO-8601 timestamp.');
  }
  if (!isSha256Hex(raw.index_sha256)) {
    errors.push('Leaderboard index_sha256 must be a 64-character lowercase hex SHA-256.');
  }
}

function verifyLeaderboardEntryMetadata(
  entry: Record<string, unknown>,
  prefix: string,
  errors: string[],
): void {
  if (!isSafeRunId(entry.run_id)) {
    errors.push(`${prefix}.run_id is invalid.`);
  }
  if (!isValidIsoTimestamp(entry.started_at)) {
    errors.push(`${prefix}.started_at must be a valid ISO-8601 timestamp.`);
  }
  if (!isSuiteName(entry.suite)) {
    errors.push(`${prefix}.suite must be "core" or "extended".`);
  }
}

function verifyLeaderboardEntrySecurity(
  entry: Record<string, unknown>,
  prefix: string,
  errors: string[],
): void {
  if (!isRunnerKind(entry.runner)) {
    errors.push(`${prefix}.runner must be claude|codex|gemini|custom.`);
  }
  if (!isNonEmptyString(entry.qa11x_version)) {
    errors.push(`${prefix}.qa11x_version must be a non-empty string.`);
  }
  if (!isSha256Hex(entry.entry_sha256)) {
    errors.push(`${prefix}.entry_sha256 must be a 64-character lowercase hex SHA-256.`);
  }
}

function verifyLeaderboardEntries(rawRuns: readonly unknown[], errors: string[]): void {
  for (let i = 0; i < rawRuns.length; i += 1) {
    const item = rawRuns[i];
    const prefix = `runs[${i}]`;
    if (!isPlainRecord(item)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    verifyLeaderboardEntryMetadata(item, prefix, errors);
    verifyLeaderboardEntrySecurity(item, prefix, errors);
  }
}

function verifyLeaderboardFilters(
  rawFilters: unknown,
  runs: readonly LeaderboardEntry[],
  errors: string[],
): void {
  if (!isPlainRecord(rawFilters)) {
    errors.push('Leaderboard filters must be an object.');
    return;
  }
  const suites = [...new Set(runs.map((r) => r.suite))].sort(compareCodePoint);
  const runners = [...new Set(runs.map((r) => r.runner))].sort(compareCodePoint);
  const versions = [...new Set(runs.map((r) => r.qa11x_version))].sort(compareCodePoint);
  if (!isMatchingStringArray(rawFilters.suites, suites)) {
    errors.push('Leaderboard filters.suites does not match runs.');
  }
  if (!isMatchingStringArray(rawFilters.runners, runners)) {
    errors.push('Leaderboard filters.runners does not match runs.');
  }
  if (!isMatchingStringArray(rawFilters.qa11x_versions, versions)) {
    errors.push('Leaderboard filters.qa11x_versions does not match runs.');
  }
}

function verifyLeaderboardDigest(
  raw: Record<string, unknown>,
  runs: readonly LeaderboardEntry[],
  errors: string[],
): void {
  if (!isSha256Hex(raw.index_sha256)) {
    return;
  }
  const expectedSha = computeIndexSha256(runs);
  if (raw.index_sha256 !== expectedSha) {
    errors.push(
      `Leaderboard index_sha256 mismatch: expected ${expectedSha}, got ${raw.index_sha256}.`,
    );
  }
}

function verifyLeaderboardRunsAndDigest(
  raw: Record<string, unknown>,
  runs: readonly unknown[],
  errors: string[],
): void {
  const declaredTotal = typeof raw.total_runs === 'number' ? raw.total_runs : -1;
  if (declaredTotal !== runs.length) {
    errors.push(`Leaderboard total_runs (${declaredTotal}) != runs.length (${runs.length}).`);
  }
  verifyLeaderboardEntries(runs, errors);
  const typedRuns = runs as readonly LeaderboardEntry[];
  if (errors.length === 0) {
    verifyLeaderboardFilters(raw.filters, typedRuns, errors);
  }
  verifyLeaderboardDigest(raw, typedRuns, errors);
}

/** Validate a dist/leaderboard.json object for schema 1.0.0, filters, and index_sha256 integrity. */
export function verifyLeaderboardPayload(raw: unknown): LeaderboardVerificationResult {
  if (!isPlainRecord(raw)) {
    return {
      ok: false,
      total_runs: 0,
      index_sha256: null,
      errors: ['Leaderboard payload must be a JSON object.'],
    };
  }
  const errors: string[] = [];
  verifyLeaderboardHeader(raw, errors);
  if (!Array.isArray(raw.runs)) {
    errors.push('Leaderboard runs must be an array.');
    return { ok: false, total_runs: 0, index_sha256: null, errors };
  }
  verifyLeaderboardRunsAndDigest(raw, raw.runs, errors);
  const sha = isSha256Hex(raw.index_sha256) ? raw.index_sha256 : null;
  return { ok: errors.length === 0, total_runs: raw.runs.length, index_sha256: sha, errors };
}

const MAX_LEADERBOARD_BYTES = 16 * 1024 * 1024;

/** Validate a dist/leaderboard.json file offline with SEC-PATH-01, size cap, and duplicate-key checks. */
export function verifyLeaderboardPath(
  inputPath: string,
  options: ValidatePathOptions = {},
): LeaderboardVerificationResult {
  try {
    const resolved = resolveValidatedInputPath(inputPath, options);
    const stat = fs.statSync(resolved);
    if (stat.size > MAX_LEADERBOARD_BYTES) {
      return {
        ok: false,
        total_runs: 0,
        index_sha256: null,
        errors: [
          `Leaderboard file exceeds maximum size (${stat.size} > ${MAX_LEADERBOARD_BYTES} bytes).`,
        ],
      };
    }
    const rawText = fs.readFileSync(resolved, 'utf8');
    const parsed = parseJsonNoDuplicateKeys(rawText);
    return verifyLeaderboardPayload(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, total_runs: 0, index_sha256: null, errors: [message] };
  }
}
