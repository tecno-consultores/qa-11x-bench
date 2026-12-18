// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

export {
  computePassMetrics,
  computePassPowCurve,
  geometricMean,
  mean,
  median,
  pairedBootstrapCI95,
  signTestPValue,
  unbiasedPassPowK,
  type BootstrapOptions,
  type TaskConsistency,
} from './stats/coreMath.js';
export { computeComparisonMetrics } from './stats/comparison.js';
export { computeTaskBreakdown } from './stats/taskBreakdown.js';
export { verifyDeclaredMetrics } from './stats/declaredMetrics.js';
