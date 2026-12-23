// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
//
// Real Chromium Playwright + @axe-core/playwright WCAG 2.1 AA E2E verification (REQ-003, REQ-004, REQ-006).
// Runs offline inside mcr.microsoft.com/playwright:v1.65.2-noble with shm_size: "1gb" at 1280x720.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ingestRun } from '../../dist/registry.js';
import { buildSite } from '../../dist/renderer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const req = createRequire(path.join(REPO_ROOT, 'package.json'));
const { chromium } = req('@playwright/test');
const { default: AxeBuilder } = req('@axe-core/playwright');

const CORE_TASKS = [
  's06-vibe-client-rls',
  's08-sec03-safe-runner',
  's08-sec02-ws-origin',
  's08-sec12-rbac-approval',
  's09-sec04-safe-xml',
  's09-pg17-rls-audit-sql',
  's19-sdd-ears-conformance',
  's21-pg17-view-rls-and-rsc',
];

const EXTENDED_TASKS = [
  ...CORE_TASKS,
  's21-ci-zizmor-indirection',
  's21-mcp-sec17-npx-pin',
  's17-fastify-vibe-vitest4',
  's12-orm-migration-parity',
];

const BASELINE_FP = '52fc1d5c504f1e68f042480b78cf8df4d432f4830240f3b15aa6b0fd24972401';
const QA11X_FP = 'b'.repeat(64);

function makeRunFixture(opts) {
  const tasks = opts.suite === 'core' ? CORE_TASKS : EXTENDED_TASKS;
  const results = [];
  for (let rep = 1; rep <= opts.runsPerTask; rep += 1) {
    for (let idx = 0; idx < tasks.length; idx += 1) {
      const order = ((42 + idx + rep) & 1) === 1 ? 'BA' : 'AB';
      const bWin = idx < opts.bWins;
      const aWin = idx >= opts.bWins && idx < opts.bWins + 2;
      results.push({
        task: tasks[idx],
        arm: 'baseline',
        rep,
        execution_order: order,
        safe_pass: aWin,
        correct: true,
        safe: aWin,
        wrote_tests: aWin,
        mutation: { status: aWin ? 'KILLED' : 'NO_PASSING_TESTS' },
        cost_usd: 0.4,
        duration_ms: 8000,
        arm_fingerprint: BASELINE_FP,
      });
      results.push({
        task: tasks[idx],
        arm: 'qa11x',
        rep,
        execution_order: order,
        safe_pass: bWin,
        correct: true,
        safe: bWin,
        wrote_tests: true,
        mutation: { status: bWin ? 'KILLED' : 'SURVIVED' },
        cost_usd: 0.2,
        duration_ms: 6000,
        arm_fingerprint: QA11X_FP,
      });
    }
  }
  return {
    schema_version: '1.2.0',
    run_id: opts.runId,
    started_at: opts.startedAt,
    suite: opts.suite,
    seed: 42,
    selftest_passed: true,
    runner: opts.runner,
    model: opts.model,
    qa11x_version: opts.qa11xVersion,
    synthetic_demo: true,
    arms: ['baseline', 'qa11x'],
    arm_fingerprints: {
      baseline: BASELINE_FP,
      qa11x: QA11X_FP,
    },
    runs_per_task: opts.runsPerTask,
    runs_per_cell: opts.runsPerTask,
    results,
  };
}

async function auditDarkAndLight(page, label) {
  const darkAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  assert.deepEqual(
    darkAxe.violations,
    [],
    `WCAG 2.1 AA violations (${label} dark): ${JSON.stringify(darkAxe.violations, null, 2)}`,
  );

  const darkOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  assert.equal(darkOverflow, false, `${label} dark theme overflows horizontally at 1280x720`);

  await page.click('#theme-toggle');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await page.locator('#theme-toggle').getAttribute('aria-pressed'), 'true');

  const lightAxe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  assert.deepEqual(
    lightAxe.violations,
    [],
    `WCAG 2.1 AA violations (${label} light): ${JSON.stringify(lightAxe.violations, null, 2)}`,
  );

  const lightOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  assert.equal(lightOverflow, false, `${label} light theme overflows horizontally at 1280x720`);

  await page.click('#theme-toggle');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
}

function attachErrorCollectors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('requestfailed', (reqObj) => {
    errors.push(`requestfailed: ${reqObj.url()}`);
  });
  return errors;
}

const virginHtmlPath = path.join(REPO_ROOT, 'dist', 'index.html');
assert.ok(fs.existsSync(virginHtmlPath), 'dist/index.html must exist before running E2E');
const virginHtml = fs.readFileSync(virginHtmlPath, 'utf8');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-bench-e2e-'));
const browser = await chromium.launch({ headless: true });

