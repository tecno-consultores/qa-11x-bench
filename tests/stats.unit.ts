// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { describe, expect, it } from 'vitest';
import {
  computeComparisonMetrics,
  computePassMetrics,
  geometricMean,
  mean,
  median,
  pairedBootstrapCI95,
  signTestPValue,
  verifyDeclaredMetrics,
} from '../src/stats.js';
import { buildSyntheticRun } from './fixtures/syntheticFixtures.js';

describe('stats.ts — independent deterministic statistics', () => {
  it('computes exact two-sided binomial sign-test p-values (including 10-2 => 0.0386)', () => {
    expect(signTestPValue(0, 0)).toBe(1);
    expect(signTestPValue(3, 3)).toBe(1);
    expect(signTestPValue(6, 0)).toBeCloseTo(0.03125, 6);
    expect(signTestPValue(10, 2)).toBeCloseTo(0.03857421875, 6);
    expect(signTestPValue(10, 2).toFixed(4)).toBe('0.0386');
    expect(signTestPValue(2, 10)).toBeCloseTo(0.03857421875, 6);
  });

  it('computes mean, median, and geometricMean with empty and edge inputs', () => {
    expect(mean([])).toBeNull();
    expect(mean([1, 2, 3])).toBe(2);
    expect(median([])).toBeNull();
    expect(median([10, 2, 6])).toBe(6);
    expect(median([10, 2, 6, 8])).toBe(7);
    expect(geometricMean([])).toBeNull();
    expect(geometricMean([0, -2])).toBeNull();
    expect(geometricMean([0.5, 2.0])).toBeCloseTo(1.0, 9);
  });

  it('computes pass@1 and pass^k ensuring pass^k <= pass@1', () => {
    expect(computePassMetrics([])).toEqual({ k: 0, pass_at_1: 0, pass_pow_k: 0 });
    expect(computePassMetrics([true])).toEqual({ k: 1, pass_at_1: 1, pass_pow_k: 1 });
    const half = computePassMetrics([true, false]);
    expect(half.k).toBe(2);
    expect(half.pass_at_1).toBe(0.5);
    expect(half.pass_pow_k).toBe(0.25);
    expect(half.pass_pow_k).toBeLessThanOrEqual(half.pass_at_1);
  });

  it('produces deterministic paired 95% bootstrap CIs with fixed seed', () => {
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
  });

  it('handles NOT_APPLICABLE, SURVIVED, and negative/out-of-range declared metrics', () => {
    const run = buildSyntheticRun({
      suite: 'core',
      runsPerTask: 2,
      notApplicableFraction: 0.5,
      bWinsCount: 4,
      aWinsCount: 4,
    });
    const metrics = computeComparisonMetrics(run);
    expect(metrics.mutator_not_applicable_rate).toBeCloseTo(0.5, 6);
    const errs = verifyDeclaredMetrics(metrics, {
      safe_pass_a: -0.1,
      p_value: 1.5,
      pass_at_1_a: 0.5,
    });
    expect(errs.some((e) => e.includes('safe_pass_a'))).toBe(true);
    expect(errs.some((e) => e.includes('p_value'))).toBe(true);

    // Exercise zero-cost ratio guard and empty results fallback
    const zeroCostRun = {
      ...run,
      results: run.results.map((r) => ({ ...r, cost_usd: 0 })),
    };
    expect(computeComparisonMetrics(zeroCostRun).cost_geomean_ratio).toBeNull();
    const emptyMetrics = computeComparisonMetrics({ ...run, results: [] });
    expect(emptyMetrics.task_count).toBe(0);
    expect(emptyMetrics.delta_safe_pass).toBe(0);
    expect(
      verifyDeclaredMetrics({ ...emptyMetrics, arms: {} }, { delta_safe_pass: 0, p_value: 1 }),
    ).toEqual([]);
  });

  it('computes survivorship-bias-free comparison metrics on extended 10-2 fixture', () => {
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
    expect(metrics.bootstrap_ci.safe_pass_delta).not.toBeNull();
    expect(metrics.bootstrap_ci.cost_geomean_ratio?.point).toBeCloseTo(0.5, 6);
  });

  it('handles ties, missing optional metrics, and zero mutation cells cleanly', () => {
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

  it('verifies declared metrics and fails closed on discrepancies > 1e-4 or impossible bounds', () => {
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

  it('rejects declared non-null value when computed metric is null', () => {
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
