// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCli } from '../src/cli.js';
import {
  canonicalJson,
  computeIndexSha256,
  createEmptyResultsIndex,
  ingestRun,
  loadResultsIndex,
  sanitizeString,
  validateRegistry,
  verifyLeaderboardPath,
  verifyLeaderboardPayload,
} from '../src/registry.js';
import {
  buildLeaderboardPayload,
  buildSite,
  escapeHtml,
  renderLeaderboardHtml,
} from '../src/renderer.js';
import { compareCodePoint, isValidIsoTimestamp, PACKAGE_VERSION } from '../src/types.js';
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

describe('registry.ts — expanded SEC-06 redaction, ingest & verification (REQ-003)', () => {
  it('REQ-003: redacts local paths and AWS/GCP/SSH/npm/Slack/GitLab secrets (SEC-06)', () => {
    const posixHome = ['', 'home', 'alice', 'work'].join('/');
    const macHome = ['', 'Users', 'bob', 'app'].join('/');
    const winHome = ['C:', 'Users', 'carol', 'proj'].join('\\');
    const fakeBearer = ['Bearer', 'mock_token_1234567890'].join(' ');
    const fakeSk = ['sk', 'live', 'placeholder0000000000'].join('-');
    const fakeAws = ['AKIA', '0123456789ABCDEF'].join('');
    const fakeGcp = ['ya29.', 'a0ARrdaM0123456789abcdef012345'].join('');
    const fakePem = [
      '-----BEGIN ',
      'OPENSSH PRIVATE KEY-----',
      '\nFAKEKEYDATA1234567890\n',
      '-----END ',
      'OPENSSH PRIVATE KEY-----',
    ].join('');
    const fakePemHeader = ['-----BEGIN ', 'RSA PRIVATE KEY-----'].join('');
    const fakeNpm = ['npm_', '0123456789abcdefghijklmno'].join('');
    const fakeSlack = ['xoxb', '1234567890', 'abcdefghijk'].join('-');
    const fakeGitlab = ['glpat', '0123456789abcdefghijkl'].join('-');

    const raw = [
      posixHome,
      macHome,
      winHome,
      fakeBearer,
      fakeSk,
      fakeAws,
      fakeGcp,
      fakePem,
      fakePemHeader,
      fakeNpm,
      fakeSlack,
      fakeGitlab,
    ].join(' ');
    const clean = sanitizeString(raw);
    expect(clean).not.toContain('alice');
    expect(clean).not.toContain('bob');
    expect(clean).not.toContain('carol');
    expect(clean).not.toContain('mock_token_');
    expect(clean).not.toContain('placeholder0000');
    expect(clean).not.toContain(fakeAws);
    expect(clean).not.toContain('ya29.');
    expect(clean).not.toContain('PRIVATE KEY');
    expect(clean).not.toContain('FAKEKEYDATA');
    expect(clean).not.toContain('npm_');
    expect(clean).not.toContain('xoxb-');
    expect(clean).not.toContain('glpat-');
    expect(clean).toContain('<LOCAL_HOME>');
    expect(clean).toContain('<REDACTED_TOKEN>');
  });

  it('REQ-003: handles Virgin index, ingest with task_breakdown, and tamper detection', () => {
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
    if (ing1.ok) {
      expect(ing1.entry.task_breakdown).toHaveLength(8);
    }
    const ing2 = ingestRun(run2File, resultsDir, { nowIso: '2026-12-13T12:05:00.000Z' });
    expect(ing2.ok).toBe(true);
    if (ing2.ok) {
      expect(ing2.entry.task_breakdown).toHaveLength(12);
    }

    const loaded = loadResultsIndex(resultsDir);
    expect(loaded.runs.map((r) => r.run_id)).toEqual(['run-ext-2', 'run-core-1']);
    expect(validateRegistry(resultsDir).ok).toBe(true);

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

    const badFile = path.join(root, 'bad.json');
    fs.writeFileSync(badFile, JSON.stringify({ ...run1, selftest_passed: false }), 'utf8');
    expect(ingestRun(badFile, resultsDir).ok).toBe(false);

    const snapPath = path.join(resultsDir, 'runs', 'run-core-1.json');
    const tamperedSnap = { ...run1, model: 'tampered-model' };
    fs.writeFileSync(snapPath, JSON.stringify(tamperedSnap), 'utf8');
    const auditTampered = validateRegistry(resultsDir);
    expect(auditTampered.ok).toBe(false);
    expect(auditTampered.errors.some((e) => e.includes('SHA-256 mismatch'))).toBe(true);

    fs.writeFileSync(snapPath, JSON.stringify({ ...run1, selftest_passed: false }), 'utf8');
    expect(validateRegistry(resultsDir).ok).toBe(false);
    fs.unlinkSync(snapPath);
    expect(validateRegistry(resultsDir).errors.some((e) => e.includes('Missing archived'))).toBe(
      true,
    );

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

  it('REQ-003: verifies leaderboard.json offline and fails closed on tampering/drift', () => {
    const root = makeTempDir('qa11x-vlb-');
    const resultsDir = path.join(root, 'results');
    const outDir = path.join(root, 'dist');

    // Virgin leaderboard passes
    const virginBuilt = buildSite(resultsDir, outDir);
    const virginCheck = verifyLeaderboardPath(virginBuilt.jsonPath, { baseDir: root });
    expect(virginCheck.ok).toBe(true);
    expect(virginCheck.total_runs).toBe(0);

    // Nominal leaderboard passes
    const runFile = path.join(root, 'ext.json');
    fs.writeFileSync(
      runFile,
      JSON.stringify(buildSyntheticRun({ runId: 'vlb-1', suite: 'extended', runsPerTask: 5 })),
      'utf8',
    );
    expect(ingestRun(runFile, resultsDir).ok).toBe(true);
    const built = buildSite(resultsDir, outDir);
    expect(verifyLeaderboardPath(built.jsonPath, { baseDir: root }).ok).toBe(true);

    // Tampered index_sha256 fails closed
    const payload = JSON.parse(fs.readFileSync(built.jsonPath, 'utf8')) as Record<string, unknown>;
    expect(verifyLeaderboardPayload({ ...payload, index_sha256: '0'.repeat(64) }).ok).toBe(false);

    // Structural failures
    expect(verifyLeaderboardPayload(null).ok).toBe(false);
    expect(
      verifyLeaderboardPayload({
        schema_version: '2.0.0',
        generated_at: 'bad',
        index_sha256: 'short',
        runs: 'not-array',
      }).ok,
    ).toBe(false);
    expect(verifyLeaderboardPayload({ ...payload, total_runs: 99 }).ok).toBe(false);
    expect(verifyLeaderboardPayload({ ...payload, filters: 'bad' }).ok).toBe(false);
    expect(
      verifyLeaderboardPayload({
        ...payload,
        filters: { suites: ['core'], runners: ['unknown-runner'], qa11x_versions: ['0.0.0'] },
      }).ok,
    ).toBe(false);
    expect(
      verifyLeaderboardPayload({
        ...payload,
        total_runs: 2,
        runs: [
          'not-object',
          {
            run_id: '../bad',
            started_at: 'bad',
            suite: 'bad',
            runner: 'unknown-runner',
            qa11x_version: '',
            entry_sha256: 'short',
          },
        ],
      }).ok,
    ).toBe(false);

    // Duplicate JSON keys and path traversal fail closed
    const dupFile = path.join(root, 'dup.json');
    fs.writeFileSync(dupFile, '{"schema_version":"1.0.0","schema_version":"1.0.0"}', 'utf8');
    expect(verifyLeaderboardPath(dupFile).ok).toBe(false);
    expect(verifyLeaderboardPath('../etc/passwd').ok).toBe(false);
  });

  it('M-04: sorts canonical JSON keys, run ties, and filters by Unicode code point', () => {
    expect(compareCodePoint('A', 'a')).toBe(-1);
    expect(compareCodePoint('a', 'A')).toBe(1);
    expect(compareCodePoint('same', 'same')).toBe(0);
    const sorted = ['a', 'Z', '_', 'A', 'z', 'é'].sort(compareCodePoint);
    expect(sorted).toEqual(['A', 'Z', '_', 'a', 'z', 'é']);
    const canonical = canonicalJson({ z: 1, B: 2, a: 3, _: 4, é: 5 });
    expect(canonical).toBe('{"B":2,"_":4,"a":3,"z":1,"é":5}');
    expect(canonicalJson({ b: [{ z: 1, Z: 2 }], A: 0 })).toBe('{"A":0,"b":[{"Z":2,"z":1}]}');

    const root = makeTempDir('qa11x-codepoint-');
    const resultsDir = path.join(root, 'results');
    const runLower = buildSyntheticRun({
      runId: 'run-a-lower',
      suite: 'core',
      runsPerTask: 3,
      startedAt: '2026-12-15T10:00:00.000Z',
      qa11xVersion: '3.20.0-a',
    });
    const runUpper = buildSyntheticRun({
      runId: 'run-Z-upper',
      suite: 'core',
      runsPerTask: 3,
      startedAt: '2026-12-15T10:00:00.000Z',
      qa11xVersion: '3.20.0-Z',
    });
    const fLower = path.join(root, 'lower.json');
    const fUpper = path.join(root, 'upper.json');
    fs.writeFileSync(fLower, JSON.stringify(runLower), 'utf8');
    fs.writeFileSync(fUpper, JSON.stringify(runUpper), 'utf8');
    expect(ingestRun(fLower, resultsDir).ok).toBe(true);
    expect(ingestRun(fUpper, resultsDir).ok).toBe(true);

    const idx = loadResultsIndex(resultsDir);
    expect(idx.runs.map((r) => r.run_id)).toEqual(['run-Z-upper', 'run-a-lower']);

    const payload = buildLeaderboardPayload(idx);
    expect(payload.filters.qa11x_versions).toEqual(['3.20.0-Z', '3.20.0-a']);
    expect(verifyLeaderboardPayload(payload).ok).toBe(true);

    const wrongOrderPayload = {
      ...payload,
      filters: { ...payload.filters, qa11x_versions: ['3.20.0-a', '3.20.0-Z'] },
    };
    expect(verifyLeaderboardPayload(wrongOrderPayload).ok).toBe(false);
  });
});

describe('renderer.ts — dynamic filters, version compare, taxonomy & CSP (REQ-003, REQ-004)', () => {
  it('REQ-004: escapes HTML entities and neutralizes <script> XSS payloads in model names', () => {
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
    expect(html).not.toContain('<form');
    expect(html).not.toContain('v-html');
    expect(html).not.toContain('https://');
    expect(html).not.toContain('http://');
  });

  it('REQ-003: renders dynamic runners, version compare, taxonomy, and Virgin states', () => {
    const payload = buildLeaderboardPayload(createEmptyResultsIndex());
    const html = renderLeaderboardHtml(payload);
    expect(html).toContain('Virgin Registry');
    expect(html).toContain('./scripts/bench.sh run-lab-ab');
    expect(html).toContain('./scripts/bench.sh verify-leaderboard dist/leaderboard.json');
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
      results: tieNullRun.results.map(
        ({ cost_usd: _c, duration_ms: _d, correct: _co, safe: _sa, wrote_tests: _wt, ...r }) => r,
      ),
    };
    const extCleanRun = buildSyntheticRun({
      runId: 'clean-extended-run',
      suite: 'extended',
      runsPerTask: 5,
      bWinsCount: 10,
      aWinsCount: 2,
      runner: 'claude',
      qa11xVersion: '3.20.1',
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
    // Dynamic harness filter options exclude unarchived runners and retired gemini
    expect(nomHtml).toContain('<option value="claude">claude</option>');
    expect(nomHtml).toContain('<option value="codex">codex</option>');
    expect(nomHtml).not.toContain('value="gemini"');
    expect(nomHtml).not.toContain('value="custom"');
    // Multi-version comparison & task taxonomy sections present
    expect(nomHtml).toContain('id="version-comparison"');
    expect(nomHtml).toContain('qa-11x 3.19.0');
    expect(nomHtml).toContain('qa-11x 3.20.1');
    expect(nomHtml).toContain('id="task-breakdown"');
    expect(nomHtml).toContain('n/a / n/a / n/a');

    // Render entry with missing arm summaries, empty breakdown & null CIs defensively
    const loadedIdx = loadResultsIndex(resultsDir);
    const firstRun = loadedIdx.runs[0]!;
    const strippedPayload = buildLeaderboardPayload({
      ...loadedIdx,
      runs: [
        {
          ...firstRun,
          task_breakdown: [],
          metrics: {
            ...firstRun.metrics,
            arms: {},
            bootstrap_ci: {
              safe_pass_delta: null,
              cost_geomean_ratio: null,
              mutation_killed_delta: null,
              duration_geomean_ratio: null,
            },
          },
        },
      ],
    });
    const defensiveHtml = renderLeaderboardHtml(strippedPayload);
    expect(defensiveHtml).toContain('CI n/a');
    expect(defensiveHtml).toContain('curve n/a');
    expect(defensiveHtml).not.toContain('id="version-comparison"');
    expect(defensiveHtml).not.toContain('id="task-breakdown"');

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

describe('cli.ts — subcommands incl. verify-leaderboard & exit codes (REQ-003, REQ-006)', () => {
  it('REQ-003 REQ-006: handles validate, ingest, build-site, verify-leaderboard, summary', () => {
    expect(captureCli([]).code).toBe(0);
    expect(captureCli(['--help']).stdout).toContain('verify-leaderboard');
    expect(captureCli(['-h']).code).toBe(0);
    expect(captureCli(['help']).code).toBe(0);
    expect(captureCli(['--version']).stdout).toBe(PACKAGE_VERSION);
    expect(captureCli(['-v']).stdout).toBe(PACKAGE_VERSION);

    const root = makeTempDir('qa11x-cli-');
    const resultsDir = path.join(root, 'results');
    const outDir = path.join(root, 'dist');

    expect(captureCli(['validate', '--results-dir', resultsDir]).code).toBe(0);
    expect(captureCli(['validate', '--results-dir', resultsDir, '--json']).code).toBe(0);
    expect(captureCli(['summary', '--results-dir', resultsDir, '--markdown']).stdout).toContain(
      'Virgin state',
    );
    expect(captureCli(['summary', '--results-dir', resultsDir, '--json']).code).toBe(0);

    const run = buildSyntheticRun({ runId: 'cli-ext-1', suite: 'extended', runsPerTask: 5 });
    const runFile = path.join(root, 'run.json');
    fs.writeFileSync(runFile, JSON.stringify(run), 'utf8');

    expect(captureCli(['validate', '--run', runFile]).code).toBe(0);
    expect(captureCli(['validate', '--run', runFile, '--json']).code).toBe(0);
    expect(captureCli(['ingest', '--run-dir', runFile, '--results-dir', resultsDir]).code).toBe(0);
    expect(
      captureCli(['ingest', '--run-dir', runFile, '--results-dir', resultsDir, '--json']).code,
    ).toBe(0);

    expect(captureCli(['build-site', '--results-dir', resultsDir, '--out-dir', outDir]).code).toBe(
      0,
    );
    expect(
      captureCli(['build-site', '--results-dir', resultsDir, '--out-dir', outDir, '--json']).code,
    ).toBe(0);

    const lbPath = path.join(outDir, 'leaderboard.json');
    const vlOk = captureCli(['verify-leaderboard', lbPath]);
    expect(vlOk.code).toBe(0);
    expect(vlOk.stdout).toContain('PASS: leaderboard verified');
    expect(captureCli(['verify-leaderboard', '--file', lbPath, '--json']).code).toBe(0);

    // Tampered leaderboard fails verify-leaderboard with exit 1
    const badLb = path.join(root, 'bad-lb.json');
    fs.writeFileSync(badLb, '{"schema_version":"1.0.0","index_sha256":"bad","runs":[]}', 'utf8');
    expect(captureCli(['verify-leaderboard', badLb]).code).toBe(1);
    expect(captureCli(['verify-leaderboard', badLb, '--json']).code).toBe(1);
    expect(captureCli(['verify-leaderboard']).code).toBe(2);
    expect(captureCli(['verify-leaderboard', lbPath, 'extra-arg']).code).toBe(2);

    expect(captureCli(['summary', '--results-dir', resultsDir, '--markdown']).stdout).toContain(
      'cli-ext-1',
    );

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

    fs.writeFileSync(path.join(resultsDir, 'index.json'), '{"bad":true}', 'utf8');
    expect(captureCli(['validate', '--results-dir', resultsDir]).code).toBe(1);
    expect(captureCli(['validate', '--results-dir', resultsDir, '--json']).code).toBe(1);
  });
});

describe('governance & container isolation invariants (REQ-004, REQ-007, REQ-008)', () => {
  it('REQ-004 REQ-007 REQ-008: enforces shm_size, enterprise config, CALM, Virgin, CI', () => {
    const compose = fs.readFileSync(path.resolve('docker-compose.qa.yml'), 'utf8');
    expect(compose).toContain('shm_size: "1gb"');
    expect(compose).not.toContain('ipc: host');
    expect(compose).not.toContain('/var/run/docker.sock');

    const qaCfg = JSON.parse(fs.readFileSync(path.resolve('.qa-11x.json'), 'utf8')) as {
      schemaVersion: number;
      tier: string;
      ruleZeroEphemeralDocker: boolean;
      roadmapPolicy: string;
      governanceDocs: Record<string, string>;
    };
    expect(qaCfg.schemaVersion).toBe(3);
    expect(qaCfg.tier).toBe('enterprise');
    expect(qaCfg.ruleZeroEphemeralDocker).toBe(true);
    expect(qaCfg.roadmapPolicy).toBe('living');
    expect(qaCfg.governanceDocs['ROADMAP.md']).toBe('enabled');

    const calm = JSON.parse(
      fs.readFileSync(path.resolve('architecture/qa-11x-bench.calm.json'), 'utf8'),
    ) as { nodes: unknown[]; relationships: unknown[]; controls: Record<string, unknown> };
    expect(calm.nodes.length).toBeGreaterThanOrEqual(3);
    expect(calm.relationships.length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(calm.controls).length).toBeGreaterThanOrEqual(3);

    for (const docName of ['README.md', 'README.es.md']) {
      const text = fs.readFileSync(path.resolve(docName), 'utf8');
      expect(text).not.toContain('github.com/sinfallas/qa-11x-');
      expect(text).toContain('tecno-consultores/qa-11x-ecosystem');
      expect(text).toContain('tecno-consultores/qa-11x-compliance-bundle');
    }

    const ciText = fs.readFileSync(path.resolve('.github/workflows/ci.yml'), 'utf8');
    expect(ciText).toContain('contents: read');
    expect(ciText).toContain('persist-credentials: false');
    expect(ciText).not.toContain('git push');

    const virginIdx = loadResultsIndex(path.resolve('results'));
    expect(virginIdx.runs).toEqual([]);
  });

  it('Mandate #5 (QA-AI-TOKEN-ECON-01): emits compact ANSI-free bounded --json and honors --limit/--full', async () => {
    const { formatCompactCliJson, runCli } = await import('../src/cli.js');
    const rawOk = formatCompactCliJson({ ok: true, msg: '\u001b[32mPASS\u001b[0m' });
    expect(rawOk).not.toContain('\n');
    expect(rawOk).not.toContain('\u001b[');
    expect(rawOk).toBe('{"ok":true,"msg":"PASS"}');

    const many = { ok: false, errors: Array.from({ length: 30 }, (_, i) => `e-${i}`) };
    const capped = JSON.parse(formatCompactCliJson(many, 10, false)) as {
      errors: string[];
      truncated?: boolean;
      remaining?: number;
    };
    expect(capped.truncated).toBe(true);
    expect(capped.remaining).toBe(20);
    expect(capped.errors).toHaveLength(10);

    const uncapped = JSON.parse(formatCompactCliJson(many, 10, true)) as {
      errors: string[];
      truncated?: boolean;
    };
    expect(uncapped.truncated).toBeUndefined();
    expect(uncapped.errors).toHaveLength(30);

    const out: string[] = [];
    const err: string[] = [];
    const rc = runCli(
      ['validate', '--results-dir', path.resolve('results'), '--json', '--limit', '5', '--full'],
      {
        stdout: (m) => out.push(m),
        stderr: (m) => err.push(m),
      },
    );
    expect(rc).toBe(0);
    expect(out.join('')).not.toContain('\n');
    expect(Buffer.byteLength(out.join(''), 'utf8')).toBeLessThanOrEqual(2048);

    const badRc = runCli(['validate', '--limit', '-1'], {
      stdout: (m) => out.push(m),
      stderr: (m) => err.push(m),
    });
    expect(badRc).toBe(2);
  });
});
