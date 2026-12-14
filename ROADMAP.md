<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Master Living Roadmap (`ROADMAP.md`) — `qa-11x-bench`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](ROADMAP.es.md)

**Project:** `qa-11x-bench` (`tecno-consultores/qa-11x-bench`)  
**Ecosystem Control Plane:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Architecture:** Reproducible A/B agentic benchmark observatory, cryptographic registry (`results/index.json`), and zero-CDN WCAG 2.1 AA static leaderboard generator (`$0` offline verification by default, `100%` local sovereignty)  
**Active Tier & Stacks:** `enterprise` · `node-backend`, `bash-scripts`

> **LIVING ROADMAP POLICY (Pattern A — Standard QA-11X):**
> 1. This file tracks **only active (`🚧 In Progress`) and planned (`⏳ Pending`) milestones** so maintainers and AI agents always see current priorities without historical token bloat.
> 2. Once a milestone reaches `100%`, summarize deliverables under `## [Unreleased]` in [`CHANGELOG.md`](CHANGELOG.md) (and its mirror `CHANGELOG.es.md`) and graduate it out of `ROADMAP.md` / `ROADMAP.es.md`.
> 3. **Delivered History (`v0.1.0`, Milestones 1–2 `v0.2.0–v0.3.0` under `[Unreleased]`):** Permanently preserved in [`CHANGELOG.md`](CHANGELOG.md), [`TESTING.md`](TESTING.md), [`SECURITY.md`](SECURITY.md), and `git log`.

---

## 📊 Active & Planned Milestones

| Milestone | Scope & Target Release | Priority, Wave & Dependencies | Status | Progress |
| :--- | :--- | :--- | :---: | :---: |
| **Milestone 3** | `v1.0.0` — Contract Freeze v1, `qa-11x-website` Offline Integration & Ecosystem E2E | P2 · Wave 3 · Deps: `qa-11x-website` (Wave 3), `qa-11x-lab` `E2E-01`/`E2E-02` | ⏳ Pending | 0% |

---

## ⏳ Milestone 3: `v1.0.0` — Contract Freeze v1, `qa-11x-website` Offline Integration & Ecosystem E2E

### Deliverables

- [ ] Publish and freeze formal JSON Schemas for `results/index.json` (`1.0.0`) and `dist/leaderboard.json` (`1.0.0`) with deterministic canonical digests (`entry_sha256`, `index_sha256`).
- [ ] Certify build-time offline consumption of `dist/leaderboard.json` in `qa-11x-website` (`/benchmarks/` and `/es/benchmarks/` via `scripts/sync-leaderboard.mjs`, `0` runtime fetches, `0` `<form>`, `0` `v-html`) and in `qa-11x-lab` `E2E-01`/`E2E-02`.
- [ ] Certify `v1.0.0` locally under `QA-GIT-GATE-01` (Virgin registry or cryptographically audited real runs only — zero fabricated results, zero auto-`git push`).

### Exit Criteria

- `qa-11x-lab` `E2E-01`/`E2E-02` and `qa-11x-website` offline SSG verification pass with `QA_MAX_CONCURRENT_CONTAINERS=1` and Zero-Footprint.
- All default QA targets execute at `$0` API spend under `--network none`.

---

## 🧪 Laboratory Design

### Structure & Execution Profile

- Embedded inside `tests/lab/{fixtures/{virgin,nominal,degraded},mutants,verify-lab.mjs,leaderboard.e2e.mjs}` — **zero separate `-lab` repository**.
- **`make qa-lab` (`< 60s`, default offline `$0`):** executes `verify-lab.mjs` in digest-pinned non-root `sinfallas/base-node-ionic:26@sha256:...` (`--rm --restart=no --network none --cap-drop=ALL`, `QA_MAX_CONCURRENT_CONTAINERS=1`), exercising `validate`, `ingest`, `build-site`, `summary`, and `verify-leaderboard` against `:ro` fixtures copied into `/tmp` and asserting Zero-Footprint.
- **`make qa-lab-e2e` (separated offline Playwright profile):** runs `leaderboard.e2e.mjs` in pinned `mcr.microsoft.com/playwright:v1.65.2-noble@sha256:...` with `shm_size: "1gb"` (never `ipc: host`) and `--network none`, auditing Dark/Light WCAG 2.1 AA across Virgin and Nominal rendered sites.

### Trimodal Fixtures

