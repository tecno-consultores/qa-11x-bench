<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Registro de Cambios (Changelog)

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](CHANGELOG.md) · **Español (Espejo 1:1)**

Todos los cambios notables de `qa-11x-bench` se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

### Cambiado
- **Sincronización del Constructor AST Graphify (`scripts/actualizar-grafos-graphify.sh`):** Sincronizado el constructor AST canónico con `qa-testing-blueprints` (detección de cambios en `*.astro`/`*.razor`/`*.cshtml` y exclusión de cachés `.astro`/`.react-router`/`.tanstack`).

## [1.1.0] - 2026-12-24

### Añadido
- **Paridad Aditiva R4 para Runner `gemini` (`SPEC-BENCH-V110-R4-GEMINI`, `src/types.ts`, `src/validator/runValidator.ts`, `src/registry/leaderboardVerifier.ts`, `schemas/{results-index,leaderboard}.v1.schema.json`, `tests/`):** Ampliados `RunnerKind` y los esquemas congelados `1.0.0` Draft 2020-12 de `["claude", "codex", "custom"]` a `["claude", "codex", "gemini", "custom"]`, conservando filtros dinámicos solo sobre runners archivados, `results/index.json` Virgen honesto (`runs: []`) y rechazo fail-closed de runners desconocidos.

## [1.0.3] - 2026-12-24

### Corregido
- **Formato Prettier en CI (`tests/e2e/leaderboard.e2e.mjs`, `tests/lab/leaderboard.e2e.mjs`, `tests/lab/run-lab.mjs`):** Formateados los 3 scripts de prueba con Prettier para pasar `qa-lint` (`format:check`) y sincronizado el historial entregado en `ROADMAP.{md,es.md}`.

## [1.0.2] - 2026-12-22

### Seguridad, UI Responsiva y Laboratorio (Remediación Auditoría 2026-12-22)
- **Guardias de Parser, Almacén Atómico y Rutas (`CON-23`):** Añadido `resolveRealOrParent` con recorrido de ancestros, rechazo de `__proto__`/`constructor`/`prototype` + `MAX_JSON_DEPTH = 128` en `jsonAndPaths.ts`, escrituras atómicas `O_CREAT|O_EXCL` + redacción ampliada en `store.ts` y `MAX_LEADERBOARD_BYTES = 16 MiB` en `leaderboardVerifier.ts`.
- **Corrección Móvil, E2E y `QA-LAB-11X-STD`:** Corregido desbordamiento horizontal móvil (`375px`) en `src/renderer/stylesheet.ts` (`.mono`, `.command-card`, `.footer-inner`), ampliado Playwright E2E/Lab a `375/768/1440px` + `UI-11X-01`, añadidos `lighthouserc.cjs`, `.agents/boundaries.json`, `scripts/actualizar-grafos-graphify.sh`, alcance Stryker ampliado y laboratorio `QA-LAB-11X-STD` de 5 escenarios (`tests/lab/run-lab.mjs --json`).

## [1.0.1] - 2026-12-18

### Añadido
- **Estabilización Ola 5.5 (`v1.2.1`, `M-04`, `M-05`, `M-07`):**
  - Activadas pruebas de mutación L08 con Stryker (`stryker.conf.json` emitiendo `StrykerOutput/mutation.html`, `qa-mutation` con shim `/proc` `ps`, **`MSI=84.28%`**) ANTES de modularizar los monolitos `VIBE-ARCH-004` (`renderer.ts`, `validator.ts`, `stats.ts`, `registry.ts` -> módulos cohesivos `src/{renderer,validator,stats,registry}/*` todos `<= 438L`).
  - Aplicado ordenamiento determinista por punto de código (`M-04`), actualizado `architecture/qa-11x-bench.calm.json` a `QA-11X v3.23` y regenerado Graphify AST (`32/32` Vitest `99.26%/95.67%`, `qa-lab` `0.08s`, `634` nodos / `0` violaciones).
- **Mandato #5 — Economía Estricta de Tokens para Agentes IA (`QA-AI-TOKEN-ECON-01`, `src/cli.ts`, `tests/lab/verify-lab.mjs`, `tests/registry_renderer_cli.unit.ts`):**
  - Migrada la salida CLI `--json` a JSON compacto minificado libre de ANSI (`PASS <= 2 KB`) con truncamiento acotado de `errors`/`runs`/`warnings` (`--limit` por defecto `20`, opt-in `--full`, `truncated: true`, `remaining: N`, `FAIL <= 8 KB`) sin alterar `results/index.json` ni `leaderboard.json` en disco.
  - Añadidas aserciones offline `QA-AI-TOKEN-ECON-01` (`PASS <= 2 KB`, `FAIL` masivo `<= 8 KB`, `0` ANSI, `llms.txt <= 4 KB`, `AGENTS.md <= 8 KB`) en `tests/lab/verify-lab.mjs`.

