// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
//
// Embedded offline laboratory harness for qa-11x-bench (REQ-001..REQ-008).
// Executes in <60s at $0 API spend inside pinned non-root Docker (--network none) with Zero-Footprint.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from '../../dist/cli.js';
import { verifyLeaderboardPath } from '../../dist/registry.js';
import { compareCodePoint } from '../../dist/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const LAB_DIR = __dirname;

function captureCli(argv) {
  const out = [];
  const err = [];
  const code = runCli(argv, {
    stdout: (msg) => out.push(msg),
    stderr: (msg) => err.push(msg),
  });
  return { code, stdout: out.join('\n'), stderr: err.join('\n') };
}

function hashDirectoryTree(rootDir) {
  const entries = [];
  const walk = (dir) => {
    const names = fs.readdirSync(dir).sort(compareCodePoint);
    for (const name of names) {
      const full = path.join(dir, name);
      const st = fs.lstatSync(full);
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      if (st.isDirectory()) {
        walk(full);
      } else {
        const digest = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        entries.push(`${rel}:${digest}`);
      }
    }
  };
  walk(rootDir);
  return crypto.createHash('sha256').update(entries.join('\n'), 'utf8').digest('hex');
}

function buildSyntheticSec06Payload() {
  const posixPath = ['', 'home', 'labuser', 'repo'].join('/');
  const fakeAws = ['AKIA', '0123456789ABCDEF'].join('');
  const fakeGcp = ['ya29.', 'a0ARrdaM0123456789abcdef012345'].join('');
  const fakeSsh = [
    '-----BEGIN ',
    'OPENSSH PRIVATE KEY-----',
    '\nLABFAKEKEYMATERIAL\n',
    '-----END ',
    'OPENSSH PRIVATE KEY-----',
  ].join('');
  const fakeNpm = ['npm_', '0123456789abcdefghijklmno'].join('');
  const fakeSlack = ['xoxb', '9876543210', 'abcdefghijk'].join('-');
  const fakeGitlab = ['glpat', '0123456789abcdefghijkl'].join('-');
  return [posixPath, fakeAws, fakeGcp, fakeSsh, fakeNpm, fakeSlack, fakeGitlab].join(' ');
}

const startedMs = Date.now();
const beforeLabHash = hashDirectoryTree(LAB_DIR);
const beforeResultsHash = hashDirectoryTree(path.join(REPO_ROOT, 'results'));
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-bench-lab-'));

