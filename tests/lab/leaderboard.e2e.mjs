// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
//
// Embedded Playwright + @axe-core/playwright WCAG 2.1 AA lab verifier (REQ-003, REQ-004, REQ-005, REQ-006).
// Runs offline inside pinned Playwright container with shm_size: "1gb" (zero ipc: host) at 1280x720.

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
const LAB_DIR = __dirname;

const req = createRequire(path.join(REPO_ROOT, 'package.json'));
const { chromium } = req('@playwright/test');
const { default: AxeBuilder } = req('@axe-core/playwright');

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
  assert.equal(darkOverflow, false, `${label} dark theme overflows at 1280x720`);

  await page.click('#theme-toggle');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');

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
  assert.equal(lightOverflow, false, `${label} light theme overflows at 1280x720`);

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

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa11x-bench-lab-e2e-'));
const browser = await chromium.launch({ headless: true });

try {
  // 1. Virgin site from tests/lab/fixtures/virgin/index.json
  const virginResDir = path.join(tmpDir, 'virgin-results');
  const virginDistDir = path.join(tmpDir, 'virgin-dist');
  fs.mkdirSync(virginResDir, { recursive: true });
  fs.copyFileSync(
    path.join(LAB_DIR, 'fixtures', 'virgin', 'index.json'),
    path.join(virginResDir, 'index.json'),
  );
  const virginBuilt = buildSite(virginResDir, virginDistDir);
  const virginHtml = fs.readFileSync(virginBuilt.htmlPath, 'utf8');

  const virginCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const virginPage = await virginCtx.newPage();
  const virginErrors = attachErrorCollectors(virginPage);
  await virginPage.setContent(virginHtml, { waitUntil: 'load' });
  await virginPage.locator('#empty-title').waitFor({ state: 'visible' });
  await auditDarkAndLight(virginPage, 'Lab Virgin');
  assert.deepEqual(virginErrors, [], `Unexpected Virgin errors: ${virginErrors.join('; ')}`);
  await virginCtx.close();

  // 2. Nominal site from tests/lab/fixtures/nominal/*-v120.json + XSS mutant
  const nomResDir = path.join(tmpDir, 'nom-results');
  const nomDistDir = path.join(tmpDir, 'nom-dist');
  assert.equal(
    ingestRun(path.join(LAB_DIR, 'fixtures', 'nominal', 'core-v120.json'), nomResDir).ok,
    true,
  );
  assert.equal(
    ingestRun(path.join(LAB_DIR, 'fixtures', 'nominal', 'extended-v120.json'), nomResDir).ok,
    true,
  );
  assert.equal(ingestRun(path.join(LAB_DIR, 'mutants', 'xss-model-run.json'), nomResDir).ok, true);
  const nomBuilt = buildSite(nomResDir, nomDistDir);
  const nomHtml = fs.readFileSync(nomBuilt.htmlPath, 'utf8');

  const nomCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const nomPage = await nomCtx.newPage();
  const nomErrors = attachErrorCollectors(nomPage);
  await nomPage.setContent(nomHtml, { waitUntil: 'load' });

  const xssFired = await nomPage.evaluate(() => Boolean(window.__lab_xss));
  assert.equal(xssFired, false, 'XSS payload must stay escaped');

  const runnerOpts = await nomPage
    .locator('#filter-runner option')
    .evaluateAll((els) => els.map((el) => el.getAttribute('value')));
  assert.deepEqual(runnerOpts, ['all', 'claude', 'codex', 'custom']);
  await nomPage.locator('#version-comparison').waitFor({ state: 'visible' });

  // Audit collapsed & expanded per-task breakdown in Dark & Light themes
  await auditDarkAndLight(nomPage, 'Lab Nominal Collapsed');
  await nomPage.locator('details.breakdown-card summary').first().click();
  await nomPage.locator('details.breakdown-card[open] table').first().waitFor({ state: 'visible' });
  await auditDarkAndLight(nomPage, 'Lab Nominal Expanded');

  // Filter interactions
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 3);
  await nomPage.selectOption('#filter-version', '3.19.0');
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 1);
  await nomPage.click('#filter-reset');
  assert.equal(await nomPage.locator('tr.bench-row:not([hidden])').count(), 3);

  // Multi-viewport UI-11X-01 geometry sweep (375x667, 768x1024, 1440x900)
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
    assert.equal(metrics.overflow, false, `Lab overflow at ${vp.width}x${vp.height}`);
    assert.notEqual(metrics.footerPos, 'fixed', `Lab footer fixed at ${vp.width}x${vp.height}`);
    assert.equal(
      metrics.footerCollides,
      false,
      `Lab footer collides main at ${vp.width}x${vp.height}`,
    );
  }

  assert.deepEqual(nomErrors, [], `Unexpected Nominal errors: ${nomErrors.join('; ')}`);
  await nomCtx.close();

  process.stdout.write(
    '✅ [Embedded Lab E2E] PASS — Playwright + Axe WCAG 2.1 AA (Dark/Light, Virgin & Nominal/Degraded v1.2.0 across 375/768/1440px, UI-11X-01, 0 violations)\n',
  );
} finally {
  await browser.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
