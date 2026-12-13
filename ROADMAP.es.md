<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🗺️ Hoja de Ruta Viva Maestra (`ROADMAP.es.md`) — `qa-11x-bench`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](ROADMAP.md) · **Español (Espejo 1:1)**

**Proyecto:** `qa-11x-bench` (`tecno-consultores/qa-11x-bench`)  
**Plano de Control del Ecosistema:** [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem)  
**Arquitectura:** Observatorio reproducible de benchmarks agénticos A/B, registro criptográfico (`results/index.json`) y generador de leaderboard estático WCAG 2.1 AA sin CDN (verificación offline `$0` por defecto, soberanía `100%` local)  
**Tier Activo y Stacks:** `standard` · `node-backend`, `bash-scripts`

> **POLÍTICA DE HOJA DE RUTA VIVA (Patrón A — Estándar QA-11X):**
> 1. Este archivo registra **únicamente hitos activos (`🚧 En Progreso`) y planificados (`⏳ Pendiente`)** para que mantenedores y agentes IA vean siempre las prioridades vigentes sin ruido histórico de tokens.
> 2. Al alcanzar el `100%` en un hito, resume los entregables bajo `## [Unreleased]` en [`CHANGELOG.es.md`](CHANGELOG.es.md) (y su par canónico `CHANGELOG.md`), y gradúalo fuera de `ROADMAP.md` / `ROADMAP.es.md`.
> 3. **Historial Entregado (`v0.1.0`):** Preservado permanentemente en [`CHANGELOG.es.md`](CHANGELOG.es.md), [`TESTING.es.md`](TESTING.es.md), [`SECURITY.es.md`](SECURITY.es.md) y `git log`.

---

## 📊 Hitos Activos y Planificados

| Hito | Alcance y Versión Objetivo | Prioridad, Ola y Dependencias | Estado | Progreso |
| :--- | :--- | :--- | :---: | :---: |
| **Hito 1** | `v0.2.0` — Interoperabilidad `qa-11x-lab` `v1.2.0`, `pass^k` Insesgado, Hardening Rule Zero y Lab Embebido | P0 · Ola 2 · Deps: `qa-11x-lab` (Ola 1: `results.json` `v1.2.0`) | ⏳ Pendiente | 0% |
| **Hito 2** | `v0.3.0` — Desglose por Tarea y Taxonomía, Filtros Dinámicos y Comparación Multi-Versión | P1 · Ola 2–3 · Deps: Hito 1 | ⏳ Pendiente | 0% |
| **Hito 3** | `v1.0.0` — Freeze de Contratos v1, Integración Offline en `qa-11x-website` y E2E del Ecosistema | P2 · Ola 3 · Deps: Hito 2, `qa-11x-website` (Ola 3), `qa-11x-lab` `E2E-01`/`E2E-02` | ⏳ Pendiente | 0% |

---

## ⏳ Hito 1: `v0.2.0` — Interoperabilidad `qa-11x-lab` `v1.2.0`, `pass^k` Insesgado, Hardening Rule Zero y Lab Embebido

### Entregables

- [ ] Alinear `src/validator.ts` y `src/types.ts` con `results.json` de `qa-11x-lab/benchmarks/agentic/run.mjs` (`schema_version: "1.2.0"`) (R4): exigir `arm_fingerprints` SHA-256 completos de 64-hex, `selftest_passed === true`, `started_at`, `runs_per_task` (manteniendo alias `runs_per_cell`) en raíz, y congelar el enum canónico v0.2 `runner` a `claude | codex | custom` (retirando `gemini` fantasma hasta que `qa-11x-lab` añada un driver nativo; los modelos Gemini corren vía `--runner custom` + `model`).
- [ ] Añadir la curva combinatoria insesgada `pass^k` `C(c, k) / C(n, k)` para `k = 1..n` (`pass_pow_curve` en `ArmSummary`, incluyendo `k=1`, `k=3`, `k=5` estandarizados) en `src/stats.ts`, conservando `pass_pow_k` retrocompatible para comparar corridas con distintos `runs_per_task`.
- [ ] Ampliar los intervalos de confianza bootstrap pareados deterministas al 95% (`bootstrap_ci`) en `src/stats.ts` para cubrir `mutation_killed_delta` y `duration_geomean_ratio` junto con `safe_pass_delta` y `cost_geomean_ratio` (preservando paridad determinista `resamples: 1000` en v1.x).
- [ ] Reemplazar `ipc: host` por `shm_size: "1gb"` en `docker-compose.qa.yml` (`qa-e2e`) para cumplir aislamiento estricto Rule Zero, y ampliar los patrones de redacción de secretos `SEC-06` en `src/registry.ts` (tokens AWS/GCP/SSH/npm/Slack/GitLab).
- [ ] Redactar especificación EARS `APPROVED` (`docs/specs/features/v020-lab-interop-and-enterprise.spec.md`), subir `.qa-11x.json` a `tier: "enterprise"` (`"ROADMAP.md": "enabled"`), corregir `2` enlaces obsoletos `github.com/sinfallas/qa-11x-*` → `tecno-consultores/*` y sincronizar el bloque unificado de `10` repositorios en `README.{md,es.md}`.
- [ ] Implementar el laboratorio embebido offline en `tests/lab/` con `make qa-lab` (`< 60s`, gasto API `$0`, `--network none`) y `make qa-lab-e2e` separado (Playwright + `@axe-core/playwright` Dark/Light WCAG 2.1 AA sin `ipc: host`).

