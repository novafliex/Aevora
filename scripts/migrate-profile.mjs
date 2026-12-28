#!/usr/bin/env node
// Aevora Phase 1 profile migration tool (ADR 001).
//
// Explicit, opt-in migration from the legacy Seelen UI data profile
// (%APPDATA%\com.seelen.seelen-ui) to the independent Aevora data profile
// (%APPDATA%\com.novafliex.aevora). Runs on Windows with Node.js built-ins
// only and never modifies the source profile.
//
// Safety model:
//   - Dry-run is the default. --apply is required to write anything.
//   - --source, --target and (optionally) --state are always explicit paths.
//   - The source profile is only ever read. A complete, hash-verified backup
//     is written to the state directory before any transformation.
//   - The target must not exist and must not overlap the source or state.
//   - Symbolic links, junctions, indirect/reparse paths, UNC/device paths and
//     system locations are rejected.
//   - Files are transformed in an isolated staging directory on the same
//     volume as the target, fully verified, then atomically renamed to the
//     target path. Existing targets are never overwritten.
//   - Published profiles stay in `pending-startup-verification` until the
//     user records startup verification (--verify-startup) and explicitly
//     accepts the migration (--accept --confirm-accept).
//   - Rollback only quarantines the new directory created by this migration
//     (verified by volume + file ID) under the state directory. Nothing is
//     deleted and the source profile is left untouched.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const LEGACY_PROFILE_ID = 'com.seelen.seelen-ui';
export const AEVORA_PROFILE_ID = 'com.novafliex.aevora';
export const MANIFEST_SCHEMA_VERSION = 1;
export const TOOL_NAME = 'aevora-profile-migration';

export const STATUS = Object.freeze({
  IN_PROGRESS: 'in-progress',
  PENDING_STARTUP_VERIFICATION: 'pending-startup-verification',
  STARTUP_VERIFIED: 'startup-verified',
  ACCEPTED: 'accepted',
  ROLLED_BACK: 'rolled-back',
  ROLLBACK_FAILED: 'rollback-failed',
});

const STATE_SUBDIRS = ['backups', 'staging', 'manifests', 'quarantine'];

const EXCLUSION_REASONS = Object.freeze({
  'permission-grant': 'Widget permission grants are not migrated; widgets must ask for permission again.',
  'webview-data': 'WebView login, cache and session data are not migrated.',
  cache: 'Caches and temporary files are not migrated.',
  logs: 'Logs are not migrated.',
  session: 'Session state is not migrated.',
  'cloud-sync-state': 'Cloud backup/sync bookkeeping is not migrated.',
});

// Directory/file segment rules (matched case-insensitively anywhere in a path).
const EXCLUDED_SEGMENT_RULES = new Map([
  ['permissions.json', 'permission-grant'],
  ['.backup', 'cloud-sync-state'],
  ['cache', 'cache'],
  ['.cache', 'cache'],
  ['caches', 'cache'],
  ['tmp', 'cache'],
  ['temp', 'cache'],
  ['gpucache', 'webview-data'],
  ['code cache', 'webview-data'],
  ['shadercache', 'webview-data'],
  ['dawncache', 'webview-data'],
  ['logs', 'logs'],
  ['log', 'logs'],
  ['sessions', 'session'],
  ['session', 'session'],
  ['webview', 'webview-data'],
  ['webview2', 'webview-data'],
  ['ebwebview', 'webview-data'],
  ['local storage', 'webview-data'],
  ['indexeddb', 'webview-data'],
  ['cookies', 'webview-data'],
  ['service worker', 'webview-data'],
  ['session storage', 'webview-data'],
  ['blob_storage', 'webview-data'],
  ['crashpad', 'webview-data'],
]);

const EXCLUDED_FILE_RULES = new Map([
  ['permissions.json', 'permission-grant'],
  ['.backup', 'cloud-sync-state'],
  ['cookies', 'webview-data'],
  ['cookies-journal', 'webview-data'],
  ['login data', 'webview-data'],
  ['login data for account', 'webview-data'],
  ['login data-journal', 'webview-data'],
  ['local state', 'webview-data'],
]);

// Extensions treated as UTF-8 text for literal path relocation. Raw bytes of
// binary files and of files without a known text extension are never changed.
const TEXT_EXTENSIONS = new Set([
  '.yml',
  '.yaml',
  '.toml',
  '.ini',
  '.cfg',
  '.conf',
  '.txt',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.ts',
  '.tsx',
  '.svelte',
  '.vue',
  '.css',
  '.html',
  '.htm',
  '.xml',
  '.svg',
  '.lrc',
  '.md',
  '.markdown',
  '.json5',
  '.jsonc',
  '.properties',
  '.ps1',
  '.bat',
  '.cmd',
  '.sh',
]);

export class MigrationError extends Error {
  constructor(message, code = 'MIGRATION_ERROR', details = null) {
    super(message);
    this.name = 'MigrationError';
    this.code = code;
    this.details = details;
  }
}

function fail(message, code = 'MIGRATION_ERROR', details = null) {
  throw new MigrationError(message, code, details);
}

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

function nowIso(clock) {
  return clock().toISOString();
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null)) > 0) {
      hash.update(chunk.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function lexists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return false;
    throw error;
  }
}

function lstatSafe(p) {
  try {
    return fs.lstatSync(p);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return null;
    throw error;
  }
}

function normalizedForCompare(p) {
  const abs = path.resolve(p);
  const parsed = path.parse(abs);
  const stripped = abs.length > parsed.root.length ? abs.replace(/[\\/]+$/, '') : abs;
  return process.platform === 'win32' ? stripped.toLowerCase() : stripped;
}

