<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Registro de Cambios (Changelog)

Todos los cambios notables de `qa-11x-bench` se documentan en este archivo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) y [Versionado Semántico](https://semver.org/lang/es/).

## [Unreleased]

### Añadido
- Documentos bilingües de gobernanza comunitaria ([`CONTRIBUTING.md`](CONTRIBUTING.md) / [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) y [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) / [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md)).

## [0.1.0] - 2026-12-13

### Añadido
- Motor estricto TypeScript del observatorio de benchmarks (`src/types.ts`, `src/validator.ts`, `src/stats.ts`, `src/registry.ts`, `src/renderer.ts`, `src/cli.ts`) cumpliendo `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15` y cero `any`.
- Validador criptográfico y metodológico que rechaza `selftest_passed` falso/ausente, `arm_fingerprints` SHA-256 inválidos, orden `AB`/`BA` desbalanceado, claves JSON duplicadas, path traversal (`SEC-PATH-01`), métricas imposibles y discrepancias declaradas vs. recalculadas `> 1e-4`.
- Motor estadístico independiente y determinista con prueba binomial exacta de signos de dos colas (`p_value`), `pass@1` y `pass^k`, razones de media geométrica (`cost_usd`, `duration_ms`) e IC 95% bootstrap pareado con semilla fija.
- Registro atómico versionado (`results/index.json` en estado Virgen `runs: []` + `results/runs/<run-id>.json`) con redacción `SEC-06` de rutas locales/tokens y verificación determinista de `entry_sha256` e `index_sha256`.
- Generador estático autocontenido WCAG 2.1 AA (`dist/index.html` + `dist/leaderboard.json`) sin CDNs ni `innerHTML`, con toggle accesible `Dark | Light`, filtros por suite/harness/versión, escape HTML estricto, CSP con hash SHA-256 y estado vacío Virgen honesto.
- Wrapper Rule Zero (`scripts/bench.sh`, modo `100755`) que ejecuta offline en `sinfallas/base-node-ionic:26` no-root fijado por digest, más comando opt-in `run-lab-ab` delegado a `../qa-11x-lab/benchmarks/agentic/run.mjs`.
- Infraestructura completa de QA offline en Docker (`docker-compose.qa.yml`, `Makefile`, `lefthook.yml`, `.github/workflows/ci.yml` solo pruebas), suites Vitest (`>= 95%`), Playwright + `@axe-core/playwright` E2E y BATS + `kcov` rootless.
