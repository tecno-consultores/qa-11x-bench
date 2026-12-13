// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCli } from '../src/cli.js';
import {
  computeIndexSha256,
  createEmptyResultsIndex,
  ingestRun,
  loadResultsIndex,
  sanitizeString,
  validateRegistry,
} from '../src/registry.js';
import {
  buildLeaderboardPayload,
  buildSite,
  escapeHtml,
  renderLeaderboardHtml,
} from '../src/renderer.js';
import { isValidIsoTimestamp, PACKAGE_VERSION } from '../src/types.js';
import { buildSyntheticRun } from './fixtures/syntheticFixtures.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function captureCli(argv: readonly string[]): { code: number; stdout: string; stderr: string } {
  const out: string[] = [];
  const err: string[] = [];
  const code = runCli(argv, {
    stdout: (m) => out.push(m),
    stderr: (m) => err.push(m),
  });
  return { code, stdout: out.join('\n'), stderr: err.join('\n') };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('registry.ts — SEC-06 sanitization, atomic ingestion & cryptographic audit', () => {
  it('redacts local home paths and token-like secrets (SEC-06)', () => {
    const fakeBearer = ['Bearer', 'mock_token_1234567890'].join(' ');
    const fakeSk = ['sk', 'live', 'placeholder0000000000'].join('-');
    const raw = `/home/alice/work /Users/bob/app C:\\Users\\carol\\proj ${fakeBearer} ${fakeSk}`;
    const clean = sanitizeString(raw);
    expect(clean).not.toContain('/home/alice');
    expect(clean).not.toContain('/Users/bob');
    expect(clean).not.toContain('C:\\Users\\carol');
    expect(clean).not.toContain('mock_token_');
    expect(clean).not.toContain('placeholder0000');
    expect(clean).toContain('<LOCAL_HOME>');
    expect(clean).toContain('<REDACTED_TOKEN>');
  });

  it('handles Virgin index, atomic ingest, upsert ordering, and tamper detection', () => {
    const root = makeTempDir('qa11x-reg-');
    const resultsDir = path.join(root, 'results');
    const virgin = loadResultsIndex(resultsDir);
    expect(virgin.runs).toEqual([]);
    expect(validateRegistry(resultsDir).ok).toBe(true);

    const run1 = buildSyntheticRun({
      runId: 'run-core-1',
      suite: 'core',
      runsPerTask: 3,
      startedAt: '2026-12-12T10:00:00.000Z',
    });
    const run1File = path.join(root, 'run1.json');
    fs.writeFileSync(run1File, JSON.stringify(run1), 'utf8');

    const run2 = buildSyntheticRun({
      runId: 'run-ext-2',
      suite: 'extended',
      runsPerTask: 5,
      startedAt: '2026-12-13T10:00:00.000Z',
      runner: 'codex',
      model: 'gpt-5-codex',
    });
    const run2File = path.join(root, 'run2.json');
    fs.writeFileSync(run2File, JSON.stringify(run2), 'utf8');

    const ing1 = ingestRun(run1File, resultsDir, { nowIso: '2026-12-13T12:00:00.000Z' });
    expect(ing1.ok).toBe(true);
    const ing2 = ingestRun(run2File, resultsDir, { nowIso: '2026-12-13T12:05:00.000Z' });
    expect(ing2.ok).toBe(true);

    const loaded = loadResultsIndex(resultsDir);
    expect(loaded.runs.map((r) => r.run_id)).toEqual(['run-ext-2', 'run-core-1']);
    expect(validateRegistry(resultsDir).ok).toBe(true);

    // Same timestamp tie-break sorting by run_id
    const runTie = buildSyntheticRun({
      runId: 'run-aaa-tie',
      suite: 'extended',
      runsPerTask: 5,
      startedAt: '2026-12-13T10:00:00.000Z',
    });
    const runTieFile = path.join(root, 'run-tie.json');
    fs.writeFileSync(runTieFile, JSON.stringify(runTie), 'utf8');
    expect(ingestRun(runTieFile, resultsDir).ok).toBe(true);
    expect(loadResultsIndex(resultsDir).runs[0]?.run_id).toBe('run-aaa-tie');

    // Reject unsafe run_id inside index even with valid index_sha256
    const badIdRuns = [{ ...loaded.runs[0]!, run_id: '../escape' }];
    const badIdDir = makeTempDir('qa11x-badid-');
    fs.writeFileSync(
      path.join(badIdDir, 'index.json'),
      JSON.stringify({
        schema_version: '1.0.0',
        generated_at: '2026-12-13T00:00:00.000Z',
        runs: badIdRuns,
        index_sha256: computeIndexSha256(badIdRuns),
      }),
      'utf8',
    );
    expect(validateRegistry(badIdDir).errors.some((e) => e.includes('Invalid run_id'))).toBe(true);
    expect(isValidIsoTimestamp(12345)).toBe(false);

    // Reject degraded ingest
    const badFile = path.join(root, 'bad.json');
    fs.writeFileSync(badFile, JSON.stringify({ ...run1, selftest_passed: false }), 'utf8');
    expect(ingestRun(badFile, resultsDir).ok).toBe(false);

    // Detect snapshot tampering (entry_sha256 mismatch)
    const snapPath = path.join(resultsDir, 'runs', 'run-core-1.json');
    const tamperedSnap = { ...run1, model: 'tampered-model' };
    fs.writeFileSync(snapPath, JSON.stringify(tamperedSnap), 'utf8');
    const auditTampered = validateRegistry(resultsDir);
    expect(auditTampered.ok).toBe(false);
    expect(auditTampered.errors.some((e) => e.includes('SHA-256 mismatch'))).toBe(true);

    // Detect corrupted snapshot schema & missing snapshot
    fs.writeFileSync(snapPath, JSON.stringify({ ...run1, selftest_passed: false }), 'utf8');
    expect(validateRegistry(resultsDir).ok).toBe(false);
    fs.unlinkSync(snapPath);
    expect(validateRegistry(resultsDir).errors.some((e) => e.includes('Missing archived'))).toBe(
      true,
    );

    // Detect tampered index_sha256 & invalid index structure
    const indexPath = path.join(resultsDir, 'index.json');
    fs.writeFileSync(
      indexPath,
      JSON.stringify({ ...loaded, index_sha256: '0'.repeat(64) }),
      'utf8',
    );
    expect(validateRegistry(resultsDir).ok).toBe(false);
    fs.writeFileSync(indexPath, JSON.stringify({ schema_version: '0.0.0' }), 'utf8');
    expect(() => loadResultsIndex(resultsDir)).toThrow(/schema_version/);
    fs.writeFileSync(indexPath, '[]', 'utf8');
    expect(() => loadResultsIndex(resultsDir)).toThrow(/JSON object/);
    fs.writeFileSync(
      indexPath,
      JSON.stringify({ schema_version: '1.0.0', runs: [], generated_at: '', index_sha256: 'bad' }),
      'utf8',
    );
    expect(() => loadResultsIndex(resultsDir)).toThrow(/index_sha256/);
  });
});

