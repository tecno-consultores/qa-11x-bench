<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🤝 Contribuir a `qa-11x-bench`

> 🌐 **Idioma:** [🇺🇸 English (Canonical)](CONTRIBUTING.md) · **Español (Espejo 1:1)**

Gracias por contribuir a **`qa-11x-bench`** (`tecno-consultores/qa-11x-bench`), el observatorio reproducible de benchmarks agénticos A/B y generador de leaderboard estático para el ecosistema QA-11X.

---

## 1. Invariantes del Repositorio y Directivas para Agentes IA

- **TypeScript Estricto e Integridad Estadística:** Mantén TypeScript estricto (`0` `any`, `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`), ejecución offline `$0` por defecto, verificación criptográfica SHA-256 de procedencia, contención `SEC-PATH-01` y redacción de secretos/rutas `SEC-06`.
- **Modo Ejecutable de Scripts (`QA-GIT-MODE-01`):** Mantén `scripts/bench.sh` ejecutable (`+x` en disco y `100755` en Git).
- **Agentes IA de Programación:** Los agentes autónomos deben seguir [AGENTS.md](AGENTS.md) y coordinar contratos cross-repo (`results.json`, `dist/leaderboard.json`) con `tecno-consultores/qa-11x-ecosystem`.

## 2. Cómo Proponer Cambios

1. **Especificación Antes del Código (SDD / EARS):** Las funcionalidades no triviales requieren una especificación EARS aprobada (`docs/specs/features/<slug>.spec.md`, `Status: APPROVED`) antes de implementarse; los cambios cross-repo se coordinan con `qa-11x-ecosystem/docs/specs/ecosystem/`.
2. **Co-evolución de Pruebas (`QA-TEST-SYNC-01`):** Actualiza las pruebas unitarias Vitest (`>= 95%` cobertura en líneas y ramas), verificaciones E2E Playwright + `@axe-core/playwright` WCAG 2.1 AA y suites BATS + `kcov` rootless junto con cada cambio de código.
3. **Paridad de Documentación Bilingüe:** Mantén sincronizados [README.es.md](README.es.md), [CHANGELOG.es.md](CHANGELOG.es.md), [ROADMAP.es.md](ROADMAP.es.md) y [TESTING.es.md](TESTING.es.md) con sus originales canónicos en inglés (`*.md`), sin enlaces rotos ni rutas absolutas de host (`SEC-06`).
4. **Soberanía Local (`QA-GIT-GATE-01`):** Usa Conventional Commits en inglés (`feat(bench): ...`, `fix(stats): ...`, `docs(bench): ...`). La CI debe permanecer estrictamente solo-verificación; nunca añadas flujos de auto-despliegue ni auto-push.

## 3. Validación Offline Obligatoria (Rule Zero)

Ejecuta todas las compilaciones, linters y suites de pruebas dentro de Docker efímero no-root (`--rm --restart=no --network none --cap-drop=ALL`, serializado `QA_MAX_CONCURRENT_CONTAINERS=1`), tal como se documenta en [TESTING.es.md](TESTING.es.md):

```bash
make qa-all
make clean
```

## 4. Código de Conducta y Seguridad

- Todas las personas participantes deben cumplir nuestro [Código de Conducta](CODE_OF_CONDUCT.es.md).
- Reporta vulnerabilidades de forma privada siguiendo [SECURITY.es.md](SECURITY.es.md) en lugar de abrir issues públicos.
