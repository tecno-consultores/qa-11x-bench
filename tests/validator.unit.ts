// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseJsonNoDuplicateKeys,
  resolveContainedPath,
  validateRunPath,
  validateRunRecord,
} from '../src/validator.js';
import { BASELINE_FP, QA11X_FP, buildSyntheticRun } from './fixtures/syntheticFixtures.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('validator.ts — JSON duplicate-key guard & SEC-PATH-01 containment (REQ-001)', () => {
  it('REQ-001: parses valid nested JSON including escapes, empty objects, and empty arrays', () => {
    const raw = '{"a": [], "b": {}, "c": "hello \\"world\\" \\u0041", "d": [1, true, null]}';
    expect(parseJsonNoDuplicateKeys(raw)).toEqual({
      a: [],
      b: {},
      c: 'hello "world" A',
      d: [1, true, null],
    });
  });

  it('REQ-001: rejects duplicate JSON keys at top level and nested depths', () => {
    expect(() => parseJsonNoDuplicateKeys('{"suite":"core","suite":"extended"}')).toThrow(
      /Duplicate JSON key/i,
    );
    expect(() => parseJsonNoDuplicateKeys('{"nested":{"p_value":0.5,"p_value":0.01}}')).toThrow(
      /Duplicate JSON key/i,
    );
  });

  it('REQ-001: rejects malformed or truncated JSON tokens', () => {
    expect(() => parseJsonNoDuplicateKeys('{"a":1} trailing')).toThrow(/trailing/i);
    expect(() => parseJsonNoDuplicateKeys('"unterminated')).toThrow(/Unterminated/i);
    expect(() => parseJsonNoDuplicateKeys('"bad\\')).toThrow(/Unterminated/i);
    expect(() => parseJsonNoDuplicateKeys('[1, 2')).toThrow(/Expected/i);
    expect(() => parseJsonNoDuplicateKeys('{"a": 1')).toThrow(/Expected/i);
    expect(() => parseJsonNoDuplicateKeys('{123: 1}')).toThrow(/Expected JSON string/i);
    expect(() => parseJsonNoDuplicateKeys('')).toThrow(/Unexpected JSON token/i);
  });

  it('REQ-001: blocks path traversal, null bytes, and symlink escapes (SEC-PATH-01)', () => {
    const base = makeTempDir('qa11x-secpath-');
    const outside = makeTempDir('qa11x-outside-');
    const safeFile = path.join(base, 'run.json');
    fs.writeFileSync(safeFile, '{}', 'utf8');
    const linkPath = path.join(base, 'escape-link');
    fs.symlinkSync(outside, linkPath);

    expect(resolveContainedPath(base, 'run.json')).toBe(fs.realpathSync(safeFile));
    expect(resolveContainedPath(base, '.')).toBe(fs.realpathSync(base));
    expect(() => resolveContainedPath(base, '../etc/passwd')).toThrow(/SEC-PATH-01/);
    expect(() => resolveContainedPath(base, 'bad\0path.json')).toThrow(/SEC-PATH-01/);
    expect(() => resolveContainedPath(base, 'escape-link')).toThrow(/SEC-PATH-01/);
  });
});

