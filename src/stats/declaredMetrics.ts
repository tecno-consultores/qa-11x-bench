// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  METRIC_TOLERANCE,
  isFiniteNumber,
  type ArmSummary,
  type ComparisonMetrics,
  type DeclaredMetrics,
} from '../types.js';

interface MetricComparisonCheck {
  readonly label: string;
  readonly declared: number | null | undefined;
  readonly computed: number | null | undefined;
}

function isUnitProbability(value: number): boolean {
  return isFiniteNumber(value) && value >= 0 && value <= 1;
}

function checkUnitInterval(label: string, value: number | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isUnitProbability(value)) {
    return `Impossible declared metric '${label}': ${String(value)} must be within [0, 1].`;
  }
  return null;
}

function checkPassOrder(
  armLabel: string,
  passAt1: number | undefined,
  passPowK: number | undefined,
): string | null {
  if (!isFiniteNumber(passAt1) || !isFiniteNumber(passPowK)) {
    return null;
  }
  if (passPowK > passAt1 + 1e-12) {
    return `Impossible declared metric for ${armLabel}: pass^k (${passPowK}) exceeds pass@1 (${passAt1}).`;
  }
  return null;
}

function checkNullDiscrepancy(check: MetricComparisonCheck): string | null {
  if (check.computed === null) {
    return null;
  }
  return `Declared metric '${check.label}' is null but independently computed ${String(check.computed)}.`;
}

function checkNumericDiscrepancy(
  label: string,
  declared: number,
  computed: number | null | undefined,
  tolerance: number,
): string | null {
  if (!isFiniteNumber(computed)) {
    return `Declared metric '${label}'=${declared} cannot be verified against null computed metric.`;
  }
  const diff = Math.abs(declared - computed);
  if (diff > tolerance) {
    return `Tampered metric '${label}': declared=${declared}, computed=${computed.toFixed(6)} (diff=${diff.toFixed(6)} > ${tolerance}).`;
  }
  return null;
}

function checkSingleDiscrepancy(check: MetricComparisonCheck, tolerance: number): string | null {
  if (check.declared === undefined) {
    return null;
  }
  if (check.declared === null) {
    return checkNullDiscrepancy(check);
  }
  return checkNumericDiscrepancy(check.label, check.declared, check.computed, tolerance);
}

function collectDeclaredRangeErrors(declared: DeclaredMetrics): string[] {
  const checks: (string | null)[] = [
    checkUnitInterval('safe_pass_a', declared.safe_pass_a),
    checkUnitInterval('safe_pass_b', declared.safe_pass_b),
    checkUnitInterval('pass_at_1_a', declared.pass_at_1_a),
    checkUnitInterval('pass_pow_k_a', declared.pass_pow_k_a),
    checkUnitInterval('pass_at_1_b', declared.pass_at_1_b),
    checkUnitInterval('pass_pow_k_b', declared.pass_pow_k_b),
    checkUnitInterval('p_value', declared.p_value),
    checkUnitInterval('mutation_killed_a', declared.mutation_killed_a),
    checkUnitInterval('mutation_killed_b', declared.mutation_killed_b),
    checkPassOrder('armA', declared.pass_at_1_a, declared.pass_pow_k_a),
    checkPassOrder('armB', declared.pass_at_1_b, declared.pass_pow_k_b),
  ];
  return checks.filter((msg): msg is string => msg !== null);
}

function buildArmMetricChecks(
  declared: DeclaredMetrics,
  armA: ArmSummary,
  armB: ArmSummary,
): readonly MetricComparisonCheck[] {
  return [
    { label: 'safe_pass_a', declared: declared.safe_pass_a, computed: armA.safe_pass_rate },
    { label: 'safe_pass_b', declared: declared.safe_pass_b, computed: armB.safe_pass_rate },
    { label: 'pass_at_1_a', declared: declared.pass_at_1_a, computed: armA.pass_at_1 },
    { label: 'pass_pow_k_a', declared: declared.pass_pow_k_a, computed: armA.pass_pow_k },
    { label: 'pass_at_1_b', declared: declared.pass_at_1_b, computed: armB.pass_at_1 },
    { label: 'pass_pow_k_b', declared: declared.pass_pow_k_b, computed: armB.pass_pow_k },
    {
      label: 'mutation_killed_a',
      declared: declared.mutation_killed_a,
      computed: armA.mutation_killed_rate,
    },
    {
      label: 'mutation_killed_b',
      declared: declared.mutation_killed_b,
      computed: armB.mutation_killed_rate,
    },
  ];
}

function collectDeclaredDiscrepancyErrors(
  computed: ComparisonMetrics,
  declared: DeclaredMetrics,
  tolerance: number,
): string[] {
  const armA = computed.arms[computed.arm_a];
  const armB = computed.arms[computed.arm_b];
  const globalChecks: readonly MetricComparisonCheck[] = [
    {
      label: 'delta_safe_pass',
      declared: declared.delta_safe_pass,
      computed: computed.delta_safe_pass,
    },
    { label: 'p_value', declared: declared.p_value, computed: computed.safe_pass_p_value },
    {
      label: 'cost_geomean_ratio',
      declared: declared.cost_geomean_ratio,
      computed: computed.cost_geomean_ratio,
    },
    {
      label: 'duration_geomean_ratio',
      declared: declared.duration_geomean_ratio,
      computed: computed.duration_geomean_ratio,
    },
  ];
  const armChecks = armA && armB ? buildArmMetricChecks(declared, armA, armB) : [];
  return [...armChecks, ...globalChecks]
    .map((pair) => checkSingleDiscrepancy(pair, tolerance))
    .filter((msg): msg is string => msg !== null);
}

/** Cross-check declared run metrics against independently recomputed stats (fail-closed > 1e-4). */
export function verifyDeclaredMetrics(
  computed: ComparisonMetrics,
  declared: DeclaredMetrics | undefined,
  tolerance = METRIC_TOLERANCE,
): readonly string[] {
  if (!declared) {
    return [];
  }
  const rangeErrors = collectDeclaredRangeErrors(declared);
  const diffErrors = collectDeclaredDiscrepancyErrors(computed, declared, tolerance);
  return [...rangeErrors, ...diffErrors];
}