- **Virgin:** empty `results/index.json` (`runs: []`) rendering the honest Virgin empty state with opt-in reproduction workflow and valid `index_sha256`.
- **Nominal:** `core` (`N=8`, `runs=3`, emitting `CORE_SUITE_SMALL_N` + `LOW_RUNS_PER_TASK` warnings) and `extended` (`N=12`, `runs=5`, `schema_version: "1.2.0"` matching real `qa-11x-lab` output with 64-hex `arm_fingerprints`).
- **Degraded:** `selftest_passed: false`, unbalanced `AB`/`BA` order, `NOT_APPLICABLE > 20%`, expanded `SEC-06` secret injection in ephemeral `/tmp` copy, and retired `'gemini'` runner.

### Adversarial Mutants & Regressions

- **Domain Mutants:** tampered `declared_metrics` (`> 1e-4` discrepancy), truncated 16-hex or identical placebo `arm_fingerprints`, altered `index_sha256`/`entry_sha256`, duplicate JSON keys (`*.badjson`), path traversal (`SEC-PATH-01`), XSS payload in `model`, and outbound network attempt blocked by `--network none` (`$0` guarantee).
- **Permanent Cross-Repo Regressions:** **R4** (ingesting native `qa-11x-lab` `results.json` `v1.2.0` with 64-hex fingerprints, top-level `selftest_passed`/`started_at`/`runs_per_task`, and canonical `runner` enum `claude | codex | custom`).

---

## 🔗 Integration Contracts & Non-Regression

### Consumed Contracts

- **`results.json` / `run.json`** (Owner: `qa-11x-lab`, `schema_version: "1.2.0"`): top-level `selftest_passed: true`, `started_at`, `suite` (`core` `N=8` | `extended` `N=12`), `seed`, `runner` (`claude | codex | custom`), `model`, `qa11x_version`, `runs_per_task` (`runs_per_cell` alias), 64-hex SHA-256 `arm_fingerprints`, and paired `AB`/`BA` `results[]` (R4).

### Produced Contracts

- **Cryptographic Registry:** `results/index.json` (`schema_version: "1.0.0"`, `index_sha256`) and sanitized per-run snapshots `results/runs/<run_id>.json` (`entry_sha256`).
- **Website & Observatory Contract (`dist/leaderboard.json`):** `schema_version: "1.0.0"`, `generated_at`, `index_sha256`, `total_runs`, `filters: { suites, runners, qa11x_versions }`, and `runs[]` (`LeaderboardEntry` with `metrics`, `pass_pow_curve`, 4-metric `bootstrap_ci`, additive `task_breakdown[]`, `warnings[]`, `synthetic_demo`, `entry_sha256`) verified offline via `verify-leaderboard <path>` and consumed offline by `qa-11x-website`.
- **Static Accessible HTML (`dist/index.html`):** self-contained zero-CDN page with SHA-256 script CSP, dynamic runner filters, multi-version `qa11x_version` comparison, per-task taxonomy breakdown, and Dark/Light WCAG 2.1 AA parity.

### Compatibility & Non-Regression Rules

- **`$0` Offline Default:** all QA, lab, and CI executions run under `--network none` at `$0` API spend; live agentic runs remain strictly opt-in via `./scripts/bench.sh run-lab-ab --execute`.
- **Zero Cherry-Picking:** mandatory methodological warnings (`CORE_SUITE_SMALL_N`, `LOW_RUNS_PER_TASK`, `MUTATOR_NOT_APPLICABLE_HIGH`) and `synthetic_demo` flags are preserved verbatim into `dist/leaderboard.json` and `qa-11x-website`.
- **Security & Local Sovereignty:** `SEC-PATH-01` containment, expanded `SEC-06` redaction, `QA-GIT-MODE-01` (`scripts/bench.sh` `100755`), and `QA-GIT-GATE-01` verification-only CI.

---

## 🚫 Out of Scope / Non-Goals

- **Duplicating the live A/B agentic harness:** execution remains owned by `qa-11x-lab/benchmarks/agentic/run.mjs`; `qa-11x-bench` validates, archives, and renders.
- **Mandatory paid LLM API calls in QA or CI:** default verification must remain `$0` offline.
- **Premature post-v1.0 statistical expansion at `0` real archived runs:** `B=10000` PCG32 bootstrap, Holm-Bonferroni/FDR multi-run adjustment, exact McNemar test, UK AISI Inspect AI/Scout JSONL transcript export, and asymmetric PKI signing of `results/index.json` (`index_sha256` already seals registry integrity).
- **Container `ipc: host` or `/var/run/docker.sock` mounts:** prohibited under Rule Zero; use `shm_size: "1gb"` for Playwright.
- **Automated CI publishing (GitHub Pages/Cloudflare) or auto-`git push`:** prohibited by `QA-GIT-GATE-01`.
