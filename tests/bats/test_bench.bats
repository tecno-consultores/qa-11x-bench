#!/usr/bin/env bats
# SPDX-License-Identifier: MIT
# Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

setup() {
  TEST_TMP="$(mktemp -d /tmp/qa11x-bats.XXXXXX)"
  FAKE_BIN="${TEST_TMP}/bin"
  mkdir -p "${FAKE_BIN}"
  DOCKER_LOG="${TEST_TMP}/docker.log"
  export DOCKER_LOG

  cat >"${FAKE_BIN}/docker" <<'EOF'
#!/bin/sh
printf '%s\n' "$*" >"${DOCKER_LOG}"
exit 0
EOF
  chmod +x "${FAKE_BIN}/docker"

  BENCH_SCRIPT="${BATS_TEST_DIRNAME}/../../scripts/bench.sh"
  REPO_ROOT_REAL="$(cd -- "${BATS_TEST_DIRNAME}/../.." && pwd)"
}

teardown() {
  rm -rf "${TEST_TMP}"
}

@test "REQ-004 QA-GIT-MODE-01: scripts/bench.sh is executable on disk" {
  [ -x "${BENCH_SCRIPT}" ]
}

@test "REQ-003 REQ-004: --help and bare invocation print usage including verify-leaderboard and exit 0" {
  run bash "${BENCH_SCRIPT}" --help
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"Usage: ./scripts/bench.sh"* ]]
  [[ "${output}" == *"verify-leaderboard"* ]]

  run bash "${BENCH_SCRIPT}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"validate"* ]]
}

@test "REQ-004: Rule Zero root guard blocks UID 0 outside container" {
  cat >"${FAKE_BIN}/id" <<'EOF'
#!/bin/sh
echo 0
EOF
  chmod +x "${FAKE_BIN}/id"

  run env PATH="${FAKE_BIN}:${PATH}" BENCH_DOCKERENV_PATH="${TEST_TMP}/no-dockerenv" bash "${BENCH_SCRIPT}" --help
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"Refusing to run bench.sh as root"* ]]
}

@test "REQ-004: validate checks missing dist/cli.js, missing docker, and runs offline container" {
  run env PATH="${FAKE_BIN}:${PATH}" BENCH_CLI_PATH="${TEST_TMP}/missing-cli.js" bash "${BENCH_SCRIPT}" validate
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"Compiled CLI missing"* ]]

  run env PATH="/usr/bin:/bin" bash "${BENCH_SCRIPT}" validate
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"docker binary is required"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" validate
  [ "${status}" -eq 0 ]
  logged="$(cat "${DOCKER_LOG}")"
  [[ "${logged}" == *"--network none"* ]]
  [[ "${logged}" == *"--cap-drop=ALL"* ]]
  [[ "${logged}" == *"--security-opt=no-new-privileges:true"* ]]
  [[ "${logged}" == *"HOME=/tmp"* ]]
  [[ "${logged}" == *"pnpm_config_manage_package_manager_versions=false"* ]]
  [[ "${logged}" == *"sinfallas/base-node-ionic:26@sha256:"* ]]
  [[ "${logged}" == *"node dist/cli.js validate"* ]]
}

@test "REQ-004: ingest mounts external run directory read-only and maps repo root and relative files" {
  ext_run="${TEST_TMP}/ext-run"
  mkdir -p "${ext_run}"

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" ingest --run-dir "${ext_run}"
  [ "${status}" -eq 0 ]
  logged="$(cat "${DOCKER_LOG}")"
  [[ "${logged}" == *":/input-run-1:ro"* ]]
  [[ "${logged}" == *"node dist/cli.js ingest --run-dir /input-run-1"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" validate --run "${REPO_ROOT_REAL}/results/index.json"
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js validate --run results/index.json"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" validate --run "${REPO_ROOT_REAL}"
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js validate --run ."* ]]
}

@test "REQ-003 REQ-006: verify-leaderboard mounts external file read-only and supports positional and --file flags" {
  ext_lb="${TEST_TMP}/leaderboard.json"
  printf '{"schema_version":"1.0.0","runs":[]}\n' >"${ext_lb}"

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" verify-leaderboard "${ext_lb}" --json
  [ "${status}" -eq 0 ]
  logged="$(cat "${DOCKER_LOG}")"
  [[ "${logged}" == *"--network none"* ]]
  [[ "${logged}" == *":/input-run-1:ro"* ]]
  [[ "${logged}" == *"node dist/cli.js verify-leaderboard /input-run-1 --json"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" verify-leaderboard --file "${ext_lb}"
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js verify-leaderboard --file /input-run-1"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" verify-leaderboard "${TEST_TMP}/missing-lb.json"
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"does not exist"* ]]
}

@test "REQ-004: ingest rejects nonexistent run path and missing flag value" {
  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" ingest --run-dir "${TEST_TMP}/does-not-exist"
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"does not exist"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" ingest --run-dir
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"Missing path value"* ]]
}

@test "REQ-004: build-site and summary invoke offline container cleanly" {
  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" build-site
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js build-site"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" summary --markdown
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js summary --markdown"* ]]
}

@test "REQ-004: run-lab-ab handles missing runner and dry-run default and custom args" {
  run env QA11X_LAB_DIR="${TEST_TMP}/missing-lab" bash "${BENCH_SCRIPT}" run-lab-ab
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"not found"* ]]

  fake_lab="${TEST_TMP}/fake-lab"
  mkdir -p "${fake_lab}/benchmarks/agentic"
  printf "console.log('ok');\n" >"${fake_lab}/benchmarks/agentic/run.mjs"

  run env QA11X_LAB_DIR="${fake_lab}" bash "${BENCH_SCRIPT}" run-lab-ab
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"--suite extended"* ]]

  run env QA11X_LAB_DIR="${fake_lab}" bash "${BENCH_SCRIPT}" run-lab-ab --suite core --runs 3
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"dry-run"* ]]
  [[ "${output}" == *"--suite core --runs 3"* ]]
}

@test "REQ-004 REQ-006: run-lab-ab --execute guards missing node and runs pre-flight selftest plus live args" {
  fake_lab="${TEST_TMP}/fake-lab"
  mkdir -p "${fake_lab}/benchmarks/agentic"
  printf "console.log('ok');\n" >"${fake_lab}/benchmarks/agentic/run.mjs"

  run env PATH="/usr/bin:/bin" QA11X_LAB_DIR="${fake_lab}" bash "${BENCH_SCRIPT}" run-lab-ab --execute --suite core
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"node is required"* ]]

  cat >"${FAKE_BIN}/node" <<'EOF'
#!/bin/sh
printf 'NODE_INVOKED:%s\n' "$*"
EOF
  chmod +x "${FAKE_BIN}/node"

  run env PATH="${FAKE_BIN}:${PATH}" QA11X_LAB_DIR="${fake_lab}" bash "${BENCH_SCRIPT}" run-lab-ab --execute --suite core --runs 3
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"--selftest"* ]]
  [[ "${output}" == *"--suite core --runs 3"* ]]
}

@test "REQ-004: unknown command exits 2" {
  run bash "${BENCH_SCRIPT}" bogus-subcommand
  [ "${status}" -eq 2 ]
  [[ "${output}" == *"Unknown command"* ]]
}
