# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
#
# Rule Zero QA-11X Makefile for qa-11x-bench (100% offline Docker QA, $0 API spend).

.PHONY: help install build qa-lint qa-unit qa-mutation qa-e2e qa-bats qa-lab qa-lab-e2e qa-all qa-clean clean

COMPOSE_FILE ?= docker-compose.qa.yml
PROJECT_DIR ?= $(CURDIR)
QA_UID ?= $(shell id -u)
QA_GID ?= $(shell id -g)
NODE_IMG := sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9
export QA_UID QA_GID
export COMPOSE_PARALLEL_LIMIT := 1
export QA_MAX_CONCURRENT_CONTAINERS := 1

help:
	@echo "qa-11x-bench — Rule Zero Docker QA targets ($0 offline verification):"
	@echo "  make install    - Hydrate node_modules from pnpm-lock.yaml inside pinned Node 26 Docker"
	@echo "  make build      - Compile TypeScript engine & CLI to dist/ (offline Docker)"
	@echo "  make qa-lint    - Run ESLint, Prettier, tsc --noEmit, ShellCheck (-x) & shfmt (offline Docker)"
	@echo "  make qa-unit    - Run Vitest unit suite (>=95% lines/branches/functions/statements, offline Docker)"
	@echo "  make qa-mutation - Run Stryker L08 mutation testing on validator & stats (MSI >=80%, offline Docker)"
	@echo "  make qa-e2e     - Build site & run Playwright + Axe WCAG 2.1 AA E2E at 1280x720 (offline Docker)"
	@echo "  make qa-bats    - Run BATS + rootless kcov suite for scripts/bench.sh (offline Docker)"
	@echo "  make qa-lab     - Run embedded offline laboratory (<60s, $0, Zero-Footprint, R4 & mutants)"
	@echo "  make qa-lab-e2e - Run embedded Playwright + Axe WCAG 2.1 AA lab (shm_size: 1gb, offline)"
	@echo "  make qa-all     - Execute full serialized QA gate (build -> qa-lint -> qa-unit -> qa-e2e -> qa-bats)"
	@echo "  make qa-clean   - Clean Level-1 caches and orphan Compose state (preserves results/ & Docker images)"

install:
	@echo "📦 [Install] Installing frozen pnpm dependencies in pinned Node 26 Docker..."
	@docker run --rm --restart=no --init \
		--cpus=2 --memory=2g --pids-limit=256 \
		--cap-drop=ALL --security-opt=no-new-privileges:true \
		-u "$(QA_UID):$(QA_GID)" \
		-e HOME=/tmp \
		-e PNPM_HOME=/tmp/pnpm \
		-e pnpm_config_store_dir=/tmp/.pnpm-store \
		-e pnpm_config_manage_package_manager_versions=false \
		-v "$(PROJECT_DIR):/app" \
		-w /app \
		$(NODE_IMG) \
		pnpm install --frozen-lockfile --prefer-offline --silent
	@echo "✔ [Install] Dependencies synced from pnpm-lock.yaml."

build:
	@echo "🔨 [Build] Compiling TypeScript engine & CLI offline in Docker..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-node \
		pnpm --silent run build
	@echo "✔ [Build] dist/ compiled."

qa-lint:
	@echo "🔍 [Lint] Running Prettier, ESLint (--max-warnings 0), tsc --noEmit, ShellCheck & shfmt offline..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-node \
		bash -euo pipefail -c 'pnpm --silent run format:check && pnpm --silent run lint && pnpm --silent run typecheck'
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-bash \
		bash -euo pipefail -c 'shellcheck -x scripts/bench.sh && shfmt -i 2 -ci -d scripts/bench.sh'
	@echo "✔ [Lint] 0 TypeScript/ESLint/Prettier/Bash issues."

qa-unit:
	@echo "🧪 [Unit] Running Vitest suite (>=95% lines/branches) offline in Docker..."
	@mkdir -p .agents/.cache/coverage
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-node \
		bash -euo pipefail -c 'pnpm --silent run test:unit && if [ -f coverage/lcov.info ]; then cp coverage/lcov.info .agents/.cache/coverage/node.info; fi'
	@echo "✔ [Unit] Vitest passed (>=95% coverage)."

qa-mutation:
	@echo "👽 [Mutation] Running Stryker L08 mutation testing (MSI >= 80%, offline Docker)..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-node \
		bash -euo pipefail -c 'if ! command -v ps >/dev/null 2>&1; then mkdir -p /tmp/bin; printf "%s\n" "#!/bin/sh" "ppid=\"\"" "while [ \"\$$#\" -gt 0 ]; do case \"\$$1\" in --ppid) ppid=\"\$$2\"; shift 2 ;; *) shift ;; esac; done" "[ -n \"\$$ppid\" ] || exit 1; found=0" "for s in /proc/[0-9]*/status; do [ -r \"\$$s\" ] || continue; out=\"\$$(awk -v target=\"\$$ppid\" '\''/^Pid:/{p=\$$2} /^PPid:/{if(\$$2==target) print p}'\'' \"\$$s\")\"; if [ -n \"\$$out\" ]; then printf \"%s\\n\" \"\$$out\"; found=1; fi; done" "[ \"\$$found\" -eq 1 ]" >/tmp/bin/ps; chmod +x /tmp/bin/ps; export PATH="/tmp/bin:$$PATH"; fi; pnpm --silent run mutate'
	@echo "✔ [Mutation] Stryker mutation gate >= 80% MSI certified."

