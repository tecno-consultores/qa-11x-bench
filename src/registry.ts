// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

export {
  canonicalJson,
  computeEntrySha256,
  computeIndexSha256,
  createEmptyResultsIndex,
  ingestRun,
  loadResultsIndex,
  sanitizeRunRecord,
  sanitizeString,
  sha256Hex,
  validateRegistry,
  type IngestFailure,
  type IngestOptions,
  type IngestResult,
  type IngestSuccess,
  type RegistryValidationResult,
} from './registry/store.js';
export { verifyLeaderboardPath, verifyLeaderboardPayload } from './registry/leaderboardVerifier.js';