describe('validator.ts — R4 v1.2.0 provenance, balance, anti-tamper & warnings (REQ-001)', () => {
  it('REQ-001: accepts Nominal extended v1.2.0 (N=12, runs=5) with frozen runners including gemini', () => {
    for (const runner of ['claude', 'codex', 'gemini', 'custom'] as const) {
      const run = buildSyntheticRun({ suite: 'extended', runsPerTask: 5, runner });
      const res = validateRunRecord({ ...run, runs_per_cell: 5 });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.record.schema_version).toBe('1.2.0');
        expect(res.warnings).toEqual([]);
        expect(res.metrics.task_count).toBe(12);
      }
    }
  });

  it('REQ-001: rejects unknown runner, bad schema_version, runs conflict, and bad cell fp', () => {
    const base = buildSyntheticRun({ suite: 'core', runsPerTask: 2 });

    const unknownRes = validateRunRecord({ ...base, runner: 'unknown-runner' });
    expect(unknownRes.ok).toBe(false);
    if (!unknownRes.ok) {
      expect(unknownRes.errors.some((e) => e.includes('claude|codex|gemini|custom'))).toBe(true);
    }

    const badSchema = validateRunRecord({ ...base, schema_version: '2.0.0' });
    expect(badSchema.ok).toBe(false);
    if (!badSchema.ok) {
      expect(badSchema.errors.some((e) => e.includes('schema_version'))).toBe(true);
    }

    const conflictRuns = validateRunRecord({ ...base, runs_per_task: 2, runs_per_cell: 3 });
    expect(conflictRuns.ok).toBe(false);
    if (!conflictRuns.ok) {
      expect(conflictRuns.errors.some((e) => e.includes('Conflicting'))).toBe(true);
    }

    const shortFp = validateRunRecord({
      ...base,
      arm_fingerprints: { baseline: BASELINE_FP.slice(0, 16), qa11x: QA11X_FP },
    });
    expect(shortFp.ok).toBe(false);

    const legacyPlaceboFp = validateRunRecord({
      ...base,
      arm_fingerprints: { baseline: 'baseline-none', qa11x: QA11X_FP },
    });
    expect(legacyPlaceboFp.ok).toBe(false);

    const badCellFp = validateRunRecord({
      ...base,
      results: [{ ...base.results[0]!, arm_fingerprint: 'not-hex' }, ...base.results.slice(1)],
    });
    expect(badCellFp.ok).toBe(false);

    const mismatchCellFp = validateRunRecord({
      ...base,
      results: [{ ...base.results[0]!, arm_fingerprint: 'c'.repeat(64) }, ...base.results.slice(1)],
    });
    expect(mismatchCellFp.ok).toBe(false);
    if (!mismatchCellFp.ok) {
      expect(mismatchCellFp.errors.some((e) => e.includes('arm_fingerprint mismatch'))).toBe(true);
    }
  });

  it('REQ-001: emits warnings for core N=8, runs<5, and NOT_APPLICABLE>20%', () => {
    const run = buildSyntheticRun({
      suite: 'core',
      runsPerTask: 3,
      notApplicableFraction: 0.375,
    });
    const res = validateRunRecord(run);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const codes = res.warnings.map((w) => w.code);
      expect(codes).toContain('LOW_RUNS_PER_TASK');
      expect(codes).toContain('CORE_SUITE_SMALL_N');
      expect(codes).toContain('MUTATOR_NOT_APPLICABLE_HIGH');
    }
  });

  it('REQ-001: rejects selftest=false, tampered p_value, pass^k>pass@1, cost<0', () => {
    const base = buildSyntheticRun({ suite: 'core', runsPerTask: 2 });

    const noSelftest = validateRunRecord({ ...base, selftest_passed: false });
    expect(noSelftest.ok).toBe(false);

    const tamperedP = validateRunRecord({
      ...base,
      declared_metrics: { p_value: 0.0001 },
    });
    expect(tamperedP.ok).toBe(false);

    const impossiblePassK = validateRunRecord({
      ...base,
      declared_metrics: { pass_at_1_b: 0.5, pass_pow_k_b: 0.9 },
    });
    expect(impossiblePassK.ok).toBe(false);

    const badSafePass = validateRunRecord({
      ...base,
      results: [{ ...base.results[0], safe_pass: 1.5 }, ...base.results.slice(1)],
    });
    expect(badSafePass.ok).toBe(false);

    const negCost = validateRunRecord({
      ...base,
      results: [{ ...base.results[0], cost_usd: -0.05 }, ...base.results.slice(1)],
    });
    expect(negCost.ok).toBe(false);
  });

  it('REQ-001: rejects bad headers, arms, fingerprints, counts, and AB/BA order', () => {
    expect(validateRunRecord(null).ok).toBe(false);

    const base = buildSyntheticRun({ suite: 'core', runsPerTask: 1 });
    expect(
      validateRunRecord({
        ...base,
        suite: 'invalid',
        seed: 1.5,
        started_at: 'not-a-date',
        run_id: '../bad',
        runner: 'unknown',
        runs_per_task: 0,
        arms: ['only-one'],
        results: [],
        declared_metrics: 'bad',
      }).ok,
    ).toBe(false);

    expect(validateRunRecord({ ...base, arms: ['baseline', 'baseline'] }).ok).toBe(false);
    expect(validateRunRecord({ ...base, arms: ['', 'qa11x'] }).ok).toBe(false);
    expect(validateRunRecord({ ...base, arm_fingerprints: 'bad' }).ok).toBe(false);
    expect(
      validateRunRecord({
        ...base,
        arm_fingerprints: { baseline: 'short', qa11x: BASELINE_FP },
      }).ok,
    ).toBe(false);
    expect(
      validateRunRecord({
        ...base,
        arm_fingerprints: { baseline: BASELINE_FP, qa11x: BASELINE_FP },
      }).ok,
    ).toBe(false);

    // Suite N mismatch (core run labeled extended)
    expect(validateRunRecord({ ...base, suite: 'extended' }).ok).toBe(false);

    // Unbalanced AB/BA order
    const allAb = {
      ...base,
      results: base.results.map((r) => ({ ...r, execution_order: 'AB' as const })),
    };
    expect(validateRunRecord(allAb).ok).toBe(false);

    // Mismatched pair order & undeclared arm
    const badOrder = {
      ...base,
      results: [
        { ...base.results[0]!, execution_order: 'AB' as const },
        { ...base.results[1]!, execution_order: 'BA' as const },
        ...base.results.slice(2),
      ],
    };
    expect(validateRunRecord(badOrder).ok).toBe(false);

    const unknownArm = {
      ...base,
      results: [{ ...base.results[0]!, arm: 'ghost' }, ...base.results.slice(1)],
    };
    expect(validateRunRecord(unknownArm).ok).toBe(false);

    // Invalid outcome shapes
    const badOutcomes = {
      ...base,
      results: [
        'not-an-object',
        { ...base.results[0]!, task: '', rep: 0 },
        { ...base.results[0]!, rep: 0 },
        { ...base.results[0]!, execution_order: 'ZZ' },
        { ...base.results[0]!, mutation: { status: 'BOGUS' } },
      ],
      declared_metrics: { p_value: 'bad' },
    };
    expect(validateRunRecord(badOutcomes).ok).toBe(false);
  });

  it('REQ-001: loads run.json/results.json and rejects missing files or traversal', () => {
    const dir = makeTempDir('qa11x-runpath-');
    const run = buildSyntheticRun({ suite: 'core', runsPerTask: 2 });

    expect(validateRunPath(dir, { baseDir: dir }).ok).toBe(false);

    const resultsFile = path.join(dir, 'results.json');
    fs.writeFileSync(resultsFile, JSON.stringify(run), 'utf8');
    expect(validateRunPath(dir, { baseDir: dir }).ok).toBe(true);
    expect(validateRunPath(resultsFile).ok).toBe(true);

    const runFile = path.join(dir, 'run.json');
    fs.writeFileSync(runFile, '{"suite":"core","suite":"extended"}', 'utf8');
    const dupRes = validateRunPath(dir);
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.errors[0]).toMatch(/Duplicate JSON key/i);
    }

    const travRes = validateRunPath('../etc/passwd');
    expect(travRes.ok).toBe(false);
    if (!travRes.ok) {
      expect(travRes.errors[0]).toMatch(/SEC-PATH-01/);
    }

    // Legacy 1.1.0 fixture still validates when all 1.2.0 provenance invariants pass
    const fixturePath = path.resolve('tests/fixtures/synthetic-extended-run.json');
    const fixtureRes = validateRunPath(fixturePath, { baseDir: path.resolve('tests/fixtures') });
    expect(fixtureRes.ok).toBe(true);
    if (fixtureRes.ok) {
      expect(fixtureRes.record.synthetic_demo).toBe(true);
      expect(fixtureRes.metrics.safe_pass_p_value.toFixed(4)).toBe('0.0386');
    }
  });

  it('REQ-001: supports metadata aliases, mutation counts, nulls, and incomplete pairs', () => {
    const base = buildSyntheticRun({ suite: 'core', runsPerTask: 1 });
    const rest = Object.fromEntries(
      Object.entries(base).filter(
        ([k]) =>
          !['schema_version', 'model', 'qa11x_version', 'runs_per_task', 'results'].includes(k),
      ),
    );
    const aliased = {
      ...rest,
      runs_per_cell: base.runs_per_task,
      outcomes: base.results.map((cell, idx) => ({
        ...cell,
        arm_fingerprint: undefined,
        cost_usd: idx === 0 ? null : cell.cost_usd,
        workspace_rel: 'workspaces/sample',
        mutation: { status: 'KILLED', killed: true, applicableCount: 2, killedCount: 2 },
      })),
    };
    const okRes = validateRunRecord(aliased);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.record.schema_version).toBe('1.2.0');
      expect(okRes.record.model).toBe('unspecified');
      expect(okRes.record.qa11x_version).toBe('unknown');
    }

    const badObj = {
      ...base,
      results: [
        { ...base.results[0]!, cost_usd: { nested: 1 } },
        { ...base.results[0]! },
        ...base.results.slice(2),
      ],
    };
    expect(validateRunRecord(badObj).ok).toBe(false);

    const dupArmPair = {
      ...base,
      results: [
        { ...base.results[0]!, arm: 'baseline', arm_fingerprint: BASELINE_FP },
        { ...base.results[1]!, arm: 'baseline', arm_fingerprint: BASELINE_FP },
        ...base.results.slice(2),
      ],
    };
    const dupPairRes = validateRunRecord(dupArmPair);
    expect(dupPairRes.ok).toBe(false);
    if (!dupPairRes.ok) {
      expect(dupPairRes.errors.some((e) => e.includes('Incomplete paired'))).toBe(true);
    }

    expect(validateRunPath(path.join(makeTempDir('qa11x-missing-'), 'missing.json')).ok).toBe(
      false,
    );
  });

  it('CON-23: blocks nested symlink ancestors, prototype keys, deep JSON >128, and redacts extended secrets', async () => {
    const { parseJsonNoDuplicateKeys, resolveContainedPath } =
      await import('../src/validator/jsonAndPaths.js');
    const { sanitizeString, verifyLeaderboardPath } = await import('../src/registry.js');

    const baseDir = makeTempDir('qa11x-con23-base-');
    const outsideDir = makeTempDir('qa11x-con23-out-');
    const symDir = path.join(baseDir, 'escaped-link');
    fs.symlinkSync(outsideDir, symDir);
    expect(() => resolveContainedPath(baseDir, 'escaped-link/new-sub/file.json')).toThrow(
      /SEC-PATH-01/,
    );

    expect(() => parseJsonNoDuplicateKeys('{"__proto__":{"polluted":1}}')).toThrow(/Forbidden/);
    expect(() => parseJsonNoDuplicateKeys('{"constructor":{"x":1}}')).toThrow(/Forbidden/);
    const deepArr = `${'['.repeat(140)}1${']'.repeat(140)}`;
    expect(() => parseJsonNoDuplicateKeys(deepArr)).toThrow(/128/);

    const sanitized = sanitizeString(
      'Bearer abc+def/ghi=12345678 github_pat_1234567890abcdefghij postgres://admin:s3cr3t@db.local/app',
    );
    expect(sanitized).not.toContain('abc+def/ghi=12345678');
    expect(sanitized).not.toContain('github_pat_');
    expect(sanitized).not.toContain('s3cr3t');

    const hugeFile = path.join(baseDir, 'huge.json');
    fs.writeFileSync(hugeFile, ' '.repeat(16 * 1024 * 1024 + 10), 'utf8');
    const hugeRes = verifyLeaderboardPath(hugeFile, { baseDir });
    expect(hugeRes.ok).toBe(false);
    expect(hugeRes.errors[0]).toContain('maximum size');
  });
});
