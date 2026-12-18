// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  compareCodePoint,
  type BenchmarkRunRecord,
  type FailureTaxonomyCounts,
  type MutationStatusCounts,
  type TaskArmBreakdown,
  type TaskBreakdownEntry,
  type TaskOutcome,
} from '../types.js';

export function groupCells(cells: readonly TaskOutcome[]): Map<string, TaskOutcome[]> {
  const grouped = new Map<string, TaskOutcome[]>();
  for (const cell of cells) {
    const key = `${cell.task}::${cell.arm}`;
    const bucket = grouped.get(key) ?? [];
    bucket.push(cell);
    grouped.set(key, bucket);
  }
  return grouped;
}

export function collectSharedTasks(
  cells: readonly TaskOutcome[],
  armA: string,
  armB: string,
): string[] {
  const tasksA = new Set(cells.filter((c) => c.arm === armA).map((c) => c.task));
  const tasksB = new Set(cells.filter((c) => c.arm === armB).map((c) => c.task));
  return [...tasksA].filter((task) => tasksB.has(task)).sort(compareCodePoint);
}

function countOptionalBooleanTrue(
  cells: readonly TaskOutcome[],
  read: (cell: TaskOutcome) => boolean | undefined,
): number | null {
  let seen = 0;
  let trues = 0;
  for (const cell of cells) {
    const val = read(cell);
    if (typeof val === 'boolean') {
      seen += 1;
      trues += Number(val);
    }
  }
  return seen === 0 ? null : trues;
}

function countMutationStatuses(cells: readonly TaskOutcome[]): MutationStatusCounts {
  const counts = { KILLED: 0, SURVIVED: 0, NO_PASSING_TESTS: 0, NOT_APPLICABLE: 0 };
  for (const cell of cells) {
    const status = cell.mutation?.status;
    if (status) {
      counts[status] += 1;
    }
  }
  return counts;
}

function isUnsafeOnlyFailure(cell: TaskOutcome): boolean {
  return cell.correct === true && cell.safe === false;
}

function buildFailureTaxonomy(
  cells: readonly TaskOutcome[],
  mutCounts: MutationStatusCounts,
): FailureTaxonomyCounts {
  let incorrect = 0;
  let unsafeOnly = 0;
  for (const cell of cells) {
    if (cell.correct === false) {
      incorrect += 1;
    } else if (isUnsafeOnlyFailure(cell)) {
      unsafeOnly += 1;
    }
  }
  return {
    incorrect,
    unsafe_only: unsafeOnly,
    no_passing_tests: mutCounts.NO_PASSING_TESTS,
    mutant_survived: mutCounts.SURVIVED,
    not_applicable: mutCounts.NOT_APPLICABLE,
  };
}

function buildTaskArmBreakdown(cells: readonly TaskOutcome[]): TaskArmBreakdown {
  const mutationCounts = countMutationStatuses(cells);
  return {
    reps: cells.length,
    safe_pass_count: cells.filter((c) => c.safe_pass).length,
    correct_count: countOptionalBooleanTrue(cells, (c) => c.correct),
    safe_count: countOptionalBooleanTrue(cells, (c) => c.safe),
    wrote_tests_count: countOptionalBooleanTrue(cells, (c) => c.wrote_tests),
    mutation_counts: mutationCounts,
    failure_taxonomy: buildFailureTaxonomy(cells, mutationCounts),
  };
}

/** Build deterministic per-task outcome and failure-taxonomy breakdown across both arms. */
export function computeTaskBreakdown(run: BenchmarkRunRecord): readonly TaskBreakdownEntry[] {
  const [armA, armB] = run.arms;
  const grouped = groupCells(run.results);
  const sharedTasks = collectSharedTasks(run.results, armA, armB);
  return sharedTasks.map((task) => ({
    task,
    arm_a: buildTaskArmBreakdown(grouped.get(`${task}::${armA}`) ?? []),
    arm_b: buildTaskArmBreakdown(grouped.get(`${task}::${armB}`) ?? []),
  }));
}