## [1.0.0] - 2026-12-15

### Añadido
- Esquemas JSON Draft 2020-12 congelados bajo `schemas/`: `results-index.v1.schema.json` (`schema_version: "1.0.0"`, digests canónicos `index_sha256` y `entry_sha256`) y `leaderboard.v1.schema.json` (`schema_version: "1.0.0"`, `filters`, `task_breakdown`, `warnings`, `synthetic_demo`).
- Suite unitaria offline de congelación `v1.0.0` (`tests/v100-contract-freeze.unit.test.ts`) validando paridad de esquemas Draft 2020-12, registro Virgen honesto `results/index.json` (`runs: []`), integridad offline `verifyLeaderboardPath` y rechazo fail-closed ante mutaciones de esquema o digest.

### Cambiado
- Graduado el Hito 3 (`v1.0.0`) en `package.json`, `src/types.ts` (`PACKAGE_VERSION = '1.0.0'`) y `architecture/qa-11x-bench.calm.json` (`30/30` Vitest `99.00%` Stmts / `95.64%` Branch, `11/11` BATS `100%` `kcov`, Playwright WCAG 2.1 AA `4/4` `0` violaciones, `make qa-lab` `0.09s` `$0` offline Zero-Footprint).

## [0.3.0] - 2026-12-14

### Añadido
- **Especificación EARS Aprobada y Arquitectura Enterprise (Hito 1 `v0.2.0` + Hito 2 `v0.3.0`):** Publicada [`docs/specs/features/v020-lab-interop-and-enterprise.spec.md`](docs/specs/features/v020-lab-interop-and-enterprise.spec.md) (`SPEC-BENCH-V020-V030`) y el modelo formal FINOS CALM `1.2` en [`architecture/qa-11x-bench.calm.json`](architecture/qa-11x-bench.calm.json).
- **Curva Combinatoria Insesgada `pass^k` (`src/stats.ts`):** Añadidos `unbiasedPassPowK` (`C(c, k) / C(n, k)`) y `computePassPowCurve` expuestos como `pass_pow_curve` en `ArmSummary` (cubriendo `k = 1..n` más `k = 1, 3, 5` estandarizados, devolviendo `null` si `k > n` sin extrapolar) preservando `pass_pow_k` y `pass_at_1` retrocompatibles.
- **IC 95% Bootstrap Pareados Deterministas para 4 Métricas (`src/stats.ts`):** Ampliado `ComparisonMetrics.bootstrap_ci` (`resamples: 1000`, LCG determinista) para cubrir `mutation_killed_delta` y `duration_geomean_ratio` junto con `safe_pass_delta` y `cost_geomean_ratio`.
- **Desglose por Tarea y Taxonomía de Fallos (`src/stats.ts`, `src/registry.ts`, `src/renderer.ts`):** Añadido `task_breakdown[]` aditivo (`correct`, `safe`, `wrote_tests`, conteos `mutation.status` y taxonomía `incorrect`/`unsafe_only`/`no_passing_tests`/`mutant_survived`/`not_applicable`) en `LeaderboardEntry` y `dist/leaderboard.json` (`schema_version: "1.0.0"`, sellado dentro de `entry_sha256` e `index_sha256`), más paneles accesibles `<details>` en `dist/index.html`.
- **Comparación Multi-Versión `qa11x_version` y Filtros Dinámicos de Harness (`src/renderer.ts`):** Sustituidas las opciones fijas de harness por `<option>` generados dinámicamente desde `payload.filters.runners` (eliminando `'gemini'` retirado) y añadida la tabla accesible `#version-comparison` comparando versiones archivadas de `qa11x_version`.
- **Subcomando Offline de Integridad (`src/registry.ts`, `src/cli.ts`, `scripts/bench.sh`):** Añadido `verify-leaderboard <path> [--json]` (y `--file <path>`) validando esquema `"1.0.0"`, `total_runs`, `filters`, enums de runner/suite, digests `entry_sha256` de 64-hex, claves JSON duplicadas, `SEC-PATH-01` e integridad canónica `index_sha256` en modo offline.
- **Laboratorio Offline Embebido (`tests/lab/`, `Makefile`):** Añadidos fixtures trimodales (`virgin`, `nominal` `v1.2.0`, `degraded`), `6` mutantes adversarios (usando `*.badjson` para claves duplicadas intencionales), `tests/lab/verify-lab.mjs` cableado a `make qa-lab` (`< 60s`, `$0` offline, Zero-Footprint) y `tests/lab/leaderboard.e2e.mjs` separado en `make qa-lab-e2e` (Playwright + Axe WCAG 2.1 AA Oscuro/Claro con `shm_size: "1gb"`).
- Documentos bilingües de gobernanza comunitaria ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) y [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).

