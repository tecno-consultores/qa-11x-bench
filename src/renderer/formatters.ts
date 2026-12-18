// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import type { BootstrapCI, MethodologicalWarning } from '../types.js';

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

export function formatPct(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${(value * 100).toFixed(1)}%`;
}

export function formatSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${(value * 100).toFixed(1)}%`;
}

export function formatRatio(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'N/A';
  }
  return `${value.toFixed(2)}x`;
}

export function formatCiPct(ci: BootstrapCI | null): string {
  if (!ci) {
    return 'CI n/a';
  }
  return `95% CI [${formatSignedPct(ci.low)}, ${formatSignedPct(ci.high)}]`;
}

export function formatCiRatio(ci: BootstrapCI | null): string {
  if (!ci) {
    return 'CI n/a';
  }
  return `95% CI [${formatRatio(ci.low)}, ${formatRatio(ci.high)}]`;
}

export function formatDeltaTone(delta: number): { readonly cls: string; readonly icon: string } {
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

export function renderWarningBadges(warnings: readonly MethodologicalWarning[]): string {
  if (warnings.length === 0) {
    return '<span class="badge badge-positive"><span aria-hidden="true">●</span> Full N=12 · ≥5 runs</span>';
  }
  const items = warnings.map(
    (w) =>
      `<span class="badge badge-warning" title="${escapeHtml(w.message)}"><span aria-hidden="true">⚠</span> ${escapeHtml(formatWarningLabel(w))}</span>`,
  );
  return `<div class="badge-stack">${items.join('')}</div>`;
}

export function buildClientScript(): string {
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
