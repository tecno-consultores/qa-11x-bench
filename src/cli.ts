#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import {
  ingestRun,
  loadResultsIndex,
  validateRegistry,
  verifyLeaderboardPath,
} from './registry.js';
import { buildSite } from './renderer.js';
import {
  PACKAGE_VERSION,
  type LeaderboardEntry,
  type LeaderboardVerificationResult,
  type ResultsIndex,
} from './types.js';
import { validateRunPath } from './validator.js';

export interface CliIo {
  readonly stdout: (msg: string) => void;
  readonly stderr: (msg: string) => void;
}

interface ParsedCliOptions {
  readonly command: string;
  readonly runPath?: string;
  readonly leaderboardPath?: string;
  readonly resultsDir: string;
  readonly outDir: string;
  readonly json: boolean;
  readonly markdown: boolean;
  readonly limit: number;
  readonly full: boolean;
}

const DEFAULT_JSON_LIMIT = 20;
const BOUNDED_ARRAY_KEYS = ['errors', 'runs', 'warnings'] as const;

export function formatCompactCliJson(
  payload: unknown,
  limit = DEFAULT_JSON_LIMIT,
  full = false,
): string {
  const target = boundPayloadArrays(payload, limit, full);
  const raw = JSON.stringify(target, (_k: string, v: unknown) =>
    typeof v === 'string' ? stripVTControlCharacters(v) : v,
  );
  return stripVTControlCharacters(raw);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function capRecordKey(out: Record<string, unknown>, key: string, limit: number): number {
  const val = out[key];
  if (!Array.isArray(val) || val.length <= limit) {
    return 0;
  }
  out[key] = val.slice(0, limit);
  return val.length - limit;
}

function boundPayloadArrays(payload: unknown, limit: number, full: boolean): unknown {
  if (full || limit <= 0 || !isPlainRecord(payload)) {
    return payload;
  }
  const out: Record<string, unknown> = { ...payload };
  const remaining = BOUNDED_ARRAY_KEYS.reduce((acc, k) => acc + capRecordKey(out, k, limit), 0);
  if (remaining > 0) {
    out['truncated'] = true;
    out['remaining'] = remaining;
  }
  return out;
}

const DEFAULT_IO: CliIo = {
  stdout: (msg) => {
    process.stdout.write(`${msg}\n`);
  },
  stderr: (msg) => {
    process.stderr.write(`${msg}\n`);
  },
};

const HELP_TEXT = [
  `qa-11x-bench v${PACKAGE_VERSION} — Reproducible A/B Agentic Benchmark Observatory`,
  '',
  'Usage:',
  '  qa-11x-bench validate           [--run <path> | --results-dir <dir>] [--json]',
  '  qa-11x-bench ingest             --run-dir <path> [--results-dir <dir>] [--json]',
  '  qa-11x-bench build-site         [--results-dir <dir>] [--out-dir <dir>] [--json]',
  '  qa-11x-bench verify-leaderboard <path> [--json]',
  '  qa-11x-bench summary            [--results-dir <dir>] [--markdown | --json]',
  '  qa-11x-bench --version',
  '  qa-11x-bench --help',
].join('\n');

interface MutableFlags {
  runPath?: string;
  leaderboardPath?: string;
  resultsDir: string;
  outDir: string;
  json: boolean;
  markdown: boolean;
  limit: number;
  full: boolean;
}

function consumeFlagPair(
  token: string,
  nextValue: string | undefined,
  flags: MutableFlags,
): boolean {
  const setters: Readonly<Record<string, (val: string) => void>> = {
    '--run': (val) => {
      flags.runPath = val;
    },
    '--run-dir': (val) => {
      flags.runPath = val;
    },
    '--file': (val) => {
      flags.leaderboardPath = val;
    },
    '--results-dir': (val) => {
      flags.resultsDir = val;
    },
    '--out-dir': (val) => {
      flags.outDir = val;
    },
    '--limit': (val) => {
      const parsed = Number.parseInt(val, 10);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new Error(`Flag "--limit" must be a non-negative integer, got "${val}".`);
      }
      flags.limit = parsed;
    },
  };
  const setter = setters[token];
  if (!setter) {
    return false;
  }
  if (!nextValue || nextValue.startsWith('-')) {
    throw new Error(`Flag "${token}" requires a value.`);
  }
  setter(nextValue);
  return true;
}

function consumeSimpleFlag(flag: string, flags: MutableFlags): boolean {
  if (flag === '--json') {
    flags.json = true;
    return true;
  }
  if (flag === '--markdown') {
    flags.markdown = true;
    return true;
  }
  if (flag === '--full') {
    flags.full = true;
    return true;
  }
  return false;
}