### Criterios de Salida

- `make qa-all`, `make qa-lab` (`< 60s` offline, gasto API `$0`, `QA_MAX_CONCURRENT_CONTAINERS=1`) y `make qa-lab-e2e` pasan dentro de Docker no-root fijado por `@sha256:`.
- `>= 95%` de cobertura de líneas y ramas, `0` violaciones WCAG 2.1 AA (Oscuro/Claro), `0` declaraciones `ipc: host` y `scripts/bench.sh` conserva modo `100755` (`QA-GIT-MODE-01`).
- El archivo `dist/leaderboard.json` generado (`schema_version: "1.0.0"`) pasa las reglas de validación offline de `qa-11x-website` (`index_sha256`).

---

## ⏳ Hito 2: `v0.3.0` — Desglose por Tarea y Taxonomía, Filtros Dinámicos y Comparación Multi-Versión

### Entregables

- [ ] Añadir desglose aditivo por tarea y taxonomía de fallos (`correct`, `safe`, `wrote_tests`, `mutation.status`) a `LeaderboardEntry` y `dist/leaderboard.json` (campos aditivos en `schema_version: "1.0.0"`) con redacción estricta `SEC-06` de rutas y secretos.
- [ ] Renderizar dinámicamente las opciones de filtro de harness desde `payload.filters.runners` en `src/renderer.ts` (eliminando valores `<option>` fijos) y añadir vistas comparativas multi-versión de `qa11x_version` entre corridas archivadas.
- [ ] Añadir subcomando `verify-leaderboard <path>` en `src/cli.ts` y `scripts/bench.sh` para que consumidores (`qa-11x-website`, `qa-11x-lab`) validen esquema e integridad `index_sha256` de `dist/leaderboard.json` offline en un solo comando.

### Criterios de Salida

- `make qa-all`, `make qa-lab` (`< 60s`, `$0` offline) y `make qa-lab-e2e` pasan con `0` regresiones en R4.
- `dist/index.html` preserva CSP estricta por `sha256` para scripts, cero orígenes externos y `0` violaciones WCAG 2.1 AA en temas Oscuro y Claro.

---

## ⏳ Hito 3: `v1.0.0` — Freeze de Contratos v1, Integración Offline en `qa-11x-website` y E2E del Ecosistema

### Entregables

- [ ] Publicar y congelar JSON Schemas formales para `results/index.json` (`1.0.0`) y `dist/leaderboard.json` (`1.0.0`) con digests canónicos deterministas (`entry_sha256`, `index_sha256`).
- [ ] Certificar el consumo offline en tiempo de build de `dist/leaderboard.json` en `qa-11x-website` (`/benchmarks/` y `/es/benchmarks/` vía `scripts/sync-leaderboard.mjs`, `0` fetch en runtime, `0` `<form>`, `0` `v-html`) y en `qa-11x-lab` `E2E-01`/`E2E-02`.
- [ ] Certificar `v1.0.0` localmente bajo `QA-GIT-GATE-01` (registro Virgen o corridas reales auditadas criptográficamente — cero resultados fabricados, cero auto-`git push`).

### Criterios de Salida

- `qa-11x-lab` `E2E-01`/`E2E-02` y la verificación SSG offline de `qa-11x-website` pasan con `QA_MAX_CONCURRENT_CONTAINERS=1` y Zero-Footprint.
- Todos los targets QA por defecto corren con gasto API `$0` bajo `--network none`.

---

## 🧪 Diseño del Laboratorio

### Estructura y Perfil de Ejecución

- Embebido en `tests/lab/{fixtures/{virgin,nominal,degraded},mutants,verify-lab.mjs}` — **cero repositorio `-lab` separado**.
- **`make qa-lab` (`< 60s`, offline `$0` por defecto):** ejecuta `verify-lab.mjs` en `sinfallas/base-node-ionic:26@sha256:...` no-root (`--rm --restart=no --network none --cap-drop=ALL`, `QA_MAX_CONCURRENT_CONTAINERS=1`), ejercitando `validate`, `ingest`, `build-site` y `summary` sobre fixtures `:ro` copiados a `/tmp` y verificando Zero-Footprint.
- **`make qa-lab-e2e` (perfil Playwright offline separado):** ejecuta `leaderboard.e2e.mjs` en `mcr.microsoft.com/playwright:v1.65.2-noble@sha256:...` con `shm_size: "1gb"` (jamás `ipc: host`) y `--network none`, auditando WCAG 2.1 AA Oscuro/Claro sobre sitios Virgen y Nominal renderizados.

