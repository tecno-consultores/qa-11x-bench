<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Changelog

All notable changes to `qa-11x-bench` are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Bilingual community governance files ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).

## [0.1.0] - 2026-12-13

### Added
- Strict TypeScript benchmark observatory engine (`src/types.ts`, `src/validator.ts`, `src/stats.ts`, `src/registry.ts`, `src/renderer.ts`, `src/cli.ts`) enforcing `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`, and zero `any`.
- Cryptographic and methodological provenance validator rejecting missing `selftest_passed`, invalid 64-hex SHA-256 `arm_fingerprints`, unbalanced `AB`/`BA` execution order, duplicate JSON keys, path traversal (`SEC-PATH-01`), impossible metrics, and declared-vs-computed discrepancies `> 1e-4`.
- Independent deterministic statistical engine computing exact two-sided binomial sign-test `p_value`, `pass@1` & `pass^k`, geometric mean ratios (`cost_usd`, `duration_ms`), and fixed-seed paired 95% bootstrap confidence intervals.
- Versioned atomic registry (`results/index.json` in Virgin `runs: []` state + `results/runs/<run-id>.json`) with `SEC-06` local path/token redaction and deterministic `entry_sha256` / `index_sha256` verification.
- Self-contained, zero-CDN, WCAG 2.1 AA static HTML (`dist/index.html`) + `dist/leaderboard.json` generator with Dark/Light theme toggle, suite/harness/version filters, strict server-side HTML escaping, SHA-256 script CSP, and honest Virgin empty state.
- Rule Zero CLI wrapper (`scripts/bench.sh`, mode `100755`) executing offline inside digest-pinned non-root `sinfallas/base-node-ionic:26` plus opt-in `run-lab-ab` delegation to `../qa-11x-lab/benchmarks/agentic/run.mjs`.
- Full offline Docker QA infrastructure (`docker-compose.qa.yml`, `Makefile`, `lefthook.yml`, test-only `.github/workflows/ci.yml`), Vitest (`>= 95%`), Playwright + `@axe-core/playwright` E2E, and BATS + rootless `kcov` test suites.
