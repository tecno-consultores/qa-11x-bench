<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](CHANGELOG.es.md)

All notable changes to `qa-11x-bench` are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- **Shared Graphify AST Builder Sync (`scripts/actualizar-grafos-graphify.sh`):** Synced canonical AST builder with `qa-testing-blueprints` (`*.astro`/`*.razor`/`*.cshtml` freshness tracking and `.astro`/`.react-router`/`.tanstack` cache exclusions).

## [1.1.0] - 2026-12-24

### Added
- **Additive R4 `gemini` Runner Parity (`SPEC-BENCH-V110-R4-GEMINI`, `src/types.ts`, `src/validator/runValidator.ts`, `src/registry/leaderboardVerifier.ts`, `schemas/{results-index,leaderboard}.v1.schema.json`, `tests/`):** Extended `RunnerKind` and frozen `1.0.0` Draft 2020-12 schemas from `["claude", "codex", "custom"]` to `["claude", "codex", "gemini", "custom"]` while preserving dynamic archived-only runner filters, honest Virgin `results/index.json` (`runs: []`), and fail-closed rejection on unknown runners.

## [1.0.3] - 2026-12-24

### Fixed
- **CI Prettier Formatting (`tests/e2e/leaderboard.e2e.mjs`, `tests/lab/leaderboard.e2e.mjs`, `tests/lab/run-lab.mjs`):** Formatted the 3 test scripts with Prettier to pass `qa-lint` (`format:check`) and synchronized `ROADMAP.{md,es.md}` delivered history.

## [1.0.2] - 2026-12-22

### Security, Responsive UI & Laboratory (2026-12-22 Audit Remediation)
- **Parser, Atomic Store & Path Guards (`CON-23`):** Added ancestor-walking `resolveRealOrParent`, `__proto__`/`constructor`/`prototype` rejection + `MAX_JSON_DEPTH = 128` in `jsonAndPaths.ts`, `O_CREAT|O_EXCL` atomic writes + expanded secret redaction in `store.ts`, and `MAX_LEADERBOARD_BYTES = 16 MiB` in `leaderboardVerifier.ts`.
- **Responsive Mobile Fix, E2E & `QA-LAB-11X-STD`:** Fixed `375px` mobile horizontal overflow in `src/renderer/stylesheet.ts` (`.mono`, `.command-card`, `.footer-inner`), expanded Playwright E2E/Lab to `375/768/1440px` + `UI-11X-01`, added `lighthouserc.cjs`, `.agents/boundaries.json`, `scripts/actualizar-grafos-graphify.sh`, expanded Stryker scope, and added 5-scenario `QA-LAB-11X-STD` runner (`tests/lab/run-lab.mjs --json`).

## [1.0.1] - 2026-12-18

### Added
- **Wave 5.5 Stabilization (`v1.2.1`, `M-04`, `M-05`, `M-07`):**
  - Activated Stryker L08 mutation testing (`stryker.conf.json` emitting `StrykerOutput/mutation.html`, `qa-mutation` with `/proc` `ps` shim, **`MSI=84.28%`**) BEFORE splitting `VIBE-ARCH-004` monoliths (`renderer.ts`, `validator.ts`, `stats.ts`, `registry.ts` -> cohesive `src/{renderer,validator,stats,registry}/*` modules all `<= 438L`).
  - Enforced deterministic code-point sorting (`M-04`), upgraded `architecture/qa-11x-bench.calm.json` to `QA-11X v3.23`, and rebuilt Graphify AST (`32/32` Vitest `99.26%/95.67%`, `qa-lab` `0.08s`, `634` nodes / `0` violations).
- **Mandate #5 — Strict AI Token Economy (`QA-AI-TOKEN-ECON-01`, `src/cli.ts`, `tests/lab/verify-lab.mjs`, `tests/registry_renderer_cli.unit.ts`):**
  - Switched CLI `--json` stdout to compact minified, ANSI-free JSON (`PASS <= 2 KB`) with bounded `errors`/`runs`/`warnings` truncation (`--limit` default `20`, `--full` opt-in, `truncated: true`, `remaining: N`, `FAIL <= 8 KB`) while keeping on-disk `results/index.json` and `leaderboard.json` untouched.
  - Added automated offline `QA-AI-TOKEN-ECON-01` assertions (`PASS <= 2 KB`, massive `FAIL <= 8 KB`, `0` ANSI, `llms.txt <= 4 KB`, `AGENTS.md <= 8 KB`) to `tests/lab/verify-lab.mjs`.

