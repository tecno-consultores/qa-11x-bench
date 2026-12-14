#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)
#
# Rule Zero CLI wrapper for qa-11x-bench.
# Executes validate, ingest, build-site, verify-leaderboard, and summary offline inside pinned non-root Docker.
# Provides strictly opt-in run-lab-ab delegation to ../qa-11x-lab/benchmarks/agentic/run.mjs.

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
NODE_IMAGE="${QA_NODE_IMAGE:-sinfallas/base-node-ionic:26@sha256:3349056a95914ff0d8ea2373ef21f9519d2350c5fbf14cbc99b5b87b1904ccf9}"

DOCKERENV_PATH="${BENCH_DOCKERENV_PATH:-/.dockerenv}"

require_non_root() {
  if [ "$(id -u)" -eq 0 ] && [ ! -f "${DOCKERENV_PATH}" ]; then
    echo "ERROR [Rule Zero]: Refusing to run bench.sh as root outside a container." >&2
    exit 1
  fi
}

show_help() {
  cat <<'EOF'
Usage: ./scripts/bench.sh <command> [options]

Offline Rule Zero Docker commands (--network none, non-root):
  validate           [--run <path> | --results-dir <dir>] [--json]
                     Validate archived runs in results/ or a single run file/directory.
  ingest             --run-dir <path> [--results-dir <dir>] [--json]
                     Audit and ingest a benchmark run into results/index.json.
  build-site         [--results-dir <dir>] [--out-dir <dir>] [--json]
                     Generate dist/index.html (WCAG 2.1 AA) and dist/leaderboard.json.
  verify-leaderboard <path> [--json]
                     Validate dist/leaderboard.json schema 1.0.0 and index_sha256 offline.
  summary            [--results-dir <dir>] [--markdown | --json]
                     Print summary metrics for archived benchmark runs.
  --version          Print package version.
  --help             Show this help message.

Strictly Opt-In Live Runner Delegation (never invoked by make qa-all):
  run-lab-ab [--execute] [run.mjs flags...]
             Verify ../qa-11x-lab/benchmarks/agentic/run.mjs exists and show
             (or run with --execute) mandatory --selftest + opt-in A/B run.
EOF
}

resolve_abs_path() {
  local target="$1"
  if [ -d "${target}" ]; then
    (cd -- "${target}" && pwd -P)
    return 0
  fi
  if [ -f "${target}" ]; then
    local parent
    parent="$(cd -- "$(dirname -- "${target}")" && pwd -P)"
    printf '%s/%s\n' "${parent}" "$(basename -- "${target}")"
    return 0
  fi
  return 1
}

