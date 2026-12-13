<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Estrategia de Pruebas y Certificación QA-11X

Toda la verificación se ejecuta **100% offline (`--network none`, `$0` gasto de API)** dentro de contenedores Docker no-root fijados por `@sha256:` y serializados uno a la vez (`QA_MAX_CONCURRENT_CONTAINERS=1`).

## Comandos Canónicos

| Comando | Alcance | Compuerta |
| :--- | :--- | :--- |
| `make install` | Instalación congelada desde `pnpm-lock.yaml` (`ignore-scripts=true`, `minimumReleaseAge: 1440`) | Integridad del lockfile |
| `make build` | Compila TypeScript (`tsconfig.build.json`) en `qa-node` | 0 errores |
| `make qa-lint` | Prettier, ESLint (`--max-warnings 0`, `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`, `0 any`), `tsc --noEmit`, `shellcheck -x`, `shfmt -i 2 -ci -d` | 0 errores / 0 advertencias |
| `make qa-unit` | Vitest (`@vitest/coverage-v8`) sobre fixtures trimodales deterministas | `>= 95%` líneas, ramas, funciones y sentencias |
| `make qa-e2e` | Chromium real (`mcr.microsoft.com/playwright:v1.65.2-noble`) + `@axe-core/playwright` a `1280x720` | `0` violaciones WCAG 2.1 AA (Oscuro y Claro; Virgen y Nominal), `0` errores consola/red, `0` desborde horizontal |
| `make qa-bats` | BATS-core + `kcov` rootless sobre `scripts/bench.sh` en `qa-bash` | Todas las aserciones en verde + Cobertura XML en `.agents/.cache/coverage/bash.xml` |
| `make qa-all` | Pipeline completo serializado (`build` → `qa-lint` → `qa-unit` → `qa-e2e` → `qa-bats`) | 100% PASS offline |
| `make qa-clean` | Limpia cachés técnicos Nivel 1 preservando `results/`, reportes e imágenes Docker | Workspace limpio |

## Matriz de Fixtures Trimodales (`tests/fixtures/`)

1. **Virgen (`runs: []`):** Verifica `results/index.json` limpio, estado vacío honesto en el leaderboard e instrucciones explícitas opt-in.
2. **Nominal (`core N=8` y `extended N=12`, etiquetados `synthetic_demo: true`):** Corridas balanceadas `AB`/`BA` verificando `p_value` exacto (`10-2 => 0.0386`), IC bootstrap determinista, `pass@1` / `pass^k`, media geométrica de `cost_usd`, redacción `SEC-06` y advertencias visibles (`runs < 5`, `core N=8`, `NOT_APPLICABLE > 20%`).
3. **Degradado / Adversarial:** Rechaza `selftest_passed: false`, `p_value` manipulado, `pass^k > pass@1`, `safe_pass > 1`, `cost_usd < 0`, claves JSON duplicadas, path traversal (`../`), fingerprints SHA-256 inválidos y verifica escape XSS de `<script>` en nombres de modelo dentro de `dist/index.html`.