### Fixtures Trimodales

- **Virgen:** `results/index.json` vacío (`runs: []`) renderizando el estado vacío honesto con flujo opt-in de reproducción e `index_sha256` válido.
- **Nominal:** `core` (`N=8`, `runs=3`, emitiendo advertencias `CORE_SUITE_SMALL_N` + `LOW_RUNS_PER_TASK`) y `extended` (`N=12`, `runs=5`, `schema_version: "1.2.0"` coherente con la salida real de `qa-11x-lab` con `arm_fingerprints` de 64-hex).
- **Degradado:** `selftest_passed: false`, orden `AB`/`BA` desbalanceado, `NOT_APPLICABLE > 20%`, token secreto en `workspace_rel` (`SEC-06`) y valor `runner` no soportado.

### Mutantes Adversarios y Regresiones

- **Mutantes de Dominio:** `declared_metrics` manipulados (discrepancia `> 1e-4`), `arm_fingerprints` truncados a 16-hex o placebo idénticos, `index_sha256`/`entry_sha256` alterados, claves JSON duplicadas, path traversal (`SEC-PATH-01`), payload XSS en `model`/`runner` e intento de red bloqueado por `--network none` (garantía `$0`).
- **Regresiones Cross-Repo Permanentes:** **R4** (ingesta nativa de `results.json` `v1.2.0` de `qa-11x-lab` con fingerprints de 64-hex, `selftest_passed`/`started_at`/`runs_per_task` en raíz y enum canónico `runner` `claude | codex | custom`).

---

## 🔗 Contratos de Integración y No-Regresión

### Contratos Consumidos

- **`results.json` / `run.json`** (Dueño: `qa-11x-lab`, `schema_version: "1.2.0"`): en raíz `selftest_passed: true`, `started_at`, `suite` (`core` `N=8` | `extended` `N=12`), `seed`, `runner` (`claude | codex | custom`), `model`, `qa11x_version`, `runs_per_task` (alias `runs_per_cell`), `arm_fingerprints` SHA-256 64-hex y `results[]` balanceados `AB`/`BA` (R4).

### Contratos Producidos

- **Registro Criptográfico:** `results/index.json` (`schema_version: "1.0.0"`, `index_sha256`) y snapshots sanitizados por corrida `results/runs/<run_id>.json` (`entry_sha256`).
- **Contrato para Website y Observatorio (`dist/leaderboard.json`):** `schema_version: "1.0.0"`, `generated_at`, `index_sha256`, `total_runs`, `filters: { suites, runners, qa11x_versions }` y `runs[]` (`LeaderboardEntry` con `metrics`, `pass_pow_curve`, `bootstrap_ci`, `warnings[]`, `synthetic_demo`, `entry_sha256`) consumido offline por `qa-11x-website`.
- **HTML Estático Accesible (`dist/index.html`):** página autónoma sin CDN con CSP de scripts por `sha256` y paridad WCAG 2.1 AA Oscuro/Claro.

### Reglas de Compatibilidad y No-Regresión

- **Offline `$0` por Defecto:** toda ejecución QA, lab y CI corre bajo `--network none` con gasto API `$0`; las corridas agénticas vivas son estrictamente opt-in vía `./scripts/bench.sh run-lab-ab --execute`.
- **Cero Cherry-Picking:** las advertencias metodológicas obligatorias (`CORE_SUITE_SMALL_N`, `LOW_RUNS_PER_TASK`, `MUTATOR_NOT_APPLICABLE_HIGH`) y banderas `synthetic_demo` se preservan íntegras hasta `dist/leaderboard.json` y `qa-11x-website`.
- **Seguridad y Soberanía Local:** contención `SEC-PATH-01`, redacción `SEC-06`, modo ejecutable `QA-GIT-MODE-01` (`scripts/bench.sh` `100755`) y CI solo-verificación `QA-GIT-GATE-01`.

---

## 🚫 Fuera de Alcance / Decisiones de No-Hacer

- **Duplicar el harness de ejecución agéntica viva:** la ejecución pertenece a `qa-11x-lab/benchmarks/agentic/run.mjs`; `qa-11x-bench` valida, archiva y renderiza.
- **Llamadas pagas obligatorias a APIs LLM en QA o CI:** la verificación por defecto debe permanecer siempre `$0` offline.
- **Expansión estadística post-v1.0 prematura con `0` corridas reales archivadas:** bootstrap `B=10000` PCG32, ajuste Holm-Bonferroni/FDR multi-corrida, test exacto de McNemar, exportación de transcripciones UK AISI Inspect AI/Scout JSONL y firma PKI asimétrica de `results/index.json` (`index_sha256` ya sella la integridad del registro).
- **Montajes `ipc: host` o `/var/run/docker.sock` en contenedores:** prohibidos bajo Rule Zero; usar `shm_size: "1gb"` para Playwright.
- **Publicación automática en CI (GitHub Pages/Cloudflare) o `git push` automático:** prohibidos por `QA-GIT-GATE-01`.
