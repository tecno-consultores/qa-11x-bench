<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Security Policy

> 🌐 **Language:** **English (Canonical)** · [🇪🇸 Leer en Español](SECURITY.es.md)

## Reporting a Vulnerability

Please report security issues privately to **soporte@tecnoconsultores.net** with reproduction steps and affected commit/version. Do not open public GitHub issues for unpatched vulnerabilities.

## Security Controls Built into `qa-11x-bench`

- **Path Containment (`SEC-PATH-01`):** All input run directories, files, leaderboard payloads, and archived snapshot writes reject null bytes, `..` traversal segments, and symlink escapes outside the allowed root.
- **Duplicate JSON Key Rejection:** Strict token-level JSON scanner rejects duplicate object keys at any depth prior to `JSON.parse`, preventing key-shadowing tamper attacks.
- **Independent Statistical Cross-Check & Cryptographic Sealing:** Recomputes sign-test `p_value`, `pass@1`, `pass^k`, unbiased `pass_pow_curve`, geometric mean ratios, and 4-metric paired 95% bootstrap CIs from raw task outcomes, failing closed on discrepancies `> 1e-4` or impossible values, and seals `results/index.json` and `dist/leaderboard.json` (`verify-leaderboard <path>`) with canonical `entry_sha256` and `index_sha256`.
- **Expanded Snapshot Redaction (`SEC-06`):** Strips local OS user-home directory paths (`<LOCAL_HOME>`) and token/key patterns (`<REDACTED_TOKEN>`, including AWS `AKIA`/`ASIA`, GCP `ya29.`, SSH/PEM private keys, npm `npm_`, Slack `xox[baprs]-`, GitLab `glpat-`/`gldt-`/`glrt-`, Bearer, `sk-`, GitHub `gh*`, `AIza`, and JWT) before persisting `results/runs/<run-id>.json`.
- **Zero-XSS Static Leaderboard:** Server-side HTML entity escaping on every dynamic field, zero `innerHTML`/`v-html`, zero `<form>`, zero external scripts/fonts, and SHA-256 script Content Security Policy (`default-src 'none'`).
- **Supply-Chain & Container Hardening:** Digest-pinned non-root Docker images (`@sha256:`), `cap_drop: [ALL]`, `no-new-privileges:true`, `shm_size: "1gb"` (zero `ipc: host`), zero `/var/run/docker.sock`, `network_mode: none` for all QA runs, `ignore-scripts=true` in `.npmrc`, `minimumReleaseAge: 1440` in `pnpm-workspace.yaml`, SHA-40 pinned GitHub Actions (`persist-credentials: false`), and root execution refusal in `scripts/bench.sh` (`100755`).