function consumePositionalArg(
  flag: string,
  flags: MutableFlags,
  allowPositional: boolean,
): boolean {
  if (!allowPositional || flag.startsWith('-') || flags.leaderboardPath !== undefined) {
    return false;
  }
  flags.leaderboardPath = flag;
  return true;
}

function consumeSingleToken(flag: string, flags: MutableFlags, allowPositional: boolean): boolean {
  return consumeSimpleFlag(flag, flags) || consumePositionalArg(flag, flags, allowPositional);
}

function parseFlagToken(
  argv: readonly string[],
  index: number,
  flags: MutableFlags,
  allowPositional: boolean,
): number {
  const flag = argv[index] ?? '';
  if (consumeSingleToken(flag, flags, allowPositional)) {
    return index + 1;
  }
  if (consumeFlagPair(flag, argv[index + 1], flags)) {
    return index + 2;
  }
  throw new Error(`Unknown CLI flag: "${flag}".`);
}

function buildParsedOptions(command: string, flags: MutableFlags): ParsedCliOptions {
  if (flags.json && flags.markdown) {
    throw new Error('Flags --json and --markdown are mutually exclusive.');
  }
  const base: ParsedCliOptions = {
    command,
    resultsDir: flags.resultsDir,
    outDir: flags.outDir,
    json: flags.json,
    markdown: flags.markdown,
    limit: flags.limit,
    full: flags.full,
  };
  const withRun = flags.runPath === undefined ? base : { ...base, runPath: flags.runPath };
  return flags.leaderboardPath === undefined
    ? withRun
    : { ...withRun, leaderboardPath: flags.leaderboardPath };
}

function parseCliArgs(argv: readonly string[]): ParsedCliOptions {
  const command = argv[0] ?? '--help';
  const allowPositional = command === 'verify-leaderboard';
  const flags: MutableFlags = {
    resultsDir: path.resolve('results'),
    outDir: path.resolve('dist'),
    json: false,
    markdown: false,
    limit: DEFAULT_JSON_LIMIT,
    full: false,
  };
  let i = 1;
  while (i < argv.length) {
    i = parseFlagToken(argv, i, flags, allowPositional);
  }
  return buildParsedOptions(command, flags);
}

function formatSummaryMarkdown(index: ResultsIndex): string {
  const header = [
    `## qa-11x-bench Summary (${index.runs.length} verified runs)`,
    '',
    `Index SHA-256: \`${index.index_sha256}\``,
    '',
  ];
  if (index.runs.length === 0) {
    return [
      ...header,
      '_No verified runs archived yet (Virgin state). Run `./scripts/bench.sh run-lab-ab` and `./scripts/bench.sh ingest --run-dir <path>`._',
    ].join('\n');
  }
  const rows = index.runs.map(formatMarkdownRow);
  return [
    ...header,
    '| Run ID | Suite | Harness / Model | Δ safe_pass | pass^k (B) | p_value | Cost B/A | Warnings |',
    '|---|---|---|---:|---:|---:|---:|---|',
    ...rows,
  ].join('\n');
}

function formatMarkdownRow(entry: LeaderboardEntry): string {
  const armB = entry.metrics.arms[entry.arm_b];
  const delta = `${(entry.metrics.delta_safe_pass * 100).toFixed(1)}%`;
  const passK = armB ? `${(armB.pass_pow_k * 100).toFixed(1)}%` : 'N/A';
  const pVal = entry.metrics.safe_pass_p_value.toFixed(4);
  const cost =
    entry.metrics.cost_geomean_ratio !== null
      ? `${entry.metrics.cost_geomean_ratio.toFixed(2)}x`
      : 'N/A';
  const warnText =
    entry.warnings.length === 0 ? 'None' : entry.warnings.map((w) => w.code).join(', ');
  return `| \`${entry.run_id}\` | ${entry.suite} | ${entry.runner} / ${entry.model} | ${delta} | ${passK} | ${pVal} | ${cost} | ${warnText} |`;
}

function handleValidate(opts: ParsedCliOptions, io: CliIo): number {
  if (opts.runPath) {
    const res = validateRunPath(opts.runPath);
    if (opts.json) {
      io.stdout(formatCompactCliJson(res, opts.limit, opts.full));
      return res.ok ? 0 : 1;
    }
    if (!res.ok) {
      io.stderr(`Validation FAILED:\n- ${res.errors.join('\n- ')}`);
      return 1;
    }
    io.stdout(
      `PASS: run "${res.record.run_id}" (${res.record.suite}, N=${res.metrics.task_count}, warnings=${res.warnings.length})`,
    );
    return 0;
  }
  return handleValidateRegistry(opts, io);
}