run_in_node_container() {
  local cli_path="${BENCH_CLI_PATH:-${REPO_ROOT}/dist/cli.js}"
  if [ ! -f "${cli_path}" ]; then
    echo "ERROR: Compiled CLI missing at dist/cli.js. Run 'make build' first." >&2
    exit 1
  fi
  if ! command -v docker >/dev/null 2>&1; then
    echo "ERROR [Rule Zero]: docker binary is required to run qa-11x-bench commands." >&2
    exit 1
  fi

  local cmd_name="${1:-}"
  local -a extra_mounts=()
  local -a forwarded=()
  local mount_index=0
  local arg=""
  local arg_idx=0
  local next_is_path=0
  local seen_positional=0
  local pending_path=""

  for arg in "$@"; do
    arg_idx=$((arg_idx + 1))
    pending_path=""
    if [ "${next_is_path}" -eq 1 ]; then
      next_is_path=0
      pending_path="${arg}"
    elif [ "${cmd_name}" = "verify-leaderboard" ] && [ "${arg_idx}" -gt 1 ] && [ "${seen_positional}" -eq 0 ] && [[ "${arg}" != -* ]]; then
      seen_positional=1
      pending_path="${arg}"
    else
      case "${arg}" in
        --run-dir | --run | --file)
          forwarded+=("${arg}")
          next_is_path=1
          ;;
        *)
          forwarded+=("${arg}")
          ;;
      esac
    fi

    if [ -n "${pending_path}" ]; then
      local abs_target=""
      if ! abs_target="$(resolve_abs_path "${pending_path}")"; then
        echo "ERROR: Input path does not exist: ${pending_path}" >&2
        exit 1
      fi
      case "${abs_target}" in
        "${REPO_ROOT}"/*)
          forwarded+=("${abs_target#"${REPO_ROOT}/"}")
          ;;
        "${REPO_ROOT}")
          forwarded+=(".")
          ;;
        *)
          mount_index=$((mount_index + 1))
          local container_mount="/input-run-${mount_index}"
          extra_mounts+=(-v "${abs_target}:${container_mount}:ro")
          forwarded+=("${container_mount}")
          ;;
      esac
    fi
  done

  if [ "${next_is_path}" -eq 1 ]; then
    echo "ERROR: Missing path value after --run-dir/--run/--file." >&2
    exit 1
  fi

  docker run --rm --restart=no --init \
    --network none \
    --cpus="${QA_CPU_LIMIT:-2}" \
    --memory="${QA_MEM_LIMIT:-2g}" \
    --pids-limit=256 \
    --cap-drop=ALL \
    --security-opt=no-new-privileges:true \
    -u "$(id -u):$(id -g)" \
    -e HOME=/tmp \
    -e pnpm_config_manage_package_manager_versions=false \
    -v "${REPO_ROOT}:/app" \
    "${extra_mounts[@]}" \
    -w /app \
    "${NODE_IMAGE}" \
    node dist/cli.js "${forwarded[@]}"
}

run_lab_ab() {
  local lab_dir="${QA11X_LAB_DIR:-${REPO_ROOT}/../qa-11x-lab}"
  local lab_runner="${lab_dir}/benchmarks/agentic/run.mjs"

  if [ ! -f "${lab_runner}" ]; then
    echo "ERROR: Opt-in qa-11x-lab runner not found at: ${lab_runner}" >&2
    echo "Set QA11X_LAB_DIR to your local qa-11x-lab checkout path." >&2
    exit 1
  fi

  local execute=0
  local -a lab_args=()
  local arg=""
  for arg in "$@"; do
    if [ "${arg}" = "--execute" ]; then
      execute=1
    else
      lab_args+=("${arg}")
    fi
  done

  if [ "${#lab_args[@]}" -eq 0 ]; then
    lab_args=(--suite extended --seed 42 --arms "baseline,qa11x" --runs 5 --runner claude)
  fi

  if [ "${execute}" -eq 0 ]; then
    echo "Opt-in qa-11x-lab A/B runner detected (dry-run; \$0 API spend)."
    echo "Pre-flight selftest command:"
    echo "  node ${lab_runner} --selftest"
    echo "Live A/B command:"
    echo "  node ${lab_runner} ${lab_args[*]}"
    echo "Re-run with '--execute' to invoke pre-flight selftest and the live A/B session."
    return 0
  fi

  if ! command -v node >/dev/null 2>&1; then
    echo "ERROR: node is required on host to execute opt-in live A/B runs." >&2
    exit 1
  fi

  echo "Running mandatory pre-flight --selftest before live A/B session..."
  node "${lab_runner}" --selftest
  echo "Pre-flight --selftest passed. Starting opt-in live A/B run..."
  node "${lab_runner}" "${lab_args[@]}"
}

main() {
  require_non_root

  if [ "$#" -eq 0 ]; then
    show_help
    exit 0
  fi

  local cmd="$1"
  shift

  case "${cmd}" in
    -h | --help | help)
      show_help
      ;;
    validate | ingest | build-site | verify-leaderboard | summary | --version | -v)
      run_in_node_container "${cmd}" "$@"
      ;;
    run-lab-ab)
      run_lab_ab "$@"
      ;;
    *)
      echo "ERROR: Unknown command '${cmd}'. Run './scripts/bench.sh --help' for usage." >&2
      exit 2
      ;;
  esac
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
