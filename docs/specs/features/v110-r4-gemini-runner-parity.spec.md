<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Feature Spec: v1.1.0 — Additive R4 `gemini` Runner Parity

- **Spec-ID:** SPEC-BENCH-V110-R4-GEMINI
- **Status:** APPROVED
- **Origin:** FORWARD
- **Scope:** `src/types.ts`, `src/validator/runValidator.ts`, `src/registry/leaderboardVerifier.ts`, `schemas/results-index.v1.schema.json`, `schemas/leaderboard.v1.schema.json`, `tests/validator.unit.ts`, `tests/registry_renderer_cli.unit.ts`, `tests/lab/fixtures/degraded/retired-gemini-runner.json`
- **Updated:** 2026-12-24

---

## 1. Requirements (EARS)

- **REQ-001** `[MUST]` (`Ubiquitous` + `Unwanted`): THE SYSTEM SHALL additively extend `RunnerKind`, `VALID_RUNNERS`, `schemas/results-index.v1.schema.json`, and `schemas/leaderboard.v1.schema.json` (preserving frozen `schema_version: "1.0.0"` and honest Virgin `results/index.json`) from `["claude", "codex", "custom"]` to `["claude", "codex", "gemini", "custom"]`, keeping dynamic runner filters in `dist/index.html` scoped strictly to archived runs; IF a run or leaderboard payload declares an unknown runner (e.g. `unknown-runner`) THEN validators and degraded lab fixtures SHALL reject it fail-closed (`rc != 0`).

---

## 2. Out of Scope (Anti-YAGNI)

- Archiving paid live benchmark runs or mutating `results/index.json` (`runs: []`).

---

## 3. Conformance Matrix

| REQ-ID | Priority | Status | Implementation | Verification Test | Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| REQ-001 | MUST | PASS | `src/types.ts:L5`, `schemas/results-index.v1.schema.json:L41`, `schemas/leaderboard.v1.schema.json:L21` | `tests/validator.unit.ts:L80`, `tests/registry_renderer_cli.unit.ts:L254` | Additive `gemini` runner accepted across R4 validator & frozen v1.0.0 schemas; `unknown-runner` rejected fail-closed |