try {
  // 1. Virgin fixture workflow (REQ-003, REQ-005, REQ-008)
  const virginResults = path.join(tmpRoot, 'virgin-results');
  const virginDist = path.join(tmpRoot, 'virgin-dist');
  fs.mkdirSync(virginResults, { recursive: true });
  fs.copyFileSync(
    path.join(LAB_DIR, 'fixtures', 'virgin', 'index.json'),
    path.join(virginResults, 'index.json'),
  );
  assert.equal(captureCli(['validate', '--results-dir', virginResults]).code, 0);
  assert.equal(
    captureCli(['build-site', '--results-dir', virginResults, '--out-dir', virginDist]).code,
    0,
  );
  const virginSummary = captureCli(['summary', '--results-dir', virginResults, '--markdown']);
  assert.equal(virginSummary.code, 0);
  assert.match(virginSummary.stdout, /Virgin state/);
  const virginVerify = captureCli([
    'verify-leaderboard',
    path.join(virginDist, 'leaderboard.json'),
    '--json',
  ]);
  assert.equal(virginVerify.code, 0);
  const virginParsed = JSON.parse(virginVerify.stdout);
  assert.equal(virginParsed.ok, true);
  assert.equal(virginParsed.total_runs, 0);
  const virginHtml = fs.readFileSync(path.join(virginDist, 'index.html'), 'utf8');
  assert.match(virginHtml, /Virgin Registry/);

  // 2. Nominal R4 v1.2.0 fixtures (REQ-001, REQ-002, REQ-003, REQ-005)
  const nomResults = path.join(tmpRoot, 'nominal-results');
  const nomDist = path.join(tmpRoot, 'nominal-dist');
  const coreFixture = path.join(LAB_DIR, 'fixtures', 'nominal', 'core-v120.json');
  const extFixture = path.join(LAB_DIR, 'fixtures', 'nominal', 'extended-v120.json');
  assert.equal(captureCli(['validate', '--run', coreFixture]).code, 0);
  assert.equal(captureCli(['validate', '--run', extFixture]).code, 0);
  assert.equal(
    captureCli(['ingest', '--run-dir', coreFixture, '--results-dir', nomResults]).code,
    0,
  );
  assert.equal(
    captureCli(['ingest', '--run-dir', extFixture, '--results-dir', nomResults]).code,
    0,
  );
  assert.equal(captureCli(['validate', '--results-dir', nomResults]).code, 0);
  assert.equal(
    captureCli(['build-site', '--results-dir', nomResults, '--out-dir', nomDist]).code,
    0,
  );

  const nomLeaderboardPath = path.join(nomDist, 'leaderboard.json');
  assert.equal(captureCli(['verify-leaderboard', nomLeaderboardPath]).code, 0);
  const nomPayload = JSON.parse(fs.readFileSync(nomLeaderboardPath, 'utf8'));
  assert.equal(nomPayload.schema_version, '1.0.0');
  assert.equal(nomPayload.total_runs, 2);
  assert.deepEqual(nomPayload.filters.runners, ['claude', 'codex']);
  assert.deepEqual(nomPayload.filters.qa11x_versions, ['3.19.0', '3.20.1']);

  const extEntry = nomPayload.runs.find((r) => r.run_id === 'lab-nominal-extended-v120');
  const coreEntry = nomPayload.runs.find((r) => r.run_id === 'lab-nominal-core-v120');
  assert.ok(extEntry, 'extended v1.2.0 run must be archived');
  assert.ok(coreEntry, 'core v1.2.0 run must be archived');
  assert.equal(extEntry.metrics.safe_pass_p_value.toFixed(4), '0.0386');
  // Unbiased pass_pow_curve strictly decreases for 4/5 task (k=5 -> 0.75 vs biased pass_pow_k ~0.7773)
  const qaCurveExt = extEntry.metrics.arms.qa11x.pass_pow_curve;
  assert.ok(qaCurveExt['1'] > qaCurveExt['3'] && qaCurveExt['3'] > qaCurveExt['5']);
  assert.ok(Math.abs(qaCurveExt['5'] - 0.75) < 1e-6);
  // Core run (n=3) emits numeric k=1,3 and null k=5 without extrapolation
  assert.equal(typeof coreEntry.metrics.arms.qa11x.pass_pow_curve['3'], 'number');
  assert.equal(coreEntry.metrics.arms.qa11x.pass_pow_curve['5'], null);
  // All 4 paired 95% bootstrap CIs present with resamples=1000
  for (const ciKey of [
    'safe_pass_delta',
    'cost_geomean_ratio',
    'mutation_killed_delta',
    'duration_geomean_ratio',
  ]) {
    assert.equal(extEntry.metrics.bootstrap_ci[ciKey]?.resamples, 1000);
  }
  // Additive per-task breakdown present on both runs
  assert.equal(extEntry.task_breakdown.length, 12);
  assert.equal(coreEntry.task_breakdown.length, 8);
  const coreWarnCodes = coreEntry.warnings.map((w) => w.code);
  assert.ok(coreWarnCodes.includes('CORE_SUITE_SMALL_N'));
  assert.ok(coreWarnCodes.includes('LOW_RUNS_PER_TASK'));

  const nomHtml = fs.readFileSync(path.join(nomDist, 'index.html'), 'utf8');
  assert.ok(nomHtml.includes('id="version-comparison"'));
  assert.ok(nomHtml.includes('id="task-breakdown"'));
  assert.ok(!nomHtml.includes('value="gemini"'));
  assert.ok(!nomHtml.includes('https://') && !nomHtml.includes('http://'));

  // 3. Degraded fixtures: fail-closed rejections + SEC-06 expanded token redaction (REQ-001, REQ-003)
  assert.equal(
    captureCli([
      'validate',
      '--run',
      path.join(LAB_DIR, 'fixtures', 'degraded', 'selftest-false.json'),
    ]).code,
    1,
  );
  assert.equal(
    captureCli([
      'validate',
      '--run',
      path.join(LAB_DIR, 'fixtures', 'degraded', 'unbalanced-order.json'),
    ]).code,
    1,
  );
  assert.equal(
    captureCli([
      'validate',
      '--run',
      path.join(LAB_DIR, 'fixtures', 'degraded', 'retired-gemini-runner.json'),
    ]).code,
    1,
  );

  // Inject synthetic SEC-06 tokens into ephemeral /tmp copy so committed fixtures hold 0 secrets
  const secFixturePath = path.join(LAB_DIR, 'fixtures', 'degraded', 'high-na-and-secrets.json');
  const secFixtureDoc = JSON.parse(fs.readFileSync(secFixturePath, 'utf8'));
  secFixtureDoc.results[0].workspace_rel = buildSyntheticSec06Payload();
  const secRunPath = path.join(tmpRoot, 'high-na-and-secrets-injected.json');
  fs.writeFileSync(secRunPath, `${JSON.stringify(secFixtureDoc, null, 2)}\n`, 'utf8');
  const secResults = path.join(tmpRoot, 'sec-results');
  const secIngest = captureCli([
    'ingest',
    '--run-dir',
    secRunPath,
    '--results-dir',
    secResults,
    '--json',
  ]);
  assert.equal(secIngest.code, 0);
  const secIngestData = JSON.parse(secIngest.stdout);
  assert.ok(
    secIngestData.entry.warnings.some((w) => w.code === 'MUTATOR_NOT_APPLICABLE_HIGH'),
    'High NOT_APPLICABLE rate must trigger MUTATOR_NOT_APPLICABLE_HIGH warning',
  );
  const snapContent = fs.readFileSync(secIngestData.snapshotFile, 'utf8');
  for (const leaked of ['labuser', 'AKIA', 'ya29.', 'PRIVATE KEY', 'npm_', 'xoxb-', 'glpat-']) {
    assert.ok(!snapContent.includes(leaked), `SEC-06 leak detected in snapshot: ${leaked}`);
  }
  assert.ok(snapContent.includes('<LOCAL_HOME>') && snapContent.includes('<REDACTED_TOKEN>'));

  // 4. Adversarial mutants fail closed (REQ-001, REQ-003, REQ-004, REQ-005)
  const failClosedMutants = [
    'tampered-declared-metrics.json',
    'truncated-fingerprint-16hex.json',
    'placebo-identical-fingerprints.json',
    'duplicate-key.badjson',
  ];
  for (const mutant of failClosedMutants) {
    const res = captureCli(['validate', '--run', path.join(LAB_DIR, 'mutants', mutant)]);
    assert.equal(res.code, 1, `Adversarial mutant must be rejected: ${mutant}`);
  }
  assert.equal(
    captureCli([
      'verify-leaderboard',
      path.join(LAB_DIR, 'mutants', 'tampered-leaderboard-sha.json'),
    ]).code,
    1,
    'Tampered leaderboard index_sha256 must be rejected',
  );
  assert.equal(
    verifyLeaderboardPath('../etc/passwd').ok,
    false,
    'SEC-PATH-01 traversal must fail closed',
  );

  // XSS mutant renders safely escaped with SHA-256 CSP and zero raw <script> injection
  const xssResults = path.join(tmpRoot, 'xss-results');
  const xssDist = path.join(tmpRoot, 'xss-dist');
  assert.equal(
    captureCli([
      'ingest',
      '--run-dir',
      path.join(LAB_DIR, 'mutants', 'xss-model-run.json'),
      '--results-dir',
      xssResults,
    ]).code,
    0,
  );
  assert.equal(
    captureCli(['build-site', '--results-dir', xssResults, '--out-dir', xssDist]).code,
    0,
  );
  const xssHtml = fs.readFileSync(path.join(xssDist, 'index.html'), 'utf8');
  assert.ok(!xssHtml.includes('<script>window.__lab_xss=true</script>'));
  assert.ok(xssHtml.includes('&lt;script&gt;window.__lab_xss=true&lt;/script&gt;'));
  assert.match(xssHtml, /script-src (?:'|&#39;)sha256-[A-Za-z0-9+/=]+(?:'|&#39;)/);

  // 5. Verify governance, Rule Zero container hardening, QA-AI-TOKEN-ECON-01, and Zero-Footprint
  const composeText = fs.readFileSync(path.join(REPO_ROOT, 'docker-compose.qa.yml'), 'utf8');
  assert.ok(composeText.includes('shm_size: "1gb"') && !composeText.includes('ipc: host'));
  assert.ok(!composeText.includes('/var/run/docker.sock'));

  assert.ok(fs.statSync(path.join(REPO_ROOT, 'llms.txt')).size <= 4096, 'llms.txt > 4096 B');
  assert.ok(fs.statSync(path.join(REPO_ROOT, 'AGENTS.md')).size <= 8192, 'AGENTS.md > 8192 B');
  const passJson = captureCli([
    'validate',
    '--results-dir',
    path.join(REPO_ROOT, 'results'),
    '--json',
  ]);
  assert.equal(passJson.code, 0);
  const passOut = passJson.stdout.trim();
  assert.ok(
    !passOut.includes('\n') && !passOut.includes('\u001b['),
    'PASS JSON not compact/ANSI-free',
  );
  assert.ok(Buffer.byteLength(passOut, 'utf8') <= 2048, 'PASS --json > 2048 B');

  const { formatCompactCliJson } = await import('../../dist/cli.js');
  const massiveRaw = formatCompactCliJson(
    { ok: false, errors: Array.from({ length: 35 }, (_, i) => `\u001b[31merr-${i}\u001b[0m`) },
    15,
    false,
  );
  assert.ok(
    !massiveRaw.includes('\n') && !massiveRaw.includes('\u001b['),
    'FAIL JSON not compact/ANSI-free',
  );
  assert.ok(Buffer.byteLength(massiveRaw, 'utf8') <= 8192, 'Massive FAIL --json > 8192 B');
  const massiveDoc = JSON.parse(massiveRaw);
  assert.equal(massiveDoc.truncated, true);
  assert.equal(massiveDoc.remaining, 20);
  assert.equal(massiveDoc.errors.length, 15);

  const elapsedSec = (Date.now() - startedMs) / 1000;
  assert.ok(elapsedSec < 60, `Embedded lab exceeded 60s budget: ${elapsedSec.toFixed(2)}s`);
  assert.equal(hashDirectoryTree(LAB_DIR), beforeLabHash, 'Zero-Footprint violated in tests/lab/');
  assert.equal(
    hashDirectoryTree(path.join(REPO_ROOT, 'results')),
    beforeResultsHash,
    'Zero-Footprint violated in results/',
  );

  process.stdout.write(
    `✅ [Embedded Offline Lab] PASS (${elapsedSec.toFixed(2)}s, $0 offline, Zero-Footprint verified, R4 v1.2.0 + trimodal + 6 adversarial mutants OK)\n`,
  );
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