describe('renderer.ts — WCAG 2.1 AA static HTML, XSS escaping & Virgin/Nominal states', () => {
  it('escapes HTML entities and neutralizes <script> XSS payloads in model names', () => {
    expect(escapeHtml(`<script>alert("x&'y")</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;',
    );

    const root = makeTempDir('qa11x-xss-');
    const resultsDir = path.join(root, 'results');
    const outDir = path.join(root, 'dist');
    const xssRun = buildSyntheticRun({
      runId: 'xss-run',
      suite: 'core',
      runsPerTask: 2,
      bWinsCount: 1,
      aWinsCount: 5,
      model: '<script>window.__xss=1</script>',
    });
    const xssFile = path.join(root, 'xss.json');
    fs.writeFileSync(xssFile, JSON.stringify(xssRun), 'utf8');
    expect(ingestRun(xssFile, resultsDir).ok).toBe(true);

    const built = buildSite(resultsDir, outDir);
    const html = fs.readFileSync(built.htmlPath, 'utf8');
    expect(html).not.toContain('<script>window.__xss=1</script>');
    expect(html).toContain('&lt;script&gt;window.__xss=1&lt;/script&gt;');
    expect(html).toContain('Content-Security-Policy');
    expect(html).toContain('SYNTHETIC DEMO');
    expect(html).toContain('runs &lt; 5');
    expect(html).toContain('core N=8');
    expect(html).not.toContain('https://');
    expect(html).not.toContain('http://');
  });

  it('renders honest Virgin empty state and covers neutral/positive/null metric branches', () => {
    const payload = buildLeaderboardPayload(createEmptyResultsIndex());
    const html = renderLeaderboardHtml(payload);
    expect(html).toContain('Virgin Registry');
    expect(html).toContain('./scripts/bench.sh run-lab-ab');
    expect(html).not.toContain('id="filter-suite"');

    const root = makeTempDir('qa11x-render-branches-');
    const resultsDir = path.join(root, 'results');
    const outDir = path.join(root, 'dist');
    const tieNullRun = buildSyntheticRun({
      runId: 'neutral-null-run',
      suite: 'core',
      runsPerTask: 1,
      bWinsCount: 0,
      aWinsCount: 0,
      notApplicableFraction: 1,
      runner: 'codex',
      qa11xVersion: '3.19.0',
    });
    const strippedNull = {
      ...tieNullRun,
      synthetic_demo: false,
      results: tieNullRun.results.map(({ cost_usd: _c, duration_ms: _d, ...r }) => r),
    };
    const extCleanRun = buildSyntheticRun({
      runId: 'clean-extended-run',
      suite: 'extended',
      runsPerTask: 5,
      bWinsCount: 10,
      aWinsCount: 2,
      runner: 'claude',
      qa11xVersion: '3.20.0',
    });
    const f1 = path.join(root, 'r1.json');
    const f2 = path.join(root, 'r2.json');
    fs.writeFileSync(f1, JSON.stringify(strippedNull), 'utf8');
    fs.writeFileSync(f2, JSON.stringify(extCleanRun), 'utf8');
    expect(ingestRun(f1, resultsDir).ok).toBe(true);
    expect(ingestRun(f2, resultsDir).ok).toBe(true);

    const built = buildSite(resultsDir, outDir);
    const nomHtml = fs.readFileSync(built.htmlPath, 'utf8');
    expect(nomHtml).toContain('Full N=12 · ≥5 runs');
    expect(nomHtml).toContain('tone-neutral');
    expect(nomHtml).toContain('tone-positive');
    expect(nomHtml).toContain('N/A');
    expect(nomHtml).toContain('CI n/a');
    expect(nomHtml).toContain('NOT_APPLICABLE 100% &gt; 20%');

    // Render entry with missing arm summaries & null safe_pass CI defensively
    const loadedIdx = loadResultsIndex(resultsDir);
    const firstRun = loadedIdx.runs[0]!;
    const strippedPayload = buildLeaderboardPayload({
      ...loadedIdx,
      runs: [
        {
          ...firstRun,
          metrics: {
            ...firstRun.metrics,
            arms: {},
            bootstrap_ci: { safe_pass_delta: null, cost_geomean_ratio: null },
          },
        },
      ],
    });
    const defensiveHtml = renderLeaderboardHtml(strippedPayload);
    expect(defensiveHtml).toContain('CI n/a');
    expect(defensiveHtml).toContain('N/A');

    // Cover summary markdown with null cost and warnings + default stdout/stderr IO
    const sumMd = captureCli(['summary', '--results-dir', resultsDir, '--markdown']);
    expect(sumMd.stdout).toContain('N/A');
    expect(sumMd.stdout).toContain('LOW_RUNS_PER_TASK');

    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      expect(runCli(['--version'])).toBe(0);
      expect(runCli(['unknown-command'])).toBe(2);
      expect(stdoutSpy).toHaveBeenCalled();
      expect(stderrSpy).toHaveBeenCalled();
    } finally {
      stdoutSpy.mockRestore();
      stderrSpy.mockRestore();
    }
  });
});

describe('cli.ts — subcommands, flags & error codes', () => {
  it('handles --help, --version, validate, ingest, build-site, and summary', () => {
    expect(captureCli([]).code).toBe(0);
    expect(captureCli(['--help']).stdout).toContain('Usage:');
    expect(captureCli(['-h']).code).toBe(0);
    expect(captureCli(['help']).code).toBe(0);
    expect(captureCli(['--version']).stdout).toBe(PACKAGE_VERSION);
    expect(captureCli(['-v']).stdout).toBe(PACKAGE_VERSION);

    const root = makeTempDir('qa11x-cli-');
    const resultsDir = path.join(root, 'results');
    const outDir = path.join(root, 'dist');

    // Virgin registry validate & summary
    expect(captureCli(['validate', '--results-dir', resultsDir]).code).toBe(0);
    expect(captureCli(['validate', '--results-dir', resultsDir, '--json']).code).toBe(0);
    expect(captureCli(['summary', '--results-dir', resultsDir, '--markdown']).stdout).toContain(
      'Virgin state',
    );
    expect(captureCli(['summary', '--results-dir', resultsDir, '--json']).code).toBe(0);

    // Ingest & validate single run
    const run = buildSyntheticRun({ runId: 'cli-ext-1', suite: 'extended', runsPerTask: 5 });
    const runFile = path.join(root, 'run.json');
    fs.writeFileSync(runFile, JSON.stringify(run), 'utf8');

    expect(captureCli(['validate', '--run', runFile]).code).toBe(0);
    expect(captureCli(['validate', '--run', runFile, '--json']).code).toBe(0);
    expect(captureCli(['ingest', '--run-dir', runFile, '--results-dir', resultsDir]).code).toBe(0);
    expect(
      captureCli(['ingest', '--run-dir', runFile, '--results-dir', resultsDir, '--json']).code,
    ).toBe(0);

    // Build site & summary with runs
    expect(captureCli(['build-site', '--results-dir', resultsDir, '--out-dir', outDir]).code).toBe(
      0,
    );
    expect(
      captureCli(['build-site', '--results-dir', resultsDir, '--out-dir', outDir, '--json']).code,
    ).toBe(0);
    expect(captureCli(['summary', '--results-dir', resultsDir, '--markdown']).stdout).toContain(
      'cli-ext-1',
    );

    // Failures & invalid flags
    const badFile = path.join(root, 'bad.json');
    fs.writeFileSync(badFile, JSON.stringify({ ...run, selftest_passed: false }), 'utf8');
    expect(captureCli(['validate', '--run', badFile]).code).toBe(1);
    expect(captureCli(['validate', '--run', badFile, '--json']).code).toBe(1);
    expect(captureCli(['ingest', '--run-dir', badFile, '--results-dir', resultsDir]).code).toBe(1);
    expect(
      captureCli(['ingest', '--run-dir', badFile, '--results-dir', resultsDir, '--json']).code,
    ).toBe(1);
    expect(captureCli(['ingest', '--results-dir', resultsDir]).code).toBe(2);
    expect(captureCli(['summary', '--json', '--markdown']).code).toBe(2);
    expect(captureCli(['validate', '--unknown']).code).toBe(2);
    expect(captureCli(['validate', '--run']).code).toBe(2);
    expect(captureCli(['bogus-cmd']).code).toBe(2);

    // Corrupted registry validate failure
    fs.writeFileSync(path.join(resultsDir, 'index.json'), '{"bad":true}', 'utf8');
    expect(captureCli(['validate', '--results-dir', resultsDir]).code).toBe(1);
    expect(captureCli(['validate', '--results-dir', resultsDir, '--json']).code).toBe(1);
  });
});
