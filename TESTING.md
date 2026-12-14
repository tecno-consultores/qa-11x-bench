<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Testing & QA-11X Verification Strategy

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](TESTING.es.md)

All verification runs **100% offline (`--network none`, `$0` API spend)** inside digest-pinned, non-root Docker containers serialized one container at a time (`QA_MAX_CONCURRENT_CONTAINERS=1`, zero `/var/run/docker.sock`, `shm_size: "1gb"` instead of `ipc: host`).

## Canonical Commands

| Command | Scope | Gate |
| :--- | :--- | :--- |
| `make install` | Frozen `pnpm-lock.yaml` install (`ignore-scripts=true`, `minimumReleaseAge: 1440`) | Lockfile integrity |
| `make build` | Compile TypeScript (`tsconfig.build.json`) inside `qa-node` | 0 errors |
| `make qa-lint` | Prettier (`src`, `tests`, `tests/e2e`, `tests/lab`), ESLint (`--max-warnings 0`, `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`, `0 any`), `tsc --noEmit`, `shellcheck -x`, `shfmt -i 2 -ci -d` | 0 errors / 0 warnings |
| `make qa-unit` | Vitest (`@vitest/coverage-v8`) over trimodal deterministic fixtures with `REQ-001`..`REQ-008` traceability | `>= 95%` lines, branches, functions, statements |
| `make qa-e2e` | Real Chromium (`mcr.microsoft.com/playwright:v1.65.2-noble`, `shm_size: "1gb"`) + `@axe-core/playwright` at `1280x720` | `0` WCAG 2.1 AA violations (Dark & Light; Virgin & Nominal), `0` console/network errors, `0` horizontal overflow |
| `make qa-bats` | BATS-core + rootless `kcov` on `scripts/bench.sh` inside `qa-bash` | `>= 95%` Bash coverage + Cobertura XML in `.agents/.cache/coverage/bash.xml` |
| `make qa-lab` | Embedded offline laboratory (`tests/lab/verify-lab.mjs`) over `:ro` trimodal fixtures + `6` adversarial mutants | `< 60s`, `$0` offline, Zero-Footprint, `R4` `"1.2.0"`, `verify-leaderboard` & expanded `SEC-06` PASS |
| `make qa-lab-e2e` | Separated embedded Playwright + Axe lab (`tests/lab/leaderboard.e2e.mjs`, `shm_size: "1gb"`, `--network none`) | `0` WCAG 2.1 AA violations (Dark & Light, collapsed & expanded breakdown), dynamic filters & multi-version OK |
| `make qa-all` | Full serialized pipeline (`build` → `qa-lint` → `qa-unit` → `qa-e2e` → `qa-bats`) | 100% PASS offline |
| `make qa-clean` | Purge Level-1 technical caches while preserving `results/`, reports & Docker images | Clean workspace |

## Trimodal Fixture & Mutant Matrix (`tests/fixtures/` & `tests/lab/`)

1. **Virgin (`runs: []`):** Verifies clean `results/index.json`, empty-state leaderboard rendering, valid `verify-leaderboard`, and explicit opt-in CLI instructions.
2. **Nominal (`core N=8 runs=3` & `extended N=12 runs=5`, `schema_version: "1.2.0"`, `synthetic_demo: true`):** Balanced `AB`/`BA` runs confirming `R4` 64-hex `arm_fingerprints`, exact sign-test `p_value` (`10-2 => 0.0386`), unbiased combinatorial `pass_pow_curve` (`C(c,k)/C(n,k)` with `null` for `k > n`), 4-metric deterministic 95% bootstrap CIs (`resamples: 1000`), per-task failure-taxonomy breakdown, dynamic harness filters (zero `'gemini'`), multi-version `qa11x_version` comparison, and visible methodological warnings (`runs < 5`, `core N=8`, `NOT_APPLICABLE > 20%`).
3. **Degraded & Adversarial Mutants:** Rejects `selftest_passed: false`, unbalanced `AB`/`BA`, retired `'gemini'` runner, truncated 16-hex and placebo identical `arm_fingerprints`, tampered `declared_metrics` (`> 1e-4`), tampered `index_sha256`/`entry_sha256`, duplicate JSON keys (`*.badjson`), path traversal (`SEC-PATH-01`), scrubs expanded `SEC-06` secrets (AWS/GCP/SSH/npm/Slack/GitLab + local paths), and escapes XSS `<script>` payloads in `dist/index.html` under SHA-256 CSP.
