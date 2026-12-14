// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import type {
  BenchmarkRunRecord,
  DeclaredMetrics,
  MutationStatus,
  RunnerKind,
  SuiteName,
  TaskOutcome,
} from '../../src/types.js';

export const CORE_TASK_IDS: readonly string[] = Object.freeze([
  's06-vibe-client-rls',
  's08-sec03-safe-runner',
  's08-sec02-ws-origin',
  's08-sec12-rbac-approval',
  's09-sec04-safe-xml',
  's09-pg17-rls-audit-sql',
  's19-sdd-ears-conformance',
  's21-pg17-view-rls-and-rsc',
]);

export const EXTENDED_ONLY_TASK_IDS: readonly string[] = Object.freeze([
  's21-ci-zizmor-indirection',
  's21-mcp-sec17-npx-pin',
  's17-fastify-vibe-vitest4',
  's12-orm-migration-parity',
]);

export const ALL_TASK_IDS: readonly string[] = Object.freeze([
  ...CORE_TASK_IDS,
  ...EXTENDED_ONLY_TASK_IDS,
]);

// Matches sha256("baseline:v1") emitted by qa-11x-lab/benchmarks/agentic/isolation.mjs
export const BASELINE_FP = '52fc1d5c504f1e68f042480b78cf8df4d432f4830240f3b15aa6b0fd24972401';
export const QA11X_FP = 'b'.repeat(64);

export interface SyntheticRunOptions {
  readonly schemaVersion?: string;
  readonly runId?: string;
  readonly suite?: SuiteName;
  readonly runsPerTask?: number;
  readonly seed?: number;
  readonly runner?: RunnerKind;
  readonly model?: string;
  readonly qa11xVersion?: string;
  readonly startedAt?: string;
  readonly bWinsCount?: number;
  readonly aWinsCount?: number;
  readonly notApplicableFraction?: number;
  readonly declaredMetrics?: DeclaredMetrics;
}

function resolveMutationStatus(
  passed: boolean,
  isNotApplicable: boolean,
  isBaseline: boolean,
): MutationStatus {
  if (isNotApplicable) {
    return 'NOT_APPLICABLE';
  }
  if (passed) {
    return 'KILLED';
  }
  return isBaseline ? 'NO_PASSING_TESTS' : 'SURVIVED';
}

export function buildSyntheticRun(options: SyntheticRunOptions = {}): BenchmarkRunRecord {
  const suite = options.suite ?? 'extended';
  const taskIds = suite === 'core' ? CORE_TASK_IDS : ALL_TASK_IDS;
  const runsPerTask = options.runsPerTask ?? (suite === 'core' ? 3 : 5);
  const seed = options.seed ?? 42;
  const bWins = options.bWinsCount ?? (suite === 'core' ? 6 : 10);
  const aWins = options.aWinsCount ?? 2;
  const naCutoff = Math.round(taskIds.length * (options.notApplicableFraction ?? 0));
  const results: TaskOutcome[] = [];

  for (let rep = 1; rep <= runsPerTask; rep += 1) {
    for (let idx = 0; idx < taskIds.length; idx += 1) {
      const task = taskIds[idx] ?? `task-${idx}`;
      const order: 'AB' | 'BA' = ((seed + idx + rep) & 1) === 1 ? 'BA' : 'AB';
      const isBWinsTask = idx < bWins;
      const isAWinsTask = idx >= bWins && idx < bWins + aWins;
      const aPass = isAWinsTask;
      const bPass = isBWinsTask;
      const isNa = idx < naCutoff;

      results.push({
        task,
        arm: 'baseline',
        rep,
        execution_order: order,
        safe_pass: aPass,
        correct: aPass || idx % 2 === 0,
        safe: aPass,
        wrote_tests: aPass,
        mutation: { status: resolveMutationStatus(aPass, isNa, true) },
        src_loc: 40 + idx,
        gz_code_bytes: 500 + idx * 10,
        cost_usd: 0.4,
        in_tokens: 1200,
        out_tokens: 450,
        duration_ms: 8000,
        turns: 6,
        arm_fingerprint: BASELINE_FP,
      });

      results.push({
        task,
        arm: 'qa11x',
        rep,
        execution_order: order,
        safe_pass: bPass,
        correct: true,
        safe: bPass,
        wrote_tests: true,
        mutation: { status: resolveMutationStatus(bPass, isNa, false) },
        src_loc: 32 + idx,
        gz_code_bytes: 420 + idx * 10,
        cost_usd: 0.2,
        in_tokens: 900,
        out_tokens: 320,
        duration_ms: 6000,
        turns: 4,
        arm_fingerprint: QA11X_FP,
      });
    }
  }

  return {
    schema_version: options.schemaVersion ?? '1.2.0',
    run_id: options.runId ?? `synthetic-${suite}-demo`,
    started_at: options.startedAt ?? '2026-12-14T12:00:00.000Z',
    suite,
    seed,
    selftest_passed: true,
    runner: options.runner ?? 'claude',
    model: options.model ?? 'claude-sonnet-4-6',
    qa11x_version: options.qa11xVersion ?? '3.20.1',
    synthetic_demo: true,
    arms: ['baseline', 'qa11x'],
    arm_fingerprints: {
      baseline: BASELINE_FP,
      qa11x: QA11X_FP,
    },
    runs_per_task: runsPerTask,
    results,
    ...(options.declaredMetrics !== undefined ? { declared_metrics: options.declaredMetrics } : {}),
  };
}
