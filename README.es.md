<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-bench`

[![Licencia: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Metodología: pass^k + IC 95%](https://img.shields.io/badge/Stats-pass%5Ek_%2B_95%25_Bootstrap_CI-22d3ee.svg)](#metodología-estadística-y-guardias-de-integridad)
[![Rule Zero Docker](https://img.shields.io/badge/Execution-Rule_Zero_Docker-0ea5e9.svg)](#rule-zero-y-soberanía-local)
[![Ecosistema QA-11X](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x)

**Observatorio reproducible de benchmarks agénticos A/B y generador estático de leaderboard para el ecosistema [QA-11X](https://github.com/tecno-consultores/qa-11x).**

`qa-11x-bench` complementa (nunca duplica) el corredor quirúrgico A/B de [`qa-11x-lab/benchmarks/agentic/`](https://github.com/tecno-consultores/qa-11x-lab). Ingiere criptográficamente corridas completadas (`baseline` vs. `@sinfallas/mcp-qa-11x`), audita la integridad metodológica, mantiene un registro versionado (`results/index.json`) y genera un leaderboard estático accesible sin dependencias externas listo para revisión local o integración en [`qa-11x-website`](https://qa-11x.tecnoconsultores.net/).

---

## Metodología Estadística y Guardias de Integridad

Cada corrida ingerida DEBE superar una validación estricta de procedencia y estadística antes de ingresar a `results/index.json`:

- **Verificación Anti-Manipulación y Aislamiento:** Valida `arm_fingerprints` (SHA-256 de 64 hex), orden balanceado `execution_order` (`AB`/`BA`), `seed` determinista entero finito, `selftest_passed === true` y ausencia de claves JSON duplicadas.
- **Métricas Primarias sin Sesgo de Supervivencia:** Rastrea `safe_pass` (verificaciones ocultas de seguridad adversarial), `mutation_killed` (mapeando `NO_PASSING_TESTS → 0`), `pass@1` y `pass^k`, `p_value` exacto por prueba binomial de signos de dos colas, razón de media geométrica de `cost_usd` (`B/A`) e **IC 95% bootstrap pareado** determinista.
- **Advertencias Metodológicas Explícitas (Cero Cherry-Picking):**
  - Separa `--suite core` (`N=8` tareas) del conjunto publicable `--suite extended` (`N=12` tareas, donde `10–2` alcanza `p = 0.0386 < 0.05`).
  - Señala automáticamente tamaños de muestra bajos (`runs < 5`) y tasas altas de mutadores no aplicables (`NOT_APPLICABLE > 20%`) directamente en el reporte publicado.

---

## Arquitectura

```text
../qa-11x-lab/benchmarks/agentic/runs/<stamp>/   (Corridas live opt-in en host)
            │
            ▼  ./scripts/bench.sh ingest --run-dir <ruta>
qa-11x-bench (TypeScript / Node 26, Rule Zero Docker, verificación $0 offline)
   ├── src/validator.ts      Esquema, fingerprints, orden AB/BA y guardias anti-manipulación
   ├── src/stats.ts          IC 95% bootstrap pareado determinista, pass^k y sign-test
   ├── src/registry.ts       results/index.json atómico versionado y snapshots sanitizados
   ├── src/renderer.ts       Generador estático HTML WCAG 2.1 AA (cero innerHTML) + leaderboard.json
   └── scripts/bench.sh      Wrapper CLI Rule Zero (validate, ingest, build-site, summary, run-lab-ab)
```

---

## Rule Zero y Soberanía Local

- **Verificación `$0` Offline por Defecto:** `make qa-all` nunca invoca APIs LLM en vivo ni consume tokens; todas las pruebas se ejecutan offline sobre fixtures trimodales deterministas dentro de Docker no-root fijado por digest (`sinfallas/base-node-ionic:26` exclusivamente con `pnpm`, `mcr.microsoft.com/playwright:v1.65.2-noble` y `sinfallas/base-bash-qa`).
- **100% Control Local (`QA-GIT-GATE-01`):** Las corridas A/B en vivo son estrictamente opt-in bajo demanda (`./scripts/bench.sh run-lab-ab`); no existen GitHub Actions de despliegue ni `git push` automático.

---

## Inicio Rápido (100% Docker)

```bash
# 1. Validar todas las corridas archivadas en results/
./scripts/bench.sh validate

# 2. Ingerir un directorio de corrida producido por qa-11x-lab/benchmarks/agentic/run.mjs
./scripts/bench.sh ingest --run-dir ../qa-11x-lab/benchmarks/agentic/runs/<stamp>

# 3. Construir el leaderboard estático accesible (dist/index.html + dist/leaderboard.json)
./scripts/bench.sh build-site

# 4. Ejecutar la suite completa de QA local (ESLint, typecheck, Vitest >=95%, Playwright + Axe WCAG 2.1 AA, BATS)
make qa-all
```

---

## Ecosistema

- **[`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x)** — Blueprints Standard QA-11X, skills y `@sinfallas/mcp-qa-11x`.
- **[`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab)** — Banco de pruebas multi-stack y corredor A/B opt-in (`benchmarks/agentic/`).
- **[`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website)** — Portal oficial bilingüe (`https://qa-11x.tecnoconsultores.net/`).
- **[`sinfallas/qa-11x-compliance-bundle`](https://github.com/sinfallas/qa-11x-compliance-bundle)** — Empaquetador firmado NIST OSCAL 1.1.2 e in-toto/SLSA.

---

## Contribución y Comunidad

- Lee [`CONTRIBUTING.es.md`](CONTRIBUTING.es.md) antes de proponer cambios o ejecutar validaciones locales.
- Todas las personas participantes deben cumplir nuestro [`CODE_OF_CONDUCT.es.md`](CODE_OF_CONDUCT.es.md) y reportar vulnerabilidades de forma privada mediante [`SECURITY.es.md`](SECURITY.es.md).

---

## Licencia

Licencia MIT — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). Consulta [`LICENSE`](LICENSE) para más detalles.
