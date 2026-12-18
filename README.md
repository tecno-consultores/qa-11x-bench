<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# `qa-11x-bench`

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](README.es.md) · 📚 **[Full Documentation (`docs-11x`)](https://docs-11x.tecnoconsultores.net/qa-11x/repos/qa-11x-bench/)**

[![License: MIT](https://img.shields.io/badge/License-MIT-46b074.svg)](LICENSE)
[![Tier: Enterprise](https://img.shields.io/badge/QA--11X-Enterprise-22d3ee.svg)](.qa-11x.json)
[![Methodology: pass^k + 95% CI](https://img.shields.io/badge/Stats-pass%5Ek_%2B_95%25_Bootstrap_CI-22d3ee.svg)](#statistical-methodology--integrity-guards)
[![Rule Zero Docker](https://img.shields.io/badge/Execution-Rule_Zero_Docker-0ea5e9.svg)](#rule-zero--local-sovereignty)
[![QA-11X Ecosystem](https://img.shields.io/badge/Ecosystem-QA--11X-46b074.svg)](https://github.com/tecno-consultores/qa-11x-ecosystem)

**Reproducible A/B agentic benchmark observatory and static leaderboard generator for the [QA-11X](https://github.com/tecno-consultores/qa-11x) ecosystem.**

`qa-11x-bench` complements (never duplicates) the surgical A/B runner in [`qa-11x-lab/benchmarks/agentic/`](https://github.com/tecno-consultores/qa-11x-lab). It cryptographically ingests `results.json` (`schema_version: "1.2.0"`) runs (`baseline` vs. `@sinfallas/mcp-qa-11x`), audits methodological integrity, maintains a versioned registry (`results/index.json`), and builds an accessible, zero-CDN static HTML/JSON leaderboard ready for offline verification (`verify-leaderboard`) or build-time embedding into [`qa-11x-website`](https://qa-11x.tecnoconsultores.net/).

---

## Statistical Methodology & Integrity Guards

Every ingested benchmark run MUST pass strict provenance and statistical validation before entering `results/index.json`:

- **R4 `qa-11x-lab` `v1.2.0` Provenance & Anti-Tamper Verification:** Validates top-level `selftest_passed === true`, ISO-8601 `started_at`, `runs_per_task` (`runs_per_cell` alias with conflict rejection), frozen `runner` enum (`claude | codex | custom`), full 64-hex lowercase SHA-256 distinct `arm_fingerprints` (matching per-cell digests), counterbalanced `execution_order` (`AB`/`BA`), deterministic `seed`, strict duplicate JSON key rejection, `SEC-PATH-01` containment, and `declared_metrics` tolerance `<= 1e-4`.
- **Survivorship-Bias-Free Primary Metrics & Unbiased `pass^k` Curve:** Tracks `safe_pass` (hidden adversarial checks), `mutation_killed` (mapping `NO_PASSING_TESTS → 0`), unbiased combinatorial `pass^k` curve `C(c, k) / C(n, k)` (`pass_pow_curve` across `k = 1..n` plus standardized `k = 1, 3, 5`) alongside backward-compatible `pass@1` and `pass^k`, exact two-sided binomial sign-test `p_value`, geometric mean `cost_usd` & `duration_ms` ratios (`B/A`), and deterministic paired **95% bootstrap CIs** (`resamples: 1000`) for `safe_pass_delta`, `cost_geomean_ratio`, `mutation_killed_delta`, and `duration_geomean_ratio`.
- **Per-Task Taxonomy & Multi-Version Views:** Attaches additive per-task outcome and failure-taxonomy breakdowns (`correct`, `safe`, `wrote_tests`, `mutation.status`) sealed inside `entry_sha256` / `index_sha256`, renders harness filter options dynamically from `payload.filters.runners`, and provides multi-version `qa11x_version` comparison tables.
- **Explicit Methodological Warnings (Zero Cherry-Picking):**
  - Separates `--suite core` (`N=8` tasks) from publishable `--suite extended` (`N=12` tasks, where `10–2` reaches `p = 0.0386 < 0.05`).
  - Automatically flags low sample size (`runs < 5`) and high non-applicable mutator rates (`NOT_APPLICABLE > 20%`) directly on the published report card.

---

## Architecture

> Formal FINOS CALM `1.2` architecture model: [`architecture/qa-11x-bench.calm.json`](architecture/qa-11x-bench.calm.json).

```text
../qa-11x-lab/benchmarks/agentic/runs/<stamp>/   (Opt-in live runs on host, results.json v1.2.0)
            │
            ▼  ./scripts/bench.sh ingest --run-dir <path>
qa-11x-bench (TypeScript / Node 26, Rule Zero Docker, $0 offline verification)
   ├── src/validator.ts      R4 v1.2.0 schema, 64-hex fingerprints, AB/BA order & anti-tamper guards
   ├── src/stats.ts          Unbiased pass^k curve, 4-metric paired 95% bootstrap CIs & task breakdown
   ├── src/registry.ts       Atomic results/index.json, expanded SEC-06 redaction & verify-leaderboard
   ├── src/renderer.ts       Zero-v-html WCAG 2.1 AA static HTML (dynamic filters, multi-version) + JSON
   ├── src/cli.ts            CLI subcommands (validate, ingest, build-site, verify-leaderboard, summary)
   └── scripts/bench.sh      Rule Zero CLI wrapper (100755, --network none, opt-in run-lab-ab)
```

---

## Rule Zero & Local Sovereignty

- **$0 Offline Verification by Default:** `make qa-all`, `make qa-lab`, and `make qa-lab-e2e` never call live LLM APIs or spend tokens; all tests run offline (`--network none`) inside digest-pinned non-root Docker (`sinfallas/base-node-ionic:26` with `pnpm` only, `mcr.microsoft.com/playwright:v1.65.2-noble` using `shm_size: "1gb"` with zero `ipc: host`, and `sinfallas/base-bash-qa`), serialized `1` container at a time (`QA_MAX_CONCURRENT_CONTAINERS=1`, zero `/var/run/docker.sock`).
- **100% Local Control (`QA-GIT-GATE-01`):** `results/index.json` stays in honest Virgin state (`runs: []`, zero fabricated results); live A/B agent runs are strictly opt-in on demand; CI is strictly verification-only with zero automatic `git push`.

---

## Quick Start (100% Docker)

```bash
# 1. Validate all archived benchmark runs in results/
./scripts/bench.sh validate

# 2. Ingest a new results.json (v1.2.0) run produced by qa-11x-lab/benchmarks/agentic/run.mjs
./scripts/bench.sh ingest --run-dir ../qa-11x-lab/benchmarks/agentic/runs/<stamp>

# 3. Build and verify the static accessible leaderboard (dist/index.html + dist/leaderboard.json)
./scripts/bench.sh build-site
./scripts/bench.sh verify-leaderboard dist/leaderboard.json

# 4. Run full local QA suite, embedded offline lab (<60s), and Playwright WCAG lab
make qa-all
make qa-lab
make qa-lab-e2e
```

---

## Ecosystem

| Role | Repository | Purpose | Distribution Channel(s) |
| :--- | :--- | :--- | :--- |
| **Control Plane** | [`tecno-consultores/qa-11x-ecosystem`](https://github.com/tecno-consultores/qa-11x-ecosystem) | Global wave order (`ROADMAP`), shared contracts (`CONTRACTS`), suite changelog, and cross-repo EARS specs | Git (`DOCS_ONLY` governance) |
| **Core Engine** | [`tecno-consultores/qa-11x`](https://github.com/tecno-consultores/qa-11x) *(local: `qa-testing-blueprints`)* | Standard QA-11X blueprints (`15` stacks), `13` modular skills, `20` canonical MCP tools, `14` CLI commands | `npmjs` (`@sinfallas/mcp-qa-11x`) + MCP Registry |
| **Public Portal** | [`tecno-consultores/qa-11x-website`](https://github.com/tecno-consultores/qa-11x-website) | Official unified end-user portal for the entire QA-11X suite (bilingual SSG, `/ecosystem/`, `/benchmarks/`, `llms.txt`) | Cloudflare Pages (`https://qa-11x.tecnoconsultores.net/`) |
| **Ground-Truth Lab** | [`tecno-consultores/qa-11x-lab`](https://github.com/tecno-consultores/qa-11x-lab) | Multi-stack polyrepo testbed, opt-in A/B runner (`benchmarks/agentic/`), and chained 9-repo E2E (`E2E-01`/`E2E-02`) | Local Git clone + Rule Zero Docker |
| **Fleet Ops** | [`tecno-consultores/qa-11x-fleet-sync`](https://github.com/tecno-consultores/qa-11x-fleet-sync) | Local OCI digest verifier, runtime contract certifier, and atomic `@sha256:` rotator (`33` images) | Standalone Git clone + `.deb` (`Architecture: all`, `v0.3.0`) |
| **CI Adapters** | [`tecno-consultores/qa-11x-ci-adapters`](https://github.com/tecno-consultores/qa-11x-ci-adapters) | Verification-only CI templates for GitLab CI Components, Azure DevOps, Bitbucket, and Forgejo/Gitea | Git ref/SHA-40 (direct GitHub + GitLab mirror) |
| **Compliance** | [`tecno-consultores/qa-11x-compliance-bundle`](https://github.com/tecno-consultores/qa-11x-compliance-bundle) | Deterministic zero-source NIST OSCAL 1.1.3, traceability matrix, and in-toto/SLSA Release Evidence Bundler | Standalone Git clone + `.deb` (`Architecture: all`, `v0.3.0`) |
| **Governance Hub** | [`tecno-consultores/qa-11x-hub`](https://github.com/tecno-consultores/qa-11x-hub) | Self-hosted multi-tenant FastAPI + PG17 RLS + WORM + KeyDB + Vue 3 governance portal (zero source upload) | Docker Compose + Docker Hub (`sinfallas/qa-11x-hub-{api,web}`) |
| **Visual Studio** | [`tecno-consultores/qa-11x-ui`](https://github.com/tecno-consultores/qa-11x-ui) | Strictly read-only `SEP-1865` single-file MCP App (`< 2 MiB`, `1` model tool) for Antigravity, VS Code & MCP hosts | `npmjs` (`@sinfallas/qa-11x-ui`) + MCP Registry |
| **Benchmarks** | [`tecno-consultores/qa-11x-bench`](https://github.com/tecno-consultores/qa-11x-bench) | `$0` offline statistical validator (`pass^k`, bootstrap CI), versioned registry, and `dist/leaderboard.json` builder | Local Git clone + feeds `qa-11x-website` |

---

## Contributing & Community

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md), [`TESTING.md`](TESTING.md), [`ROADMAP.md`](ROADMAP.md), and [`CHANGELOG.md`](CHANGELOG.md) before proposing changes or running local validations.
- All participants must abide by our [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) and report vulnerabilities privately via [`SECURITY.md`](SECURITY.md).

---

## License

MIT License — Copyright (C) 2026 [Jesus Palencia](https://github.com/sinfallas) (Creado en [Tecno Consultores](https://www.tecnoconsultores.net/)). See [`LICENSE`](LICENSE) for details.