function handleValidateRegistry(opts: ParsedCliOptions, io: CliIo): number {
  const res = validateRegistry(opts.resultsDir);
  if (opts.json) {
    io.stdout(formatCompactCliJson(res, opts.limit, opts.full));
    return res.ok ? 0 : 1;
  }
  if (!res.ok) {
    io.stderr(`Registry validation FAILED:\n- ${res.errors.join('\n- ')}`);
    return 1;
  }
  io.stdout(`PASS: registry verified (${res.run_count} runs, ${res.warnings.length} warnings).`);
  return 0;
}

function handleIngest(opts: ParsedCliOptions, io: CliIo): number {
  if (!opts.runPath) {
    io.stderr('ERROR: ingest requires --run-dir <path>.');
    return 2;
  }
  const res = ingestRun(opts.runPath, opts.resultsDir);
  if (opts.json) {
    io.stdout(formatCompactCliJson(res, opts.limit, opts.full));
    return res.ok ? 0 : 1;
  }
  if (!res.ok) {
    io.stderr(`Ingest FAILED:\n- ${res.errors.join('\n- ')}`);
    return 1;
  }
  io.stdout(
    `INGESTED: ${res.entry.run_id} (entry_sha256=${res.entry.entry_sha256.slice(0, 12)}, total_runs=${res.index.runs.length})`,
  );
  return 0;
}

function handleBuildSite(opts: ParsedCliOptions, io: CliIo): number {
  const built = buildSite(opts.resultsDir, opts.outDir);
  if (opts.json) {
    io.stdout(formatCompactCliJson(built, opts.limit, opts.full));
    return 0;
  }
  io.stdout(
    `SITE BUILT: ${built.htmlPath} + ${built.jsonPath} (runs=${built.totalRuns}, index_sha256=${built.indexSha256.slice(0, 12)})`,
  );
  return 0;
}

function reportLeaderboardVerification(
  res: LeaderboardVerificationResult,
  opts: ParsedCliOptions,
  io: CliIo,
): number {
  if (opts.json) {
    io.stdout(formatCompactCliJson(res, opts.limit, opts.full));
    return res.ok ? 0 : 1;
  }
  if (!res.ok) {
    io.stderr(`Leaderboard verification FAILED:\n- ${res.errors.join('\n- ')}`);
    return 1;
  }
  const sha = (res.index_sha256 ?? '').slice(0, 12);
  io.stdout(`PASS: leaderboard verified (${res.total_runs} runs, index_sha256=${sha}).`);
  return 0;
}

function handleVerifyLeaderboard(opts: ParsedCliOptions, io: CliIo): number {
  if (!opts.leaderboardPath) {
    io.stderr('ERROR: verify-leaderboard requires <path>.');
    return 2;
  }
  const res = verifyLeaderboardPath(opts.leaderboardPath);
  return reportLeaderboardVerification(res, opts, io);
}

function handleSummary(opts: ParsedCliOptions, io: CliIo): number {
  const index = loadResultsIndex(opts.resultsDir);
  if (opts.json) {
    io.stdout(formatCompactCliJson(index, opts.limit, opts.full));
    return 0;
  }
  io.stdout(formatSummaryMarkdown(index));
  return 0;
}

type CommandHandler = (opts: ParsedCliOptions, io: CliIo) => number;

const COMMAND_HANDLERS: Readonly<Record<string, CommandHandler>> = Object.freeze({
  validate: handleValidate,
  ingest: handleIngest,
  'build-site': handleBuildSite,
  'verify-leaderboard': handleVerifyLeaderboard,
  summary: handleSummary,
  '--version': (_opts, io) => {
    io.stdout(PACKAGE_VERSION);
    return 0;
  },
  '-v': (_opts, io) => {
    io.stdout(PACKAGE_VERSION);
    return 0;
  },
  '--help': (_opts, io) => {
    io.stdout(HELP_TEXT);
    return 0;
  },
  '-h': (_opts, io) => {
    io.stdout(HELP_TEXT);
    return 0;
  },
  help: (_opts, io) => {
    io.stdout(HELP_TEXT);
    return 0;
  },
});

/** Execute qa-11x-bench CLI and return POSIX exit code. */
export function runCli(argv: readonly string[], io: CliIo = DEFAULT_IO): number {
  try {
    const opts = parseCliArgs(argv);
    const handler = COMMAND_HANDLERS[opts.command];
    if (!handler) {
      io.stderr(`Unknown command: "${opts.command}". Run with --help for usage.`);
      return 2;
    }
    return handler(opts, io);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`ERROR: ${message}`);
    return 2;
  }
}

/* v8 ignore start */
function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    return import.meta.url === pathToFileURL(fs.realpathSync(entry)).href;
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  process.exitCode = runCli(process.argv.slice(2));
}
/* v8 ignore stop */
