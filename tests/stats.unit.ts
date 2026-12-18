// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { describe, expect, it } from 'vitest';
import {
  computeComparisonMetrics,
  computePassMetrics,
  computePassPowCurve,
  computeTaskBreakdown,
  geometricMean,
  mean,
  median,
  pairedBootstrapCI95,
  signTestPValue,
  unbiasedPassPowK,
  verifyDeclaredMetrics,
} from '../src/stats.js';
import { buildSyntheticRun } from './fixtures/syntheticFixtures.js';

describe('stats.ts — independent deterministic statistics (REQ-002, REQ-003)', () => {
  it('REQ-002: computes exact two-sided sign-test p-values (10-2 => 0.0386)', () => {
    expect(signTestPValue(0, 0)).toBe(1);
    expect(signTestPValue(3, 3)).toBe(1);
    expect(signTestPValue(6, 0)).toBeCloseTo(0.03125, 6);
    expect(signTestPValue(10, 2)).toBeCloseTo(0.03857421875, 6);
    expect(signTestPValue(10, 2).toFixed(4)).toBe('0.0386');
    expect(signTestPValue(2, 10)).toBeCloseTo(0.03857421875, 6);
  });

  it('REQ-002: computes mean, median, and geometricMean with empty and edge inputs', () => {
    expect(mean([])).toBeNull();
    expect(mean([1, 2, 3])).toBe(2);
    expect(median([])).toBeNull();
    expect(median([10, 2, 6])).toBe(6);
    expect(median([10, 2, 6, 8])).toBe(7);
    expect(geometricMean([])).toBeNull();
    expect(geometricMean([0, -2])).toBeNull();
    expect(geometricMean([0.5, 2.0])).toBeCloseTo(1.0, 9);
  });

  it('REQ-002: computes unbiased pass^k curve C(c,k)/C(n,k) and legacy pass^k', () => {
    expect(unbiasedPassPowK(5, 4, 0)).toBeNull();
    expect(unbiasedPassPowK(5, 4, 6)).toBeNull();
    expect(unbiasedPassPowK(0, 0, 1)).toBeNull();
    expect(unbiasedPassPowK(5, 4, 1)).toBeCloseTo(0.8, 9);
    expect(unbiasedPassPowK(5, 4, 2)).toBeCloseTo(0.6, 9);
    expect(unbiasedPassPowK(5, 4, 3)).toBeCloseTo(0.4, 9);
    expect(unbiasedPassPowK(5, 4, 4)).toBeCloseTo(0.2, 9);
    expect(unbiasedPassPowK(5, 4, 5)).toBe(0);

    const curve5 = computePassPowCurve([true, true, true, true, false]);
    expect(curve5['1']).toBeCloseTo(0.8, 9);
    expect(curve5['2']).toBeCloseTo(0.6, 9);
    expect(curve5['3']).toBeCloseTo(0.4, 9);
    expect(curve5['4']).toBeCloseTo(0.2, 9);
    expect(curve5['5']).toBe(0);

    const curve3 = computePassPowCurve([true, true, false]);
    expect(curve3['1']).toBeCloseTo(2 / 3, 9);
    expect(curve3['2']).toBeCloseTo(1 / 3, 9);
    expect(curve3['3']).toBe(0);
    expect(curve3['5']).toBeNull();

    expect(computePassMetrics([])).toEqual({
      k: 0,
      pass_at_1: 0,
      pass_pow_k: 0,
      pass_pow_curve: { '1': null, '3': null, '5': null },
    });
    expect(computePassMetrics([true])).toEqual({
      k: 1,
      pass_at_1: 1,
      pass_pow_k: 1,
      pass_pow_curve: { '1': 1, '3': null, '5': null },
    });
    const half = computePassMetrics([true, false]);
    expect(half.k).toBe(2);
    expect(half.pass_at_1).toBe(0.5);
    expect(half.pass_pow_k).toBe(0.25);
    expect(half.pass_pow_curve).toEqual({ '1': 0.5, '2': 0, '3': null, '5': null });
    expect(half.pass_pow_k).toBeLessThanOrEqual(half.pass_at_1);
  });

  it('REQ-002: produces deterministic paired 95% bootstrap CIs with fixed seed', () => {
    expect(pairedBootstrapCI95([1], mean)).toBeNull();
    expect(pairedBootstrapCI95([1, 2], () => null)).toBeNull();

    const deltas = [1, 1, 1, 0, 1, -1, 1, 1, 1, 1, -1, 1];
    const ciDefault = pairedBootstrapCI95(deltas, mean);
    const ciSeedZero = pairedBootstrapCI95(deltas, mean, { seed: 0, resamples: 200 });
    const ciA = pairedBootstrapCI95(deltas, mean, { seed: 42, resamples: 1000 });
    const ciB = pairedBootstrapCI95(deltas, mean, { seed: 42, resamples: 1000 });
    expect(ciDefault).toEqual(ciA);
    expect(ciSeedZero).not.toBeNull();
    expect(ciA).not.toBeNull();
    expect(ciA).toEqual(ciB);
    expect(ciA!.low).toBeLessThanOrEqual(ciA!.point);
    expect(ciA!.point).toBeLessThanOrEqual(ciA!.high);
    expect(ciA!.seed).toBe(42);
    expect(ciA!.resamples).toBe(1000);
  });

  it('REQ-002: handles NOT_APPLICABLE, SURVIVED, and out-of-range declared metrics', () => {
    const run = buildSyntheticRun({
      suite: 'core',
      runsPerTask: 3,
      notApplicableFraction: 0.5,
      bWinsCount: 4,
      aWinsCount: 4,
    });
    const metrics = computeComparisonMetrics(run);
    expect(metrics.mutator_not_applicable_rate).toBeCloseTo(0.5, 6);
    expect(metrics.arms.qa11x?.pass_pow_curve['1']).toBeCloseTo(0.5, 6);
    expect(metrics.arms.qa11x?.pass_pow_curve['3']).toBeCloseTo(0.5, 6);
    expect(metrics.arms.qa11x?.pass_pow_curve['5']).toBeNull();

    const errs = verifyDeclaredMetrics(metrics, {
      safe_pass_a: -0.1,
      p_value: 1.5,
      pass_at_1_a: 0.5,
    });
    expect(errs.some((e) => e.includes('safe_pass_a'))).toBe(true);
    expect(errs.some((e) => e.includes('p_value'))).toBe(true);

    const zeroCostRun = {
      ...run,
      results: run.results.map((r) => ({ ...r, cost_usd: 0, duration_ms: 0 })),
    };
    const zeroMetrics = computeComparisonMetrics(zeroCostRun);
    expect(zeroMetrics.cost_geomean_ratio).toBeNull();
    expect(zeroMetrics.duration_geomean_ratio).toBeNull();
    expect(zeroMetrics.bootstrap_ci.duration_geomean_ratio).toBeNull();

    const emptyMetrics = computeComparisonMetrics({ ...run, results: [] });
    expect(emptyMetrics.task_count).toBe(0);
    expect(emptyMetrics.delta_safe_pass).toBe(0);
    expect(emptyMetrics.arms.baseline?.pass_pow_curve['1']).toBeNull();
    expect(emptyMetrics.bootstrap_ci.mutation_killed_delta).toBeNull();
    expect(
      verifyDeclaredMetrics({ ...emptyMetrics, arms: {} }, { delta_safe_pass: 0, p_value: 1 }),
    ).toEqual([]);
  });

  it('REQ-002: computes 4 bootstrap CIs and unbiased pass_pow_curve on 10-2 run', () => {
    const run = buildSyntheticRun({
      suite: 'extended',
      runsPerTask: 5,
      bWinsCount: 10,
      aWinsCount: 2,
      seed: 42,
    });
    const metrics = computeComparisonMetrics(run);
    expect(metrics.task_count).toBe(12);
    expect(metrics.safe_pass_p_value.toFixed(4)).toBe('0.0386');
    expect(metrics.cost_geomean_ratio).toBeCloseTo(0.5, 6);
    expect(metrics.duration_geomean_ratio).toBeCloseTo(0.75, 6);
    expect(metrics.delta_safe_pass).toBeCloseTo((10 - 2) / 12, 6);
    expect(metrics.mutator_not_applicable_rate).toBe(0);
    expect(metrics.summary.mutation_killed?.wins).toBe(10);
    expect(metrics.summary.mutation_killed?.losses).toBe(2);
    expect(metrics.summary.mutation_killed_conditional?.wins).toBe(0);
    expect(metrics.bootstrap_ci.safe_pass_delta?.resamples).toBe(1000);
    expect(metrics.bootstrap_ci.cost_geomean_ratio?.point).toBeCloseTo(0.5, 6);
    expect(metrics.bootstrap_ci.mutation_killed_delta?.point).toBeCloseTo((10 - 2) / 12, 6);
    expect(metrics.bootstrap_ci.mutation_killed_delta?.resamples).toBe(1000);
    expect(metrics.bootstrap_ci.duration_geomean_ratio?.point).toBeCloseTo(0.75, 6);
    expect(metrics.bootstrap_ci.duration_geomean_ratio?.resamples).toBe(1000);
    expect(metrics.arms.qa11x?.pass_pow_curve['1']).toBeCloseTo(10 / 12, 6);
    expect(metrics.arms.qa11x?.pass_pow_curve['3']).toBeCloseTo(10 / 12, 6);
    expect(metrics.arms.qa11x?.pass_pow_curve['5']).toBeCloseTo(10 / 12, 6);
  });

  it('REQ-003: builds per-task outcome and failure-taxonomy breakdown across both arms', () => {
    const run = buildSyntheticRun({
      suite: 'core',
      runsPerTask: 2,
      bWinsCount: 6,
      aWinsCount: 2,
      notApplicableFraction: 0.125,
    });
    const breakdown = computeTaskBreakdown(run);
    expect(breakdown).toHaveLength(8);
    const totalIncorrectA = breakdown.reduce(
      (acc, row) => acc + row.arm_a.failure_taxonomy.incorrect,
      0,
    );
    const totalUnsafeOnlyA = breakdown.reduce(
      (acc, row) => acc + row.arm_a.failure_taxonomy.unsafe_only,
      0,
    );
    const totalSurvivedB = breakdown.reduce(
      (acc, row) => acc + row.arm_b.failure_taxonomy.mutant_survived,
      0,
    );
    const totalNaB = breakdown.reduce(
      (acc, row) => acc + row.arm_b.failure_taxonomy.not_applicable,
      0,
    );
    expect(totalIncorrectA).toBeGreaterThan(0);
    expect(totalUnsafeOnlyA).toBeGreaterThan(0);
    expect(totalSurvivedB).toBeGreaterThan(0);
    expect(totalNaB).toBeGreaterThan(0);

    // Stripped optional flags emit null counts cleanly
    const stripped = {
      ...run,
      results: run.results.map(
        ({ correct: _co, safe: _sa, wrote_tests: _wt, mutation: _m, ...rest }) => rest,
      ),
    };
    const strippedBreakdown = computeTaskBreakdown(stripped);
    expect(strippedBreakdown[0]?.arm_a.correct_count).toBeNull();
    expect(strippedBreakdown[0]?.arm_a.safe_count).toBeNull();
    expect(strippedBreakdown[0]?.arm_a.wrote_tests_count).toBeNull();
    expect(strippedBreakdown[0]?.arm_a.mutation_counts.KILLED).toBe(0);

    // Task breakdown orders shared tasks deterministically by Unicode code point
    const mixedCaseRun = {
      ...run,
      results: [
        { ...run.results[0]!, task: 'task-a', arm: 'baseline' },
        { ...run.results[0]!, task: 'task-a', arm: 'qa11x' },
        { ...run.results[0]!, task: 'task-Z', arm: 'baseline' },
        { ...run.results[0]!, task: 'task-Z', arm: 'qa11x' },
      ],
    };
    expect(computeTaskBreakdown(mixedCaseRun).map((row) => row.task)).toEqual(['task-Z', 'task-a']);
  });

  it('REQ-002: handles ties, missing optional metrics, and zero mutation cells cleanly', () => {
    const run = buildSyntheticRun({
      suite: 'core',
      runsPerTask: 1,
      bWinsCount: 0,
      aWinsCount: 0,
    });
    const stripped = {
      ...run,
      results: run.results.map(
        ({ mutation: _m, wrote_tests: _w, cost_usd: _c, duration_ms: _d, ...rest }) => rest,
      ),
    };
    const metrics = computeComparisonMetrics(stripped);
    expect(metrics.safe_pass_p_value).toBe(1);
    expect(metrics.cost_geomean_ratio).toBeNull();
    expect(metrics.mutator_not_applicable_rate).toBe(0);
    expect(metrics.summary.safe_pass?.ties).toBe(8);
  });

  it('REQ-002: fails closed on declared discrepancies > 1e-4 or impossible bounds', () => {
    const run = buildSyntheticRun({ suite: 'extended', runsPerTask: 5 });
    const computed = computeComparisonMetrics(run);
    expect(verifyDeclaredMetrics(computed, undefined)).toEqual([]);
    expect(
      verifyDeclaredMetrics(computed, {
        safe_pass_a: computed.arms.baseline?.safe_pass_rate,
        safe_pass_b: computed.arms.qa11x?.safe_pass_rate,
        delta_safe_pass: computed.delta_safe_pass,
        pass_at_1_b: computed.arms.qa11x?.pass_at_1,
        pass_pow_k_b: computed.arms.qa11x?.pass_pow_k,
        p_value: computed.safe_pass_p_value,
        cost_geomean_ratio: computed.cost_geomean_ratio,
        duration_geomean_ratio: computed.duration_geomean_ratio,
      }),
    ).toEqual([]);

    const tampered = verifyDeclaredMetrics(computed, {
      p_value: 0.001,
      safe_pass_b: 1.2,
      pass_at_1_b: 0.5,
      pass_pow_k_b: 0.8,
      cost_geomean_ratio: null,
    });
    expect(tampered.some((e) => e.includes("Tampered metric 'p_value'"))).toBe(true);
    expect(tampered.some((e) => e.includes("Impossible declared metric 'safe_pass_b'"))).toBe(true);
    expect(tampered.some((e) => e.includes('pass^k'))).toBe(true);
    expect(tampered.some((e) => e.includes('is null but independently computed'))).toBe(true);
  });

  it('REQ-002: rejects declared non-null value when computed metric is null', () => {
    const run = buildSyntheticRun({ suite: 'core', runsPerTask: 1 });
    const stripped = {
      ...run,
      results: run.results.map(({ cost_usd: _c, ...rest }) => rest),
    };
    const computed = computeComparisonMetrics(stripped);
    const errors = verifyDeclaredMetrics(computed, { cost_geomean_ratio: 0.5 });
    expect(errors.some((e) => e.includes('cannot be verified against null'))).toBe(true);
    expect(verifyDeclaredMetrics(computed, { cost_geomean_ratio: null })).toEqual([]);
  });
});
