// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildSite,
  computeIndexSha256,
  loadResultsIndex,
  PACKAGE_VERSION,
  parseJsonNoDuplicateKeys,
  verifyLeaderboardPath,
  verifyLeaderboardPayload,
} from '../src/index.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function loadStrictObj(relPath: string): Record<string, unknown> {
  const full = path.join(REPO_ROOT, relPath);
  return parseJsonNoDuplicateKeys(fs.readFileSync(full, 'utf8')) as Record<string, unknown>;
}

describe('REQ-007 v1.0.0 frozen JSON Schemas and canonical digest compatibility', () => {
  it('freezes Draft 2020-12 schemas and package version parity at 1.0.1', () => {
    const pkg = loadStrictObj('package.json');
    const idxSchema = loadStrictObj('schemas/results-index.v1.schema.json');
    const lbSchema = loadStrictObj('schemas/leaderboard.v1.schema.json');

    expect(PACKAGE_VERSION).toBe('1.0.1');
    expect(pkg.version).toBe('1.0.1');
    expect(idxSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(lbSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(idxSchema.required).toEqual(['schema_version', 'generated_at', 'runs', 'index_sha256']);
    expect(lbSchema.required).toEqual([
      'schema_version',
      'generated_at',
      'index_sha256',
      'total_runs',
      'filters',
      'runs',
    ]);
  });

  it('preserves honest Virgin results/index.json and offline leaderboard verification', () => {
    const resultsDir = path.join(REPO_ROOT, 'results');
    const index = loadResultsIndex(resultsDir);
    expect(index.schema_version).toBe('1.0.0');
    expect(index.runs).toEqual([]);
    expect(index.index_sha256).toBe(computeIndexSha256(index.runs));

    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-bench-v100-'));
    try {
      const built = buildSite(resultsDir, tmpOut);
      expect(built.totalRuns).toBe(0);
      expect(built.indexSha256).toBe(index.index_sha256);

      const verified = verifyLeaderboardPath(built.jsonPath, { baseDir: tmpOut });
      expect(verified.ok).toBe(true);
      expect(verified.total_runs).toBe(0);
      expect(verified.index_sha256).toBe(index.index_sha256);

      const raw = parseJsonNoDuplicateKeys(fs.readFileSync(built.jsonPath, 'utf8')) as Record<
        string,
        unknown
      >;
      expect(raw.filters).toEqual({ suites: [], runners: [], qa11x_versions: [] });

      // Breaking schema_version or tampered index_sha256 must fail closed
      const mutated = { ...raw, schema_version: '2.0.0', index_sha256: '0'.repeat(64) };
      const failed = verifyLeaderboardPayload(mutated);
      expect(failed.ok).toBe(false);
      expect(failed.errors.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });
});
