// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { geometricMean, mean } from '../stats.js';
import {
  compareCodePoint,
  isFiniteNumber,
  type ArmSummary,
  type BootstrapCI,
  type LeaderboardEntry,
  type LeaderboardPayload,
  type PassPowCurve,
  type TaskBreakdownEntry,
} from '../types.js';
import {
  escapeHtml,
  formatCiPct,
  formatCiRatio,
  formatDeltaTone,
  formatPct,
  formatRatio,
  formatSignedPct,
  renderWarningBadges,
} from './formatters.js';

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
  const suites = [...new Set(entries.map((e) => e.suite))].sort(compareCodePoint).join(', ');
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
    .sort(compareCodePoint)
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

export function renderVirginState(): string {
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

export function renderNominalTable(payload: LeaderboardPayload): string {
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
