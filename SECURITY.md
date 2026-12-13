<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Security Policy

## Reporting a Vulnerability

Please report security issues privately to **soporte@tecnoconsultores.net** with reproduction steps and affected commit/version. Do not open public GitHub issues for unpatched vulnerabilities.

## Security Controls Built into `qa-11x-bench`

- **Path Containment (`SEC-PATH-01`):** All input run directories, files, and archived snapshot writes reject null bytes, `..` traversal segments, and symlink escapes outside the allowed root.
- **Duplicate JSON Key Rejection:** Strict token-level JSON scanner rejects duplicate object keys at any depth prior to `JSON.parse`, preventing key-shadowing tamper attacks.
- **Independent Statistical Cross-Check:** Recomputes sign-test `p_value`, `pass@1`, `pass^k`, geometric mean ratios, and bootstrap CIs from raw task outcomes, failing closed on discrepancies `> 1e-4` or mathematically impossible values.
- **Snapshot Redaction (`SEC-06`):** Strips local home directory paths (`<LOCAL_HOME>`) and secret/token patterns (`<REDACTED_TOKEN>`) before writing `results/runs/<run-id>.json`.
- **Zero-XSS Static Leaderboard:** Server-side HTML entity escaping on every dynamic field, zero `innerHTML`/`v-html`, zero external scripts/fonts, and SHA-256 script Content Security Policy (`default-src 'none'`).
- **Supply-Chain & Container Hardening:** Digest-pinned non-root Docker images (`@sha256:`), `cap_drop: [ALL]`, `no-new-privileges:true`, `network_mode: none` for all QA runs, `ignore-scripts=true` in `.npmrc`, `minimumReleaseAge: 1440` in `pnpm-workspace.yaml`, SHA-40 pinned GitHub Actions (`persist-credentials: false`), and root execution refusal in `scripts/bench.sh`.
