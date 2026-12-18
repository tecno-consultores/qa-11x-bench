<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-bench`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](README.md) · **Español (Espejo 1:1)** · 📚 **[Documentación Completa (`docs-11x`)](https://docs-11x.tecnoconsultores.net/es/qa-11x/repos/qa-11x-bench/)**

[![Licencia: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Tier: Enterprise](https://img.shields.io/badge/QA--11X-Enterprise-22d3ee.svg)](.qa-11x.json)
[![Metodología: pass^k + IC 95%](https://img.shields.io/badge/Stats-pass%5Ek_%2B_95%25_Bootstrap_CI-22d3ee.svg)](#metodología-estadística-y-guardias-de-integridad)
[![Rule Zero Docker](https://img.shields.io/badge/Execution-Rule_Zero_Docker-0ea5e9.svg)](#rule-zero-y-soberanía-local)
[![Ecosistema QA-11X](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x-ecosystem)

**Observatorio reproducible de benchmarks agénticos A/B y generador estático de leaderboard para el ecosistema [QA-11X](https://github.com/tecno-consultores/qa-11x).**

`qa-11x-bench` complementa (nunca duplica) el corredor quirúrgico A/B de [`qa-11x-lab/benchmarks/agentic/`](https://github.com/tecno-consultores/qa-11x-lab). Ingiere criptográficamente corridas `results.json` (`schema_version: "1.2.0"`) (`baseline` vs. `@sinfallas/mcp-qa-11x`), audita la integridad metodológica, mantiene un registro versionado (`results/index.json`) y genera un leaderboard estático accesible sin CDN listo para verificación offline (`verify-leaderboard`) o integración en tiempo de build en [`qa-11x-website`](https://qa-11x.tecnoconsultores.net/).

---

## Metodología Estadística y Guardias de Integridad

Cada corrida ingerida DEBE superar una validación estricta de procedencia y estadística antes de ingresar a `results/index.json`:

- **Procedencia R4 `qa-11x-lab` `v1.2.0` y Anti-Manipulación:** Valida en raíz `selftest_passed === true`, `started_at` ISO-8601, `runs_per_task` (alias `runs_per_cell` con rechazo de conflictos), enum congelado `runner` (`claude | codex | custom`), `arm_fingerprints` SHA-256 de 64-hex distintos (coincidentes por celda), orden balanceado `execution_order` (`AB`/`BA`), `seed` determinista, rechazo estricto de claves JSON duplicadas, contención `SEC-PATH-01` y tolerancia `<= 1e-4` en `declared_metrics`.
- **Métricas Primarias sin Sesgo de Supervivencia y Curva `pass^k` Insesgada:** Rastrea `safe_pass` (verificaciones ocultas de seguridad adversarial), `mutation_killed` (mapeando `NO_PASSING_TESTS → 0`), curva combinatoria insesgada `pass^k` `C(c, k) / C(n, k)` (`pass_pow_curve` para `k = 1..n` más `k = 1, 3, 5` estandarizados) junto con `pass@1` y `pass^k` retrocompatibles, `p_value` exacto por prueba binomial de signos de dos colas, razones de media geométrica de `cost_usd` y `duration_ms` (`B/A`) e **IC 95% bootstrap pareados** deterministas (`resamples: 1000`) para `safe_pass_delta`, `cost_geomean_ratio`, `mutation_killed_delta` y `duration_geomean_ratio`.
- **Taxonomía por Tarea y Vistas Multi-Versión:** Adjunta desgloses aditivos por tarea y taxonomía de fallos (`correct`, `safe`, `wrote_tests`, `mutation.status`) sellados en `entry_sha256` / `index_sha256`, renderiza dinámicamente las opciones de filtro de harness desde `payload.filters.runners` y genera tablas comparativas multi-versión por `qa11x_version`.
- **Advertencias Metodológicas Explícitas (Cero Cherry-Picking):**
  - Separa `--suite core` (`N=8` tareas) del conjunto publicable `--suite extended` (`N=12` tareas, donde `10–2` alcanza `p = 0.0386 < 0.05`).
  - Señala automáticamente tamaños de muestra bajos (`runs < 5`) y tasas altas de mutadores no aplicables (`NOT_APPLICABLE > 20%`) directamente en el reporte publicado.

---

## Arquitectura

> Modelo formal de arquitectura FINOS CALM `1.2`: [`architecture/qa-11x-bench.calm.json`](architecture/qa-11x-bench.calm.json).

```text
../qa-11x-lab/benchmarks/agentic/runs/<stamp>/   (Corridas live opt-in en host, results.json v1.2.0)
            │
            ▼  ./scripts/bench.sh ingest --run-dir <ruta>
qa-11x-bench (TypeScript / Node 26, Rule Zero Docker, verificación $0 offline)
   ├── src/validator.ts      Esquema R4 v1.2.0, fingerprints 64-hex, orden AB/BA y anti-manipulación
   ├── src/stats.ts          Curva pass^k insesgada, 4 IC 95% bootstrap pareados y desglose por tarea
   ├── src/registry.ts       results/index.json atómico, redacción SEC-06 ampliada y verify-leaderboard
   ├── src/renderer.ts       HTML estático WCAG 2.1 AA sin innerHTML (filtros dinámicos, multi-versión) + JSON
   ├── src/cli.ts            Subcomandos CLI (validate, ingest, build-site, verify-leaderboard, summary)
   └── scripts/bench.sh      Wrapper CLI Rule Zero (100755, --network none, run-lab-ab opt-in)
