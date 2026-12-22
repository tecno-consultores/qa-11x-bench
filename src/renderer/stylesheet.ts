// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

export function buildStylesheet(): string {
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
  min-width: 0;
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
  min-width: 0;
  max-width: 100%;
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
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  overflow-wrap: anywhere;
}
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
  flex: 1 1 160px;
  min-width: 0;
  max-width: 100%;
}
.filter-group label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--text-secondary);
}
select, button {
  font: inherit;
  max-width: 100%;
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
  overflow-wrap: anywhere;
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
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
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
  min-width: 0;
  overflow-wrap: anywhere;
}
@media (pointer: coarse) {
  select, button { min-height: 44px; padding: 10px 14px; }
}
`;
}
