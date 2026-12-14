<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Estrategia de Pruebas y Certificación QA-11X

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](TESTING.md) · **Español (Espejo 1:1)**

Toda la verificación se ejecuta **100% offline (`--network none`, `$0` gasto de API)** dentro de contenedores Docker no-root fijados por `@sha256:` y serializados uno a la vez (`QA_MAX_CONCURRENT_CONTAINERS=1`, cero `/var/run/docker.sock`, `shm_size: "1gb"` en lugar de `ipc: host`).

## Comandos Canónicos

| Comando | Alcance | Compuerta |
| :--- | :--- | :--- |
| `make install` | Instalación congelada desde `pnpm-lock.yaml` (`ignore-scripts=true`, `minimumReleaseAge: 1440`) | Integridad del lockfile |
| `make build` | Compila TypeScript (`tsconfig.build.json`) en `qa-node` | 0 errores |
| `make qa-lint` | Prettier (`src`, `tests`, `tests/e2e`, `tests/lab`), ESLint (`--max-warnings 0`, `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`, `0 any`), `tsc --noEmit`, `shellcheck -x`, `shfmt -i 2 -ci -d` | 0 errores / 0 advertencias |
| `make qa-unit` | Vitest (`@vitest/coverage-v8`) sobre fixtures trimodales deterministas con trazabilidad `REQ-001`..`REQ-008` | `>= 95%` líneas, ramas, funciones y sentencias |
| `make qa-e2e` | Chromium real (`mcr.microsoft.com/playwright:v1.65.2-noble`, `shm_size: "1gb"`) + `@axe-core/playwright` a `1280x720` | `0` violaciones WCAG 2.1 AA (Oscuro y Claro; Virgen y Nominal), `0` errores consola/red, `0` desborde horizontal |
| `make qa-bats` | BATS-core + `kcov` rootless sobre `scripts/bench.sh` en `qa-bash` | `>= 95%` cobertura Bash + Cobertura XML en `.agents/.cache/coverage/bash.xml` |
| `make qa-lab` | Laboratorio offline embebido (`tests/lab/verify-lab.mjs`) sobre fixtures `:ro` trimodales + `6` mutantes adversarios | `< 60s`, `$0` offline, Zero-Footprint, `R4` `"1.2.0"`, `verify-leaderboard` y `SEC-06` ampliado PASS |
| `make qa-lab-e2e` | Laboratorio separado Playwright + Axe (`tests/lab/leaderboard.e2e.mjs`, `shm_size: "1gb"`, `--network none`) | `0` violaciones WCAG 2.1 AA (Oscuro/Claro, desglose colapsado y expandido), filtros dinámicos y multi-versión OK |
| `make qa-all` | Pipeline completo serializado (`build` → `qa-lint` → `qa-unit` → `qa-e2e` → `qa-bats`) | 100% PASS offline |
| `make qa-clean` | Limpia cachés técnicos Nivel 1 preservando `results/`, reportes e imágenes Docker | Workspace limpio |

## Matriz de Fixtures Trimodales y Mutantes (`tests/fixtures/` y `tests/lab/`)

1. **Virgen (`runs: []`):** Verifica `results/index.json` limpio, estado vacío honesto en el leaderboard, `verify-leaderboard` válido e instrucciones explícitas opt-in.
2. **Nominal (`core N=8 runs=3` y `extended N=12 runs=5`, `schema_version: "1.2.0"`, `synthetic_demo: true`):** Corridas balanceadas `AB`/`BA` verificando `arm_fingerprints` 64-hex `R4`, `p_value` exacto (`10-2 => 0.0386`), curva combinatoria insesgada `pass_pow_curve` (`C(c,k)/C(n,k)` con `null` si `k > n`), 4 IC 95% bootstrap pareados deterministas (`resamples: 1000`), desglose de taxonomía por tarea, filtros dinámicos de harness (cero `'gemini'`), comparación multi-versión por `qa11x_version` y advertencias visibles (`runs < 5`, `core N=8`, `NOT_APPLICABLE > 20%`).
3. **Degradado y Mutantes Adversarios:** Rechaza `selftest_passed: false`, orden `AB`/`BA` desbalanceado, runner retirado `'gemini'`, `arm_fingerprints` truncados a 16-hex o placebo idénticos, `declared_metrics` manipulados (`> 1e-4`), `index_sha256`/`entry_sha256` alterados, claves JSON duplicadas (`*.badjson`), path traversal (`SEC-PATH-01`), redacta tokens `SEC-06` ampliados (AWS/GCP/SSH/npm/Slack/GitLab + rutas locales) y escapa payloads XSS `<script>` en `dist/index.html` bajo CSP por `sha256`.