qa-e2e: build
	@echo "🎭 [E2E] Building static site & running Playwright + Axe WCAG 2.1 AA (1280x720, offline)..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-node \
		node dist/cli.js build-site --results-dir results --out-dir dist
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-e2e \
		node tests/e2e/leaderboard.e2e.mjs
	@echo "✔ [E2E] Playwright + Axe WCAG 2.1 AA verified (dark & light, Virgin & Nominal)."

qa-bats:
	@echo "🦇 [BATS + kcov] Running Bash tests & rootless kcov coverage (>=95%) offline in Docker..."
	@mkdir -p .agents/.cache/coverage
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-bash \
		python3 -c 'import json, os, pathlib, re, shutil, stat, subprocess, sys; shutil.rmtree("/tmp/kcov-bash", ignore_errors=True); pathlib.Path("/tmp/kcov-env.sh").write_text("if [[ \"$${KCOV_BASH_XTRACEFD:-}\" =~ ^[0-9]+$$ ]] && [ -p \"/proc/$${BASHPID}/fd/$${KCOV_BASH_XTRACEFD}\" ]; then\n  PS4=\x27kcov@$${BASH_SOURCE}@$${LINENO}@\x27\n  BASH_XTRACEFD=\"$${KCOV_BASH_XTRACEFD}\"\n  set -x\nfi\n", encoding="utf-8"); rb = pathlib.Path("/tmp/run-bats.sh"); rb.write_text("#!/usr/bin/env bash\nexport -n BASH_XTRACEFD 2>/dev/null || unset BASH_XTRACEFD\nexport BASH_ENV=/tmp/kcov-env.sh\nexec bats \"$$@\"\n", encoding="utf-8"); rb.chmod(rb.stat().st_mode | stat.S_IXUSR); p = subprocess.run(["kcov", "--bash-dont-parse-binary-dir", "--include-path=/app/scripts", "--exclude-pattern=/app/tests,/tmp/kcov-bash,/tmp/kcov-env.sh,/tmp/run-bats.sh,.bats.src", "/tmp/kcov-bash", "/tmp/run-bats.sh", "tests/bats/"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True); sys.stdout.write(p.stdout); (sys.stderr.write("\n".join(p.stderr.splitlines()[-40:]) + "\n") if p.returncode != 0 and "\nnot ok " not in ("\n" + p.stdout) else None); sys.exit(p.returncode) if p.returncode != 0 else None; xmls = sorted(x for x in pathlib.Path("/tmp/kcov-bash").rglob("cobertura.xml") if not x.parent.is_symlink()); mxmls = [x for x in xmls if x.parent.name == "kcov-merged"]; src = (mxmls[0] if mxmls else xmls[0]) if xmls else None; sys.exit(1) if src is None else None; raw = src.read_text(encoding="utf-8"); sys.exit(1) if "<!ENTITY" in raw.upper() else None; san = re.sub(r"<!DOCTYPE\s+coverage\s+[^\s[\]<>][^[\]<>]*>\r?\n?", "", raw, flags=re.I); out_p = pathlib.Path("/app/.agents/.cache/coverage/bash.xml"); out_p.write_text(san, encoding="utf-8"); os.chmod(out_p, 0o600); jfs = sorted(x for x in pathlib.Path("/tmp/kcov-bash").rglob("coverage.json") if not x.parent.is_symlink()); mjfs = [x for x in jfs if x.parent.name == "kcov-merged"] or jfs; ds = [json.loads(x.read_text(encoding="utf-8")) for x in mjfs]; tot = sum(int(d.get("total_lines", 0)) for d in ds); cov = sum(int(d.get("covered_lines", 0)) for d in ds); pct = (cov * 100.0 / tot) if tot > 0 else 0.0; print(f"kcov Bash coverage: {pct:.2f}% ({cov}/{tot} lines, min >= 95.0%)"); sys.exit(0 if pct >= 95.0 else 1)'
	@echo "✔ [BATS + kcov] Suites passed (>=95% coverage) and Cobertura XML written to .agents/.cache/coverage/bash.xml."

qa-lab: build
	@echo "🧪 [Lab] Running embedded offline laboratory (QA-LAB-11X-STD, $0 API spend, Zero-Footprint)..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-node \
		node tests/lab/run-lab.mjs --json
	@echo "✔ [Lab] Embedded offline laboratory passed (R4, trimodal fixtures & adversarial mutants)."

qa-lab-e2e: build
	@echo "🎭 [Lab E2E] Running embedded Playwright + Axe WCAG 2.1 AA lab (shm_size: 1gb, offline)..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" run --rm -T \
		-u "$(QA_UID):$(QA_GID)" qa-e2e \
		node tests/lab/leaderboard.e2e.mjs
	@echo "✔ [Lab E2E] Embedded Playwright + Axe WCAG 2.1 AA verified (Dark & Light, 0 violations)."

qa-all: build qa-lint qa-unit qa-e2e qa-bats
	@echo "✅ [QA-11X] All offline verification suites passed ($0 API spend)."

qa-clean:
	@echo "🧹 [Clean] Cleaning Level-1 technical caches & orphan Compose resources..."
	@docker compose --project-directory "$(PROJECT_DIR)" -f "$(COMPOSE_FILE)" down --remove-orphans >/dev/null 2>&1 || true
	@rm -rf "$(PROJECT_DIR)/.eslintcache" "$(PROJECT_DIR)/.nyc_output" "$(PROJECT_DIR)/.bats-battery" "$(PROJECT_DIR)/kcov-merged" "$(PROJECT_DIR)/.stryker-tmp"
	@echo "✔ [Clean] Level-1 caches purged (results/, reports & Docker images preserved)."

clean: qa-clean