## [1.0.0] - 2026-12-15

### Added
- Frozen Draft 2020-12 JSON Schemas under `schemas/`: `results-index.v1.schema.json` (`schema_version: "1.0.0"`, canonical `index_sha256` & `entry_sha256`) and `leaderboard.v1.schema.json` (`schema_version: "1.0.0"`, `filters`, `task_breakdown`, `warnings`, `synthetic_demo`).
- Offline `v1.0.0` contract-freeze unit suite (`tests/v100-contract-freeze.unit.test.ts`) verifying Draft 2020-12 schema parity, honest Virgin `results/index.json` (`runs: []`), offline `verifyLeaderboardPath` integrity, and fail-closed rejection on breaking schema/digest mutations.

### Changed
- Graduated Milestone 3 (`v1.0.0`) across `package.json`, `src/types.ts` (`PACKAGE_VERSION = '1.0.0'`), and `architecture/qa-11x-bench.calm.json` (`30/30` Vitest `99.00%` Stmts / `95.64%` Branch, `11/11` BATS `100%` `kcov`, Playwright WCAG 2.1 AA `4/4` `0` violations, `make qa-lab` `0.09s` `$0` offline Zero-Footprint).

## [0.3.0] - 2026-12-14

### Added
- **Approved EARS Specification & Enterprise Architecture (Milestone 1 `v0.2.0` + Milestone 2 `v0.3.0`):** Authored [`docs/specs/features/v020-lab-interop-and-enterprise.spec.md`](docs/specs/features/v020-lab-interop-and-enterprise.spec.md) (`SPEC-BENCH-V020-V030`) and valid FINOS CALM `1.2` architecture model at [`architecture/qa-11x-bench.calm.json`](architecture/qa-11x-bench.calm.json).
- **Unbiased Combinatorial `pass^k` Curve (`src/stats.ts`):** Added `unbiasedPassPowK` (`C(c, k) / C(n, k)`) and `computePassPowCurve` exposed as `pass_pow_curve` in `ArmSummary` (covering `k = 1..n` plus standardized `k = 1, 3, 5`, returning `null` when `k > n` without extrapolation) while preserving backward-compatible `pass_pow_k` and `pass_at_1`.
- **4-Metric Deterministic Paired 95% Bootstrap CIs (`src/stats.ts`):** Extended `ComparisonMetrics.bootstrap_ci` (`resamples: 1000`, fixed-seed LCG) to compute `mutation_killed_delta` and `duration_geomean_ratio` alongside `safe_pass_delta` and `cost_geomean_ratio`.
- **Per-Task Outcome & Failure-Taxonomy Breakdown (`src/stats.ts`, `src/registry.ts`, `src/renderer.ts`):** Added additive `task_breakdown[]` (`correct`, `safe`, `wrote_tests`, `mutation.status` counts, and failure taxonomy `incorrect`/`unsafe_only`/`no_passing_tests`/`mutant_survived`/`not_applicable`) to `LeaderboardEntry` and `dist/leaderboard.json` (`schema_version: "1.0.0"`, sealed inside `entry_sha256` and `index_sha256`) plus accessible `<details>` breakdown tables in `dist/index.html`.
- **Multi-Version `qa11x_version` Comparison & Dynamic Harness Filters (`src/renderer.ts`):** Replaced hardcoded harness `<option>` elements with dynamic options generated from `payload.filters.runners` (eliminating retired `'gemini'`) and added an accessible `#version-comparison` table comparing archived `qa11x_version` releases side by side.
- **Offline Leaderboard Integrity Subcommand (`src/registry.ts`, `src/cli.ts`, `scripts/bench.sh`):** Added `verify-leaderboard <path> [--json]` (and `--file <path>`) validating `dist/leaderboard.json` schema `"1.0.0"`, `total_runs`, `filters`, runner/suite enums, 64-hex `entry_sha256` digests, duplicate JSON keys, `SEC-PATH-01`, and canonical `index_sha256` offline.
- **Embedded Offline Laboratory (`tests/lab/`, `Makefile`):** Added trimodal fixtures (`virgin`, `nominal` `v1.2.0`, `degraded`), `6` adversarial mutants (using `*.badjson` for intentional duplicate keys), `tests/lab/verify-lab.mjs` wired to `make qa-lab` (`< 60s`, `$0` offline, Zero-Footprint), and separated `tests/lab/leaderboard.e2e.mjs` wired to `make qa-lab-e2e` (Playwright + Axe Dark/Light WCAG 2.1 AA with `shm_size: "1gb"`).
- Bilingual community governance files ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).

