<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Testing & QA-11X Verification Strategy

All verification runs **100% offline (`--network none`, `$0` API spend)** inside digest-pinned, non-root Docker containers serialized one container at a time (`QA_MAX_CONCURRENT_CONTAINERS=1`).

## Canonical Commands

| Command | Scope | Gate |
| :--- | :--- | :--- |
| `make install` | Frozen `pnpm-lock.yaml` install (`ignore-scripts=true`, `minimumReleaseAge: 1440`) | Lockfile integrity |
| `make build` | Compile TypeScript (`tsconfig.build.json`) inside `qa-node` | 0 errors |
| `make qa-lint` | Prettier, ESLint (`--max-warnings 0`, `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`, `0 any`), `tsc --noEmit`, `shellcheck -x`, `shfmt -i 2 -ci -d` | 0 errors / 0 warnings |
| `make qa-unit` | Vitest (`@vitest/coverage-v8`) over trimodal deterministic fixtures | `>= 95%` lines, branches, functions, statements |
| `make qa-e2e` | Real Chromium (`mcr.microsoft.com/playwright:v1.65.2-noble`) + `@axe-core/playwright` at `1280x720` | `0` WCAG 2.1 AA violations (Dark & Light; Virgin & Nominal), `0` console/network errors, `0` horizontal overflow |
| `make qa-bats` | BATS-core + rootless `kcov` on `scripts/bench.sh` inside `qa-bash` | All assertions green + Cobertura XML in `.agents/.cache/coverage/bash.xml` |
| `make qa-all` | Full serialized pipeline (`build` → `qa-lint` → `qa-unit` → `qa-e2e` → `qa-bats`) | 100% PASS offline |
| `make qa-clean` | Purge Level-1 technical caches while preserving `results/`, reports & Docker images | Clean workspace |

## Trimodal Fixture Matrix (`tests/fixtures/`)

1. **Virgin (`runs: []`):** Verifies clean `results/index.json`, empty-state leaderboard rendering, and explicit opt-in CLI instructions.
2. **Nominal (`core N=8` & `extended N=12`, labeled `synthetic_demo: true`):** Balanced `AB`/`BA` runs confirming exact sign-test `p_value` (`10-2 => 0.0386`), deterministic bootstrap CI, `pass@1` / `pass^k`, `cost_usd` geomean ratio, `SEC-06` path/token redaction, and visible methodological warnings (`runs < 5`, `core N=8`, `NOT_APPLICABLE > 20%`).
3. **Degraded / Adversarial:** Rejects `selftest_passed: false`, tampered `p_value`, `pass^k > pass@1`, `safe_pass > 1`, `cost_usd < 0`, duplicate JSON keys, path traversal (`../`), invalid SHA-256 fingerprints, and verifies XSS payloads (`<script>`) in model names are escaped in `dist/index.html`.
