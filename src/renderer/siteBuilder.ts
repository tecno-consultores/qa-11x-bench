// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadResultsIndex } from '../registry.js';
import {
  PACKAGE_VERSION,
  compareCodePoint,
  type LeaderboardPayload,
  type ResultsIndex,
} from '../types.js';
import { buildClientScript, escapeHtml } from './formatters.js';
import { renderNominalTable, renderVirginState } from './sections.js';
import { buildStylesheet } from './stylesheet.js';

/** Build the structured JSON contract consumed by qa-11x-website. */
export function buildLeaderboardPayload(index: ResultsIndex): LeaderboardPayload {
  const suites = [...new Set(index.runs.map((r) => r.suite))].sort(compareCodePoint);
  const runners = [...new Set(index.runs.map((r) => r.runner))].sort(compareCodePoint);
  const versions = [...new Set(index.runs.map((r) => r.qa11x_version))].sort(compareCodePoint);
  return {
    schema_version: '1.0.0',
    generated_at: index.generated_at,
    index_sha256: index.index_sha256,
    total_runs: index.runs.length,
    filters: {
      suites,
      runners,
      qa11x_versions: versions,
    },
    runs: index.runs,
  };
}

/** Render a self-contained, zero-CDN, WCAG 2.1 AA static HTML leaderboard page. */
export function renderLeaderboardHtml(payload: LeaderboardPayload): string {
  const scriptBody = buildClientScript();
  const scriptHash = crypto.createHash('sha256').update(scriptBody, 'utf8').digest('base64');
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${scriptHash}'; img-src 'self' data:; base-uri 'none'; form-action 'none';`;
  const mainBody = payload.runs.length === 0 ? renderVirginState() : renderNominalTable(payload);
  const shortSha = payload.index_sha256.slice(0, 12);

  return [
    '<!DOCTYPE html>',
    '<html lang="en" data-theme="dark">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">`,
    '  <title>qa-11x-bench — Agentic A/B Benchmark Observatory</title>',
    `  <style>${buildStylesheet()}</style>`,
    '</head>',
    '<body>',
    '  <a class="skip-link" href="#main-content">Skip to main content</a>',
    '  <header class="site-header">',
    '    <div class="container header-inner">',
    '      <div>',
    '        <p class="brand-kicker">QA-11X Ecosystem · Reproducible A/B Observatory</p>',
    '        <h1>qa-11x-bench Leaderboard</h1>',
    '        <p class="subtitle">Cryptographically verified baseline vs. @sinfallas/mcp-qa-11x surgical remediation benchmarks.</p>',
    '      </div>',
    '      <nav aria-label="Display controls">',
    '        <button type="button" id="theme-toggle" aria-pressed="false">Theme: Dark (Switch to Light)</button>',
    '      </nav>',
    '    </div>',
    '  </header>',
    '  <main id="main-content" class="main-content">',
    '    <div class="container">',
    '      <section class="summary-strip" aria-label="Registry summary">',
    '        <div class="stat-card"><div class="stat-label">Verified Runs</div><div class="stat-value">' +
      String(payload.total_runs) +
      '</div></div>',
    '        <div class="stat-card"><div class="stat-label">Index SHA-256</div><div class="stat-value mono">' +
      escapeHtml(shortSha) +
      '</div></div>',
    '        <div class="stat-card"><div class="stat-label">Primary Metrics</div><div class="stat-value">safe_pass · mutation_killed</div></div>',
    '        <div class="stat-card"><div class="stat-label">Generator Version</div><div class="stat-value mono">v' +
      escapeHtml(PACKAGE_VERSION) +
      '</div></div>',
    '      </section>',
    mainBody,
    '    </div>',
    '  </main>',
    '  <footer class="site-footer">',
    '    <div class="container footer-inner">',
    '      <span>qa-11x-bench v' +
      escapeHtml(PACKAGE_VERSION) +
      ' · MIT License · Rule Zero Offline Verification</span>',
    '      <span class="mono">index_sha256: ' + escapeHtml(payload.index_sha256) + '</span>',
    '    </div>',
    '  </footer>',
    `  <script>${scriptBody}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

export interface BuildSiteResult {
  readonly htmlPath: string;
  readonly jsonPath: string;
  readonly totalRuns: number;
  readonly indexSha256: string;
}

/** Generate dist/leaderboard.json and dist/index.html from results/index.json. */
export function buildSite(resultsDir: string, outDir: string): BuildSiteResult {
  const index = loadResultsIndex(resultsDir);
  const payload = buildLeaderboardPayload(index);
  const html = renderLeaderboardHtml(payload);
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'leaderboard.json');
  const htmlPath = path.join(outDir, 'index.html');
  fs.writeFileSync(jsonPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');
  return {
    htmlPath,
    jsonPath,
    totalRuns: payload.total_runs,
    indexSha256: payload.index_sha256,
  };
}
