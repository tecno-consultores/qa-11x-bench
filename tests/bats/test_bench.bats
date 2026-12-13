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
#!/usr/bin/env bash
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

@test "QA-GIT-MODE-01: scripts/bench.sh is executable on disk" {
  [ -x "${BENCH_SCRIPT}" ]
}

@test "--help and bare invocation print usage and exit 0" {
  run bash "${BENCH_SCRIPT}" --help
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"Usage: ./scripts/bench.sh"* ]]

  run bash "${BENCH_SCRIPT}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"validate"* ]]
}

@test "Rule Zero root guard blocks UID 0 outside container" {
  cat >"${FAKE_BIN}/id" <<'EOF'
#!/usr/bin/env bash
echo 0
EOF
  chmod +x "${FAKE_BIN}/id"

  run env PATH="${FAKE_BIN}:${PATH}" BENCH_DOCKERENV_PATH="${TEST_TMP}/no-dockerenv" bash "${BENCH_SCRIPT}" --help
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"Refusing to run bench.sh as root"* ]]
}

@test "validate runs inside pinned non-root offline Docker container" {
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

@test "ingest mounts external run directory read-only and forwards /input-run-1" {
  ext_run="${TEST_TMP}/ext-run"
  mkdir -p "${ext_run}"

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" ingest --run-dir "${ext_run}"
  [ "${status}" -eq 0 ]
  logged="$(cat "${DOCKER_LOG}")"
  [[ "${logged}" == *":/input-run-1:ro"* ]]
  [[ "${logged}" == *"node dist/cli.js ingest --run-dir /input-run-1"* ]]
}

@test "ingest rejects nonexistent run path and missing flag value" {
  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" ingest --run-dir "${TEST_TMP}/does-not-exist"
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"does not exist"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" ingest --run-dir
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"Missing path value"* ]]
}

@test "build-site and summary invoke offline container cleanly" {
  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" build-site
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js build-site"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" bash "${BENCH_SCRIPT}" summary --markdown
  [ "${status}" -eq 0 ]
  [[ "$(cat "${DOCKER_LOG}")" == *"node dist/cli.js summary --markdown"* ]]
}

@test "unknown command exits 2" {
  run bash "${BENCH_SCRIPT}" bogus-subcommand
  [ "${status}" -eq 2 ]
  [[ "${output}" == *"Unknown command"* ]]
}

@test "run-lab-ab validates opt-in qa-11x-lab runner in dry-run and --execute modes" {
  run env QA11X_LAB_DIR="${TEST_TMP}/missing-lab" bash "${BENCH_SCRIPT}" run-lab-ab
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"not found"* ]]

  fake_lab="${TEST_TMP}/fake-lab"
  mkdir -p "${fake_lab}/benchmarks/agentic"
  cat >"${fake_lab}/benchmarks/agentic/run.mjs" <<'EOF'
console.log('FAKE_LAB_RUN:' + process.argv.slice(2).join(' '));
EOF
  cat >"${FAKE_BIN}/node" <<'EOF'
#!/usr/bin/env bash
printf 'NODE_INVOKED:%s\n' "$*"
EOF
  chmod +x "${FAKE_BIN}/node"

  run env QA11X_LAB_DIR="${fake_lab}" bash "${BENCH_SCRIPT}" run-lab-ab --suite core
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"dry-run"* ]]
  [[ "${output}" == *"--selftest"* ]]

  run env PATH="${FAKE_BIN}:${PATH}" QA11X_LAB_DIR="${fake_lab}" bash "${BENCH_SCRIPT}" run-lab-ab --execute --suite core --runs 3
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"--selftest"* ]]
  [[ "${output}" == *"--suite core --runs 3"* ]]
}