```

---

## Rule Zero y Soberanía Local

- **Verificación `$0` Offline por Defecto:** `make qa-all`, `make qa-lab` y `make qa-lab-e2e` nunca invocan APIs LLM en vivo ni consumen tokens; todas las pruebas se ejecutan offline (`--network none`) dentro de Docker no-root fijado por digest (`sinfallas/base-node-ionic:26` exclusivamente con `pnpm`, `mcr.microsoft.com/playwright:v1.65.2-noble` usando `shm_size: "1gb"` sin `ipc: host`, y `sinfallas/base-bash-qa`), serializado `1` contenedor a la vez (`QA_MAX_CONCURRENT_CONTAINERS=1`, cero `/var/run/docker.sock`).
- **100% Control Local (`QA-GIT-GATE-01`):** `results/index.json` permanece en estado Virgen honesto (`runs: []`, cero resultados fabricados); las corridas A/B en vivo son estrictamente opt-in bajo demanda (`./scripts/bench.sh run-lab-ab`); la CI es solo verificación sin `git push` automático.

---

## Inicio Rápido (100% Docker)

```bash
# 1. Validar todas las corridas archivadas en results/
./scripts/bench.sh validate

# 2. Ingerir una corrida results.json (v1.2.0) producida por qa-11x-lab/benchmarks/agentic/run.mjs
./scripts/bench.sh ingest --run-dir ../qa-11x-lab/benchmarks/agentic/runs/<stamp>

# 3. Construir y verificar el leaderboard estático accesible (dist/index.html + dist/leaderboard.json)
./scripts/bench.sh build-site
./scripts/bench.sh verify-leaderboard dist/leaderboard.json

# 4. Ejecutar la suite QA completa, el laboratorio offline embebido (<60s) y el lab Playwright WCAG
make qa-all
make qa-lab
make qa-lab-e2e
```

---

## Ecosistema

| Rol | Repositorio | Propósito | Canal(es) de Distribución |
| :--- | :--- | :--- | :--- |
| **Plano de Control** | [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem) | Orden global por olas (`ROADMAP`), contratos compartidos (`CONTRACTS`), changelog de suite y specs EARS cross-repo | Git (`DOCS_ONLY` gobernanza) |
| **Motor Central** | [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x) *(local: `qa-testing-blueprints`)* | Blueprints Estándar QA-11X (`15` stacks), `13` skills modulares, `20` tools MCP canónicas y `14` comandos CLI | `npmjs` (`@sinfallas/mcp-qa-11x`) + MCP Registry |
| **Portal Público** | [`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website) | Portal oficial unificado de usuario final para toda la suite QA-11X (SSG bilingüe, `/ecosystem/`, `/benchmarks/`, `llms.txt`) | Cloudflare Pages (`https://qa-11x.tecnoconsultores.net/`) |
| **Laboratorio Ground-Truth** | [`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab) | Banco de pruebas multi-stack, ejecutor A/B opt-in (`benchmarks/agentic/`) y E2E encadenado de 9 repos (`E2E-01`/`E2E-02`) | Clone Git local + Docker Regla Cero |
| **Operaciones de Flota** | [`tecno-consultores/qa-11x-fleet-sync`](https://github.com/tecno-consultores/qa-11x-fleet-sync) | Verificador OCI local, certificador de contratos runtime y rotador atómico `@sha256:` (`33` imágenes) | Clone Git aparte + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Adaptadores CI** | [`tecno-consultores/qa-11x-ci-adapters`](https://github.com/tecno-consultores/qa-11x-ci-adapters) | Plantillas CI solo-verificación para GitLab CI Components, Azure DevOps, Bitbucket y Forgejo/Gitea | Referencia Git/SHA-40 (GitHub directo + mirror GitLab) |
| **Cumplimiento** | [`tecno-consultores/qa-11x-compliance-bundle`](https://github.com/tecno-consultores/qa-11x-compliance-bundle) | Empaquetador determinista sin código fuente de evidencias NIST OSCAL 1.1.3, matriz de trazabilidad e in-toto/SLSA | Clone Git aparte + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Hub de Gobernanza** | [`tecno-consultores/qa-11x-hub`](https://github.com/tecno-consultores/qa-11x-hub) | Portal self-hosted multi-tenant FastAPI + PG17 RLS + WORM + KeyDB + Vue 3 (cero subida de código fuente) | Docker Compose + Docker Hub (`sinfallas/qa-11x-hub-{api,web}`) |
| **Estudio Visual** | [`tecno-consultores/qa-11x-ui`](https://github.com/tecno-consultores/qa-11x-ui) | MCP App `SEP-1865` estrictamente solo-lectura en archivo único (`< 2 MiB`, `1` tool modelo) para Antigravity, VS Code y hosts MCP | `npmjs` (`@sinfallas/qa-11x-ui`) + MCP Registry |
| **Benchmarks** | [`tecno-consultores/qa-11x-bench`](https://github.com/tecno-consultores/qa-11x-bench) | Validador estadístico `$0` offline (`pass^k`, IC bootstrap), registro versionado y generador de `dist/leaderboard.json` | Clone Git local + alimenta `qa-11x-website` |

---

## Contribución y Comunidad

- Lee [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md), [`TESTING.es.md`](TESTING.es.md), [`ROADMAP.es.md`](ROADMAP.es.md) y [`CHANGELOG.es.md`](CHANGELOG.es.md) antes de proponer cambios o ejecutar validaciones locales.
- Todas las personas participantes deben cumplir nuestro [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md) y reportar vulnerabilidades de forma privada mediante [`SECURITY.es.md`](SECURITY.es.md).

---

## Licencia

Licencia MIT — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). Consulta [`LICENSE`](LICENSE) para más detalles.