/** True when `candidate` equals `container` or is located inside it. */
export function isSameOrNested(candidate, container) {
  const a = normalizedForCompare(candidate);
  const b = normalizedForCompare(container);
  if (a === b) return true;
  const rel = path.relative(b, a);
  // Only a complete parent segment escapes the container. Names such as
  // '..backup' are valid children and must still trigger overlap checks.
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function pathKey(relPath) {
  return process.platform === 'win32' ? relPath.toLowerCase() : relPath;
}

function sortedByCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function timestampCompact(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function makeMigrationId(clock) {
  const stamp = timestampCompact(clock());
  return `${stamp}-${crypto.randomBytes(4).toString('hex')}`;
}

// ---------------------------------------------------------------------------
// Path safety validation
// ---------------------------------------------------------------------------

const INVALID_WINDOWS_PATH_CHARS = /[<>"|?*]/;

function dangerousSystemRoots() {
  const roots = [];
  for (const value of [
    process.env.SystemRoot,
    process.env.windir,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.ProgramData,
  ]) {
    if (typeof value === 'string' && value.trim() !== '' && /^[A-Za-z]:[\\/]/.test(value)) {
      roots.push(path.resolve(value));
    }
  }
  if (roots.length === 0) roots.push('C:\\Windows');
  return roots;
}

/** Validate an explicit absolute Windows path and reject dangerous forms. */
export function assertSafeAbsolutePath(input, label) {
  if (typeof input !== 'string' || input.trim() === '') {
    fail(`${label} is required and must be a non-empty string`, 'INVALID_PATH');
  }
  if (input.includes('\0')) fail(`${label} contains a NUL character`, 'INVALID_PATH');
  if (/^\\\\[?.]\\/.test(input)) fail(`${label} must not be a device or verbatim path`, 'DANGEROUS_PATH');
  if (/^\\\\/.test(input)) fail(`${label} must not be a UNC network path`, 'DANGEROUS_PATH');
  if (!/^[A-Za-z]:[\\/]/.test(input)) {
    fail(`${label} must be an absolute drive path such as C:\\path`, 'INVALID_PATH');
  }
  const afterDrive = input.slice(2);
  if (afterDrive.includes(':')) fail(`${label} contains an embedded colon`, 'INVALID_PATH');
  if (INVALID_WINDOWS_PATH_CHARS.test(afterDrive)) {
    fail(`${label} contains characters that are not valid in a Windows path`, 'INVALID_PATH');
  }
  const parts = input.split(/[\\/]+/).filter(Boolean);
  if (parts.some((part) => part === '..' || part === '.')) {
    fail(`${label} must not contain relative traversal segments ('.' or '..')`, 'DANGEROUS_PATH');
  }
  const abs = path.resolve(input);
  const { root } = path.parse(abs);
  if (normalizedForCompare(abs) === normalizedForCompare(root)) {
    fail(`${label} must not be a drive root`, 'DANGEROUS_PATH');
  }
  for (const systemRoot of dangerousSystemRoots()) {
    if (isSameOrNested(abs, systemRoot)) {
      fail(`${label} points inside a protected system location: ${abs}`, 'DANGEROUS_PATH');
    }
  }
  return abs;
}

/**
 * Reject symbolic links/junctions in any existing component of `p`, and reject
 * existing paths whose canonical real path differs from the requested path
 * (indirect paths such as subst/short names/mount indirections).
 */
export function assertNoIndirection(p, label) {
  const abs = path.resolve(p);
  const { root } = path.parse(abs);
  const parts = abs.slice(root.length).split(/[\\/]+/).filter(Boolean);
  let current = root;
  let deepestExisting = null;
  for (const part of parts) {
    current = path.join(current, part);
    let st;
    try {
      st = fs.lstatSync(current);
    } catch (error) {
      if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) break;
      throw error;
    }
    if (st.isSymbolicLink()) {
      fail(`${label} traverses a symbolic link or junction: ${current}`, 'SYMLINK_REJECTED');
    }
    deepestExisting = current;
  }
  if (deepestExisting !== null) {
    const real = fs.realpathSync.native(deepestExisting);
    if (normalizedForCompare(real) !== normalizedForCompare(deepestExisting)) {
      fail(
        `${label} resolves through an indirect or non-canonical path (${deepestExisting} -> ${real})`,
        'INDIRECT_PATH',
      );
    }
  }
}

function assertStatePathUsable(statePath) {
  const st = lstatSafe(statePath);
  if (st === null) {
    // Check existing ancestors for links/indirection before creating anything.
    assertNoIndirection(path.dirname(statePath), '--state parent');
    const parentStat = lstatSafe(path.dirname(statePath));
    if (parentStat === null || !parentStat.isDirectory()) {
      fail(`--state parent directory does not exist: ${path.dirname(statePath)}`, 'INVALID_PATH');
    }
    return;
  }
  assertNoIndirection(statePath, '--state');
  if (st.isSymbolicLink() || !st.isDirectory()) {
    fail(`--state exists and is not a regular directory: ${statePath}`, 'INVALID_PATH');
  }
}

/** Validate the source/target/state paths for a migration run (read-only). */
export function resolveMigrationPaths({ source, target, state = null }) {
  const absSource = assertSafeAbsolutePath(source, '--source');
  const absTarget = assertSafeAbsolutePath(target, '--target');
  if (path.basename(absSource).toLowerCase() !== LEGACY_PROFILE_ID) {
    fail(
      `--source must point to the legacy profile directory named ${LEGACY_PROFILE_ID} (got ${path.basename(absSource)})`,
      'INVALID_PROFILE_PATH',
    );
  }
  if (path.basename(absTarget).toLowerCase() !== AEVORA_PROFILE_ID) {
    fail(
      `--target must point to the new profile directory named ${AEVORA_PROFILE_ID} (got ${path.basename(absTarget)})`,
      'INVALID_PROFILE_PATH',
    );
  }
  if (isSameOrNested(absSource, absTarget) || isSameOrNested(absTarget, absSource)) {
    fail('--source and --target must not overlap or be nested inside each other', 'PATH_OVERLAP');
  }

  assertNoIndirection(absSource, '--source');
  const sourceStat = lstatSafe(absSource);
  if (sourceStat === null) fail(`--source does not exist: ${absSource}`, 'SOURCE_NOT_FOUND');
  if (sourceStat.isSymbolicLink() || !sourceStat.isDirectory()) {
    fail(`--source is not a regular directory: ${absSource}`, 'INVALID_PATH');
  }

  const targetParent = path.dirname(absTarget);
  assertNoIndirection(targetParent, '--target parent');
  const parentStat = lstatSafe(targetParent);
  if (parentStat === null) fail(`--target parent directory does not exist: ${targetParent}`, 'TARGET_PARENT_MISSING');
  if (parentStat.isSymbolicLink() || !parentStat.isDirectory()) {
    fail(`--target parent is not a regular directory: ${targetParent}`, 'INVALID_PATH');
  }
  assertNoIndirection(absTarget, '--target');
  if (lexists(absTarget)) {
    fail(`--target already exists; refusing to overwrite: ${absTarget}`, 'TARGET_EXISTS');
  }

  const rawState = state === null || state === undefined ? path.join(targetParent, `${AEVORA_PROFILE_ID}.migration`) : state;
  const absState = assertSafeAbsolutePath(rawState, '--state');
  for (const [otherLabel, otherPath] of [
    ['--source', absSource],
    ['--target', absTarget],
  ]) {
    if (isSameOrNested(absState, otherPath) || isSameOrNested(otherPath, absState)) {
      fail(`--state must not overlap or contain ${otherLabel}`, 'PATH_OVERLAP');
    }
  }
  assertStatePathUsable(absState);

  const targetRoot = path.parse(absTarget).root.toLowerCase();
  const stateRoot = path.parse(absState).root.toLowerCase();
  if (targetRoot !== stateRoot) {
    fail(
      `--state must be on the same volume as --target for same-volume staging and atomic publish (${stateRoot} != ${targetRoot})`,
      'CROSS_VOLUME',
    );
  }

  return { source: absSource, target: absTarget, stateDir: absState };
}

// ---------------------------------------------------------------------------
// Source scanning, exclusion rules and hashing
// ---------------------------------------------------------------------------

export function classifyExclusion(relPath) {
  const segments = relPath.split('/').filter(Boolean);
  for (let index = 0; index < segments.length; index++) {
    const rule = EXCLUDED_SEGMENT_RULES.get(segments[index].toLowerCase());
    if (rule) {
      return { rule, reason: EXCLUSION_REASONS[rule], matched: segments.slice(0, index + 1).join('/') };
    }
  }
  const base = segments[segments.length - 1].toLowerCase();
  const fileRule = EXCLUDED_FILE_RULES.get(base);
  if (fileRule) return { rule: fileRule, reason: EXCLUSION_REASONS[fileRule], matched: segments[segments.length - 1] };
  if (/\.log(\.\d+)?$/i.test(base) || /\.log\.bak$/i.test(base)) {
    return { rule: 'logs', reason: EXCLUSION_REASONS.logs, matched: segments[segments.length - 1] };
  }
  if (/\.tmp$/i.test(base)) {
    return { rule: 'cache', reason: EXCLUSION_REASONS.cache, matched: segments[segments.length - 1] };
  }
  return null;
}

/**
 * Recursively hash regular files under `root`. Symbolic links/junctions and
 * non-regular entries are rejected. Returns files sorted by relative POSIX path.
 */
export function scanTree(root) {
  const files = [];
  const stack = [''];
  while (stack.length > 0) {
    const relDir = stack.pop();
    const absDir = relDir === '' ? root : path.join(root, ...relDir.split('/'));
    const entries = fs.readdirSync(absDir, { withFileTypes: false });
    entries.sort(sortedByCodePoint);
    for (const name of entries) {
      const rel = relDir === '' ? name : `${relDir}/${name}`;
      const abs = path.join(absDir, name);
      const st = fs.lstatSync(abs);
      if (st.isSymbolicLink()) {
        fail(`symbolic link or junction is not allowed in a profile: ${rel}`, 'SYMLINK_REJECTED');
      }
      if (st.isDirectory()) {
        stack.push(rel);
      } else if (st.isFile()) {
        files.push({ path: rel, absPath: abs, size: st.size, sha256: sha256File(abs) });
      } else {
        fail(`unsupported filesystem entry (not a regular file or directory): ${rel}`, 'UNSUPPORTED_ENTRY');
      }
    }
  }
  files.sort((a, b) => sortedByCodePoint(a.path, b.path));
  let totalBytes = 0;
  for (const file of files) totalBytes += file.size;
  const digestInput = JSON.stringify(files.map((file) => [file.path, file.size, file.sha256]));
  return { root, files, totalBytes, treeSha256: sha256Buffer(Buffer.from(digestInput, 'utf8')) };
}

function collectPlan(scan) {
  const included = [];
  const excluded = [];
  let includedBytes = 0;
  for (const file of scan.files) {
    const exclusion = classifyExclusion(file.path);
    if (exclusion) {
      excluded.push({ path: file.path, size: file.size, sha256: file.sha256, rule: exclusion.rule, reason: exclusion.reason });
    } else {
      included.push(file);
      includedBytes += file.size;
    }
  }
  return { included, excluded, includedBytes };
}

// ---------------------------------------------------------------------------
// Lossless JSON handling and absolute path relocation
// ---------------------------------------------------------------------------

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a relocator that rewrites absolute paths that point inside the legacy
 * profile root to the corresponding path under the new profile root. Both
 * backslash and forward-slash forms are handled; strings that merely share a
 * prefix with the old root (e.g. `...-old`, `...-backup`) are not rewritten.
 */
export function makeRelocator(sourceRoot, targetRoot) {
  const sourceNative = path.resolve(sourceRoot);
  const targetNative = path.resolve(targetRoot);
  const sourceForward = sourceNative.replace(/\\/g, '/');
  const targetForward = targetNative.replace(/\\/g, '/');
  const pairs = [];
  pairs.push({ from: sourceNative, to: targetNative });
  if (sourceForward !== sourceNative) pairs.push({ from: sourceForward, to: targetForward });

  const matchers = pairs.map(({ from, to }) => ({
    to,
    regex: new RegExp(`(^|[^A-Za-z0-9_])(${escapeRegExp(from)})(?=$|[\\\\/])`, 'gi'),
  }));

  function relocateString(input) {
    if (typeof input !== 'string' || input.length === 0) return { value: input, count: 0 };
    let output = input;
    let count = 0;
    for (const { regex, to } of matchers) {
      output = output.replace(regex, (_match, prefix) => {
        count += 1;
        return prefix + to;
      });
    }
    return { value: output, count };
  }

  return { relocateString, sourceNative, targetNative, sourceForward, targetForward };
}

/**
 * Parse JSON while keeping every numeric token (including integers beyond
 * Number.MAX_SAFE_INTEGER, very large exponents and non-canonical decimals)
 * as its original raw literal through JSON.rawJSON.
 */
export function parseJsonLossless(text) {
  if (typeof JSON.rawJSON !== 'function' || typeof JSON.isRawJSON !== 'function') {
    fail('Node.js 24+ is required for lossless JSON number preservation', 'UNSUPPORTED_NODE');
  }
  const hasBom = text.charCodeAt(0) === 0xfeff;
  const body = hasBom ? text.slice(1) : text;
  const value = JSON.parse(body, (key, val, context) => {
    if (typeof val === 'number' && context && typeof context.source === 'string') {
      return JSON.rawJSON(context.source);
    }
    return val;
  });
  return { value, hasBom };
}

function relocateJsonNode(node, relocateString) {
  let count = 0;
  function walk(value) {
    if (typeof value === 'string') {
      const result = relocateString(value);
      count += result.count;
      return result.value;
    }
    if (Array.isArray(value)) {
      let changed = false;
      const next = value.map((item) => {
        const relocated = walk(item);
        if (relocated !== item) changed = true;
        return relocated;
      });
      return changed ? next : value;
    }
    if (value !== null && typeof value === 'object') {
      if (JSON.isRawJSON(value)) return value;
      let changed = false;
      const output = Object.create(null);
      for (const key of Object.keys(value)) {
        const keyResult = relocateString(key);
        const newKey = keyResult.value;
        count += keyResult.count;
        if (newKey !== key) {
          changed = true;
          if (Object.prototype.hasOwnProperty.call(value, newKey) || Object.prototype.hasOwnProperty.call(output, newKey)) {
            fail(`path relocation would create a duplicate JSON key: ${newKey}`, 'RELOCATION_COLLISION');
          }
        }
        const child = walk(value[key]);
        if (child !== value[key]) changed = true;
        output[newKey] = child;
      }
      return changed ? output : value;
    }
    return value;
  }
  const value = walk(node);
  return { value, count };
}

function serializeJsonLossless(value, { hasBom, eol, trailingNewline }) {
  let output = JSON.stringify(value, null, 2);
  if (eol === '\r\n') output = output.replace(/\n/g, '\r\n');
  if (trailingNewline) output += eol;
  if (hasBom) output = `\ufeff${output}`;
  return output;
}

function transformJsonBuffer(buffer, relPath, relocator) {
  const text = buffer.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(buffer)) {
    fail(`${relPath}: JSON file is not valid UTF-8`, 'INVALID_JSON');
  }
  let parsed;
  try {
    parsed = parseJsonLossless(text);
  } catch (error) {
    if (error instanceof MigrationError) throw error;
    fail(`${relPath}: invalid JSON: ${error.message}`, 'INVALID_JSON');
  }
  const relocated = relocateJsonNode(parsed.value, relocator.relocateString);
  if (relocated.count === 0) {
    return { buffer, action: 'copied', relocations: 0 };
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const trailingNewline = /\r?\n$/.test(text);
  const output = serializeJsonLossless(relocated.value, { hasBom: parsed.hasBom, eol, trailingNewline });
  // Guard: the rewritten document must still be valid JSON and parse back with
  // identical raw numeric tokens for every number.
  try {
    parseJsonLossless(output);
  } catch (error) {
    fail(`${relPath}: rewritten JSON failed validation: ${error.message}`, 'INVALID_JSON');
  }
  return { buffer: Buffer.from(output, 'utf8'), action: 'relocated-json', relocations: relocated.count };
}

function transformTextBuffer(buffer, relPath, relocator) {
  const text = buffer.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(buffer)) {
    return { buffer, action: 'copied', relocations: 0, skippedReason: 'non-utf8 text copied unchanged' };
  }
  const hasBom = text.charCodeAt(0) === 0xfeff;
  const body = hasBom ? text.slice(1) : text;
  const result = relocator.relocateString(body);
  if (result.count === 0) return { buffer, action: 'copied', relocations: 0 };
  const output = `${hasBom ? '\ufeff' : ''}${result.value}`;
  return { buffer: Buffer.from(output, 'utf8'), action: 'relocated-text', relocations: result.count };
}

function transformBuffer(buffer, relPath, relocator) {
  const ext = path.posix.extname(relPath).toLowerCase();
  if (ext === '.json') return transformJsonBuffer(buffer, relPath, relocator);
  if (TEXT_EXTENSIONS.has(ext)) return transformTextBuffer(buffer, relPath, relocator);
  return { buffer, action: 'copied', relocations: 0 };
}

// ---------------------------------------------------------------------------
// Planning (used by dry-run before anything is written)
// ---------------------------------------------------------------------------

function validateAndPlanPaths(options) {
  return resolveMigrationPaths(options);
}

/**
 * Compute a dry-run plan without writing anything to disk. Malformed JSON and
 * path problems are reported exactly like a real --apply run would report them.
 */
export function planMigration({ source, target, state = null }) {
  const paths = validateAndPlanPaths({ source, target, state });
  const scan = scanTree(paths.source);
  if (scan.files.length === 0) {
    fail(`--source contains no files; refusing to migrate an empty profile: ${paths.source}`, 'EMPTY_SOURCE');
  }
  const plan = collectPlan(scan);
  const relocator = makeRelocator(paths.source, paths.target);
  const relocatedFiles = [];
  let relocationCount = 0;
  let jsonFiles = 0;
  let textFiles = 0;
  let binaryFiles = 0;
  for (const file of plan.included) {
    const buffer = fs.readFileSync(file.absPath);
    const currentHash = sha256Buffer(buffer);
    if (currentHash !== file.sha256) {
      fail(`source file changed while planning: ${file.path}`, 'SOURCE_CHANGED');
    }
    const ext = path.posix.extname(file.path).toLowerCase();
    const result = transformBuffer(buffer, file.path, relocator);
    if (ext === '.json') jsonFiles += 1;
    else if (TEXT_EXTENSIONS.has(ext)) textFiles += 1;
    else binaryFiles += 1;
    if (result.relocations > 0) {
      relocationCount += result.relocations;
      relocatedFiles.push({ path: file.path, action: result.action, relocations: result.relocations });
    }
  }
  const afterScan = scanTree(paths.source);
  if (afterScan.treeSha256 !== scan.treeSha256) {
    fail('source profile changed while planning; nothing was written', 'SOURCE_CHANGED');
  }
  return {
    paths,
    scan,
    plan,
    summary: {
      fileCount: scan.files.length,
      totalBytes: scan.totalBytes,
      includedFiles: plan.included.length,
      includedBytes: plan.includedBytes,
      excludedFiles: plan.excluded.length,
      jsonFiles,
      textFiles,
      binaryFiles,
      relocatedFiles,
      relocatedFileCount: relocatedFiles.length,
      relocationCount,
      losslessNumbers: true,
    },
  };
}

export function dryRunMigration(options) {
  const planned = planMigration(options);
  const { paths, scan, plan, summary } = planned;
  return {
    ok: true,
    mode: 'dry-run',
    action: 'migrate',
    applied: false,
    source: paths.source,
    target: paths.target,
    stateDir: paths.stateDir,
    sourceSnapshot: {
      fileCount: scan.files.length,
      totalBytes: scan.totalBytes,
      treeSha256: scan.treeSha256,
    },
    plan: summary,
    excluded: plan.excluded,
    nextSteps: [
      'Nothing was written. Re-run the same command with --apply to create the backup, staged copy and manifest.',
    ],
  };
}

// ---------------------------------------------------------------------------
// Manifest handling
// ---------------------------------------------------------------------------

function writeManifestAtomic(manifestPath, manifest) {
  const dir = path.dirname(manifestPath);
  const tmp = path.join(dir, `.${path.basename(manifestPath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const data = `${JSON.stringify(manifest, null, 2)}\n`;
  let fd;
  try {
    fd = fs.openSync(tmp, 'wx');
    fs.writeFileSync(fd, data, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmp, manifestPath);
  } catch (error) {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close failure on an already failing write
      }
    }
    try {
      fs.unlinkSync(tmp);
    } catch {
      // temp file may not exist
    }
    throw error;
  }
}

function expectedBackupDir(stateDir, migrationId) {
  return path.join(stateDir, 'backups', migrationId);
}

function expectedStagingDir(stateDir, migrationId) {
  return path.join(stateDir, 'staging', migrationId);
}

function safeRelativePathFromManifest(relPath, label) {
  if (typeof relPath !== 'string' || relPath === '' || relPath.includes('\\') || relPath.includes('\0')) {
    fail(`manifest contains an invalid ${label} path`, 'INVALID_MANIFEST');
  }
  const segments = relPath.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    fail(`manifest contains an unsafe ${label} path: ${relPath}`, 'INVALID_MANIFEST');
  }
  return relPath;
}

export function loadManifest(manifestPath) {
  if (typeof manifestPath !== 'string' || manifestPath.trim() === '') {
    fail('--manifest <path> is required for this action', 'USAGE');
  }
  const absManifest = assertSafeAbsolutePath(manifestPath, '--manifest');
  const st = lstatSafe(absManifest);
  if (st === null) fail(`manifest not found: ${absManifest}`, 'MANIFEST_NOT_FOUND');
  if (st.isSymbolicLink() || !st.isFile()) fail(`manifest is not a regular file: ${absManifest}`, 'INVALID_MANIFEST');
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(absManifest, 'utf8'));
  } catch (error) {
    fail(`manifest is not valid JSON: ${error.message}`, 'INVALID_MANIFEST');
  }
  validateManifest(manifest);
  return { manifest, manifestPath: absManifest };
}

function validateManifest(manifest) {
  if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) {
    fail('manifest must be a JSON object', 'INVALID_MANIFEST');
  }
  if (manifest.schemaVersion !== MANIFEST_SCHEMA_VERSION || manifest.tool !== TOOL_NAME) {
    fail('manifest has an unrecognized schema/tool identifier', 'INVALID_MANIFEST');
  }
  if (typeof manifest.migrationId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9-]{0,80}$/.test(manifest.migrationId)) {
    fail('manifest has an invalid migrationId', 'INVALID_MANIFEST');
  }
  if (!Object.values(STATUS).includes(manifest.status)) {
    fail(`manifest has an unknown status: ${manifest.status}`, 'INVALID_MANIFEST');
  }
  const source = assertSafeAbsolutePath(manifest.source, 'manifest.source');
  const target = assertSafeAbsolutePath(manifest.target, 'manifest.target');
  const stateDir = assertSafeAbsolutePath(manifest.stateDir, 'manifest.stateDir');
  if (path.basename(source).toLowerCase() !== LEGACY_PROFILE_ID || path.basename(target).toLowerCase() !== AEVORA_PROFILE_ID) {
    fail('manifest source/target do not reference the expected profile identifiers', 'INVALID_MANIFEST');
  }
  if (isSameOrNested(source, target) || isSameOrNested(target, source)) {
    fail('manifest source and target overlap', 'INVALID_MANIFEST');
  }
  for (const other of [source, target]) {
    if (isSameOrNested(stateDir, other) || isSameOrNested(other, stateDir)) {
      fail('manifest stateDir overlaps source or target', 'INVALID_MANIFEST');
    }
  }
  if (path.parse(target).root.toLowerCase() !== path.parse(stateDir).root.toLowerCase()) {
    fail('manifest target and stateDir are not on the same volume', 'INVALID_MANIFEST');
  }
  if (normalizedForCompare(manifest.backupDir) !== normalizedForCompare(expectedBackupDir(stateDir, manifest.migrationId))) {
    fail('manifest backupDir does not match the state directory layout', 'INVALID_MANIFEST');
  }
  if (normalizedForCompare(manifest.stagingDir) !== normalizedForCompare(expectedStagingDir(stateDir, manifest.migrationId))) {
    fail('manifest stagingDir does not match the state directory layout', 'INVALID_MANIFEST');
  }
  if (!manifest.sourceSnapshot || typeof manifest.sourceSnapshot.treeSha256 !== 'string') {
    fail('manifest is missing the source snapshot', 'INVALID_MANIFEST');
  }
  if (!Array.isArray(manifest.backup?.files)) fail('manifest is missing backup file hashes', 'INVALID_MANIFEST');
  for (const entry of manifest.backup.files) {
    safeRelativePathFromManifest(entry.path, 'backup');
    if (typeof entry.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.sha256) || !Number.isInteger(entry.size)) {
      fail('manifest backup file entry is invalid', 'INVALID_MANIFEST');
    }
  }
  if (!Array.isArray(manifest.files)) fail('manifest is missing migrated file records', 'INVALID_MANIFEST');
  for (const entry of manifest.files) {
    safeRelativePathFromManifest(entry.path, 'migrated');
    if (typeof entry.outputSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(entry.outputSha256)) {
      fail('manifest migrated file entry is invalid', 'INVALID_MANIFEST');
    }
  }
  for (const key of ['startupVerification', 'acceptance', 'rollback']) {
    if (!manifest[key] || typeof manifest[key] !== 'object') fail(`manifest is missing ${key}`, 'INVALID_MANIFEST');
  }
  if (!Array.isArray(manifest.history)) fail('manifest is missing history', 'INVALID_MANIFEST');
  if (
    manifest.status === STATUS.PENDING_STARTUP_VERIFICATION ||
    manifest.status === STATUS.STARTUP_VERIFIED ||
    manifest.status === STATUS.ACCEPTED
  ) {
    if (!manifest.publication || typeof manifest.publication.targetDev !== 'string' || typeof manifest.publication.targetIno !== 'string') {
      fail('manifest is missing the publication identity', 'INVALID_MANIFEST');
    }
  }
}

function assertTargetAssociation(manifest) {
  assertSafeAbsolutePath(manifest.target, 'manifest.target');
  assertNoIndirection(manifest.target, 'target');
  const st = lstatSafe(manifest.target);
  if (st === null) fail(`target directory does not exist: ${manifest.target}`, 'TARGET_MISSING');
  if (st.isSymbolicLink() || !st.isDirectory()) {
    fail(`target is not a regular directory: ${manifest.target}`, 'TARGET_MISMATCH');
  }
  const big = fs.statSync(manifest.target, { bigint: true });
  if (
    String(big.dev) !== manifest.publication.targetDev ||
    String(big.ino) !== manifest.publication.targetIno
  ) {
    fail(
      'target directory identity does not match the directory created by this migration; refusing to continue',
      'TARGET_MISMATCH',
    );
  }
  return { dev: String(big.dev), ino: String(big.ino) };
}

function verifyTreeAgainstEntries(rootDir, entries, { label, sizeKey, hashKey, pathKeyName = 'path' }) {
  let actual;
  try {
    actual = scanTree(rootDir);
  } catch (error) {
    fail(`${label} verification failed: ${error.message}`, 'VERIFICATION_FAILED');
  }
  const expected = new Map(entries.map((entry) => [pathKey(entry[pathKeyName]), entry]));
  if (actual.files.length !== expected.size) {
    fail(`${label} verification failed: file count mismatch (${actual.files.length} != ${expected.size})`, 'VERIFICATION_FAILED');
  }
  for (const file of actual.files) {
    const entry = expected.get(pathKey(file.path));
    if (!entry) fail(`${label} verification failed: unexpected file ${file.path}`, 'VERIFICATION_FAILED');
    if (file.size !== entry[sizeKey] || file.sha256 !== entry[hashKey]) {
      fail(`${label} verification failed: hash/size mismatch for ${file.path}`, 'VERIFICATION_FAILED');
    }
  }
  return { fileCount: actual.files.length, totalBytes: actual.totalBytes, treeSha256: actual.treeSha256 };
}

function verifyBackupAgainstManifest(manifest) {
  return verifyTreeAgainstEntries(manifest.backup.dir, manifest.backup.files, {
    label: 'backup',
    sizeKey: 'size',
    hashKey: 'sha256',
  });
}

function sourceMatchesSnapshot(manifest) {
  try {
    const st = lstatSafe(manifest.source);
    if (st === null || st.isSymbolicLink() || !st.isDirectory()) return false;
    const scan = scanTree(manifest.source);
    return scan.treeSha256 === manifest.sourceSnapshot.treeSha256 && scan.files.length === manifest.sourceSnapshot.fileCount;
  } catch {
    return false;
  }
}

function ensureStateSubdirs(stateDir) {
  fs.mkdirSync(stateDir, { recursive: true });
  const st = lstatSafe(stateDir);
  if (st === null || st.isSymbolicLink() || !st.isDirectory()) {
    fail(`--state is not a regular directory: ${stateDir}`, 'INVALID_PATH');
  }
  for (const name of STATE_SUBDIRS) {
    const dir = path.join(stateDir, name);
    const existing = lstatSafe(dir);
    if (existing === null) {
      fs.mkdirSync(dir);
    } else if (existing.isSymbolicLink() || !existing.isDirectory()) {
      fail(`state subdirectory is not a regular directory: ${dir}`, 'INVALID_PATH');
    }
  }
}

function uniqueQuarantineContainer(stateDir, baseName) {
  const quarantineBase = path.join(stateDir, 'quarantine');
  fs.mkdirSync(quarantineBase, { recursive: true });
  const existingBase = lstatSafe(quarantineBase);
  if (existingBase === null || existingBase.isSymbolicLink() || !existingBase.isDirectory()) {
    fail(`quarantine directory is not a regular directory: ${quarantineBase}`, 'INVALID_PATH');
  }
  for (let attempt = 1; attempt <= 1000; attempt++) {
    const name = attempt === 1 ? baseName : `${baseName}-${attempt}`;
    const candidate = path.join(quarantineBase, name);
    if (!lexists(candidate)) {
      fs.mkdirSync(candidate);
      return candidate;
    }
  }
  fail('unable to allocate a unique quarantine directory', 'QUARANTINE_FAILED');
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

/**
 * Execute the migration. `hooks` is an internal test seam
 * ({ beforePublish, afterPublish }); the CLI never sets it.
 */
export function applyMigration({ source, target, state = null, hooks = {}, now = () => new Date() }) {
  const clock = now;
  const paths = resolveMigrationPaths({ source, target, state });
  const scan = scanTree(paths.source);
  if (scan.files.length === 0) {
    fail(`--source contains no files; refusing to migrate an empty profile: ${paths.source}`, 'EMPTY_SOURCE');
  }
  const plan = collectPlan(scan);
  const relocator = makeRelocator(paths.source, paths.target);
  const migrationId = makeMigrationId(clock);
  const createdAt = nowIso(clock);
  const manifestPath = path.join(paths.stateDir, 'manifests', `${migrationId}.json`);
  const backupDir = expectedBackupDir(paths.stateDir, migrationId);
  const stagingDir = expectedStagingDir(paths.stateDir, migrationId);
  const stagingProfileDir = path.join(stagingDir, 'profile');

  const manifest = {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    tool: TOOL_NAME,
    migrationId,
    createdAt,
    updatedAt: createdAt,
    status: STATUS.IN_PROGRESS,
    source: paths.source,
    target: paths.target,
    stateDir: paths.stateDir,
    backupDir,
    stagingDir,
    sourceSnapshot: {
      fileCount: scan.files.length,
      totalBytes: scan.totalBytes,
      treeSha256: scan.treeSha256,
    },
    sourceUnchanged: null,
    backup: {
      dir: backupDir,
      verified: false,
      verifiedAt: null,
      fileCount: 0,
      totalBytes: 0,
      treeSha256: null,
      files: [],
    },
    plan: {
      includedFiles: plan.included.length,
      includedBytes: plan.includedBytes,
      excludedFiles: plan.excluded.length,
      relocatedFiles: 0,
      relocationCount: 0,
    },
    files: [],
    excluded: plan.excluded,
    publication: null,
    startupVerification: { required: true, status: 'pending', verifiedAt: null, note: null },
    acceptance: { status: 'pending', acceptedAt: null, confirmation: null },
    rollback: {
      status: 'none',
      reason: null,
      at: null,
      error: null,
      quarantinedTarget: null,
      quarantinedStaging: null,
      targetAbsent: null,
      sourceIntact: null,
    },
    history: [{ at: createdAt, action: 'apply-started', status: STATUS.IN_PROGRESS }],
  };

  // Context used by failure rollback.
  const ctx = {
    manifest,
    manifestPath,
    paths,
    scan,
    backupDir,
    stagingDir,
    stagingProfileDir,
    migrationId,
    backupCreated: false,
    stagingCreated: false,
    published: false,
    publishedIdentity: null,
  };

  try {
    // 1. State layout and initial manifest (never overwrite anything).
    ensureStateSubdirs(paths.stateDir);
    if (lexists(manifestPath)) fail(`manifest already exists; refusing to overwrite: ${manifestPath}`, 'ALREADY_EXISTS');
    if (lexists(backupDir)) fail(`backup directory already exists: ${backupDir}`, 'ALREADY_EXISTS');
    if (lexists(stagingDir)) fail(`staging directory already exists: ${stagingDir}`, 'ALREADY_EXISTS');
    writeManifestAtomic(manifestPath, manifest);

    // 2. Complete backup of every source file (including excluded ones).
    fs.mkdirSync(backupDir);
    ctx.backupCreated = true;
    const backupEntries = [];
    for (const file of scan.files) {
      const destination = path.join(backupDir, ...file.path.split('/'));
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(file.absPath, destination, fs.constants.COPYFILE_EXCL);
      backupEntries.push({ path: file.path, size: file.size, sha256: file.sha256 });
    }
    // Verify the full backup file-by-file against the source snapshot.
    const backupActual = verifyTreeAgainstEntries(backupDir, backupEntries, {
      label: 'backup',
      sizeKey: 'size',
      hashKey: 'sha256',
    });
    if (backupActual.treeSha256 !== scan.treeSha256) {
      fail('backup tree hash does not match the source snapshot', 'VERIFICATION_FAILED');
    }
    // Confirm the source did not change while backing up.
    const sourceAfterBackup = scanTree(paths.source);
    if (sourceAfterBackup.treeSha256 !== scan.treeSha256) {
      fail('source profile changed during backup; aborting before publish', 'SOURCE_CHANGED');
    }
    manifest.backup = {
      dir: backupDir,
      verified: true,
      verifiedAt: nowIso(clock),
      fileCount: backupActual.fileCount,
      totalBytes: backupActual.totalBytes,
      treeSha256: backupActual.treeSha256,
      files: backupEntries,
    };
    manifest.updatedAt = nowIso(clock);
    manifest.history.push({ at: manifest.updatedAt, action: 'backup-verified', status: STATUS.IN_PROGRESS, fileCount: backupActual.fileCount });
    writeManifestAtomic(manifestPath, manifest);

    // 3. Transform into an isolated staging directory on the same volume.
    fs.mkdirSync(stagingDir);
    fs.mkdirSync(stagingProfileDir);
    ctx.stagingCreated = true;
    const outputs = [];
    for (const file of plan.included) {
      const sourceBuffer = fs.readFileSync(file.absPath);
      if (sha256Buffer(sourceBuffer) !== file.sha256) {
        fail(`source file changed during migration: ${file.path}`, 'SOURCE_CHANGED');
      }
      const result = transformBuffer(sourceBuffer, file.path, relocator);
      const destination = path.join(stagingProfileDir, ...file.path.split('/'));
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, result.buffer, { flag: 'wx' });
      const outputSha256 = sha256Buffer(result.buffer);
      if (sha256File(destination) !== outputSha256) {
        fail(`staged file hash verification failed: ${file.path}`, 'VERIFICATION_FAILED');
      }
      outputs.push({
        path: file.path,
        sourceSize: file.size,
        sourceSha256: file.sha256,
        outputSize: result.buffer.length,
        outputSha256,
        action: result.action,
        relocations: result.relocations,
        ...(result.skippedReason ? { skippedReason: result.skippedReason } : {}),
      });
    }
    // Verify staging has exactly the expected files with exact hashes.
    const stagingActual = verifyTreeAgainstEntries(stagingProfileDir, outputs, {
      label: 'staging',
      sizeKey: 'outputSize',
      hashKey: 'outputSha256',
    });
    // Verify the source is untouched and the backup still matches.
    const sourceBeforePublish = scanTree(paths.source);
    if (sourceBeforePublish.treeSha256 !== scan.treeSha256) {
      fail('source profile changed before publish; aborting', 'SOURCE_CHANGED');
    }
    verifyTreeAgainstEntries(backupDir, backupEntries, { label: 'backup', sizeKey: 'size', hashKey: 'sha256' });
    if (typeof hooks.beforePublish === 'function') {
      hooks.beforePublish({ stagingProfileDir, target: paths.target, stagingDir, backupDir });
    }

    // 4. Atomic publish: target must still be absent; the staging directory
    //    becomes the target in a single rename on the same volume.
    if (lexists(paths.target)) {
      fail(`--target appeared before publish; refusing to overwrite: ${paths.target}`, 'TARGET_EXISTS');
    }
    const stagingBig = fs.statSync(stagingProfileDir, { bigint: true });
    ctx.publishedIdentity = { dev: String(stagingBig.dev), ino: String(stagingBig.ino) };
    fs.renameSync(stagingProfileDir, paths.target);
    ctx.published = true;
    const targetBig = fs.statSync(paths.target, { bigint: true });
    if (String(targetBig.dev) !== ctx.publishedIdentity.dev || String(targetBig.ino) !== ctx.publishedIdentity.ino) {
      fail('published target identity does not match the staged directory', 'TARGET_MISMATCH');
    }
    // The staging container should now be empty; remove only that empty dir.
    try {
      fs.rmdirSync(stagingDir);
      ctx.stagingCreated = false;
    } catch {
      // Leaving an empty staging container behind is harmless.
    }
    if (typeof hooks.afterPublish === 'function') {
      hooks.afterPublish({ target: paths.target, manifestPath, migrationId });
    }

    // 5. Verify the published tree and the source snapshot.
    const publishedActual = verifyTreeAgainstEntries(paths.target, outputs, {
      label: 'published target',
      sizeKey: 'outputSize',
      hashKey: 'outputSha256',
    });
    const sourceAfterPublish = scanTree(paths.source);
    const sourceUnchanged = sourceAfterPublish.treeSha256 === scan.treeSha256;
    if (!sourceUnchanged) {
      fail('source profile changed during publish; rolling back the new target', 'SOURCE_CHANGED');
    }
    const relocatedFiles = outputs.filter((entry) => entry.relocations > 0);
    const relocationCount = outputs.reduce((sum, entry) => sum + entry.relocations, 0);

    // 6. Manifest: pending startup verification, pending explicit acceptance.
    manifest.updatedAt = nowIso(clock);
    manifest.status = STATUS.PENDING_STARTUP_VERIFICATION;
    manifest.sourceUnchanged = true;
    manifest.files = outputs;
    manifest.plan = {
      includedFiles: outputs.length,
      includedBytes: plan.includedBytes,
      excludedFiles: plan.excluded.length,
      relocatedFiles: relocatedFiles.length,
      relocationCount,
    };
    manifest.publication = {
      publishedAt: manifest.updatedAt,
      targetDev: ctx.publishedIdentity.dev,
      targetIno: ctx.publishedIdentity.ino,
      treeSha256: publishedActual.treeSha256,
      fileCount: publishedActual.fileCount,
      totalBytes: publishedActual.totalBytes,
      sameVolumeAtomicRename: true,
      stagingTreeSha256: stagingActual.treeSha256,
    };
    manifest.startupVerification = { required: true, status: 'pending', verifiedAt: null, note: null };
    manifest.acceptance = { status: 'pending', acceptedAt: null, confirmation: null };
    manifest.rollback = {
      status: 'none',
      reason: null,
      at: null,
      error: null,
      quarantinedTarget: null,
      quarantinedStaging: null,
      targetAbsent: null,
      sourceIntact: null,
    };
    manifest.history.push({
      at: manifest.updatedAt,
      action: 'apply-published',
      status: STATUS.PENDING_STARTUP_VERIFICATION,
      publicationTreeSha256: publishedActual.treeSha256,
    });
    writeManifestAtomic(manifestPath, manifest);

    return {
      ok: true,
      mode: 'apply',
      action: 'migrate',
      applied: true,
      migrationId,
      manifestPath,
      source: paths.source,
      target: paths.target,
      stateDir: paths.stateDir,
      backupDir,
      status: manifest.status,
      sourceUnchanged: true,
      backup: {
        verified: true,
        fileCount: manifest.backup.fileCount,
        totalBytes: manifest.backup.totalBytes,
        treeSha256: manifest.backup.treeSha256,
      },
      summary: {
        includedFiles: outputs.length,
        excludedFiles: plan.excluded.length,
        relocatedFileCount: relocatedFiles.length,
        relocationCount,
        targetFiles: publishedActual.fileCount,
        targetTreeSha256: publishedActual.treeSha256,
      },
      relocatedFiles: relocatedFiles.map((entry) => ({
        path: entry.path,
        action: entry.action,
        relocations: entry.relocations,
      })),
      manifest,
      nextSteps: [
        'Start the new Aevora build and confirm it starts using the migrated profile.',
        `Record startup verification: node scripts/migrate-profile.mjs --manifest "${manifestPath}" --verify-startup`,
        `Explicitly accept the migration: node scripts/migrate-profile.mjs --manifest "${manifestPath}" --accept --confirm-accept`,
        `If startup fails, roll back: node scripts/migrate-profile.mjs --manifest "${manifestPath}" --rollback`,
      ],
    };
  } catch (error) {
    const failure = handleApplyFailure(error, ctx, clock);
    const wrapped = error instanceof MigrationError ? error : new MigrationError(error.message, 'APPLY_FAILED');
    wrapped.details = {
      ...(wrapped.details || {}),
      migrationId,
      manifestPath,
      rollback: failure,
    };
    throw wrapped;
  }
}

function handleApplyFailure(error, ctx, clock) {
  const { manifest, paths } = ctx;
  const message = error instanceof Error ? error.message : String(error);
  const at = nowIso(clock);
  const rollback = {
    status: 'failed',
    reason: 'apply-failed',
    at,
    error: message,
    targetPublished: ctx.published,
    targetAbsent: null,
    quarantinedTarget: null,
    quarantinedStaging: null,
    sourceIntact: null,
    rollbackError: null,
  };
  let container = null;
  try {
    // Only quarantine: never delete the new directory or any staged files.
    if (ctx.published) {
      const st = lstatSafe(paths.target);
      if (st === null || st.isSymbolicLink() || !st.isDirectory()) {
        rollback.rollbackError = 'published target is missing or not a regular directory';
      } else {
        const big = fs.statSync(paths.target, { bigint: true });
        const identity = { dev: String(big.dev), ino: String(big.ino) };
        if (!ctx.publishedIdentity || identity.dev !== ctx.publishedIdentity.dev || identity.ino !== ctx.publishedIdentity.ino) {
          rollback.rollbackError = 'published target identity changed; refusing to move it';
        } else {
          container = uniqueQuarantineContainer(paths.stateDir, `${ctx.migrationId}-failed`);
          const destination = path.join(container, 'target');
          fs.renameSync(paths.target, destination);
          rollback.quarantinedTarget = destination;
        }
      }
    } else if (ctx.stagingCreated && lexists(ctx.stagingDir)) {
      container = uniqueQuarantineContainer(paths.stateDir, `${ctx.migrationId}-failed`);
      const destination = path.join(container, 'staging');
      fs.renameSync(ctx.stagingDir, destination);
      rollback.quarantinedStaging = destination;
    }
  } catch (rollbackError) {
    rollback.rollbackError = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
  }
  rollback.targetAbsent = !lexists(paths.target);
  rollback.sourceIntact = sourceMatchesSnapshot(manifest);
  const complete = rollback.rollbackError === null && rollback.targetAbsent;
  rollback.status = complete ? 'completed' : 'failed';
  rollback.container = container;
  manifest.updatedAt = at;
  // If publish happened but the full manifest was not written yet, record the
  // identity that was verified before attempting the failed rollback so later
  // --rollback attempts still have a valid association record.
  if (ctx.published && ctx.publishedIdentity && !manifest.publication) {
    manifest.publication = {
      publishedAt: manifest.createdAt,
      targetDev: ctx.publishedIdentity.dev,
      targetIno: ctx.publishedIdentity.ino,
      treeSha256: null,
      fileCount: null,
      totalBytes: null,
      sameVolumeAtomicRename: true,
      recordedDuringFailure: true,
    };
  }
  manifest.status = complete ? STATUS.ROLLED_BACK : STATUS.ROLLBACK_FAILED;
  manifest.rollback = rollback;
  manifest.history.push({
    at,
    action: 'apply-failed-rollback',
    status: manifest.status,
    reason: 'apply-failed',
    error: message,
    targetAbsent: rollback.targetAbsent,
    quarantinedTarget: rollback.quarantinedTarget,
    quarantinedStaging: rollback.quarantinedStaging,
  });
  try {
    writeManifestAtomic(ctx.manifestPath, manifest);
  } catch (writeError) {
    rollback.status = 'failed';
    rollback.rollbackError = `failed to write manifest after rollback: ${writeError.message}`;
    manifest.status = STATUS.ROLLBACK_FAILED;
  }
  return rollback;
}

// ---------------------------------------------------------------------------
// Lifecycle: status / verify startup / accept / rollback
// ---------------------------------------------------------------------------

export function manifestStatus({ manifest: manifestPath }) {
  const { manifest, manifestPath: absManifest } = loadManifest(manifestPath);
  let targetMatchesManifest = false;
  let targetAssociationError = null;
  try {
    assertTargetAssociation(manifest);
    targetMatchesManifest = true;
  } catch (error) {
    targetAssociationError = error.message;
  }
  let backupIntact = false;
  try {
    verifyBackupAgainstManifest(manifest);
    backupIntact = true;
  } catch {
    backupIntact = false;
  }
  const sourceUnchanged = sourceMatchesSnapshot(manifest);
  return {
    ok: true,
    action: 'status',
    migrationId: manifest.migrationId,
    manifestPath: absManifest,
    status: manifest.status,
    source: manifest.source,
    target: manifest.target,
    stateDir: manifest.stateDir,
    backupDir: manifest.backup.dir,
    targetMatchesManifest,
    targetAssociationError,
    backupIntact,
    sourceUnchanged,
    startupVerification: manifest.startupVerification,
    acceptance: manifest.acceptance,
    rollback: manifest.rollback,
    history: manifest.history,
    manifest,
  };
}

export function verifyStartup({ manifest: manifestPath, note = null, now = () => new Date() }) {
  const { manifest, manifestPath: absManifest } = loadManifest(manifestPath);
  if (manifest.status !== STATUS.PENDING_STARTUP_VERIFICATION) {
    fail(
      `startup verification is only allowed while status is ${STATUS.PENDING_STARTUP_VERIFICATION} (current: ${manifest.status})`,
      'INVALID_STATE',
    );
  }
  assertTargetAssociation(manifest);
  const at = nowIso(now);
  manifest.status = STATUS.STARTUP_VERIFIED;
  manifest.updatedAt = at;
  manifest.startupVerification = {
    required: true,
    status: 'passed',
    verifiedAt: at,
    note: note === null || note === undefined ? null : String(note),
    sourceUnchanged: sourceMatchesSnapshot(manifest),
  };
  manifest.history.push({ at, action: 'startup-verified', status: manifest.status });
  writeManifestAtomic(absManifest, manifest);
  return {
    ok: true,
    action: 'verify-startup',
    migrationId: manifest.migrationId,
    manifestPath: absManifest,
    status: manifest.status,
    targetMatchesManifest: true,
    startupVerification: manifest.startupVerification,
    nextSteps: [
      `Explicitly accept the migration: node scripts/migrate-profile.mjs --manifest "${absManifest}" --accept --confirm-accept`,
      `Or roll back if anything is wrong: node scripts/migrate-profile.mjs --manifest "${absManifest}" --rollback`,
    ],
  };
}

export function acceptMigration({ manifest: manifestPath, confirmAccept = false, now = () => new Date() }) {
  const { manifest, manifestPath: absManifest } = loadManifest(manifestPath);
  if (manifest.status === STATUS.ACCEPTED) {
    fail('this migration has already been accepted; refusing to overwrite the acceptance record', 'ALREADY_ACCEPTED');
  }
  if (manifest.status !== STATUS.STARTUP_VERIFIED || manifest.startupVerification.status !== 'passed') {
    fail(
      `explicit acceptance requires a passed startup verification first (current status: ${manifest.status})`,
      'INVALID_STATE',
    );
  }
  if (confirmAccept !== true) {
    fail('explicit acceptance requires --confirm-accept together with --accept', 'CONFIRMATION_REQUIRED');
  }
  assertTargetAssociation(manifest);
  let backupActual;
  try {
    backupActual = verifyBackupAgainstManifest(manifest);
  } catch (error) {
    fail(`cannot accept: ${error.message}`, 'VERIFICATION_FAILED');
  }
  const at = nowIso(now);
  manifest.status = STATUS.ACCEPTED;
  manifest.updatedAt = at;
  manifest.acceptance = {
    status: 'accepted',
    acceptedAt: at,
    confirmation: '--accept --confirm-accept',
    explicit: true,
    backupVerifiedAtAcceptance: true,
    backupTreeSha256: backupActual.treeSha256,
    sourceUnchangedAtAcceptance: sourceMatchesSnapshot(manifest),
  };
  manifest.history.push({ at, action: 'accepted', status: manifest.status, confirmation: '--accept --confirm-accept' });
  writeManifestAtomic(absManifest, manifest);
  return {
    ok: true,
    action: 'accept',
    migrationId: manifest.migrationId,
    manifestPath: absManifest,
    status: manifest.status,
    targetMatchesManifest: true,
    acceptance: manifest.acceptance,
  };
}

export function rollbackMigration({ manifest: manifestPath, now = () => new Date() }) {
  const { manifest, manifestPath: absManifest } = loadManifest(manifestPath);
  if (manifest.status === STATUS.ROLLED_BACK) {
    fail('this migration has already been rolled back; refusing to repeat or overwrite the record', 'ALREADY_ROLLED_BACK');
  }
  if (manifest.status === STATUS.ACCEPTED) {
    fail('the migration was explicitly accepted; automatic rollback is refused and the data remains at the target', 'ALREADY_ACCEPTED');
  }
  if (manifest.status === STATUS.IN_PROGRESS) {
    fail('the migration is still marked in-progress; inspect the state directory before rolling back', 'INVALID_STATE');
  }
  if (![STATUS.PENDING_STARTUP_VERIFICATION, STATUS.STARTUP_VERIFIED, STATUS.ROLLBACK_FAILED].includes(manifest.status)) {
    fail(`rollback is not allowed from status ${manifest.status}`, 'INVALID_STATE');
  }
  // Validate association before touching anything.
  const identity = assertTargetAssociation(manifest);
  // The directory identity above is the association check. Scanning content is
  // informational only; a symlink added inside the target after launch must not
  // prevent quarantining the directory (nothing is deleted either way).
  let preMoveTree = null;
  try {
    preMoveTree = scanTree(manifest.target);
  } catch {
    preMoveTree = null;
  }
  const at = nowIso(now);
  let container = null;
  let destination = null;
  try {
    container = uniqueQuarantineContainer(manifest.stateDir, `${manifest.migrationId}-rollback`);
    destination = path.join(container, 'target');
    if (lexists(destination)) fail(`quarantine destination already exists: ${destination}`, 'ALREADY_EXISTS');
    fs.renameSync(manifest.target, destination);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Record the failed rollback attempt; the target was not moved.
    manifest.updatedAt = at;
    manifest.rollback = {
      status: 'failed',
      reason: 'user-requested',
      at,
      error: message,
      targetAbsent: !lexists(manifest.target),
      quarantinedTarget: null,
      quarantinedStaging: null,
      sourceIntact: sourceMatchesSnapshot(manifest),
    };
    manifest.history.push({ at, action: 'rollback-failed', status: manifest.status, error: message });
    try {
      writeManifestAtomic(absManifest, manifest);
    } catch {
      // The original error is more important; rollback state remains failing.
    }
    fail(`rollback failed: ${message}`, 'ROLLBACK_FAILED', { manifestPath: absManifest, rollback: manifest.rollback });
  }

  // Target has been moved. Re-check and record; try to restore if recording fails.
  const targetAbsent = !lexists(manifest.target);
  const quarantinedExists = lexists(destination);
  let sourceIntact = false;
  try {
    sourceIntact = sourceMatchesSnapshot(manifest);
  } catch {
    sourceIntact = false;
  }
  let backupIntact = false;
  try {
    verifyBackupAgainstManifest(manifest);
    backupIntact = true;
  } catch {
    backupIntact = false;
  }
  manifest.updatedAt = at;
  manifest.status = STATUS.ROLLED_BACK;
  manifest.rollback = {
    status: 'completed',
    reason: 'user-requested',
    at,
    error: null,
    targetAbsent,
    quarantinedTarget: destination,
    quarantinedStaging: null,
    quarantinedTreeSha256: preMoveTree ? preMoveTree.treeSha256 : null,
    quarantinedFileCount: preMoveTree ? preMoveTree.files.length : null,
    targetIdentity: identity,
    sourceIntact,
    backupIntact,
  };
  manifest.history.push({
    at,
    action: 'rolled-back',
    status: manifest.status,
    reason: 'user-requested',
    quarantinedTarget: destination,
  });
  try {
    writeManifestAtomic(absManifest, manifest);
  } catch (writeError) {
    // Manifest could not be updated: restore the target from quarantine.
    try {
      if (!lexists(manifest.target) && quarantinedExists) fs.renameSync(destination, manifest.target);
    } catch {
      // leave quarantine in place; report clearly below
    }
    fail(`rollback state could not be recorded (${writeError.message}); target restored if possible`, 'ROLLBACK_FAILED');
  }
  if (!targetAbsent || !quarantinedExists) {
    fail('rollback did not verify the target/quarantine state', 'ROLLBACK_FAILED', {
      manifestPath: absManifest,
      rollback: manifest.rollback,
    });
  }
  return {
    ok: true,
    action: 'rollback',
    migrationId: manifest.migrationId,
    manifestPath: absManifest,
    status: manifest.status,
    targetAbsent: true,
    quarantinedTarget: destination,
    quarantinedFileCount: preMoveTree ? preMoveTree.files.length : null,
    quarantinedTreeSha256: preMoveTree ? preMoveTree.treeSha256 : null,
    sourceIntact,
    backupIntact,
    backupDir: manifest.backup.dir,
    rollback: manifest.rollback,
  };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export const USAGE = `Aevora Phase 1 profile migration (explicit, opt-in; ADR 001)

Migrates %APPDATA%\\com.seelen.seelen-ui to %APPDATA%\\com.novafliex.aevora.
Dry-run is the default; nothing is written unless --apply is given.
The source profile is never modified.

Usage:
  node scripts/migrate-profile.mjs --source <old-profile-dir> --target <new-profile-dir> [--state <dir>] [--dry-run]
  node scripts/migrate-profile.mjs --source <old-profile-dir> --target <new-profile-dir> [--state <dir>] --apply
  node scripts/migrate-profile.mjs --manifest <manifest.json> --status
  node scripts/migrate-profile.mjs --manifest <manifest.json> --verify-startup [--note <text>]
  node scripts/migrate-profile.mjs --manifest <manifest.json> --accept --confirm-accept
  node scripts/migrate-profile.mjs --manifest <manifest.json> --rollback

Options:
  --source <dir>       Explicit legacy profile directory; basename must be ${LEGACY_PROFILE_ID}
  --target <dir>       Explicit new profile directory; basename must be ${AEVORA_PROFILE_ID}
                       and the directory must not already exist
  --state <dir>        Where backup/staging/manifests/quarantine are kept. Defaults to a
                       sibling of the target: <target-parent>\\${AEVORA_PROFILE_ID}.migration
                       Must be on the same volume as --target.
  --dry-run            Plan only (default). Validates paths and JSON, prints what would change.
  --apply              Back up, verify, transform into isolated staging, verify, then atomically
                       publish to --target. Manifest status becomes "pending-startup-verification".
  --manifest <file>    Manifest path for --status/--verify-startup/--accept/--rollback.
  --status             Print manifest status and read-only association checks.
  --verify-startup     Record that Aevora was started successfully with the new profile.
  --accept             Explicitly accept the migration; requires --confirm-accept and a
                       previously recorded startup verification.
  --confirm-accept     Explicit confirmation flag required together with --accept.
  --rollback           Quarantine only the new target directory created by this migration.
                       Nothing is deleted; the source profile stays at its original path.
  --note <text>        Optional note stored with --verify-startup.
  --json               Print machine-readable JSON.
  -h, --help           Show this help.

Safety:
  * Rejects existing targets, path overlap, symbolic links/junctions, indirect paths,
    UNC/device paths, relative paths and system locations.
  * Keeps a complete, per-file SHA-256 verified backup of the source (including excluded files).
  * Lossless JSON: integers beyond 2^53 and raw numeric literals are preserved exactly.
  * Excluded from the migrated target (but kept in source and backup): permission grants,
    caches, logs and WebView/session data.
  * Rollback requires the target directory identity (volume + file ID) to match the
    published migration; an accepted migration cannot be rolled back automatically.
`;

function parseCliArgs(argv) {
  const options = {
    source: null,
    target: null,
    state: null,
    manifest: null,
    apply: false,
    dryRun: false,
    rollback: false,
    verifyStartup: false,
    accept: false,
    confirmAccept: false,
    status: false,
    json: false,
    help: false,
    note: null,
  };
  const valueFlags = new Map([
    ['--source', 'source'],
    ['--target', 'target'],
    ['--state', 'state'],
    ['--manifest', 'manifest'],
    ['--note', 'note'],
  ]);
  const boolFlags = new Map([
    ['--apply', 'apply'],
    ['--dry-run', 'dryRun'],
    ['--rollback', 'rollback'],
    ['--verify-startup', 'verifyStartup'],
    ['--accept', 'accept'],
    ['--confirm-accept', 'confirmAccept'],
    ['--status', 'status'],
    ['--json', 'json'],
    ['--help', 'help'],
    ['-h', 'help'],
  ]);
  for (let index = 0; index < argv.length; index++) {
    let arg = argv[index];
    let inlineValue;
    let hasInlineValue = false;
    if (arg.startsWith('--') && arg.includes('=')) {
      const pos = arg.indexOf('=');
      inlineValue = arg.slice(pos + 1);
      arg = arg.slice(0, pos);
      hasInlineValue = true;
    }
    if (valueFlags.has(arg)) {
      let value = inlineValue;
      if (!hasInlineValue) {
        index += 1;
        value = argv[index];
      }
      if (value === undefined || value === '' || (value.startsWith('--') && !hasInlineValue)) {
        fail(`option ${arg} requires a value`, 'USAGE');
      }
      options[valueFlags.get(arg)] = value;
    } else if (boolFlags.has(arg)) {
      if (hasInlineValue) fail(`option ${arg} does not take a value`, 'USAGE');
      options[boolFlags.get(arg)] = true;
    } else {
      fail(`unknown argument: ${arg}`, 'USAGE');
    }
  }
  return options;
}

function selectAction(options) {
  if (options.help) return 'help';
  const actions = [];
  if (options.apply) actions.push('apply');
  if (options.dryRun) actions.push('dry-run');
  if (options.rollback) actions.push('rollback');
  if (options.verifyStartup) actions.push('verify-startup');
  if (options.accept) actions.push('accept');
  if (options.status) actions.push('status');
  if (actions.length > 1) fail(`conflicting actions: ${actions.join(', ')}`, 'USAGE');
  const action = actions.length === 0 ? 'dry-run' : actions[0];
  if (options.confirmAccept && action !== 'accept') {
    fail('--confirm-accept is only valid together with --accept', 'USAGE');
  }
  if (action === 'apply' || action === 'dry-run') {
    if (!options.source) fail('--source <old-profile-dir> is required', 'USAGE');
    if (!options.target) fail('--target <new-profile-dir> is required', 'USAGE');
    if (options.manifest) fail('--manifest is not used with migration planning/apply', 'USAGE');
    if (options.note) fail('--note is only used with --verify-startup', 'USAGE');
  } else {
    if (!options.manifest) fail(`--manifest <path> is required for --${action}`, 'USAGE');
    if (options.source || options.target || options.state) {
      fail(`--source, --target and --state are not used with --${action}`, 'USAGE');
    }
    if (options.note && action !== 'verify-startup') {
      fail('--note is only used with --verify-startup', 'USAGE');
    }
  }
  return action;
}

function formatHumanReport(action, report) {
  const lines = [];
  if (action === 'dry-run') {
    lines.push(`DRY RUN — nothing was written.`);
    lines.push(`Source: ${report.source}`);
    lines.push(`Target: ${report.target}`);
    lines.push(`State:  ${report.stateDir} (would be created on --apply)`);
    lines.push(
      `Files: ${report.plan.fileCount} total, ${report.plan.includedFiles} to migrate (${report.plan.includedBytes} bytes), ` +
        `${report.plan.excludedFiles} excluded`,
    );
    lines.push(`Path relocations planned: ${report.plan.relocationCount} in ${report.plan.relocatedFileCount} file(s)`);
    for (const file of report.plan.relocatedFiles) {
      lines.push(`  - ${file.path}: ${file.relocations} (${file.action})`);
    }
    if (report.excluded.length > 0) {
      lines.push(`Excluded (kept in source, never deleted): ${report.excluded.map((entry) => entry.path).join(', ')}`);
    }
    lines.push(`Re-run with --apply to perform the migration.`);
    return lines.join('\n');
  }
  if (action === 'apply') {
    lines.push(`Migration published: ${report.migrationId}`);
    lines.push(`Target: ${report.target}`);
    lines.push(`Status: ${report.status}`);
    lines.push(`Manifest: ${report.manifestPath}`);
    lines.push(`Backup: ${report.backupDir} (${report.backup.fileCount} files, verified)`);
    lines.push(
      `Files migrated: ${report.summary.includedFiles}; excluded: ${report.summary.excludedFiles}; ` +
        `relocated: ${report.summary.relocationCount} reference(s) in ${report.summary.relocatedFileCount} file(s)`,
    );
    lines.push('Next steps:');
    for (const step of report.nextSteps) lines.push(`  - ${step}`);
    return lines.join('\n');
  }
  if (action === 'rollback') {
    lines.push(`Rolled back: ${report.migrationId}`);
    lines.push(`Status: ${report.status}`);
    lines.push(`Target absent: ${report.targetAbsent}`);
    lines.push(`Quarantined new directory (nothing deleted): ${report.quarantinedTarget}`);
    lines.push(`Source intact at original path: ${report.sourceIntact}`);
    lines.push(`Backup retained: ${report.backupDir}`);
    lines.push(`Manifest: ${report.manifestPath}`);
    return lines.join('\n');
  }
  if (action === 'status') {
    lines.push(`Migration: ${report.migrationId}`);
    lines.push(`Status: ${report.status}`);
    lines.push(`Target matches manifest: ${report.targetMatchesManifest}${report.targetAssociationError ? ` (${report.targetAssociationError})` : ''}`);
    lines.push(`Backup intact: ${report.backupIntact}`);
    lines.push(`Source unchanged: ${report.sourceUnchanged}`);
    lines.push(`Startup verification: ${report.startupVerification.status}`);
    lines.push(`Acceptance: ${report.acceptance.status}`);
    lines.push(`Rollback: ${report.rollback.status}`);
    return lines.join('\n');
  }
  lines.push(`${report.action}: ${report.migrationId}`);
  lines.push(`Status: ${report.status}`);
  lines.push(`Manifest: ${report.manifestPath}`);
  if (report.nextSteps) {
    lines.push('Next steps:');
    for (const step of report.nextSteps) lines.push(`  - ${step}`);
  }
  return lines.join('\n');
}

export function runCli(argv, { stdout = (line) => process.stdout.write(`${line}\n`), stderr = (line) => process.stderr.write(`${line}\n`) } = {}) {
  const wantsJson = argv.some((arg) => arg === '--json' || arg.startsWith('--json='));
  try {
    const options = parseCliArgs(argv);
    const action = selectAction(options);
    if (action === 'help') {
      if (options.json) stdout(JSON.stringify({ ok: true, action: 'help', usage: USAGE }));
      else stdout(USAGE);
      return 0;
    }
    let report;
    if (action === 'dry-run') report = dryRunMigration(options);
    else if (action === 'apply') report = applyMigration(options);
    else if (action === 'verify-startup') report = verifyStartup(options);
    else if (action === 'accept') report = acceptMigration(options);
    else if (action === 'rollback') report = rollbackMigration(options);
    else if (action === 'status') report = manifestStatus(options);
    else fail(`unsupported action: ${action}`, 'USAGE');

    if (options.json) {
      const printable = { ...report };
      delete printable.manifest;
      stdout(JSON.stringify(printable, null, 2));
    } else {
      stdout(formatHumanReport(action, report));
    }
    return 0;
  } catch (error) {
    const err = error instanceof MigrationError ? error : new MigrationError(error.message || String(error), 'UNEXPECTED');
    if (wantsJson) {
      stdout(JSON.stringify({ ok: false, error: { code: err.code, message: err.message, details: err.details ?? null } }, null, 2));
    } else {
      stderr(`error [${err.code}]: ${err.message}`);
      if (err.code === 'USAGE') stderr('Run with --help for usage.');
      if (err.details && err.details.manifestPath) stderr(`manifest: ${err.details.manifestPath}`);
      if (err.details && err.details.rollback) {
        const rb = err.details.rollback;
        stderr(`failure rollback: ${rb.status}; target absent: ${rb.targetAbsent}; backup: ${rb.backupDir ?? 'n/a'}`);
      }
    }
    return err.code === 'USAGE' ? 2 : 1;
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    const invoked = fs.realpathSync.native(path.resolve(process.argv[1]));
    const self = fs.realpathSync.native(fileURLToPath(import.meta.url));
    return normalizedForCompare(invoked) === normalizedForCompare(self);
  } catch {
    return false;
  }
}

if (isMainModule()) {
  process.exitCode = runCli(process.argv.slice(2));
}
