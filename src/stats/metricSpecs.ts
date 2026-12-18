// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import { isFiniteNumber, type TaskOutcome } from '../types.js';
import { mean, median } from './coreMath.js';

export interface MetricSpec {
  readonly key: string;
  readonly tier: 'primary' | 'secondary';
  readonly extract: (cell: TaskOutcome) => number | null;
  readonly agg: (values: readonly number[]) => number | null;
  readonly higherBetter: boolean;
}

function extractMutationKilled(cell: TaskOutcome): number | null {
  const status = cell.mutation?.status;
  if (status === 'KILLED') {
    return 1;
  }
  if (status === 'SURVIVED' || status === 'NO_PASSING_TESTS') {
    return 0;
  }
  return null;
}

function extractMutationConditional(cell: TaskOutcome): number | null {
  const status = cell.mutation?.status;
  if (status === 'KILLED') {
    return 1;
  }
  return status === 'SURVIVED' ? 0 : null;
}

function extractMutatorApplicable(cell: TaskOutcome): number | null {
  const status = cell.mutation?.status;
  if (status === undefined) {
    return null;
  }
  return status === 'NOT_APPLICABLE' ? 0 : 1;
}

function extractOptionalBool(value: boolean | undefined): number | null {
  if (typeof value !== 'boolean') {
    return null;
  }
  return value ? 1 : 0;
}

function extractOptionalNum(value: number | null | undefined): number | null {
  return isFiniteNumber(value) ? value : null;
}

export const METRIC_SPECS: readonly MetricSpec[] = Object.freeze([
  {
    key: 'safe_pass',
    tier: 'primary',
    extract: (c) => (c.safe_pass ? 1 : 0),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed',
    tier: 'primary',
    extract: extractMutationKilled,
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutation_killed_conditional',
    tier: 'secondary',
    extract: extractMutationConditional,
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'mutator_applicable_rate',
    tier: 'secondary',
    extract: extractMutatorApplicable,
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'wrote_tests',
    tier: 'secondary',
    extract: (c) => extractOptionalBool(c.wrote_tests),
    agg: mean,
    higherBetter: true,
  },
  {
    key: 'src_loc',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.src_loc),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'gz_code_bytes',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.gz_code_bytes),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'cost_usd',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.cost_usd),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'out_tokens',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.out_tokens),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'duration_ms',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.duration_ms),
    agg: median,
    higherBetter: false,
  },
  {
    key: 'turns',
    tier: 'secondary',
    extract: (c) => extractOptionalNum(c.turns),
    agg: median,
    higherBetter: false,
  },
]);