### Cambiado
- **Interoperabilidad `R4` `qa-11x-lab` `results.json` `v1.2.0` (`src/validator.ts`, `src/types.ts`):** Alineada la validación canónicamente a `"1.2.0"` (manteniendo lectura compatible con `"1.1.0"` solo si cumple todas las invariantes `"1.2.0"`), congelado `RunnerKind` a `claude | codex | custom` (retirando `'gemini'` fantasma), añadida detección de conflicto entre `runs_per_task` y `runs_per_cell`, y verificada la paridad de `arm_fingerprint` de 64-hex por celda frente a `arm_fingerprints` en raíz.
- **Actualización de Gobernanza Enterprise:** Actualizado `.qa-11x.json` a `tier: "enterprise"` (`"ROADMAP.md": "enabled"`, `"architecture/qa-11x-bench.calm.json": "enabled"`, `roadmapPolicy: "living"`), corregidos los `2` enlaces obsoletos `github.com/sinfallas/qa-11x-*` hacia `github.com/tecno-consultores/*`, sincronizada la tabla unificada de `10` repositorios en `README.{md,es.md}` y graduados los Hitos 1 (`v0.2.0`) y 2 (`v0.3.0`) fuera de `ROADMAP.{md,es.md}`.

### Seguridad
- **Aislamiento de Contenedores Regla Cero (`docker-compose.qa.yml`):** Reemplazado `ipc: host` por `shm_size: "1gb"` en el servicio Playwright `qa-e2e`, manteniendo `0` montajes `/var/run/docker.sock` y modo `100755` en `scripts/bench.sh` (`QA-GIT-MODE-01`).
- **Redacción `SEC-06` Ampliada (`src/registry.ts`):** Extendido `sanitizeString` con patrones de tiempo lineal para redactar tokens AWS (`AKIA`/`ASIA`), OAuth GCP (`ya29.`), llaves privadas SSH/PEM, npm (`npm_`), Slack (`xox[baprs]-`) y GitLab (`glpat-`/`gldt-`/`glrt-`) además de tokens Bearer/API/JWT y rutas de directorio de usuario del SO.

## [0.1.0] - 2026-12-13

### Añadido
- Motor estricto TypeScript del observatorio de benchmarks (`src/types.ts`, `src/validator.ts`, `src/stats.ts`, `src/registry.ts`, `src/renderer.ts`, `src/cli.ts`) cumpliendo `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15` y cero `any`.
- Validador criptográfico y metodológico que rechaza `selftest_passed` falso/ausente, `arm_fingerprints` SHA-256 inválidos, orden `AB`/`BA` desbalanceado, claves JSON duplicadas, path traversal (`SEC-PATH-01`), métricas imposibles y discrepancias declaradas vs. recalculadas `> 1e-4`.
- Motor estadístico independiente y determinista con prueba binomial exacta de signos de dos colas (`p_value`), `pass@1` y `pass^k`, razones de media geométrica (`cost_usd`, `duration_ms`) e IC 95% bootstrap pareado con semilla fija.
- Registro atómico versionado (`results/index.json` en estado Virgen `runs: []` + `results/runs/<run-id>.json`) con redacción `SEC-06` de rutas locales/tokens y verificación determinista de `entry_sha256` e `index_sha256`.
- Generador estático autocontenido WCAG 2.1 AA (`dist/index.html` + `dist/leaderboard.json`) sin CDNs ni `innerHTML`, con toggle accesible `Dark | Light`, filtros por suite/harness/versión, escape HTML estricto, CSP con hash SHA-256 y estado vacío Virgen honesto.
- Wrapper Rule Zero (`scripts/bench.sh`, modo `100755`) que ejecuta offline en `sinfallas/base-node-ionic:26` no-root fijado por digest, más comando opt-in `run-lab-ab` delegado a `../qa-11x-lab/benchmarks/agentic/run.mjs`.
- Infraestructura completa de QA offline en Docker (`docker-compose.qa.yml`, `Makefile`, `lefthook.yml`, `.github/workflows/ci.yml` solo pruebas), suites Vitest (`>= 95%`), Playwright + `@axe-core/playwright` E2E y BATS + `kcov` rootless.