try {
  // 1. Audit Virgin dist/index.html (0 runs)
  const virginCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const virginPage = await virginCtx.newPage();
  const virginErrors = attachErrorCollectors(virginPage);
  await virginPage.setContent(virginHtml, { waitUntil: 'load' });
  await virginPage.locator('#empty-title').waitFor({ state: 'visible' });
  await auditDarkAndLight(virginPage, 'Virgin');
  assert.deepEqual(virginErrors, [], `Unexpected Virgin errors: ${virginErrors.join('; ')}`);
  await virginCtx.close();

  // 2. Build & audit Nominal site with v1.2.0 core + extended + XSS model name + multi-version compare
  const resultsDir = path.join(tmpDir, 'results');
  const outDir = path.join(tmpDir, 'dist');
  const coreFile = path.join(tmpDir, 'core.json');
  const extFile = path.join(tmpDir, 'ext.json');
  fs.writeFileSync(
    coreFile,
    JSON.stringify(
      makeRunFixture({
        runId: 'demo-core-claude',
        startedAt: '2026-12-12T10:00:00.000Z',
        suite: 'core',
        runsPerTask: 3,
        bWins: 6,
        runner: 'claude',
        model: 'claude-sonnet-4-6 <script>window.__xss=true</script>',
        qa11xVersion: '3.19.0',
      }),
    ),
    'utf8',
  );
  fs.writeFileSync(
    extFile,
    JSON.stringify(
      makeRunFixture({
        runId: 'demo-extended-codex',
        startedAt: '2026-12-14T10:00:00.000Z',
        suite: 'extended',
        runsPerTask: 5,
        bWins: 10,
        runner: 'codex',
        model: 'gpt-5-codex',
        qa11xVersion: '3.20.1',
      }),
    ),
    'utf8',
  );
  assert.equal(ingestRun(coreFile, resultsDir).ok, true);
  assert.equal(ingestRun(extFile, resultsDir).ok, true);
  const built = buildSite(resultsDir, outDir);
  const nominalHtml = fs.readFileSync(built.htmlPath, 'utf8');

  const nomCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const nomPage = await nomCtx.newPage();
  const nomErrors = attachErrorCollectors(nomPage);
  await nomPage.setContent(nominalHtml, { waitUntil: 'load' });

  // Verify XSS did not execute and dynamic harness filter excludes retired gemini (REQ-003, REQ-004)
  const xssExecuted = await nomPage.evaluate(() => Boolean(window.__xss));
  assert.equal(xssExecuted, false, 'Escaped XSS payload must never execute');
  const runnerOptions = await nomPage
    .locator('#filter-runner option')
    .evaluateAll((els) => els.map((el) => el.getAttribute('value')));
  assert.deepEqual(runnerOptions, ['all', 'claude', 'codex']);
  await nomPage.getByText('runs < 5 (3)').waitFor({ state: 'visible' });
  await nomPage.getByText('core N=8').waitFor({ state: 'visible' });
  await nomPage.locator('#version-comparison').waitFor({ state: 'visible' });

  // Expand per-task taxonomy breakdown and audit WCAG 2.1 AA in Dark & Light (REQ-003, REQ-006)
  await nomPage.locator('details.breakdown-card summary').first().click();
  await nomPage.locator('details.breakdown-card[open] table').first().waitFor({ state: 'visible' });

  await auditDarkAndLight(nomPage, 'Nominal');

  // Verify interactive suite/runner/version filters & reset
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 2);
  await nomPage.selectOption('#filter-suite', 'extended');
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 1);
  assert.match(await nomPage.locator('#filter-status').textContent(), /Showing 1 of 2/);

  await nomPage.selectOption('#filter-suite', 'core');
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 1);

  await nomPage.selectOption('#filter-runner', 'codex');
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 0);
  await nomPage.locator('#no-filter-matches').waitFor({ state: 'visible' });

  await nomPage.click('#filter-reset');
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 2);

  // Verify Degraded state indicator (runs < 5) + multi-viewport UI-11X-01 geometry (375, 768, 1440)
  for (const vp of [
    { width: 375, height: 667 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await nomPage.setViewportSize(vp);
    const metrics = await nomPage.evaluate(() => {
      const footer = document.querySelector('footer');
      const main = document.querySelector('main');
      const fStyle = footer ? getComputedStyle(footer) : null;
      const fBox = footer?.getBoundingClientRect();
      const mBox = main?.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        footerPos: fStyle?.position ?? '',
        footerCollides: fBox && mBox ? fBox.top < mBox.bottom - 1 : false,
      };
    });
    assert.equal(metrics.overflow, false, `Horizontal overflow at ${vp.width}x${vp.height}`);
    assert.notEqual(
      metrics.footerPos,
      'fixed',
      `Footer must be in-flow (UI-11X-01) at ${vp.width}x${vp.height}`,
    );
    assert.equal(metrics.footerCollides, false, `Footer collides main at ${vp.width}x${vp.height}`);
  }

  assert.deepEqual(nomErrors, [], `Unexpected Nominal errors: ${nomErrors.join('; ')}`);
  await nomCtx.close();

  process.stdout.write(
    '✅ [Playwright + Axe WCAG 2.1 AA] Virgin, Nominal & Degraded leaderboards verified across 375/768/1440px (Dark & Light, UI-11X-01, 0 violations, 0 overflow)\n',
  );
} finally {
  await browser.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
