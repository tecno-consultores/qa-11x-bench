<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# 🤝 Contributing to `qa-11x-bench`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](CONTRIBUTING.es.md)

Thank you for contributing to **`qa-11x-bench`** (`tecno-consultores/qa-11x-bench`), the reproducible A/B agentic benchmark observatory and static leaderboard generator for the QA-11X ecosystem.

---

## 1. Repository Invariants & AI Agent Directives

- **Strict TypeScript & Statistical Integrity:** Keep strict TypeScript (`0` `any`, `CC <= 5`, `max-params <= 4`, `max-depth <= 3`, `SonarJS <= 15`), `$0` offline default execution, cryptographic SHA-256 provenance verification, `SEC-PATH-01` containment, and `SEC-06` secret/path redaction.
- **Executable Script Mode (`QA-GIT-MODE-01`):** Keep `scripts/bench.sh` executable (`+x` on disk and `100755` in Git).
- **AI Coding Agents:** Autonomous agents must follow [AGENTS.md](AGENTS.md) and coordinate cross-repo contracts (`results.json`, `dist/leaderboard.json`) with `tecno-consultores/qa-11x-ecosystem`.

## 2. How to Propose Changes

1. **Spec Before Code (SDD / EARS):** Non-trivial features require an approved EARS specification (`docs/specs/features/<slug>.spec.md`, `Status: APPROVED`) before implementation; cross-repo changes coordinate with `qa-11x-ecosystem/docs/specs/ecosystem/`.
2. **Co-Evolve Tests (`QA-TEST-SYNC-01`):** Update Vitest unit tests (`>= 95%` line & branch coverage), Playwright + `@axe-core/playwright` WCAG 2.1 AA E2E checks, and BATS + rootless `kcov` suites alongside every code change.
3. **Bilingual Documentation Parity:** Keep [README.md](README.md), [CHANGELOG.md](CHANGELOG.md), [ROADMAP.md](ROADMAP.md), and [TESTING.md](TESTING.md) synchronized with their 1:1 Spanish mirrors (`*.es.md`), with zero broken links and zero hardcoded host paths (`SEC-06`).
4. **Local Sovereignty (`QA-GIT-GATE-01`):** Use Conventional Commits in English (`feat(bench): ...`, `fix(stats): ...`, `docs(bench): ...`). CI must remain strictly verification-only; never add auto-deploy or auto-push workflows.

## 3. Mandatory Offline Validation (Rule Zero)

Run all builds, linters, and test suites inside non-root ephemeral Docker (`--rm --restart=no --network none --cap-drop=ALL`, serialized `QA_MAX_CONCURRENT_CONTAINERS=1`), as documented in [TESTING.md](TESTING.md):

```bash
make qa-all
make clean
```

## 4. Code of Conduct & Security

- All participants must abide by our [Code of Conduct](CODE_OF_CONDUCT.md).
- Report security issues privately following [SECURITY.md](SECURITY.md) rather than opening public issues.
