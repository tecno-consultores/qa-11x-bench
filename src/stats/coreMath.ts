// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import {
  STANDARD_PASS_K_POINTS,
  isFiniteNumber,
  type BootstrapCI,
  type PassPowCurve,
} from '../types.js';

export interface TaskConsistency {
  readonly k: number;
  readonly pass_at_1: number;
  readonly pass_pow_k: number;
  readonly pass_pow_curve: PassPowCurve;
}

export interface BootstrapOptions {
  readonly resamples?: number;
  readonly seed?: number;
}

function combBigInt(n: number, k: number): bigint {
  if (k < 0 || k > n) {
    return 0n;
  }
  const r = Math.min(k, n - k);
  let num = 1n;
  let den = 1n;
  for (let i = 1n; i <= BigInt(r); i += 1n) {
    num *= BigInt(n) - i + 1n;
    den *= i;
  }
  return num / den;
}

/** Exact two-sided binomial sign-test p-value (1:1 parity with qa-11x-lab compare.mjs). */
export function signTestPValue(wins: number, losses: number): number {
  const n = wins + losses;
  if (n <= 0) {
    return 1;
  }
  const k = Math.min(wins, losses);
  let tail = 0n;
  for (let i = 0; i <= k; i += 1) {
    tail += combBigInt(n, i);
  }
  const scale = 1_000_000_000_000n;
  const pScaled = (2n * tail * scale) / (1n << BigInt(n));
  return Math.min(1, Number(pScaled) / Number(scale));
}

/** Compute arithmetic mean of finite numbers (null if empty). */
export function mean(values: readonly number[]): number | null {
  const clean = values.filter(isFiniteNumber);
  if (clean.length === 0) {
    return null;
  }
  const total = clean.reduce((acc, val) => acc + val, 0);
  return total / clean.length;
}

/** Compute median of finite numbers (null if empty). */
export function median(values: readonly number[]): number | null {
  const clean = values.filter(isFiniteNumber).sort((a, b) => a - b);
  if (clean.length === 0) {
    return null;
  }
  const mid = Math.floor(clean.length / 2);
  const upper = Number(clean[mid]);
  if (clean.length % 2 === 1) {
    return upper;
  }
  const lower = Number(clean[mid - 1]);
  return (lower + upper) / 2;
}

/** Compute geometric mean of strictly positive finite ratios (null if empty). */
export function geometricMean(ratios: readonly number[]): number | null {
  const positive = ratios.filter((v) => isFiniteNumber(v) && v > 0);
  if (positive.length === 0) {
    return null;
  }
  const sumLog = positive.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(sumLog / positive.length);
}

/** Unbiased combinatorial pass^k estimator C(c, k) / C(n, k) (null when k < 1 or k > n). */
export function unbiasedPassPowK(n: number, c: number, k: number): number | null {
  if (k < 1 || k > n) {
    return null;
  }
  if (c < k) {
    return 0;
  }
  const scale = 1_000_000_000_000n;
  const ratioScaled = (combBigInt(c, k) * scale) / combBigInt(n, k);
  return Number(ratioScaled) / Number(scale);
}

export function collectCurvePoints(maxN: number): number[] {
  const points = new Set<number>(STANDARD_PASS_K_POINTS);
  for (let k = 1; k <= maxN; k += 1) {
    points.add(k);
  }
  return [...points].sort((a, b) => a - b);
}

/** Compute unbiased combinatorial pass^k curve across k=1..n plus standardized k=1,3,5 points. */
export function computePassPowCurve(outcomes: readonly boolean[]): PassPowCurve {
  const n = outcomes.length;
  const successes = outcomes.filter(Boolean).length;
  const curve: Record<string, number | null> = {};
  for (const k of collectCurvePoints(n)) {
    curve[String(k)] = unbiasedPassPowK(n, successes, k);
  }
  return curve;
}

/**
 * Compute pass@1 (c/n), backward-compatible pass^k ((c/n)^k), and unbiased pass_pow_curve.
 * Matches qa-11x-lab/benchmarks/agentic/compare.mjs: for 0 <= p <= 1 and k >= 1, pass^k <= pass@1.
 */
export function computePassMetrics(outcomes: readonly boolean[]): TaskConsistency {
  const k = outcomes.length;
  const passPowCurve = computePassPowCurve(outcomes);
  if (k === 0) {
    return { k: 0, pass_at_1: 0, pass_pow_k: 0, pass_pow_curve: passPowCurve };
  }
  const successes = outcomes.filter(Boolean).length;
  const passAt1 = successes / k;
  return {
    k,
    pass_at_1: passAt1,
    pass_pow_k: Math.pow(passAt1, k),
    pass_pow_curve: passPowCurve,
  };
}

function createLcgGenerator(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function drawBootstrapSample(clean: readonly number[], nextRand: () => number): number[] {
  const n = clean.length;
  const draw: number[] = [];
  for (let i = 0; i < n; i += 1) {
    draw.push(Number(clean[Math.floor(nextRand() * n)]));
  }
  return draw;
}

function runBootstrapDraws(
  clean: readonly number[],
  statFn: (sample: readonly number[]) => number | null,
  resamples: number,
  seed: number,
): number[] {
  const nextRand = createLcgGenerator(seed);
  const samples: number[] = [];
  for (let b = 0; b < resamples; b += 1) {
    const value = statFn(drawBootstrapSample(clean, nextRand));
    if (isFiniteNumber(value)) {
      samples.push(value);
    }
  }
  return samples;
}

/** Deterministic paired 95% bootstrap CI using fixed-seed LCG PRNG (1:1 parity with compare.mjs). */
export function pairedBootstrapCI95(
  values: readonly number[],
  statFn: (sample: readonly number[]) => number | null,
  options: BootstrapOptions = {},
): BootstrapCI | null {
  const clean = values.filter(isFiniteNumber);
  if (clean.length < 2) {
    return null;
  }
  const resamples = options.resamples ?? 1000;
  const seed = options.seed ?? 42;
  const samples = runBootstrapDraws(clean, statFn, resamples, seed);
  return finalizeBootstrapCI(clean, samples, statFn, { resamples, seed });
}

function finalizeBootstrapCI(
  clean: readonly number[],
  samples: number[],
  statFn: (sample: readonly number[]) => number | null,
  meta: { readonly resamples: number; readonly seed: number },
): BootstrapCI | null {
  const point = statFn(clean);
  if (samples.length === 0 || !isFiniteNumber(point)) {
    return null;
  }
  samples.sort((x, y) => x - y);
  const low = Number(samples[Math.floor(0.025 * (samples.length - 1))]);
  const high = Number(samples[Math.floor(0.975 * (samples.length - 1))]);
  return { point, low, high, resamples: meta.resamples, seed: meta.seed };
}
