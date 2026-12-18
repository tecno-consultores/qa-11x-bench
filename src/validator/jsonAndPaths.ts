// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores)

import fs from 'node:fs';
import path from 'node:path';

interface JsonCursor {
  readonly src: string;
  index: number;
}

const WHITESPACE_CHARS = new Set([' ', '\t', '\r', '\n']);

function skipWs(cursor: JsonCursor): void {
  while (cursor.index < cursor.src.length) {
    const ch = cursor.src[cursor.index] ?? '';
    if (!WHITESPACE_CHARS.has(ch)) {
      return;
    }
    cursor.index += 1;
  }
}

function advanceEscape(cursor: JsonCursor): void {
  cursor.index += 1;
  const escaped = cursor.src[cursor.index];
  if (escaped === undefined) {
    throw new Error('Unterminated JSON string escape sequence.');
  }
  cursor.index += escaped === 'u' ? 5 : 1;
}

function readJsonString(cursor: JsonCursor): string {
  const start = cursor.index;
  if (cursor.src[start] !== '"') {
    throw new Error(`Expected JSON string at offset ${start}.`);
  }
  cursor.index += 1;
  while (cursor.index < cursor.src.length) {
    const ch = cursor.src[cursor.index];
    if (ch === '\\') {
      advanceEscape(cursor);
      continue;
    }
    if (ch === '"') {
      cursor.index += 1;
      return JSON.parse(cursor.src.slice(start, cursor.index)) as string;
    }
    cursor.index += 1;
  }
  throw new Error('Unterminated JSON string literal.');
}

function scanJsonPrimitive(cursor: JsonCursor): void {
  const delimiters = new Set([' ', '\t', '\r', '\n', ',', ']', '}']);
  const start = cursor.index;
  while (cursor.index < cursor.src.length) {
    const ch = cursor.src[cursor.index] ?? '';
    if (delimiters.has(ch)) {
      break;
    }
    cursor.index += 1;
  }
  if (cursor.index === start) {
    throw new Error(`Unexpected JSON token at offset ${start}.`);
  }
}

function expectChar(cursor: JsonCursor, expected: string): void {
  skipWs(cursor);
  if (cursor.src[cursor.index] !== expected) {
    throw new Error(`Expected '${expected}' at offset ${cursor.index}.`);
  }
  cursor.index += 1;
}

function scanJsonArray(cursor: JsonCursor): void {
  cursor.index += 1;
  skipWs(cursor);
  if (cursor.src[cursor.index] === ']') {
    cursor.index += 1;
    return;
  }
  while (cursor.index < cursor.src.length) {
    scanJsonValue(cursor);
    skipWs(cursor);
    const next = cursor.src[cursor.index];
    if (next === ']') {
      cursor.index += 1;
      return;
    }
    expectChar(cursor, ',');
  }
  throw new Error('Unterminated JSON array.');
}

function scanObjectEntry(cursor: JsonCursor, keys: Set<string>): void {
  skipWs(cursor);
  const key = readJsonString(cursor);
  if (keys.has(key)) {
    throw new Error(`Duplicate JSON key rejected: "${key}".`);
  }
  keys.add(key);
  expectChar(cursor, ':');
  scanJsonValue(cursor);
}

function scanJsonObject(cursor: JsonCursor): void {
  cursor.index += 1;
  skipWs(cursor);
  if (cursor.src[cursor.index] === '}') {
    cursor.index += 1;
    return;
  }
  const keys = new Set<string>();
  while (cursor.index < cursor.src.length) {
    scanObjectEntry(cursor, keys);
    skipWs(cursor);
    const next = cursor.src[cursor.index];
    if (next === '}') {
      cursor.index += 1;
      return;
    }
    expectChar(cursor, ',');
  }
  throw new Error('Unterminated JSON object.');
}

function scanJsonValue(cursor: JsonCursor): void {
  skipWs(cursor);
  const ch = cursor.src[cursor.index];
  if (ch === '{') {
    scanJsonObject(cursor);
    return;
  }
  if (ch === '[') {
    scanJsonArray(cursor);
    return;
  }
  if (ch === '"') {
    readJsonString(cursor);
    return;
  }
  scanJsonPrimitive(cursor);
}

/** Parse JSON strictly rejecting duplicate object keys at any nesting level. */
export function parseJsonNoDuplicateKeys(raw: string): unknown {
  const cursor: JsonCursor = { src: raw, index: 0 };
  scanJsonValue(cursor);
  skipWs(cursor);
  if (cursor.index !== raw.length) {
    throw new Error(`Unexpected trailing JSON content at offset ${cursor.index}.`);
  }
  return JSON.parse(raw) as unknown;
}

export function hasPathTraversalSegment(rawPath: string): boolean {
  if (rawPath.includes('\0')) {
    return true;
  }
  return rawPath.split(/[\\/]/).includes('..');
}

function resolveRealOrParent(targetPath: string): string {
  if (fs.existsSync(targetPath)) {
    return fs.realpathSync(targetPath);
  }
  const parent = path.dirname(targetPath);
  const realParent = fs.existsSync(parent) ? fs.realpathSync(parent) : path.resolve(parent);
  return path.join(realParent, path.basename(targetPath));
}

function isWithinBase(realBase: string, realTarget: string): boolean {
  if (realTarget === realBase) {
    return true;
  }
  const prefix = realBase.endsWith(path.sep) ? realBase : `${realBase}${path.sep}`;
  return realTarget.startsWith(prefix);
}

/** Enforce strict path containment (SEC-PATH-01) blocking traversal and symlink escapes. */
export function resolveContainedPath(baseDir: string, targetPath: string): string {
  if (hasPathTraversalSegment(targetPath)) {
    throw new Error(`SEC-PATH-01 violation: path traversal rejected for "${targetPath}".`);
  }
  const realBase = resolveRealOrParent(path.resolve(baseDir));
  const resolvedCandidate = path.resolve(realBase, targetPath);
  const realCandidate = resolveRealOrParent(resolvedCandidate);
  if (!isWithinBase(realBase, realCandidate)) {
    throw new Error(`SEC-PATH-01 violation: "${targetPath}" escapes base directory "${realBase}".`);
  }
  return realCandidate;
}
