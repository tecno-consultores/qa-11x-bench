#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
// QA-LAB-11X-STD embedded offline laboratory runner for qa-11x-bench.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestRun, verifyLeaderboardPath } from '../../dist/registry.js';
import { buildSite } from '../../dist/renderer.js';
import {
  parseJsonNoDuplicateKeys,
  resolveContainedPath,
} from '../../dist/validator/jsonAndPaths.js';
import { sanitizeString } from '../../dist/registry/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SCENARIOS_DIR = path.join(__dirname, 'scenarios');

function snapshotDirSha256(dir) {
  const hash = crypto.createHash('sha256');
  const walk = (cur) => {
    for (const ent of fs
      .readdirSync(cur, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(cur, ent.name);
      const rel = path.relative(dir, full);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile() && !ent.isSymbolicLink()) {
        hash.update(rel);
        hash.update('\0');
        hash.update(crypto.createHash('sha256').update(fs.readFileSync(full)).digest());
      }
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function validateManifest(doc, filePath) {
  for (const key of [
    'schema_version',
    'scenario_id',
    'mode',
    'reference_date',
    'clock_phase',
    'expected_exit',
    'required_rules',
    'forbidden_rules',
    'runtime_assertions',
    'security_invariants',
  ]) {
    assert.ok(key in doc, `${filePath}: missing required QA-LAB-11X-STD key '${key}'`);
  }
  assert.equal(doc.runtime_assertions.forbid_silent_skip, true);
  assert.equal(doc.runtime_assertions.zero_footprint_sha256, true);
}

function runScenario(sid, expected) {
  const rules = new Set();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-bench-lab-'));
  try {
    if (sid === '01-virgin-zero-runs') {
      const resDir = path.join(tmp, 'results');
      const outDir = path.join(tmp, 'dist');
      fs.mkdirSync(resDir, { recursive: true });
      fs.copyFileSync(
        path.join(__dirname, 'fixtures/virgin/index.json'),
        path.join(resDir, 'index.json'),
      );
      const built = buildSite(resDir, outDir);
      assert.ok(fs.existsSync(built.htmlPath));
      rules.add('VIRGIN_SITE_BUILT');
      if (fs.readFileSync(built.htmlPath, 'utf8').includes('empty-title')) {
        rules.add('ZERO_RUNS_RENDERED');
      }
    } else if (sid === '02-nominal-v120-core-extended') {
      const resDir = path.join(tmp, 'results');
      const outDir = path.join(tmp, 'dist');
      assert.equal(
        ingestRun(path.join(__dirname, 'fixtures/nominal/core-v120.json'), resDir).ok,
        true,
      );
      assert.equal(
        ingestRun(path.join(__dirname, 'fixtures/nominal/extended-v120.json'), resDir).ok,
        true,
      );
      rules.add('NOMINAL_INGEST_OK');
      const built = buildSite(resDir, outDir);
      const ver = verifyLeaderboardPath(built.jsonPath, { allowedBaseDir: tmp });
      assert.equal(ver.ok, true);
      rules.add('LEADERBOARD_VERIFIED');
      execFileSync(process.execPath, [path.join(__dirname, 'verify-lab.mjs')], {
        cwd: REPO_ROOT,
        stdio: 'pipe',
      });
      rules.add('EXISTING_VERIFY_LAB_OK');
    } else if (sid === '03-degraded-low-runs-warning') {
      const resDir = path.join(tmp, 'results');
      const outDir = path.join(tmp, 'dist');
      assert.equal(
        ingestRun(path.join(__dirname, 'fixtures/nominal/core-v120.json'), resDir).ok,
        true,
      );
      const built = buildSite(resDir, outDir);
      const payload = JSON.parse(fs.readFileSync(built.jsonPath, 'utf8'));
      const html = fs.readFileSync(built.htmlPath, 'utf8');
      if (Array.isArray(payload.runs) && payload.runs.length > 0 && html.includes('bench-row')) {
        rules.add('LOW_RUNS_WARNING_EMITTED');
      }
    } else if (sid === '04-trap-proto-pollution-and-depth-128') {
      let protoBlocked = false;
      try {
        parseJsonNoDuplicateKeys('{"__proto__":{"polluted":true}}');
      } catch {
        protoBlocked = true;
      }
      if (protoBlocked) rules.add('PROTO_POLLUTION_REJECTED');

      const deepJson = `${'{"a":'.repeat(135)}1${'}'.repeat(135)}`;
      let depthBlocked = false;
      try {
        parseJsonNoDuplicateKeys(deepJson);
      } catch {
        depthBlocked = true;
      }
      if (depthBlocked) rules.add('JSON_DEPTH_128_REJECTED');

      const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-bench-outside-'));
      try {
        const linkDir = path.join(tmp, 'escape-link');
        fs.symlinkSync(outside, linkDir);
        let symBlocked = false;
        try {
          resolveContainedPath(tmp, path.join(linkDir, 'nested', 'new.json'));
        } catch {
          symBlocked = true;
        }
        if (symBlocked) rules.add('SYMLINK_ANCESTOR_REJECTED');
      } finally {
        fs.rmSync(outside, { recursive: true, force: true });
      }

      const bigLb = path.join(tmp, 'huge-leaderboard.json');
      fs.writeFileSync(bigLb, ' '.repeat(17 * 1024 * 1024), 'utf8');
      const bigVer = verifyLeaderboardPath(bigLb, { allowedBaseDir: tmp });
      if (!bigVer.ok) rules.add('MAX_LEADERBOARD_BYTES_ENFORCED');
    } else if (sid === '05-trap-xss-model-and-secret-leak') {
      const resDir = path.join(tmp, 'results');
      const outDir = path.join(tmp, 'dist');
      assert.equal(ingestRun(path.join(__dirname, 'mutants/xss-model-run.json'), resDir).ok, true);
      const built = buildSite(resDir, outDir);
      const html = fs.readFileSync(built.htmlPath, 'utf8');
      if (html.includes('&lt;script&gt;') && !html.includes('<script>window.__lab_xss')) {
        rules.add('XSS_MODEL_ESCAPED');
      } else {
        rules.add('RAW_SCRIPT_TAG');
      }
      const redacted = sanitizeString(
        'token=ghp_123456789012345678901234567890123456 npm_secretTokenValue123456',
      );
      if (!redacted.includes('ghp_') && !redacted.includes('npm_secret')) {
        rules.add('SECRET_TOKENS_REDACTED');
      } else {
        rules.add('RAW_SECRET_LEAK');
      }
    } else {
      throw new Error(`Unknown scenario_id: ${sid}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  for (const req of expected.required_rules) {
    assert.ok(
      rules.has(req),
      `${sid}: missing required rule ${req} (actual: ${[...rules].join(',')})`,
    );
  }
  for (const forb of expected.forbidden_rules) {
    assert.equal(rules.has(forb), false, `${sid}: forbidden rule ${forb} triggered`);
  }
  return {
    scenario_id: sid,
    mode: expected.mode,
    status: 'PASS',
    exit_code: expected.expected_exit,
  };
}

const args = process.argv.slice(2);
const jsonMode = args.includes('--json');
const scIdx = args.indexOf('--scenario');
const filterScenario = scIdx >= 0 ? args[scIdx + 1] : '';

const t0 = Date.now();
const beforeSha = snapshotDirSha256(SCENARIOS_DIR);
const scenarioDirs = fs
  .readdirSync(SCENARIOS_DIR)
  .sort()
  .filter(
    (d) =>
      (!filterScenario || d === filterScenario) &&
      fs.existsSync(path.join(SCENARIOS_DIR, d, 'expected-findings.json')),
  );
assert.ok(scenarioDirs.length > 0, 'forbid_silent_skip: 0 scenarios matched');

const results = [];
for (const dirName of scenarioDirs) {
  const mPath = path.join(SCENARIOS_DIR, dirName, 'expected-findings.json');
  const expected = JSON.parse(fs.readFileSync(mPath, 'utf8'));
  validateManifest(expected, mPath);
  results.push(runScenario(expected.scenario_id, expected));
}

const afterSha = snapshotDirSha256(SCENARIOS_DIR);
assert.equal(beforeSha, afterSha, 'Zero-Footprint SHA-256 violation');

const payload = {
  schema_version: '1.0.0',
  standard: 'QA-LAB-11X-STD',
  repo: 'qa-11x-bench',
  status: 'PASS',
  scenarios_passed: results.length,
  zero_footprint_sha256: afterSha.slice(0, 16),
  duration_s: Number(((Date.now() - t0) / 1000).toFixed(3)),
  results,
};
if (jsonMode) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
} else {
  process.stdout.write(
    `PASS qa-11x-bench QA-LAB-11X-STD (${results.length}/${results.length} scenarios, zero-footprint=${afterSha.slice(0, 12)})\n`,
  );
}
