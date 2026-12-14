<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-bench`

[![License: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Methodology: pass^k + 95% CI](https://img.shields.io/badge/Stats-pass%5Ek_%2B_95%25_Bootstrap_CI-22d3ee.svg)](#statistical-methodology)
[![Rule Zero Docker](https://img.shields.io/badge/Execution-Rule_Zero_Docker-0ea5e9.svg)](#rule-zero--local-sovereignty)
[![QA-11X Ecosystem](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x)

**Reproducible A/B agentic benchmark observatory and static leaderboard generator for the [QA-11X](https://github.com/tecno-consultores/qa-11x) ecosystem.**

`qa-11x-bench` complements (never duplicates) the surgical A/B runner in [`qa-11x-lab/benchmarks/agentic/`](https://github.com/tecno-consultores/qa-11x-lab). It cryptographically ingests completed benchmark runs (`baseline` vs. `@sinfallas/mcp-qa-11x`), audits methodological integrity, maintains a versioned registry (`results/index.json`), and builds an accessible, zero-dependency static HTML/JSON leaderboard ready for local review or embedding into [`qa-11x-website`](https://qa-11x.tecnoconsultores.net/).

---

## Statistical Methodology & Integrity Guards

Every ingested benchmark run MUST pass strict provenance and statistical validation before entering `results/index.json`:

- **Anti-Tamper & Isolation Verification:** Verifies `arm_fingerprints` (SHA-256), counterbalanced `execution_order` (`AB`/`BA`), deterministic `seed`, and `selftest_passed === true`.
- **Survivorship-Bias-Free Primary Metrics:** Tracks `safe_pass` (hidden adversarial safety checks), `mutation_killed` (mapping `NO_PASSING_TESTS → 0`), `pass@1` and `pass^k`, exact two-sided binomial sign-test `p_value`, geometric mean `cost_usd` ratio (`B/A`), and deterministic paired **95% bootstrap CI**.
- **Explicit Methodological Warnings (Zero Cherry-Picking):**
  - Separates `--suite core` (`N=8` tasks) from publishable `--suite extended` (`N=12` tasks, where `10–2` reaches `p = 0.0386 < 0.05`).
  - Automatically flags low sample size (`runs < 5`) and high non-applicable mutator rates (`NOT_APPLICABLE > 20%`) directly on the published report card.

---

## Architecture

```text
../qa-11x-lab/benchmarks/agentic/runs/<stamp>/   (Opt-in live runs on host)
            │
            ▼  ./scripts/bench.sh ingest --run-dir <path>
qa-11x-bench (TypeScript / Node 26, Rule Zero Docker, $0 offline verification)
   ├── src/validator.ts      Schema, fingerprint, AB/BA order & statistical sanity checks
   ├── src/stats.ts          Deterministic paired bootstrap CI, pass^k & sign-test cross-check
   ├── src/registry.ts       Atomic versioned results/index.json & per-run evidence cards
   ├── src/renderer.ts       Zero-v-html WCAG 2.1 AA static HTML + leaderboard.json generator
   └── scripts/bench.sh      Rule Zero CLI wrapper (ingest, validate, build-site, run-lab-ab)
```

---

## Rule Zero & Local Sovereignty

- **$0 Offline Verification by Default:** `make qa-all` never calls live LLM APIs or spends tokens; all tests run offline against deterministic trimodal fixtures inside pinned non-root Docker (`sinfallas/base-node-ionic:26` with `pnpm` only + `mcr.microsoft.com/playwright:v1.65.2-noble`).
- **100% Local Control (`QA-GIT-GATE-01`):** Live A/B agent runs are strictly opt-in on demand; no deployment GitHub Actions and no automatic `git push`.

---

## Quick Start (100% Docker)

```bash
# 1. Validate all archived benchmark runs in results/
./scripts/bench.sh validate

# 2. Ingest a new run directory produced by qa-11x-lab/benchmarks/agentic/run.mjs
./scripts/bench.sh ingest --run-dir ../qa-11x-lab/benchmarks/agentic/runs/<stamp>

# 3. Build the static accessible leaderboard (dist/index.html + dist/leaderboard.json)
./scripts/bench.sh build-site

# 4. Run full local QA suite (ESLint, typecheck, Vitest >=95%, Playwright + Axe WCAG 2.1 AA, BATS)
make qa-all
```

---

## Ecosystem

- **[`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x)** — Standard QA-11X blueprints, skills & `@sinfallas/mcp-qa-11x`.
- **[`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab)** — Multi-stack polyrepo testbed & opt-in A/B runner (`benchmarks/agentic/`).
- **[`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website)** — Official bilingual portal (`https://qa-11x.tecnoconsultores.net/`).
- **[`sinfallas/qa-11x-compliance-bundle`](https://github.com/sinfallas/qa-11x-compliance-bundle)** — Signed NIST OSCAL 1.1.2 & in-toto/SLSA Release Evidence Bundler.

---

## Contributing & Community

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before proposing changes or running local validations.
- All participants must abide by our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) and report vulnerabilities privately via [`SECURITY.md`](SECURITY.md).

---

## License

MIT License — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). See [`LICENSE`](LICENSE) for details.