### Changed
- **`R4` `qa-11x-lab` `results.json` `v1.2.0` Interoperability (`src/validator.ts`, `src/types.ts`):** Aligned schema validation canonically to `"1.2.0"` (retaining read compatibility for `"1.1.0"` only when all `"1.2.0"` invariants hold), froze `RunnerKind` to `claude | codex | custom` (retiring phantom `'gemini'`), enforced conflict detection between `runs_per_task` and `runs_per_cell`, and verified per-cell 64-hex `arm_fingerprint` parity against root `arm_fingerprints`.
- **Enterprise Governance Upgrade:** Upgraded `.qa-11x.json` to `tier: "enterprise"` (`"ROADMAP.md": "enabled"`, `"architecture/qa-11x-bench.calm.json": "enabled"`, `roadmapPolicy: "living"`), fixed the `2` stale `github.com/sinfallas/qa-11x-*` repository links to `github.com/tecno-consultores/*`, synchronized the unified `10`-repository Ecosystem table in `README.{md,es.md}`, and graduated Milestones 1 (`v0.2.0`) and 2 (`v0.3.0`) out of `ROADMAP.{md,es.md}`.

### Security
- **Rule Zero Container Isolation (`docker-compose.qa.yml`):** Replaced `ipc: host` with `shm_size: "1gb"` on the `qa-e2e` Playwright service while maintaining `0` `/var/run/docker.sock` mounts and `scripts/bench.sh` mode `100755` (`QA-GIT-MODE-01`).
- **Expanded `SEC-06` Secret Redaction (`src/registry.ts`):** Extended `sanitizeString` with linear-time patterns scrubbing AWS (`AKIA`/`ASIA`), GCP OAuth (`ya29.`), SSH/PEM private keys, npm (`npm_`), Slack (`xox[baprs]-`), and GitLab (`glpat-`/`gldt-`/`glrt-`) tokens alongside bearer/API/JWT tokens and OS user-home directory paths.

## [0.1.0] - 2026-12-13

### Added
- Strict TypeScript benchmark observatory engine (`src/types.ts`, `src/validator.ts`, `src/stats.ts`, `src/registry.ts`, `src/renderer.ts`, `src/cli.ts`) enforcing `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`, and zero `any`.
- Cryptographic and methodological provenance validator rejecting missing `selftest_passed`, invalid 64-hex SHA-256 `arm_fingerprints`, unbalanced `AB`/`BA` execution order, duplicate JSON keys, path traversal (`SEC-PATH-01`), impossible metrics, and declared-vs-computed discrepancies `> 1e-4`.
- Independent deterministic statistical engine computing exact two-sided binomial sign-test `p_value`, `pass@1` & `pass^k`, geometric mean ratios (`cost_usd`, `duration_ms`), and fixed-seed paired 95% bootstrap confidence intervals.
- Versioned atomic registry (`results/index.json` in Virgin `runs: []` state + `results/runs/<run-id>.json`) with `SEC-06` local path/token redaction and deterministic `entry_sha256` / `index_sha256` verification.
- Self-contained, zero-CDN, WCAG 2.1 AA static HTML (`dist/index.html`) + `dist/leaderboard.json` generator with Dark/Light theme toggle, suite/harness/version filters, strict server-side HTML escaping, SHA-256 script CSP, and honest Virgin empty state.
- Rule Zero CLI wrapper (`scripts/bench.sh`, mode `100755`) executing offline inside digest-pinned non-root `sinfallas/base-node-ionic:26` plus opt-in `run-lab-ab` delegation to `../qa-11x-lab/benchmarks/agentic/run.mjs`.
- Full offline Docker QA infrastructure (`docker-compose.qa.yml`, `Makefile`, `lefthook.yml`, test-only `.github/workflows/ci.yml`), Vitest (`>= 95%`), Playwright + `@axe-core/playwright` E2E, and BATS + rootless `kcov` test suites.
