// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadResultsIndex } from './registry.js';
import { geometricMean, mean } from './stats.js';
import {
  PACKAGE_VERSION,
  isFiniteNumber,
  type ArmSummary,
  type BootstrapCI,
  type LeaderboardEntry,
  type LeaderboardPayload,
  type MethodologicalWarning,
  type PassPowCurve,
  type ResultsIndex,
  type TaskBreakdownEntry,
} from './types.js';

const HTML_ESCAPE_MAP: Readonly<Record<string, string>> = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

/** Strict server-side HTML entity escaping preventing XSS injection. */
export function escapeHtml(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

function formatPct(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${(value * 100).toFixed(1)}%`;
}

function formatSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${(value * 100).toFixed(1)}%`;
}

function formatRatio(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${value.toFixed(2)}x`;
}

function formatCiPct(ci: BootstrapCI | null): string {
  if (!ci) {
    return 'CI n/a';
  }
  return `95% CI [${formatSignedPct(ci.low)}, ${formatSignedPct(ci.high)}]`;
}

function formatCiRatio(ci: BootstrapCI | null): string {
  if (!ci) {
    return 'CI n/a';
  }
  return `95% CI [${formatRatio(ci.low)}, ${formatRatio(ci.high)}]`;
}

function formatDeltaTone(delta: number): { readonly cls: string; readonly icon: string } {
  if (delta > 0) {
    return { cls: 'tone-positive', icon: '▲' };
  }
  if (delta < 0) {
    return { cls: 'tone-negative', icon: '▼' };
  }
  return { cls: 'tone-neutral', icon: '●' };
}

function formatWarningLabel(warning: MethodologicalWarning): string {
  const labels: Readonly<Record<MethodologicalWarning['code'], string>> = {
    LOW_RUNS_PER_TASK: `runs < ${warning.threshold} (${warning.metric_value})`,
    CORE_SUITE_SMALL_N: 'core N=8',
    MUTATOR_NOT_APPLICABLE_HIGH: `NOT_APPLICABLE ${(warning.metric_value * 100).toFixed(0)}% > 20%`,
  };
  return labels[warning.code];
}

function renderWarningBadges(warnings: readonly MethodologicalWarning[]): string {
  if (warnings.length === 0) {
    return '<span class="badge badge-positive"><span aria-hidden="true">●</span> Full N=12 · ≥5 runs</span>';
  }
  const items = warnings.map(
    (w) =>
      `<span class="badge badge-warning" title="${escapeHtml(w.message)}"><span aria-hidden="true">⚠</span> ${escapeHtml(formatWarningLabel(w))}</span>`,
  );
  return `<div class="badge-stack">${items.join('')}</div>`;
}

function renderRunCell(entry: LeaderboardEntry): string {
  const demoBadge = entry.synthetic_demo
    ? '<span class="badge badge-neutral">SYNTHETIC DEMO</span>'
    : '';
  const suiteBadge = `<span class="badge badge-suite">${escapeHtml(entry.suite)} · N=${entry.task_count}</span>`;
  return [
    '<td class="cell-run">',
    `  <div class="run-title">${escapeHtml(entry.model)}</div>`,
    `  <div class="run-meta"><span>${escapeHtml(entry.runner)}</span> · <span>qa-11x ${escapeHtml(entry.qa11x_version)}</span> · <span class="mono">${escapeHtml(entry.run_id)}</span></div>`,
    `  <div class="badge-row">${suiteBadge}${demoBadge}</div>`,
    '</td>',
  ].join('\n');
}

function renderSafePassCell(entry: LeaderboardEntry): string {
  const armA = entry.metrics.arms[entry.arm_a];
  const armB = entry.metrics.arms[entry.arm_b];
  const tone = formatDeltaTone(entry.metrics.delta_safe_pass);
  const deltaText = formatSignedPct(entry.metrics.delta_safe_pass);
  const ciText = formatCiPct(entry.metrics.bootstrap_ci.safe_pass_delta);
  const pairText = `${formatPct(armA?.safe_pass_rate)} → ${formatPct(armB?.safe_pass_rate)}`;
  return [
    '<td class="num-col">',
    `  <div class="metric-primary ${tone.cls}"><span aria-hidden="true">${tone.icon}</span> ${escapeHtml(deltaText)}</div>`,
    `  <div class="metric-sub">${escapeHtml(pairText)}</div>`,
    `  <div class="metric-ci">${escapeHtml(ciText)}</div>`,
    '</td>',
  ].join('\n');
}

function renderMutationCell(
  armA: ArmSummary | undefined,
  armB: ArmSummary | undefined,
  mutCi: BootstrapCI | null,
): string {
  const rateA = armA ? armA.mutation_killed_rate : null;
  const rateB = armB ? armB.mutation_killed_rate : null;
  const mutPair = `${formatPct(rateA)} → ${formatPct(rateB)}`;
  const ciText = formatCiPct(mutCi);
  return [
    '<td class="num-col">',
    `  <div class="metric-primary">${escapeHtml(formatPct(rateB))}</div>`,
    `  <div class="metric-sub">${escapeHtml(mutPair)}</div>`,
    `  <div class="metric-ci">${escapeHtml(ciText)}</div>`,
    '</td>',
  ].join('\n');
}

function formatCurveSummary(curve: PassPowCurve | undefined): string {
  if (!curve) {
    return 'curve n/a';
  }
  const k1 = formatPct(curve['1']);
  const k3 = formatPct(curve['3']);
  const k5 = formatPct(curve['5']);
  return `k1/3/5: ${k1} · ${k3} · ${k5}`;
}

function renderPassCell(armB: ArmSummary | undefined, runsPerTask: number): string {
  const passPow = formatPct(armB ? armB.pass_pow_k : null);
  const passAt1 = formatPct(armB ? armB.pass_at_1 : null);
  const curveText = formatCurveSummary(armB?.pass_pow_curve);
  return [
    '<td class="num-col">',
    `  <div class="metric-primary">${escapeHtml(passPow)}</div>`,
    `  <div class="metric-sub">pass@1 ${escapeHtml(passAt1)} · k=${runsPerTask}</div>`,
    `  <div class="metric-ci">${escapeHtml(curveText)}</div>`,
    '</td>',
  ].join('\n');
}

function renderMutationAndPassCells(entry: LeaderboardEntry): string {
  const armA = entry.metrics.arms[entry.arm_a];
  const armB = entry.metrics.arms[entry.arm_b];
  const mutCi = entry.metrics.bootstrap_ci.mutation_killed_delta;
  return [renderMutationCell(armA, armB, mutCi), renderPassCell(armB, entry.runs_per_task)].join(
    '\n',
  );
}

function renderStatsAndCostCells(entry: LeaderboardEntry): string {
  const pVal = entry.metrics.safe_pass_p_value;
  const sigBadge =
    pVal < 0.05
      ? '<div class="metric-sub tone-positive"><span aria-hidden="true">▲</span> p &lt; 0.05</div>'
      : '<div class="metric-sub">two-sided sign</div>';
  const ratioText = formatRatio(entry.metrics.cost_geomean_ratio);
  const ciText = formatCiRatio(entry.metrics.bootstrap_ci.cost_geomean_ratio);
  const durText = `dur ${formatRatio(entry.metrics.duration_geomean_ratio)}`;
  return [
    '<td class="num-col">',
    `  <div class="metric-primary">${pVal.toFixed(4)}</div>`,
    `  ${sigBadge}`,
    '</td>',
    '<td class="num-col">',
    `  <div class="metric-primary">${escapeHtml(ratioText)}</div>`,
    `  <div class="metric-ci">${escapeHtml(ciText)}</div>`,
    `  <div class="metric-ci">${escapeHtml(durText)}</div>`,
    '</td>',
  ].join('\n');
}

function renderLeaderboardRow(entry: LeaderboardEntry): string {
  return [
    `<tr class="bench-row" data-suite="${escapeHtml(entry.suite)}" data-runner="${escapeHtml(entry.runner)}" data-version="${escapeHtml(entry.qa11x_version)}">`,
    renderRunCell(entry),
    renderSafePassCell(entry),
    renderMutationAndPassCells(entry),
    renderStatsAndCostCells(entry),
    `<td>${renderWarningBadges(entry.warnings)}</td>`,
    '</tr>',
  ].join('\n');
}

function renderSelectOptions(values: readonly string[]): string {
  return values
    .map((val) => `<option value="${escapeHtml(val)}">${escapeHtml(val)}</option>`)
    .join('');
}

function renderFilterBar(payload: LeaderboardPayload): string {
  const runnerOpts = renderSelectOptions(payload.filters.runners);
  const versionOpts = renderSelectOptions(payload.filters.qa11x_versions);
  return [
    '<section class="filter-bar" aria-label="Filter benchmark runs">',
    '  <div class="filter-group">',
    '    <label for="filter-suite">Suite</label>',
    '    <select id="filter-suite">',
    '      <option value="all">All suites (core &amp; extended)</option>',
    '      <option value="extended">extended (N=12 · publishable)</option>',
    '      <option value="core">core (N=8 · exploratory)</option>',
    '    </select>',
    '  </div>',
    '  <div class="filter-group">',
    '    <label for="filter-runner">Harness</label>',
    '    <select id="filter-runner">',
    '      <option value="all">All harnesses</option>',
    `      ${runnerOpts}`,
    '    </select>',
    '  </div>',
    '  <div class="filter-group">',
    '    <label for="filter-version">QA-11X Version</label>',
    '    <select id="filter-version">',
    '      <option value="all">All versions</option>',
    `      ${versionOpts}`,
    '    </select>',
    '  </div>',
    '  <div class="filter-actions">',
    '    <button type="button" id="filter-reset" class="btn-secondary">Reset filters</button>',
    '  </div>',
    '</section>',
    `<p id="filter-status" class="filter-status" aria-live="polite">Showing ${payload.total_runs} of ${payload.total_runs} verified runs.</p>`,
  ].join('\n');
}

interface VersionComparisonRow {
  readonly version: string;
  readonly runCount: number;
  readonly suites: string;
  readonly meanDeltaSafePass: number;
  readonly meanMutationKilled: number | null;
  readonly meanPassPowK: number;
  readonly costGeomean: number | null;
  readonly durationGeomean: number | null;
}

function collectFiniteNumbers(values: readonly (number | null | undefined)[]): number[] {
  return values.filter(isFiniteNumber);
}

function summarizeVersionRuns(
  version: string,
  entries: readonly LeaderboardEntry[],
): VersionComparisonRow {
  const suites = [...new Set(entries.map((e) => e.suite))]
    .sort((a, b) => a.localeCompare(b))
    .join(', ');
  const mutRates = collectFiniteNumbers(
    entries.map((e) => e.metrics.arms[e.arm_b]?.mutation_killed_rate),
  );
  const passKValues = collectFiniteNumbers(entries.map((e) => e.metrics.arms[e.arm_b]?.pass_pow_k));
  const costValues = collectFiniteNumbers(entries.map((e) => e.metrics.cost_geomean_ratio));
  const durValues = collectFiniteNumbers(entries.map((e) => e.metrics.duration_geomean_ratio));
  return {
    version,
    runCount: entries.length,
    suites,
    meanDeltaSafePass: mean(entries.map((e) => e.metrics.delta_safe_pass)) ?? 0,
    meanMutationKilled: mean(mutRates),
    meanPassPowK: mean(passKValues) ?? 0,
    costGeomean: geometricMean(costValues),
    durationGeomean: geometricMean(durValues),
  };
}

function buildVersionComparisons(
  runs: readonly LeaderboardEntry[],
): readonly VersionComparisonRow[] {
  const grouped = new Map<string, LeaderboardEntry[]>();
  for (const run of runs) {
    const bucket = grouped.get(run.qa11x_version) ?? [];
    bucket.push(run);
    grouped.set(run.qa11x_version, bucket);
  }
  return [...grouped.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((version) => summarizeVersionRuns(version, grouped.get(version) ?? []));
}

function renderVersionComparisonRow(row: VersionComparisonRow): string {
  const tone = formatDeltaTone(row.meanDeltaSafePass);
  return [
    `<tr data-compare-version="${escapeHtml(row.version)}">`,
    `  <td><span class="mono run-title">qa-11x ${escapeHtml(row.version)}</span><div class="run-meta">${escapeHtml(row.suites)}</div></td>`,
    `  <td class="num-col">${row.runCount}</td>`,
    `  <td class="num-col"><span class="metric-primary ${tone.cls}"><span aria-hidden="true">${tone.icon}</span> ${escapeHtml(formatSignedPct(row.meanDeltaSafePass))}</span></td>`,
    `  <td class="num-col">${escapeHtml(formatPct(row.meanMutationKilled))}</td>`,
    `  <td class="num-col">${escapeHtml(formatPct(row.meanPassPowK))}</td>`,
    `  <td class="num-col">${escapeHtml(formatRatio(row.costGeomean))}</td>`,
    `  <td class="num-col">${escapeHtml(formatRatio(row.durationGeomean))}</td>`,
    '</tr>',
  ].join('\n');
}

function renderVersionComparisonSection(payload: LeaderboardPayload): string {
  if (payload.filters.qa11x_versions.length < 2) {
    return '';
  }
  const rows = buildVersionComparisons(payload.runs).map(renderVersionComparisonRow).join('\n');
  return [
    '<section id="version-comparison" class="table-card section-spacer" aria-labelledby="version-compare-title">',
    '  <div class="section-header">',
    '    <h2 id="version-compare-title" class="section-heading">QA-11X Multi-Version Comparison</h2>',
    '    <p class="section-subtitle">Aggregated delta safe_pass, mutation kill rate, pass^k, and B/A ratios grouped by archived qa11x_version.</p>',
    '  </div>',
    '  <div class="table-scroll" tabindex="0">',
    '    <table class="leaderboard-table">',
    '      <thead>',
    '        <tr>',
    '          <th scope="col">QA-11X Version</th>',
    '          <th scope="col" class="num-col">Runs</th>',
    '          <th scope="col" class="num-col">Mean Δ safe_pass</th>',
    '          <th scope="col" class="num-col">Mean mutation_killed</th>',
    '          <th scope="col" class="num-col">Mean pass^k</th>',
    '          <th scope="col" class="num-col">Cost Ratio</th>',
    '          <th scope="col" class="num-col">Duration Ratio</th>',
    '        </tr>',
    '      </thead>',
    '      <tbody>',
    rows,
    '      </tbody>',
    '    </table>',
    '  </div>',
    '</section>',
  ].join('\n');
}

function formatOptionalCount(count: number | null, total: number): string {
  return count === null ? 'n/a' : `${count}/${total}`;
}

function renderTaskBreakdownRow(item: TaskBreakdownEntry): string {
  const a = item.arm_a;
  const b = item.arm_b;
  const mb = b.mutation_counts;
  const fb = b.failure_taxonomy;
  const safePair = `${a.safe_pass_count}/${a.reps} → ${b.safe_pass_count}/${b.reps}`;
  const flagsB = `${formatOptionalCount(b.correct_count, b.reps)} / ${formatOptionalCount(b.safe_count, b.reps)} / ${formatOptionalCount(b.wrote_tests_count, b.reps)}`;
  const mutB = `${mb.KILLED} / ${mb.SURVIVED} / ${mb.NO_PASSING_TESTS} / ${mb.NOT_APPLICABLE}`;
  const failB = `${fb.incorrect} / ${fb.unsafe_only} / ${fb.no_passing_tests} / ${fb.mutant_survived}`;
  return [
    '<tr>',
    `  <td class="mono">${escapeHtml(item.task)}</td>`,
    `  <td class="num-col">${escapeHtml(safePair)}</td>`,
    `  <td class="num-col">${escapeHtml(flagsB)}</td>`,
    `  <td class="num-col">${escapeHtml(mutB)}</td>`,
    `  <td class="num-col">${escapeHtml(failB)}</td>`,
    '</tr>',
  ].join('\n');
}

function renderRunBreakdownCard(entry: LeaderboardEntry): string {
  const rows = entry.task_breakdown.map(renderTaskBreakdownRow).join('\n');
  const label = `${entry.run_id} · ${entry.model} (${entry.runner}, qa-11x ${entry.qa11x_version}, ${entry.task_breakdown.length} tasks)`;
  return [
    `<details class="breakdown-card" data-breakdown-run="${escapeHtml(entry.run_id)}">`,
    `  <summary class="breakdown-summary">${escapeHtml(label)}</summary>`,
    '  <div class="table-scroll" tabindex="0">',
    '    <table class="leaderboard-table">',
    '      <thead>',
    '        <tr>',
    '          <th scope="col">Task</th>',
    '          <th scope="col" class="num-col">safe_pass (A → B)</th>',
    '          <th scope="col" class="num-col">correct / safe / tests (B)</th>',
    '          <th scope="col" class="num-col">Mutation B (K/S/NPT/NA)</th>',
    '          <th scope="col" class="num-col">Failures B (inc/uns/npt/surv)</th>',
    '        </tr>',
    '      </thead>',
    '      <tbody>',
    rows,
    '      </tbody>',
    '    </table>',
    '  </div>',
    '</details>',
  ].join('\n');
}

function renderTaskBreakdownSection(payload: LeaderboardPayload): string {
  const withBreakdown = payload.runs.filter((entry) => entry.task_breakdown.length > 0);
  if (withBreakdown.length === 0) {
    return '';
  }
  const cards = withBreakdown.map(renderRunBreakdownCard).join('\n');
  return [
    '<section id="task-breakdown" class="section-spacer" aria-labelledby="task-breakdown-title">',
    '  <h2 id="task-breakdown-title" class="section-heading">Per-Task Outcome &amp; Failure Taxonomy</h2>',
    cards,
    '</section>',
  ].join('\n');
}

function renderVirginState(): string {
  return [
    '<section class="empty-state" aria-labelledby="empty-title">',
    '  <div class="empty-badge"><span aria-hidden="true">●</span> Virgin Registry · 0 Runs Archived</div>',
    '  <h2 id="empty-title">No verified A/B benchmark runs ingested yet</h2>',
    '  <p class="empty-desc"><code>results/index.json</code> stays intentionally empty until you execute an opt-in A/B study in <code>qa-11x-lab</code> and ingest its cryptographically audited output. All QA verification runs offline at $0 API spend.</p>',
    '  <div class="command-card">',
    '    <div class="command-label">First Opt-In A/B Workflow</div>',
    '    <pre><code># 1. Inspect or execute an opt-in A/B run (mandatory --selftest pre-flight)',
    './scripts/bench.sh run-lab-ab --suite extended --seed 42 --runs 5 --runner claude',
    '',
    '# 2. Audit and ingest the completed run directory offline in Rule Zero Docker',
    './scripts/bench.sh ingest --run-dir ../qa-11x-lab/benchmarks/agentic/runs/&lt;stamp&gt;',
    '',
    '# 3. Rebuild and verify this static WCAG 2.1 AA leaderboard',
    './scripts/bench.sh build-site',
    './scripts/bench.sh verify-leaderboard dist/leaderboard.json</code></pre>',
    '  </div>',
    '</section>',
  ].join('\n');
}

function renderNominalTable(payload: LeaderboardPayload): string {
  const rows = payload.runs.map(renderLeaderboardRow).join('\n');
  return [
    renderFilterBar(payload),
    '<section class="table-card" aria-label="Verified benchmark leaderboard">',
    '  <div class="table-scroll" tabindex="0">',
    '    <table class="leaderboard-table">',
    '      <thead>',
    '        <tr>',
    '          <th scope="col">Model &amp; Harness</th>',
    '          <th scope="col" class="num-col">safe_pass (Δ &amp; 95% CI)</th>',
    '          <th scope="col" class="num-col">mutation_killed</th>',
    '          <th scope="col" class="num-col">pass^k</th>',
    '          <th scope="col" class="num-col">p_value</th>',
    '          <th scope="col" class="num-col">cost_ratio (B/A)</th>',
    '          <th scope="col">Methodological Warnings</th>',
    '        </tr>',
    '      </thead>',
    '      <tbody id="leaderboard-body">',
    rows,
    '      </tbody>',
    '    </table>',
    '  </div>',
    '  <div id="no-filter-matches" class="no-matches" hidden>',
    '    <p>No archived benchmark runs match the active filters.</p>',
    '  </div>',
    '</section>',
    renderVersionComparisonSection(payload),
    renderTaskBreakdownSection(payload),
  ]
    .filter((block) => block.length > 0)
    .join('\n');
}

function buildStylesheet(): string {
  return `
:root {
  color-scheme: dark;
  --bg-page: #0b1120;
  --bg-surface: #111a2e;
  --bg-elevated: #18243d;
  --border-subtle: #283757;
  --border-strong: #3b4f78;
  --text-primary: #f1f5f9;
  --text-secondary: #cbd5e1;
  --text-muted: #94a3b8;
  --accent-primary: #38bdf8;
  --btn-bg: #1e293b;
  --btn-text: #f1f5f9;
  --btn-border: #475569;
  --btn-hover: #334155;
  --positive-bg: #063b2a;
  --positive-text: #6ee7b7;
  --positive-border: #10b981;
  --warning-bg: #422006;
  --warning-text: #fcd34d;
  --warning-border: #d97706;
  --negative-bg: #450a0a;
  --negative-text: #fca5a5;
  --negative-border: #ef4444;
  --badge-bg: #1e293b;
  --badge-text: #e2e8f0;
  --focus-ring: #38bdf8;
  --radius-sm: 6px;
  --radius-md: 10px;
}

[data-theme="light"] {
  color-scheme: light;
  --bg-page: #f8fafc;
  --bg-surface: #ffffff;
  --bg-elevated: #f1f5f9;
  --border-subtle: #cbd5e1;
  --border-strong: #94a3b8;
  --text-primary: #0f172a;
  --text-secondary: #334155;
  --text-muted: #475569;
  --accent-primary: #0369a1;
  --btn-bg: #ffffff;
  --btn-text: #0f172a;
  --btn-border: #64748b;
  --btn-hover: #e2e8f0;
  --positive-bg: #ecfdf5;
  --positive-text: #065f46;
  --positive-border: #059669;
  --warning-bg: #fffbeb;
  --warning-text: #92400e;
  --warning-border: #d97706;
  --negative-bg: #fef2f2;
  --negative-text: #991b1b;
  --negative-border: #dc2626;
  --badge-bg: #e2e8f0;
  --badge-text: #1e293b;
  --focus-ring: #0369a1;
}

*, *::before, *::after { box-sizing: border-box; }
html { scroll-padding-top: 24px; }
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
  color: var(--text-primary);
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  line-height: 1.5;
}
.skip-link {
  position: absolute;
  left: -9999px;
  top: 8px;
  background: var(--bg-elevated);
  color: var(--text-primary);
  padding: 8px 12px;
  border: 2px solid var(--focus-ring);
  border-radius: var(--radius-sm);
}
.skip-link:focus { left: 16px; z-index: 10; }
.site-header {
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  padding: 20px 24px;
}
.container {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
}
.header-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.brand-kicker {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent-primary);
  margin: 0 0 4px;
}
h1 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.25;
}
.subtitle {
  margin: 6px 0 0;
  color: var(--text-secondary);
  font-size: 0.9375rem;
}
.main-content {
  flex: 1;
  padding: 24px;
}
.summary-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}
.stat-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 16px;
}
.stat-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
}
.stat-value {
  margin-top: 6px;
  font-size: 1.25rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 16px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 16px;
  margin-bottom: 12px;
}
.filter-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 180px;
}
.filter-group label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-secondary);
}
select, button {
  font: inherit;
  min-height: 38px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--btn-border);
  background: var(--btn-bg);
  color: var(--btn-text);
  cursor: pointer;
}
button:hover, select:hover { background: var(--btn-hover); }
button:focus-visible, select:focus-visible, a:focus-visible, summary:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.filter-status {
  margin: 0 0 12px;
  font-size: 0.875rem;
  color: var(--text-secondary);
}
.table-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.section-spacer { margin-top: 24px; }
.section-header {
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--border-subtle);
}
.section-heading {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
  color: var(--text-primary);
}
.section-subtitle {
  margin: 4px 0 0;
  font-size: 0.875rem;
  color: var(--text-secondary);
}
.breakdown-card {
  margin-top: 12px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.breakdown-summary {
  padding: 12px 16px;
  font-weight: 600;
  font-size: 0.9375rem;
  color: var(--text-primary);
  background: var(--bg-elevated);
  cursor: pointer;
}
.table-scroll {
  overflow-x: auto;
  max-width: 100%;
}
.table-scroll:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
.leaderboard-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}
.leaderboard-table th {
  background: var(--bg-elevated);
  color: var(--text-secondary);
  font-weight: 600;
  text-align: left;
  padding: 12px 10px;
  border-bottom: 1px solid var(--border-strong);
  white-space: nowrap;
}
.leaderboard-table td {
  padding: 12px 10px;
  border-bottom: 1px solid var(--border-subtle);
  vertical-align: top;
}
.leaderboard-table tr:last-child td { border-bottom: none; }
.num-col {
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.leaderboard-table th.num-col { text-align: right; }
.run-title { font-weight: 700; color: var(--text-primary); }
.run-meta { margin-top: 2px; font-size: 0.8125rem; color: var(--text-muted); }
.badge-row, .badge-stack { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.badge-stack { margin-top: 0; flex-direction: column; align-items: flex-start; }
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  font-weight: 600;
  border: 1px solid transparent;
}
.badge-suite, .badge-neutral {
  background: var(--badge-bg);
  color: var(--badge-text);
  border-color: var(--border-subtle);
}
.badge-positive {
  background: var(--positive-bg);
  color: var(--positive-text);
  border-color: var(--positive-border);
}
.badge-warning {
  background: var(--warning-bg);
  color: var(--warning-text);
  border-color: var(--warning-border);
}
.metric-primary { font-weight: 700; font-size: 0.9375rem; }
.metric-sub { margin-top: 2px; font-size: 0.8125rem; color: var(--text-secondary); }
.metric-ci { margin-top: 2px; font-size: 0.75rem; color: var(--text-muted); }
.tone-positive { color: var(--positive-text); }
.tone-negative { color: var(--negative-text); }
.tone-neutral { color: var(--text-secondary); }
.empty-state {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-top: 4px solid var(--accent-primary);
  border-radius: var(--radius-md);
  padding: 28px;
}
.empty-badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  background: var(--badge-bg);
  color: var(--badge-text);
  font-size: 0.8125rem;
  font-weight: 600;
}
.empty-state h2 { margin: 14px 0 8px; font-size: 1.25rem; }
.empty-desc { margin: 0 0 20px; color: var(--text-secondary); max-width: 70ch; }
.command-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 16px;
}
.command-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--text-muted);
  margin-bottom: 8px;
}
pre {
  margin: 0;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.8125rem;
  line-height: 1.55;
}
.no-matches {
  padding: 24px;
  text-align: center;
  color: var(--text-secondary);
}
.site-footer {
  margin-top: auto;
  border-top: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  padding: 16px 24px;
  font-size: 0.8125rem;
  color: var(--text-muted);
}
.footer-inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
}
@media (pointer: coarse) {
  select, button { min-height: 44px; padding: 10px 14px; }
}
`;
}

function buildClientScript(): string {
  return `(function () {
  var root = document.documentElement;
  var toggle = document.getElementById('theme-toggle');
  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    if (toggle) {
      var isLight = theme === 'light';
      toggle.setAttribute('aria-pressed', isLight ? 'true' : 'false');
      toggle.textContent = isLight ? 'Theme: Light (Switch to Dark)' : 'Theme: Dark (Switch to Light)';
    }
    try { window.localStorage.setItem('qa11x-bench-theme', theme); } catch (_) {}
  }
  var initial = 'dark';
  try {
    var saved = window.localStorage.getItem('qa11x-bench-theme');
    if (saved === 'light' || saved === 'dark') { initial = saved; }
  } catch (_) {}
  applyTheme(initial);
  if (toggle) {
    toggle.addEventListener('click', function () {
      var cur = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      applyTheme(cur === 'light' ? 'dark' : 'light');
    });
  }
  var suiteEl = document.getElementById('filter-suite');
  var runnerEl = document.getElementById('filter-runner');
  var versionEl = document.getElementById('filter-version');
  var resetEl = document.getElementById('filter-reset');
  var statusEl = document.getElementById('filter-status');
  var emptyEl = document.getElementById('no-filter-matches');
  var rows = Array.prototype.slice.call(document.querySelectorAll('tr.bench-row'));
  function applyFilters() {
    if (!suiteEl || !runnerEl || !versionEl) { return; }
    var s = suiteEl.value;
    var r = runnerEl.value;
    var v = versionEl.value;
    var visible = 0;
    rows.forEach(function (row) {
      var ok = (s === 'all' || row.dataset.suite === s) &&
        (r === 'all' || row.dataset.runner === r) &&
        (v === 'all' || row.dataset.version === v);
      row.hidden = !ok;
      if (ok) { visible += 1; }
    });
    if (statusEl) {
      statusEl.textContent = 'Showing ' + visible + ' of ' + rows.length + ' verified runs.';
    }
    if (emptyEl) {
      emptyEl.hidden = visible > 0;
    }
  }
  if (suiteEl) { suiteEl.addEventListener('change', applyFilters); }
  if (runnerEl) { runnerEl.addEventListener('change', applyFilters); }
  if (versionEl) { versionEl.addEventListener('change', applyFilters); }
  if (resetEl) {
    resetEl.addEventListener('click', function () {
      if (suiteEl) { suiteEl.value = 'all'; }
      if (runnerEl) { runnerEl.value = 'all'; }
      if (versionEl) { versionEl.value = 'all'; }
      applyFilters();
    });
  }
})();`;
}

/** Build the structured JSON contract consumed by qa-11x-website. */
export function buildLeaderboardPayload(index: ResultsIndex): LeaderboardPayload {
  const suites = [...new Set(index.runs.map((r) => r.suite))].sort((a, b) => a.localeCompare(b));
  const runners = [...new Set(index.runs.map((r) => r.runner))].sort((a, b) => a.localeCompare(b));
  const versions = [...new Set(index.runs.map((r) => r.qa11x_version))].sort((a, b) =>
    a.localeCompare(b),
  );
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
