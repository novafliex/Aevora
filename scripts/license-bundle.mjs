#!/usr/bin/env node
/**
 * Generates a reproducible third-party license inventory and full-text bundle.
 *
 * Inputs:
 *   - `cargo metadata --locked --filter-platform <target> --format-version 1`
 *   - `Cargo.lock` (only used to explain platform-specific lockfile exclusions)
 *   - `package-lock.json` and installed `node_modules/` (all dependency types,
 *     including devDependencies that can be bundled into the frontend)
 *   - root `LICENSE` and `NOTICE`
 *
 * Outputs (default: `target/release/`):
 *   - `THIRD_PARTY_LICENSES.txt`
 *   - `license-inventory.json`
 *
 * The script deliberately never fetches license texts from the network and never
 * invents license text. Missing metadata or missing texts are reported in the
 * output files and fail `--strict`; non-strict mode is intended for internal
 * test packaging only.
 *
 * Only Node.js built-in modules are used.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SCRIPT_NAME = 'scripts/license-bundle.mjs';
export const SCHEMA_VERSION = 1;
export const DEFAULT_RUST_TARGET = 'x86_64-pc-windows-msvc';
export const DEFAULT_NODE_OS = 'win32';
export const DEFAULT_NODE_CPU = 'x64';

const TEXT_FILE_NAME = 'THIRD_PARTY_LICENSES.txt';
const INVENTORY_FILE_NAME = 'license-inventory.json';

const ECOSYSTEM_RANK = { rust: 0, node: 1, project: 2 };
const DOCUMENT_KIND_RANK = { license: 0, notice: 1 };

const MAX_TEXT_BUFFER = 256 * 1024 * 1024;
const MAX_NESTED_SCAN_DEPTH = 4;
const IGNORED_SCAN_DIRS = new Set(['.git', 'node_modules', 'target']);

const USAGE = `Usage: node scripts/license-bundle.mjs [options]

Options:
  --strict                 Exit 1 if any required license/notice item is missing.
                           Outputs are still written first for inspection.
  --root <dir>             Repository root (default: parent of scripts/).
  --out-dir <dir>          Output directory (default: <root>/target/release).
  --target <triple>        Rust target for cargo metadata
                           (default: ${DEFAULT_RUST_TARGET}).
  --node-os <os>           Node platform os override (default derived: ${DEFAULT_NODE_OS}).
  --node-cpu <cpu>         Node platform cpu override (default derived: ${DEFAULT_NODE_CPU}).
  --cargo-metadata <file>  Read already-generated cargo metadata JSON instead
                           of invoking cargo (for offline verification/tests).
  --help, -h               Show this help.

Exit codes: 0 success (non-strict may contain missing items), 1 strict-mode
missing items, 2 fatal input/tool error.
`;

function compareStrings(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareLower(a, b) {
  return compareStrings(String(a).toLowerCase(), String(b).toLowerCase());
}

function compareFiles(a, b) {
  return (
    compareLower(a, b) ||
    compareStrings(a, b)
  );
}

function ecosystemRank(ecosystem) {
  return Object.prototype.hasOwnProperty.call(ECOSYSTEM_RANK, ecosystem)
    ? ECOSYSTEM_RANK[ecosystem]
    : 99;
}

function compareRecords(a, b) {
  const key = (x) =>
    [
      String(ecosystemRank(x.ecosystem)).padStart(2, '0'),
      String(x.name || '').toLowerCase(),
      String(x.name || ''),
      String(x.version || ''),
      String(x.issue || x.reason || ''),
      JSON.stringify(x),
    ].join('\u0000');
  return compareStrings(key(a), key(b));
}

function comparePackages(a, b) {
  return (
    ecosystemRank(a.ecosystem) - ecosystemRank(b.ecosystem) ||
    compareLower(a.name, b.name) ||
    compareStrings(a.name, b.name) ||
    compareStrings(a.version, b.version) ||
    compareStrings(a.source || '', b.source || '')
  );
}

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function normalizeLicenseText(raw) {
  const normalized = String(raw)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  return normalized ? `${normalized}\n` : '';
}

function isDirectory(targetPath) {
  try {
    return fs.statSync(targetPath).isDirectory();
  } catch {
    return false;
  }
}

function isFile(targetPath) {
  try {
    return fs.statSync(targetPath).isFile();
  } catch {
    return false;
  }
}

function isLicenseLikeFileName(name) {
  const lower = String(name).toLowerCase();
  if (
    !/^(licen[cs]e|copying|unlicense|notice|notices|copyright|patents)([._-].*)?$/.test(
      lower,
    )
  ) {
    return false;
  }
  const ext = path.posix.extname(lower);
  const denied = new Set([
    '.js',
    '.mjs',
    '.cjs',
    '.ts',
    '.tsx',
    '.jsx',
    '.json',
    '.map',
    '.css',
    '.scss',
    '.svg',
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.ico',
    '.dll',
    '.so',
    '.dylib',
    '.exe',
    '.bin',
    '.wasm',
    '.lock',
  ]);
  return !denied.has(ext);
}

function classifyDocumentKind(fileName) {
  const lower = path.posix.basename(String(fileName)).toLowerCase();
  if (
    lower.startsWith('notice') ||
    lower.startsWith('copyright') ||
    lower.startsWith('patents')
  ) {
    return 'notice';
  }
  return 'license';
}

function cleanLicenseValue(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function legacyLicenseExpression(licenses) {
  if (typeof licenses === 'string' && licenses.trim()) return licenses.trim();
  if (Array.isArray(licenses)) {
    const parts = [];
    for (const item of licenses) {
      if (typeof item === 'string' && item.trim()) {
        parts.push(item.trim());
      } else if (item && typeof item === 'object') {
        const value = item.type ?? item.name ?? item.license;
        if (typeof value === 'string' && value.trim()) parts.push(value.trim());
      }
    }
    const unique = [...new Set(parts)];
    if (unique.length === 1) return unique[0];
    if (unique.length > 1) return unique.join(' OR ');
    return null;
  }
  if (licenses && typeof licenses === 'object') {
    const value = licenses.type ?? licenses.name;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

/**
 * Syntactic SPDX expression check for the expressions found in Cargo/npm
 * metadata. It intentionally does not need a bundled SPDX license list and
 * therefore cannot prove that every identifier is a currently registered SPDX
 * license id. The parser rejects legacy slash expressions, lowercase boolean
 * operators, placeholder values and malformed expressions; those become manual
 * review entries instead of being silently normalized.
 */
export function isValidSpdxExpression(expression) {
  if (typeof expression !== 'string') return false;
  const input = expression.trim();
  if (!input || input.length > 1024) return false;

  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push(ch);
      i += 1;
      continue;
    }
    let j = i;
    while (
      j < input.length &&
      !/\s/.test(input[j]) &&
      input[j] !== '(' &&
      input[j] !== ')'
    ) {
      j += 1;
    }
    const token = input.slice(i, j);
    i = j;
    if (token === 'AND' || token === 'OR' || token === 'WITH') {
      tokens.push(token);
      continue;
    }
    if (/^(and|or|with)$/i.test(token)) return false;
    const upper = token.toUpperCase();
    if (
      upper === 'UNKNOWN' ||
      upper === 'UNLICENSED' ||
      upper === 'NOASSERTION' ||
      upper === 'NONE'
    ) {
      return false;
    }
    if (
      /^(?:DocumentRef-[A-Za-z0-9.-]+:)?LicenseRef-[A-Za-z0-9.-]+$/.test(token) ||
      /^[A-Za-z0-9][A-Za-z0-9.+-]*$/.test(token)
    ) {
      tokens.push({ type: 'id', value: token });
      continue;
    }
    return false;
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];

  function parsePrimary() {
    const token = peek();
    if (token === '(') {
      take();
      if (!parseOr()) return false;
      if (take() !== ')') return false;
      return true;
    }
    if (token && typeof token === 'object' && token.type === 'id') {
      take();
      return true;
    }
    return false;
  }

  function parseFactor() {
    if (!parsePrimary()) return false;
    if (peek() === 'WITH') {
      take();
      const exception = take();
      if (
        !exception ||
        typeof exception !== 'object' ||
        exception.type !== 'id' ||
        /^LicenseRef-/.test(exception.value)
      ) {
        return false;
      }
    }
    return true;
  }

  function parseAnd() {
    if (!parseFactor()) return false;
    while (peek() === 'AND') {
      take();
      if (!parseFactor()) return false;
    }
    return true;
  }

  function parseOr() {
    if (!parseAnd()) return false;
    while (peek() === 'OR') {
      take();
      if (!parseAnd()) return false;
    }
    return true;
  }

  return parseOr() && pos === tokens.length;
}

function toPlatformArray(value) {
  if (Array.isArray(value)) {
    return value.filter((item) => typeof item === 'string');
  }
  if (typeof value === 'string') return [value];
  return [];
}

function npmPlatformListMatches(list, value) {
  const entries = toPlatformArray(list);
  if (entries.length === 0) return true;
  const allowed = [];
  const denied = [];
  for (const entry of entries) {
    if (entry.startsWith('!')) denied.push(entry.slice(1));
    else allowed.push(entry);
  }
  if (denied.includes(value)) return false;
  if (allowed.length === 0) return true;
  return allowed.includes(value);
}

/**
 * Evaluates npm/package-lock `os` and `cpu` constraints using npm's allow/deny
 * list semantics (a leading `!` excludes a value).
 */
export function nodePlatformMatches(entry, os, cpu) {
  return (
    npmPlatformListMatches(entry?.os, os) &&
    npmPlatformListMatches(entry?.cpu, cpu)
  );
}

/**
 * Minimal parser for Cargo.lock `[[package]]` blocks. Only the fields needed
 * for exclusion reporting are extracted.
 */
export function parseCargoLock(text) {
  const packages = [];
  let current = null;
  const flush = () => {
    if (current && current.name && current.version) {
      packages.push({
        name: current.name,
        version: current.version,
        source: current.source ?? null,
      });
    }
    current = null;
  };

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '[[package]]') {
      flush();
      current = {};
      continue;
    }
    if (line.startsWith('[')) {
      flush();
      continue;
    }
    if (!current) continue;
    const match = line.match(/^([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"$/);
    if (!match) continue;
    const key = match[1];
    const value = match[2].replace(/\\(["\\])/g, '$1');
    if (key === 'name' || key === 'version' || key === 'source') {
      current[key] = value;
    }
  }
  flush();
  return packages;
}

function sanitizeRustSource(raw) {
  if (typeof raw !== 'string') return null;
  const source = raw.trim();
  if (!source) return null;
  if (source.startsWith('path+')) return null;
  if (/(^|[^A-Za-z])file:\/\//i.test(source)) return null;
  if (/(^|[\\/])[A-Za-z]:[\\/]/.test(source)) return null;
  if (/^(registry|sparse|git)\+/.test(source)) return source;
  return null;
}

function sanitizeNodeSource(raw) {
  if (typeof raw !== 'string') return null;
  const source = raw.trim();
  if (!source) return null;
  if (/^https?:\/\//i.test(source) || /^git\+https?:\/\//i.test(source) || /^git:\/\//i.test(source)) {
    if (/(^|[^A-Za-z])file:\/\//i.test(source)) return null;
    return source;
  }
  return null;
}

function safeRelativePath(raw) {
  let value = String(raw ?? '').trim().replace(/\\/g, '/');
  if (!value) return undefined;
  if (value.startsWith('file:')) value = value.slice(5);
  value = value.replace(/^\/+/, '');
  if (/^[A-Za-z]:\//.test(value) || value.startsWith('/')) return undefined;
  while (value.startsWith('./')) value = value.slice(2);
  if (!value || value === '..' || value.startsWith('../')) return undefined;
  return value;
}

function normalizeDeclaredRelativePath(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().replace(/\\/g, '/');
  if (!value) return null;
  if (value.startsWith('/') || /^[A-Za-z]:\//.test(value)) return null;
  const segments = [];
  for (const part of value.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return null;
    segments.push(part);
  }
  if (segments.length === 0) return null;
  return segments.join('/');
}

function listRootLicenseFiles(dir) {
  const names = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && isLicenseLikeFileName(entry.name)) {
      names.push(entry.name);
    }
  }
  names.sort(compareFiles);
  return names;
}

function listVendorDirectories(dir) {
  const vendorNames = new Set([
    'vendor',
    'third_party',
    'third-party',
    'thirdparty',
    'bundled',
    'licenses',
    'licences',
  ]);
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && vendorNames.has(entry.name.toLowerCase())) {
      found.push(entry.name);
    }
  }
  found.sort(compareFiles);
  return found;
}

function findNestedLicenseFiles(dir, prefix, depth, out) {
  if (depth > MAX_NESTED_SCAN_DEPTH) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => compareFiles(a.name, b.name));
  for (const entry of entries) {
    const name = entry.name;
    if (IGNORED_SCAN_DIRS.has(name)) continue;
    const rel = prefix ? `${prefix}/${name}` : name;
    if (entry.isFile()) {
      if (isLicenseLikeFileName(name)) out.push(rel);
    } else if (entry.isDirectory() && depth < MAX_NESTED_SCAN_DEPTH) {
      findNestedLicenseFiles(path.join(dir, name), rel, depth + 1, out);
    }
  }
}

/**
 * Reads license/notice files from a package directory.
 *
 * Root-level files are always read. Additional license/notice files in common
 * vendored directories are read so bundled third-party code is represented.
 * If no license text is found at the root, a bounded nested scan is used as a
 * fallback; those files are marked `scope: 'nested'` and reported for manual
 * review by the caller. File contents are never fetched or synthesized.
 */
function collectDocumentsFromDir(dir, { declaredLicenseFile = null } = {}) {
  const docs = [];
  const errors = [];
  const seenPaths = new Set();

  const addFile = (relPath, { scope, kind }) => {
    if (seenPaths.has(relPath)) return;
    const fullPath = path.join(dir, ...relPath.split('/'));
    let raw;
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) return;
      raw = fs.readFileSync(fullPath, 'utf8');
    } catch (error) {
      seenPaths.add(relPath);
      errors.push({ path: relPath, code: error.code || 'read-error' });
      return;
    }
    const text = normalizeLicenseText(raw);
    if (!text) {
      seenPaths.add(relPath);
      errors.push({ path: relPath, code: 'empty' });
      return;
    }
    seenPaths.add(relPath);
    docs.push({
      name: relPath,
      kind: kind || classifyDocumentKind(relPath),
      scope,
      text,
    });
  };

  const rootFiles = listRootLicenseFiles(dir);
  for (const name of rootFiles) {
    addFile(name, { scope: 'root' });
  }

  if (declaredLicenseFile) {
    const rel = normalizeDeclaredRelativePath(declaredLicenseFile);
    if (!rel) {
      errors.push({
        path: path.posix.basename(String(declaredLicenseFile).replace(/\\/g, '/')),
        code: 'outside-package',
      });
    } else if (!seenPaths.has(rel)) {
      addFile(rel, { scope: 'declared', kind: 'license' });
    }
  }

  for (const vendorDir of listVendorDirectories(dir)) {
    const nested = [];
    findNestedLicenseFiles(
      path.join(dir, vendorDir),
      vendorDir,
      0,
      nested,
    );
    for (const rel of nested) {
      if (!seenPaths.has(rel)) addFile(rel, { scope: 'vendored' });
    }
  }

  let nestedFallback = false;
  if (!docs.some((doc) => doc.kind === 'license')) {
    const nested = [];
    findNestedLicenseFiles(dir, '', 0, nested);
    for (const rel of nested) {
      if (seenPaths.has(rel)) continue;
      addFile(rel, { scope: 'nested' });
      nestedFallback = true;
    }
  }

  docs.sort(
    (a, b) =>
      (DOCUMENT_KIND_RANK[a.kind] ?? 9) - (DOCUMENT_KIND_RANK[b.kind] ?? 9) ||
      compareFiles(a.name, b.name),
  );
  return { docs, errors, nestedFallback };
}

function createContext() {
  return {
    groups: new Map(),
    docs: new Map(),
    missing: [],
    manualReview: [],
    excluded: {
      workspace: [],
      nonTargetPlatform: [],
      optionalNotInstalled: [],
      unlistedInstalled: [],
    },
  };
}

function addMissing(ctx, ecosystem, name, version, issue, detail) {
  ctx.missing.push({
    ecosystem,
    name,
    version: version == null ? '' : String(version),
    issue,
    detail,
  });
}

function addReview(ctx, ecosystem, name, version, issue, detail) {
  ctx.manualReview.push({
    ecosystem,
    name,
    version: version == null ? '' : String(version),
    issue,
    detail,
  });
}

function packageKey(ecosystem, name, version, source) {
  return [ecosystem, name, version, source ?? ''].join('\u0000');
}

function ensureGroup(ctx, { ecosystem, name, version, source }) {
  const key = packageKey(ecosystem, name, version, source);
  let group = ctx.groups.get(key);
  if (!group) {
    group = {
      key,
      ecosystem,
      name,
      version,
      source: source ?? null,
      spdxCandidates: [],
      spdx: null,
      spdxSource: null,
      licenseRefs: [],
      noticeRefs: [],
      sourceOk: false,
      // Node-only state
      locations: new Set(),
      installedVersions: new Set(),
      installedCount: 0,
      hasNonDevOccurrence: false,
    };
    ctx.groups.set(key, group);
  }
  return group;
}

function addSpdxCandidate(group, priority, value, source) {
  group.spdxCandidates.push({ priority, value, source });
}

function pickSpdxCandidate(group) {
  if (group.spdxCandidates.length === 0) return null;
  return [...group.spdxCandidates].sort(
    (a, b) =>
      a.priority - b.priority ||
      compareLower(a.value, b.value) ||
      compareStrings(a.value, b.value) ||
      compareStrings(a.source, b.source),
  )[0];
}

function registerRawDoc(ctx, { kind, name, scope, text, usedBy }) {
  const sha256 = sha256Hex(text);
  const key = `${kind}:${sha256}`;
  let doc = ctx.docs.get(key);
  if (!doc) {
    doc = {
      kind,
      sha256,
      bytes: Buffer.byteLength(text, 'utf8'),
      text,
      fileNames: new Set(),
      usedBy: new Set(),
    };
    ctx.docs.set(key, doc);
  }
  doc.fileNames.add(name);
  doc.usedBy.add(usedBy);
  return { key, name, scope, sha256 };
}

function addPackageDoc(ctx, group, collectedDoc) {
  const usedBy = `${group.ecosystem}:${group.name}@${group.version}`;
  const ref = registerRawDoc(ctx, {
    kind: collectedDoc.kind,
    name: collectedDoc.name,
    scope: collectedDoc.scope,
    text: collectedDoc.text,
    usedBy,
  });
  const refs = collectedDoc.kind === 'license' ? group.licenseRefs : group.noticeRefs;
  if (
    !refs.some(
      (existing) =>
        existing.key === ref.key &&
        existing.name === ref.name &&
        existing.scope === ref.scope,
    )
  ) {
    refs.push(ref);
  }
}

function collectProjectDocs(ctx, root, project) {
  const refs = { licenseRefs: [], noticeRefs: [] };
  const usedBy = `project:${project.name}@${project.version}`;
  const items = [
    {
      fileName: 'LICENSE',
      kind: 'license',
      missingIssue: 'missing-project-license',
      refs: refs.licenseRefs,
    },
    {
      fileName: 'NOTICE',
      kind: 'notice',
      missingIssue: 'missing-project-notice',
      refs: refs.noticeRefs,
    },
  ];
  for (const item of items) {
    const fullPath = path.join(root, item.fileName);
    if (!isFile(fullPath)) {
      addMissing(
        ctx,
        'project',
        project.name,
        project.version,
        item.missingIssue,
        `Project ${item.fileName} file is missing at the repository root.`,
      );
      continue;
    }
    let raw;
    try {
      raw = fs.readFileSync(fullPath, 'utf8');
    } catch (error) {
      addMissing(
        ctx,
        'project',
        project.name,
        project.version,
        item.missingIssue,
        `Project ${item.fileName} file could not be read (${error.code || 'read-error'}).`,
      );
      continue;
    }
    const text = normalizeLicenseText(raw);
    if (!text) {
      addMissing(
        ctx,
        'project',
        project.name,
        project.version,
        item.missingIssue,
        `Project ${item.fileName} file is empty.`,
      );
      continue;
    }
    const ref = registerRawDoc(ctx, {
      kind: item.kind,
      name: item.fileName,
      scope: 'root',
      text,
      usedBy,
    });
    item.refs.push(ref);
  }
  return refs;
}

function collectRust(ctx, { root, cargoMetadata, target, cargoLock }) {
  if (
    !cargoMetadata ||
    typeof cargoMetadata !== 'object' ||
    !Array.isArray(cargoMetadata.packages)
  ) {
    throw new Error('cargo metadata JSON must be an object with a packages array');
  }
  const workspaceMembers = new Set(
    Array.isArray(cargoMetadata.workspace_members)
      ? cargoMetadata.workspace_members
      : [],
  );
  const includedKeys = new Set();

  for (const pkg of cargoMetadata.packages) {
    if (
      !pkg ||
      typeof pkg.name !== 'string' ||
      typeof pkg.version !== 'string'
    ) {
      throw new Error('cargo metadata contains a package without name/version');
    }
    const isWorkspace = workspaceMembers.has(pkg.id) || !pkg.source;
    if (isWorkspace) {
      ctx.excluded.workspace.push({
        ecosystem: 'rust',
        name: pkg.name,
        version: pkg.version,
        reason: workspaceMembers.has(pkg.id)
          ? 'workspace member (first-party source; not a third-party dependency)'
          : 'local path package without a registry/git source (first-party source)',
      });
      continue;
    }
    const source = sanitizeRustSource(pkg.source);
    if (!source) {
      ctx.excluded.workspace.push({
        ecosystem: 'rust',
        name: pkg.name,
        version: pkg.version,
        reason: 'local or unsupported source (first-party/local package)',
      });
      continue;
    }
    includedKeys.add(`${pkg.name}\u0000${pkg.version}\u0000${source}`);
    const group = ensureGroup(ctx, {
      ecosystem: 'rust',
      name: pkg.name,
      version: pkg.version,
      source,
    });
    const declaredSpdx = cleanLicenseValue(pkg.license);
    if (declaredSpdx) {
      addSpdxCandidate(group, 0, declaredSpdx, 'cargo-metadata');
    }

    if (typeof pkg.manifest_path !== 'string' || !pkg.manifest_path.trim()) {
      group.sourceOk = false;
      addMissing(
        ctx,
        'rust',
        pkg.name,
        pkg.version,
        'package-source-unavailable',
        'cargo metadata has no manifest_path for this package; license text cannot be collected.',
      );
      continue;
    }
    const manifestPath = path.isAbsolute(pkg.manifest_path)
      ? pkg.manifest_path
      : path.resolve(root, pkg.manifest_path);
    const dir = path.dirname(manifestPath);
    if (!isDirectory(dir)) {
      group.sourceOk = false;
      addMissing(
        ctx,
        'rust',
        pkg.name,
        pkg.version,
        'package-source-unavailable',
        'Package source directory is unavailable for this locked crate; license text cannot be collected from installed sources.',
      );
      continue;
    }

    const declaredLicenseFile =
      typeof pkg.license_file === 'string' && pkg.license_file.trim()
        ? pkg.license_file.trim()
        : null;
    let collected;
    try {
      collected = collectDocumentsFromDir(dir, { declaredLicenseFile });
    } catch (error) {
      group.sourceOk = false;
      addMissing(
        ctx,
        'rust',
        pkg.name,
        pkg.version,
        'package-source-unavailable',
        `Could not read the package source directory (${error.code || 'read-error'}).`,
      );
      continue;
    }
    group.sourceOk = true;
    for (const error of collected.errors) {
      const issue =
        error.code === 'outside-package'
          ? 'invalid-license-file-path'
          : 'unreadable-license-file';
      addMissing(
        ctx,
        'rust',
        pkg.name,
        pkg.version,
        issue,
        `Could not collect file "${error.path}" (${error.code}).`,
      );
    }
    for (const doc of collected.docs) addPackageDoc(ctx, group, doc);

    if (collected.nestedFallback) {
      const nestedPaths = collected.docs
        .filter((doc) => doc.scope === 'nested')
        .map((doc) => doc.name)
        .sort(compareFiles);
      if (nestedPaths.length > 0) {
        addReview(
          ctx,
          'rust',
          pkg.name,
          pkg.version,
          'nested-license-text',
          `No license text was found at the package root; included nested file(s) ${nestedPaths.join(', ')}. Confirm that these texts cover the crate.`,
        );
      }
    }
  }

  const reason = `not selected by cargo metadata --locked --filter-platform ${target}; locked package is platform-specific or an unused optional dependency for this target`;
  for (const lockedPkg of cargoLock) {
    if (!lockedPkg.source) continue;
    const safeSource = sanitizeRustSource(lockedPkg.source);
    if (!safeSource) continue;
    const key = `${lockedPkg.name}\u0000${lockedPkg.version}\u0000${safeSource}`;
    if (!includedKeys.has(key)) {
      ctx.excluded.nonTargetPlatform.push({
        ecosystem: 'rust',
        name: lockedPkg.name,
        version: lockedPkg.version,
        source: safeSource,
        reason,
      });
    }
  }
}

function deriveNodeName(lockPath, entry) {
  if (entry && typeof entry.name === 'string' && entry.name.trim()) {
    return entry.name.trim();
  }
  const marker = 'node_modules/';
  const index = lockPath.lastIndexOf(marker);
  if (index !== -1) return lockPath.slice(index + marker.length);
  return path.posix.basename(lockPath);
}

function processNodeInstalledOccurrence(
  ctx,
  group,
  { dir, lockPath, lockLicense },
) {
  let installedPkg = null;
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(dir, 'package.json'), 'utf8'),
    );
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const error = new Error('package.json is not an object');
      error.code = 'invalid-package-json';
      throw error;
    }
    installedPkg = parsed;
  } catch (error) {
    addReview(
      ctx,
      'node',
      group.name,
      group.version,
      'unreadable-installed-package-json',
      `Could not read installed package.json at ${lockPath} (${error.code || 'invalid-json'}); metadata verification is incomplete.`,
    );
  }

  if (installedPkg) {
    const pkgName =
      typeof installedPkg.name === 'string' && installedPkg.name.trim()
        ? installedPkg.name.trim()
        : null;
    const pkgVersion =
      typeof installedPkg.version === 'string' && installedPkg.version.trim()
        ? installedPkg.version.trim()
        : null;
    if (pkgVersion) {
      group.installedVersions.add(pkgVersion);
      if (pkgVersion !== group.version) {
        addReview(
          ctx,
          'node',
          group.name,
          group.version,
          'installed-version-mismatch',
          `package-lock.json version ${group.version} differs from installed package.json version ${pkgVersion} at ${lockPath}; license texts were read from installed version ${pkgVersion}.`,
        );
      }
    }
    if (pkgName && pkgName !== group.name) {
      addReview(
        ctx,
        'node',
        group.name,
        group.version,
        'installed-package-name-mismatch',
        `Expected package name ${group.name} but installed package.json reports ${pkgName} at ${lockPath}.`,
      );
    }
    const pkgLicense = cleanLicenseValue(installedPkg.license);
    if (pkgLicense && lockLicense && pkgLicense !== lockLicense) {
      addReview(
        ctx,
        'node',
        group.name,
        group.version,
        'declared-license-mismatch',
        `package-lock.json license "${lockLicense}" differs from installed package.json license "${pkgLicense}" at ${lockPath}; the lockfile value is retained.`,
      );
    }
    if (!lockLicense) {
      if (pkgLicense) {
        addSpdxCandidate(group, 1, pkgLicense, 'installed-package.json');
        addReview(
          ctx,
          'node',
          group.name,
          group.version,
          'license-metadata-from-installed-package',
          `package-lock.json has no license field at ${lockPath}; used installed package.json license "${pkgLicense}".`,
        );
      } else {
        const legacy = legacyLicenseExpression(installedPkg.licenses);
        if (legacy) {
          addSpdxCandidate(group, 2, legacy, 'installed-package.json#licenses');
          addReview(
            ctx,
            'node',
            group.name,
            group.version,
            'legacy-licenses-field',
            `package-lock.json has no license field and installed package.json uses the legacy "licenses" field at ${lockPath}; derived SPDX expression "${legacy}" and did not fabricate missing text.`,
          );
        }
      }
    }
  }

  let collected;
  try {
    collected = collectDocumentsFromDir(dir, { declaredLicenseFile: null });
  } catch (error) {
    addMissing(
      ctx,
      'node',
      group.name,
      group.version,
      'package-source-unavailable',
      `Could not read the installed package directory at ${lockPath} (${error.code || 'read-error'}).`,
    );
    return;
  }
  group.sourceOk = true;
  for (const error of collected.errors) {
    addMissing(
      ctx,
      'node',
      group.name,
      group.version,
      'unreadable-license-file',
      `At ${lockPath}: could not collect file "${error.path}" (${error.code}).`,
    );
  }
  for (const doc of collected.docs) addPackageDoc(ctx, group, doc);

  if (collected.nestedFallback) {
    const nestedPaths = collected.docs
      .filter((doc) => doc.scope === 'nested')
      .map((doc) => doc.name)
      .sort(compareFiles);
    if (nestedPaths.length > 0) {
      addReview(
        ctx,
        'node',
        group.name,
        group.version,
        'nested-license-text',
        `At ${lockPath}: no license text was found at the package root; included nested file(s) ${nestedPaths.join(', ')}. Confirm applicability.`,
      );
    }
  }
}

function scanUnlistedInstalled(root, packageLock) {
  const output = [];
  const nodeModules = path.join(root, 'node_modules');
  if (!isDirectory(nodeModules)) return output;
  const locked = packageLock.packages || {};

  const check = (key, dir) => {
    if (Object.prototype.hasOwnProperty.call(locked, key)) return;
    let lstat;
    try {
      lstat = fs.lstatSync(dir);
    } catch {
      return;
    }
    if (!lstat.isDirectory()) return;
    let pkg = null;
    try {
      pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    } catch {
      pkg = null;
    }
    const name =
      pkg && typeof pkg.name === 'string' && pkg.name.trim()
        ? pkg.name.trim()
        : deriveNodeName(key, null);
    const version =
      pkg && typeof pkg.version === 'string' && pkg.version.trim()
        ? pkg.version.trim()
        : '';
    output.push({
      ecosystem: 'node',
      name,
      version,
      path: key,
      reason:
        'installed in node_modules but absent from package-lock.json; excluded because the lockfile is authoritative',
    });
  };

  let entries;
  try {
    entries = fs.readdirSync(nodeModules, { withFileTypes: true });
  } catch {
    return output;
  }
  entries.sort((a, b) => compareFiles(a.name, b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.name.startsWith('@')) {
      const scopeDir = path.join(nodeModules, entry.name);
      if (!isDirectory(scopeDir)) continue;
      let scopeEntries;
      try {
        scopeEntries = fs.readdirSync(scopeDir, { withFileTypes: true });
      } catch {
        continue;
      }
      scopeEntries.sort((a, b) => compareFiles(a.name, b.name));
      for (const child of scopeEntries) {
        if (child.name.startsWith('.')) continue;
        check(
          `node_modules/${entry.name}/${child.name}`,
          path.join(scopeDir, child.name),
        );
      }
    } else {
      check(`node_modules/${entry.name}`, path.join(nodeModules, entry.name));
    }
  }
  return output;
}

function collectNode(ctx, { root, packageLock, nodeOs, nodeCpu }) {
  const entries = Object.entries(packageLock.packages || {});

  for (const [lockPath, rawEntry] of entries) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
      addMissing(
        ctx,
        'node',
        lockPath,
        '',
        'malformed-package-lock-entry',
        `package-lock.json entry "${lockPath}" is not an object.`,
      );
      continue;
    }
    const entry = rawEntry;
    if (lockPath === '') {
      ctx.excluded.workspace.push({
        ecosystem: 'node',
        name:
          typeof entry.name === 'string' && entry.name.trim()
            ? entry.name.trim()
            : 'aevora',
        version:
          typeof entry.version === 'string' && entry.version.trim()
            ? entry.version.trim()
            : '0.0.0',
        reason: 'root workspace package (first-party source)',
      });
      continue;
    }
    if (!lockPath.startsWith('node_modules/')) {
      ctx.excluded.workspace.push({
        ecosystem: 'node',
        name:
          typeof entry.name === 'string' && entry.name.trim()
            ? entry.name.trim()
            : path.posix.basename(lockPath),
        version:
          typeof entry.version === 'string' ? entry.version.trim() : '',
        path: safeRelativePath(lockPath) ?? '',
        reason: 'workspace package (first-party source)',
      });
      continue;
    }
    if (entry.link === true) {
      const record = {
        ecosystem: 'node',
        name: deriveNodeName(lockPath, entry),
        version:
          typeof entry.version === 'string' ? entry.version.trim() : '',
        reason: 'link to a local/workspace package (first-party source)',
      };
      const linkTarget = safeRelativePath(entry.resolved);
      if (linkTarget) record.linkTarget = linkTarget;
      ctx.excluded.workspace.push(record);
      continue;
    }
    if (typeof entry.resolved === 'string' && entry.resolved.trim().startsWith('file:')) {
      const record = {
        ecosystem: 'node',
        name: deriveNodeName(lockPath, entry),
        version:
          typeof entry.version === 'string' ? entry.version.trim() : '',
        reason: 'local file dependency (first-party/local package)',
      };
      const linkTarget = safeRelativePath(entry.resolved);
      if (linkTarget) record.linkTarget = linkTarget;
      ctx.excluded.workspace.push(record);
      continue;
    }

    const name = deriveNodeName(lockPath, entry);
    const version =
      typeof entry.version === 'string' && entry.version.trim()
        ? entry.version.trim()
        : null;
    if (!version) {
      addMissing(
        ctx,
        'node',
        name,
        '',
        'malformed-package-lock-entry',
        `package-lock.json entry "${lockPath}" has no version field.`,
      );
      continue;
    }

    const safeSource = sanitizeNodeSource(entry.resolved);
    const source = safeSource || 'npm-unresolved';
    if (!safeSource) {
      addReview(
        ctx,
        'node',
        name,
        version,
        'missing-source-metadata',
        `package-lock.json entry "${lockPath}" has no usable resolved URL; source recorded as npm-unresolved.`,
      );
    }

    if (!nodePlatformMatches(entry, nodeOs, nodeCpu)) {
      ctx.excluded.nonTargetPlatform.push({
        ecosystem: 'node',
        name,
        version,
        source,
        os: toPlatformArray(entry.os),
        cpu: toPlatformArray(entry.cpu),
        reason: `package-lock.json os/cpu constraints do not match target Node ${nodeOs}/${nodeCpu}; package is not installed for this target`,
      });
      continue;
    }

    const dir = path.join(root, lockPath);
    const installed = isDirectory(dir);
    if (!installed && entry.optional === true) {
      ctx.excluded.optionalNotInstalled.push({
        ecosystem: 'node',
        name,
        version,
        source,
        reason: 'optional dependency is not installed; it is not required for this install',
      });
      continue;
    }

    const group = ensureGroup(ctx, {
      ecosystem: 'node',
      name,
      version,
      source,
    });
    group.locations.add(lockPath);
    if (entry.dev !== true) group.hasNonDevOccurrence = true;
    const lockLicense = cleanLicenseValue(entry.license);
    if (lockLicense) {
      addSpdxCandidate(group, 0, lockLicense, 'package-lock.json');
    }

    if (!installed) {
      continue;
    }
    group.installedCount += 1;
    processNodeInstalledOccurrence(ctx, group, {
      root,
      dir,
      lockPath,
      entry,
      lockLicense,
    });
  }

  for (const unlisted of scanUnlistedInstalled(root, packageLock)) {
    ctx.excluded.unlistedInstalled.push(unlisted);
  }
}

// Supplemental texts are pinned to the VCS commit in the crate or npm gitHead.
// A version or SPDX change must never silently inherit an older notice.
function addSupplementalTexts(ctx, root) {
  const file = path.join(root, 'scripts', 'license-sources.json');
  if (!fs.existsSync(file)) return;
  const packages = new Map();
  for (const entry of JSON.parse(fs.readFileSync(file, 'utf8'))) {
    if (typeof entry.text !== 'string' || entry.text.length < 600 || !entry.source) {
      throw new Error('Invalid supplemental license document');
    }
    for (const key of entry.packages) packages.set(JSON.stringify(key), entry);
  }
  for (const group of ctx.groups.values()) {
    if (!group.sourceOk || group.licenseRefs.length) continue;
    const id = [group.ecosystem, group.name, group.version];
    const entry = packages.get(JSON.stringify([...id, pickSpdxCandidate(group)?.value]));
    if (!entry) continue;
    addPackageDoc(ctx, group, {
      kind: 'license', scope: 'supplement', name: entry.source,
      text: normalizeLicenseText(entry.text),
    });
    if (entry.review) {
      addReview(
        ctx,
        ...id,
        entry.reviewIssue || 'companion-package',
        entry.reviewDetail || 'Verify the platform binary against ' + entry.source,
      );
    }
  }
}

function finalizeGroups(ctx) {
  for (const group of ctx.groups.values()) {
    const best = pickSpdxCandidate(group);
    group.spdx = best ? best.value : null;
    group.spdxSource = best ? best.source : null;

    if (!group.spdx) {
      addMissing(
        ctx,
        group.ecosystem,
        group.name,
        group.version,
        'missing-spdx',
        group.ecosystem === 'rust'
          ? 'No license/SPDX metadata was found in cargo metadata.'
          : 'No license/SPDX metadata was found in package-lock.json or the installed package.json.',
      );
    } else if (!isValidSpdxExpression(group.spdx)) {
      addReview(
        ctx,
        group.ecosystem,
        group.name,
        group.version,
        'non-spdx-expression',
        `Declared license "${group.spdx}" (from ${group.spdxSource}) is not a valid SPDX expression; manual verification is required.`,
      );
    } else if (/(^|[^A-Za-z0-9-])LicenseRef-/.test(group.spdx)) {
      addReview(
        ctx,
        group.ecosystem,
        group.name,
        group.version,
        'custom-license-reference',
        `SPDX expression uses a custom LicenseRef ("${group.spdx}"); confirm the license text and obligations.`,
      );
    }

    if (group.ecosystem === 'rust') {
      if (group.sourceOk && group.licenseRefs.length === 0) {
        addMissing(
          ctx,
          'rust',
          group.name,
          group.version,
          'missing-license-text',
          group.spdx
            ? `SPDX expression "${group.spdx}" is declared, but no license text file was found in the package source.`
            : 'No license text file was found in the package source.',
        );
      }
    } else {
      if (group.installedCount === 0) {
        const locations = [...group.locations].sort(compareFiles);
        addMissing(
          ctx,
          'node',
          group.name,
          group.version,
          'package-not-installed',
          `Listed in package-lock.json at ${locations.join(', ')} but not installed; license text and installed metadata are unavailable.`,
        );
      } else if (group.sourceOk && group.licenseRefs.length === 0) {
        addMissing(
          ctx,
          'node',
          group.name,
          group.version,
          'missing-license-text',
          group.spdx
            ? `Declared license "${group.spdx}" but no license text file was found in the installed package.`
            : 'No license text file was found in the installed package.',
        );
      }
    }
  }
}

function dedupeAndSortRecords(records, keyFn, sortFn = compareRecords) {
  const map = new Map();
  for (const record of records) {
    const key = keyFn(record);
    if (!map.has(key)) map.set(key, record);
  }
  return [...map.values()].sort(sortFn);
}

function finalizeDocuments(ctx) {
  const docs = [...ctx.docs.values()].map((doc) => ({
    ...doc,
    fileNames: [...doc.fileNames].sort(compareFiles),
    usedBy: [...doc.usedBy].sort(compareStrings),
  }));
  docs.sort(
    (a, b) =>
      (DOCUMENT_KIND_RANK[a.kind] ?? 9) - (DOCUMENT_KIND_RANK[b.kind] ?? 9) ||
      compareLower(a.fileNames[0] || '', b.fileNames[0] || '') ||
      compareStrings(a.fileNames[0] || '', b.fileNames[0] || '') ||
      compareStrings(a.sha256, b.sha256),
  );
  let licenseCount = 0;
  let noticeCount = 0;
  const idByKey = new Map();
  const internal = docs.map((doc) => {
    const id =
      doc.kind === 'license'
        ? `L${String(++licenseCount).padStart(4, '0')}`
        : `N${String(++noticeCount).padStart(4, '0')}`;
    idByKey.set(`${doc.kind}:${doc.sha256}`, id);
    return {
      id,
      kind: doc.kind,
      sha256: doc.sha256,
      bytes: doc.bytes,
      fileNames: doc.fileNames,
      usedBy: doc.usedBy,
      text: doc.text,
    };
  });
  const publicDocuments = internal.map((doc) => ({
    id: doc.id,
    kind: doc.kind,
    sha256: doc.sha256,
    bytes: doc.bytes,
    fileNames: doc.fileNames,
  }));
  return { internal, publicDocuments, idByKey };
}

function resolveRefs(refs, idByKey) {
  const sorted = [...refs].sort(
    (a, b) =>
      compareLower(a.name, b.name) ||
      compareStrings(a.name, b.name) ||
      compareStrings(a.scope, b.scope) ||
      compareStrings(a.key, b.key),
  );
  const seen = new Set();
  const out = [];
  for (const ref of sorted) {
    const id = idByKey.get(ref.key);
    if (!id) continue;
    const dedupeKey = `${id}\u0000${ref.name}\u0000${ref.scope}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      id,
      name: ref.name,
      scope: ref.scope,
      sha256: ref.sha256,
    });
  }
  return out;
}

function formatPackageRefs(refs, emptyLabel) {
  if (!refs || refs.length === 0) return emptyLabel;
  return refs.map((ref) => `${ref.name} [${ref.id}]`).join(', ');
}

function wrapItems(items, width = 96) {
  const lines = [];
  let current = '';
  for (const item of items) {
    const piece = current ? `, ${item}` : item;
    if (current && current.length + piece.length > width) {
      lines.push(current);
      current = item;
    } else {
      current += piece;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function renderTextBundle(inventory, internalDocuments) {
  const lines = [];
  const push = (...values) => lines.push(...values);
  const summary = inventory.summary;

  push('THIRD-PARTY LICENSES AND NOTICES');
  push('================================');
  push('');
  push(`Project: ${inventory.project.name} ${inventory.project.version}`);
  push(`Project license: ${inventory.project.license ?? 'MISSING'}`);
  push(`Generated by: ${inventory.generator} (schema ${inventory.schemaVersion})`);
  push(
    `Target platform: Rust ${inventory.target.rust}; Node ${inventory.target.node.os}/${inventory.target.node.cpu}`,
  );
  push(
    `Mode: ${inventory.mode.strict ? 'strict' : 'non-strict (internal/test packaging allowed; not a release gate)'}`,
  );
  push(
    `Status: ${
      inventory.missing.length === 0
        ? 'COMPLETE (no missing items detected)'
        : `INCOMPLETE - ${inventory.missing.length} missing item(s); see section 1`
    }`,
  );
  push(
    `Packages inventoried: ${summary.packageCount} (rust ${summary.rustPackageCount}, node ${summary.nodePackageCount})`,
  );
  push(
    `Distinct license/notice texts: ${summary.documentCount} (licenses ${summary.licenseDocumentCount}, notices ${summary.noticeDocumentCount})`,
  );
  push(
    `Missing items: ${summary.missingCount}; manual review items: ${summary.manualReviewCount}; excluded entries: ${summary.excludedCount}`,
  );
  push('');
  push('Scope and method:');
  push(
    `- Rust crates: cargo metadata --locked --filter-platform ${inventory.target.rust} --format-version 1.`,
  );
  push(
    '  Workspace members and local path packages are excluded as first-party source.',
  );
  push(
    '  Locked packages not selected for the target platform are listed in section 3.',
  );
  push(
    '- Node packages: package-lock.json package entries, read from installed node_modules/.',
  );
  push(
    '  All locked dependency types are covered, including devDependencies that can be bundled into the frontend.',
  );
  push(
    '  Workspace packages/links are excluded; os/cpu-incompatible and optional-uninstalled entries are listed in section 3.',
  );
  push(
    '- License and NOTICE files are copied from installed package sources; line endings are normalized to LF and duplicate text is included once.',
  );
  push(
    '- Packages that ship no license file receive supplemental texts from scripts/license-sources.json (pinned upstream files or official standard license texts). Items that need manual verification are listed in section 2.',
  );
  push(
    '- Texts supplied for packages that omitted a license file are not a substitute for verifying that the notice applies to the distributed version. See the missing and manual review lists before redistribution.',
  );
  push(
    '- This generated bundle is not legal advice and is not a substitute for review by counsel.',
  );
  push('');

  push('1. MISSING ITEMS');
  push('-----------------');
  if (inventory.missing.length === 0) {
    push('None.');
  } else {
    for (const item of inventory.missing) {
      push(
        `- [${item.ecosystem}] ${item.name} ${item.version}: ${item.issue} - ${item.detail}`,
      );
    }
  }
  push('');

  push('2. MANUAL REVIEW ITEMS');
  push('----------------------');
  if (inventory.manualReview.length === 0) {
    push('None.');
  } else {
    for (const item of inventory.manualReview) {
      push(
        `- [${item.ecosystem}] ${item.name} ${item.version}: ${item.issue} - ${item.detail}`,
      );
    }
  }
  push('');

  push('3. EXCLUDED COMPONENTS');
  push('----------------------');
  push(
    `Workspace / first-party (${inventory.excluded.workspace.length}):`,
  );
  if (inventory.excluded.workspace.length === 0) {
    push('- none');
  } else {
    for (const item of inventory.excluded.workspace) {
      const pathInfo = item.path ? ` (${item.path})` : '';
      const linkInfo = item.linkTarget ? ` -> ${item.linkTarget}` : '';
      push(
        `- [${item.ecosystem}] ${item.name} ${item.version}${pathInfo}${linkInfo}: ${item.reason}`,
      );
    }
  }
  push('');
  push(
    `Not for target platform (${inventory.excluded.nonTargetPlatform.length}):`,
  );
  if (inventory.excluded.nonTargetPlatform.length === 0) {
    push('- none');
  } else {
    for (const item of inventory.excluded.nonTargetPlatform) {
      push(
        `- [${item.ecosystem}] ${item.name} ${item.version} (${item.source}): ${item.reason}`,
      );
    }
  }
  push('');
  push(
    `Optional and not installed (${inventory.excluded.optionalNotInstalled.length}):`,
  );
  if (inventory.excluded.optionalNotInstalled.length === 0) {
    push('- none');
  } else {
    for (const item of inventory.excluded.optionalNotInstalled) {
      push(
        `- [${item.ecosystem}] ${item.name} ${item.version} (${item.source}): ${item.reason}`,
      );
    }
  }
  push('');
  push(
    `Installed but not in package-lock.json (${inventory.excluded.unlistedInstalled.length}):`,
  );
  if (inventory.excluded.unlistedInstalled.length === 0) {
    push('- none');
  } else {
    for (const item of inventory.excluded.unlistedInstalled) {
      push(
        `- [${item.ecosystem}] ${item.name} ${item.version} (${item.path}): ${item.reason}`,
      );
    }
  }
  push('');

  push('4. PACKAGE INVENTORY');
  push('---------------------');
  push('Project (first-party, not counted as a third-party package):');
  push(
    `  [project] ${inventory.project.name} ${inventory.project.version} - SPDX: ${inventory.project.license ?? 'MISSING'}`,
  );
  push(
    `  License files: ${formatPackageRefs(inventory.project.licenseFiles, 'MISSING')}`,
  );
  push(
    `  Notice files: ${formatPackageRefs(inventory.project.noticeFiles, 'none')}`,
  );
  push('');
  for (const pkg of inventory.packages) {
    push(`[${pkg.ecosystem}] ${pkg.name} ${pkg.version}`);
    push(`  Source: ${pkg.source ?? 'unknown'}`);
    push(
      `  License (SPDX): ${pkg.spdx ?? 'MISSING'}${pkg.spdxSource ? ` [from ${pkg.spdxSource}]` : ''}`,
    );
    if (pkg.installedVersion) {
      push(
        `  Installed version: ${pkg.installedVersion} (differs from locked version; manual review required)`,
      );
    }
    if (pkg.ecosystem === 'node') {
      push(
        `  Lock locations: ${(pkg.locations || []).join(', ') || 'none'}${pkg.devOnly ? ' (dev-only)' : ''}`,
      );
    }
    push(
      `  License files: ${formatPackageRefs(pkg.licenseFiles, 'MISSING')}`,
    );
    push(
      `  Notice files: ${formatPackageRefs(pkg.noticeFiles, 'none')}`,
    );
    push('');
  }

  push('5. LICENSE AND NOTICE TEXTS');
  push('---------------------------');
  push(
    'Each distinct text is printed once below and referenced by id from section 4.',
  );
  push('');
  for (const doc of internalDocuments) {
    push(
      `[${doc.id}] ${doc.kind.toUpperCase()} - sha256 ${doc.sha256} - ${doc.bytes} bytes`,
    );
    push(`Original file name(s): ${doc.fileNames.join(', ')}`);
    push(`Used by (${doc.usedBy.length}):`);
    for (const line of wrapItems(doc.usedBy, 96)) push(`  ${line}`);
    push('-'.repeat(78));
    push(doc.text.replace(/\n$/, ''));
    push('');
  }

  return `${lines.join('\n').replace(/\n+$/, '')}\n`;
}

/**
 * Builds the deterministic inventory and full-text bundle from an already
 * loaded cargo metadata object. Reads package-lock.json, Cargo.lock, package.json,
 * LICENSE, NOTICE and installed package directories from `root`.
 */
export function buildLicenseBundle({
  root,
  cargoMetadata,
  target = DEFAULT_RUST_TARGET,
  nodeOs = undefined,
  nodeCpu = undefined,
  strict = false,
}) {
  if (typeof root !== 'string' || !root.trim()) {
    throw new Error('root directory is required');
  }
  const resolvedRoot = path.resolve(root);
  const platform =
    nodeOs && nodeCpu
      ? { os: nodeOs, cpu: nodeCpu }
      : nodePlatformFromRustTarget(target);
  const resolvedNodeOs = nodeOs || platform.os;
  const resolvedNodeCpu = nodeCpu || platform.cpu;

  const packageLockPath = path.join(resolvedRoot, 'package-lock.json');
  const cargoLockPath = path.join(resolvedRoot, 'Cargo.lock');
  let packageLockRaw;
  let cargoLockRaw;
  try {
    packageLockRaw = fs.readFileSync(packageLockPath, 'utf8');
  } catch (error) {
    throw new Error(
      `Could not read package-lock.json at the repository root (${error.code || 'read-error'})`,
    );
  }
  try {
    cargoLockRaw = fs.readFileSync(cargoLockPath, 'utf8');
  } catch (error) {
    throw new Error(
      `Could not read Cargo.lock at the repository root (${error.code || 'read-error'})`,
    );
  }
  let packageLock;
  try {
    packageLock = JSON.parse(packageLockRaw);
  } catch (error) {
    throw new Error(`package-lock.json is not valid JSON: ${error.message}`);
  }
  if (
    !packageLock ||
    typeof packageLock !== 'object' ||
    !packageLock.packages ||
    typeof packageLock.packages !== 'object' ||
    Array.isArray(packageLock.packages)
  ) {
    throw new Error(
      'package-lock.json must contain a "packages" object (lockfileVersion 2 or 3)',
    );
  }

  let rootPackageJson = {};
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(resolvedRoot, 'package.json'), 'utf8'),
    );
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      rootPackageJson = parsed;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw new Error(`package.json is not valid JSON: ${error.message}`);
    }
  }
  const rootLockEntry = packageLock.packages[''] || {};
  const project = {
    name:
      cleanLicenseValue(rootPackageJson.name) ||
      cleanLicenseValue(rootLockEntry.name) ||
      'aevora',
    version:
      cleanLicenseValue(rootPackageJson.version) ||
      cleanLicenseValue(rootLockEntry.version) ||
      '0.0.0',
    license:
      cleanLicenseValue(rootPackageJson.license) ||
      cleanLicenseValue(rootLockEntry.license) ||
      null,
  };

  const ctx = createContext();
  const cargoLock = parseCargoLock(cargoLockRaw);
  collectRust(ctx, {
    root: resolvedRoot,
    cargoMetadata,
    target,
    cargoLock,
  });
  collectNode(ctx, {
    root: resolvedRoot,
    packageLock,
    nodeOs: resolvedNodeOs,
    nodeCpu: resolvedNodeCpu,
  });
  const projectRefs = collectProjectDocs(ctx, resolvedRoot, project);
  addSupplementalTexts(ctx, resolvedRoot);
  finalizeGroups(ctx);

  const { internal: internalDocuments, publicDocuments, idByKey } =
    finalizeDocuments(ctx);

  const packages = [...ctx.groups.values()]
    .map((group) => {
      const mismatchVersions = [...group.installedVersions]
        .filter((version) => version !== group.version)
        .sort(compareStrings);
      const out = {
        ecosystem: group.ecosystem,
        name: group.name,
        version: group.version,
        ...(group.ecosystem === 'node' && mismatchVersions.length > 0
          ? { installedVersion: mismatchVersions.join(', ') }
          : {}),
        source: group.source,
        spdx: group.spdx,
        spdxSource: group.spdxSource,
        ...(group.ecosystem === 'node'
          ? {
              devOnly: !group.hasNonDevOccurrence,
              locations: [...group.locations].sort(compareFiles),
            }
          : {}),
        licenseFiles: resolveRefs(group.licenseRefs, idByKey),
        noticeFiles: resolveRefs(group.noticeRefs, idByKey),
      };
      return out;
    })
    .sort(comparePackages);

  const missing = dedupeAndSortRecords(
    ctx.missing,
    (item) =>
      [item.ecosystem, item.name, item.version, item.issue, item.detail].join(
        '\u0000',
      ),
  );
  const manualReview = dedupeAndSortRecords(
    ctx.manualReview,
    (item) =>
      [item.ecosystem, item.name, item.version, item.issue, item.detail].join(
        '\u0000',
      ),
  );
  const excluded = {
    workspace: dedupeAndSortRecords(
      ctx.excluded.workspace,
      (item) => JSON.stringify(item),
    ),
    nonTargetPlatform: dedupeAndSortRecords(
      ctx.excluded.nonTargetPlatform,
      (item) => JSON.stringify(item),
    ),
    optionalNotInstalled: dedupeAndSortRecords(
      ctx.excluded.optionalNotInstalled,
      (item) => JSON.stringify(item),
    ),
    unlistedInstalled: dedupeAndSortRecords(
      ctx.excluded.unlistedInstalled,
      (item) => JSON.stringify(item),
    ),
  };

  const summary = {
    packageCount: packages.length,
    rustPackageCount: packages.filter((pkg) => pkg.ecosystem === 'rust').length,
    nodePackageCount: packages.filter((pkg) => pkg.ecosystem === 'node').length,
    documentCount: publicDocuments.length,
    licenseDocumentCount: publicDocuments.filter((doc) => doc.kind === 'license')
      .length,
    noticeDocumentCount: publicDocuments.filter((doc) => doc.kind === 'notice')
      .length,
    missingCount: missing.length,
    manualReviewCount: manualReview.length,
    excludedCount:
      excluded.workspace.length +
      excluded.nonTargetPlatform.length +
      excluded.optionalNotInstalled.length +
      excluded.unlistedInstalled.length,
  };

  const inventory = {
    schemaVersion: SCHEMA_VERSION,
    generator: SCRIPT_NAME,
    bundle: {
      textFile: TEXT_FILE_NAME,
      inventoryFile: INVENTORY_FILE_NAME,
    },
    target: {
      rust: target,
      node: { os: resolvedNodeOs, cpu: resolvedNodeCpu },
    },
    mode: { strict: Boolean(strict) },
    inputs: {
      cargoLockSha256: sha256Hex(cargoLockRaw),
      packageLockSha256: sha256Hex(packageLockRaw),
    },
    project: {
      name: project.name,
      version: project.version,
      license: project.license,
      licenseFiles: resolveRefs(projectRefs.licenseRefs, idByKey),
      noticeFiles: resolveRefs(projectRefs.noticeRefs, idByKey),
    },
    summary,
    packages,
    missing,
    manualReview,
    excluded,
    documents: publicDocuments,
  };

  const text = renderTextBundle(inventory, internalDocuments);
  const json = `${JSON.stringify(inventory, null, 2)}\n`;
  return { inventory, text, json };
}

export function nodePlatformFromRustTarget(target) {
  const archMap = {
    x86_64: 'x64',
    i686: 'ia32',
    i586: 'ia32',
    aarch64: 'arm64',
    armv7: 'arm',
    armv7a: 'arm',
    arm: 'arm',
    thumbv7neon: 'arm',
    powerpc64: 'ppc64',
    riscv64gc: 'riscv64',
    s390x: 's390x',
    loongarch64: 'loong64',
  };
  const arch = String(target || '').split('-')[0];
  const cpu = archMap[arch];
  let os = null;
  if (/windows/i.test(target)) os = 'win32';
  else if (/darwin|apple/i.test(target)) os = 'darwin';
  else if (/linux/i.test(target)) os = 'linux';
  else if (/freebsd/i.test(target)) os = 'freebsd';
  return {
    os: os || DEFAULT_NODE_OS,
    cpu: cpu || DEFAULT_NODE_CPU,
  };
}

function findCargoExecutable() {
  const cargoHome = process.env.CARGO_HOME;
  if (cargoHome) {
    const names = process.platform === 'win32' ? ['cargo.exe', 'cargo'] : ['cargo'];
    for (const name of names) {
      const candidate = path.join(cargoHome, 'bin', name);
      if (isFile(candidate)) return candidate;
    }
  }
  return process.env.CARGO || 'cargo';
}

export function runCargoMetadata({ root, target = DEFAULT_RUST_TARGET }) {
  const args = [
    'metadata',
    '--locked',
    '--filter-platform',
    target,
    '--format-version',
    '1',
  ];
  const cargo = findCargoExecutable();
  const result = spawnSync(cargo, args, {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    maxBuffer: MAX_TEXT_BUFFER,
    windowsHide: true,
  });
  if (result.error) {
    throw new Error(
      `Could not execute cargo metadata (${result.error.code || result.error.message})`,
    );
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr || '').trim().slice(0, 2000);
    throw new Error(
      `cargo metadata failed with exit code ${result.status}${stderr ? `: ${stderr}` : ''}`,
    );
  }
  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`cargo metadata returned invalid JSON: ${error.message}`);
  }
}

export function parseCliArgs(argv) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const options = {
    strict: false,
    help: false,
    root: path.resolve(scriptDir, '..'),
    outDir: null,
    target: DEFAULT_RUST_TARGET,
    nodeOs: null,
    nodeCpu: null,
    cargoMetadataFile: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--strict') {
      options.strict = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }
    const valueOptions = new Set([
      '--root',
      '--out-dir',
      '--target',
      '--node-os',
      '--node-cpu',
      '--cargo-metadata',
    ]);
    let name = arg;
    let value = null;
    const eqIndex = arg.indexOf('=');
    if (arg.startsWith('--') && eqIndex !== -1) {
      name = arg.slice(0, eqIndex);
      value = arg.slice(eqIndex + 1);
    }
    if (valueOptions.has(name)) {
      if (value == null) {
        i += 1;
        if (i >= argv.length || argv[i].startsWith('--')) {
          throw new Error(`Missing value for ${name}`);
        }
        value = argv[i];
      }
      if (!value) throw new Error(`Missing value for ${name}`);
      if (name === '--root') options.root = value;
      else if (name === '--out-dir') options.outDir = value;
      else if (name === '--target') options.target = value;
      else if (name === '--node-os') options.nodeOs = value;
      else if (name === '--node-cpu') options.nodeCpu = value;
      else if (name === '--cargo-metadata') options.cargoMetadataFile = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  options.root = path.resolve(options.root);
  options.outDir = options.outDir
    ? path.resolve(options.outDir)
    : path.join(options.root, 'target', 'release');
  if (options.cargoMetadataFile) {
    options.cargoMetadataFile = path.resolve(options.cargoMetadataFile);
  }
  if (!options.nodeOs || !options.nodeCpu) {
    const derived = nodePlatformFromRustTarget(options.target);
    options.nodeOs = options.nodeOs || derived.os;
    options.nodeCpu = options.nodeCpu || derived.cpu;
  }
  return options;
}

function relativeDisplayPath(root, targetPath) {
  const relative = path.relative(root, targetPath);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  return path.basename(targetPath);
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    process.stderr.write(`license-bundle: ${error.message}\n`);
    return 2;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return 0;
  }

  try {
    let cargoMetadata;
    if (options.cargoMetadataFile) {
      const raw = fs.readFileSync(options.cargoMetadataFile, 'utf8');
      try {
        cargoMetadata = JSON.parse(raw);
      } catch (error) {
        throw new Error(`cargo metadata file is not valid JSON: ${error.message}`);
      }
    } else {
      cargoMetadata = runCargoMetadata({
        root: options.root,
        target: options.target,
      });
    }

    const bundle = buildLicenseBundle({
      root: options.root,
      cargoMetadata,
      target: options.target,
      nodeOs: options.nodeOs,
      nodeCpu: options.nodeCpu,
      strict: options.strict,
    });

    fs.mkdirSync(options.outDir, { recursive: true });
    const textPath = path.join(options.outDir, TEXT_FILE_NAME);
    const inventoryPath = path.join(options.outDir, INVENTORY_FILE_NAME);
    fs.writeFileSync(textPath, bundle.text, 'utf8');
    fs.writeFileSync(inventoryPath, bundle.json, 'utf8');

    const summary = bundle.inventory.summary;
    process.stdout.write(
      `Generated ${relativeDisplayPath(options.root, textPath)} and ${relativeDisplayPath(options.root, inventoryPath)}\n`,
    );
    process.stdout.write(
      `Packages: ${summary.packageCount} (rust ${summary.rustPackageCount}, node ${summary.nodePackageCount}); texts: ${summary.documentCount}; missing: ${summary.missingCount}; manual review: ${summary.manualReviewCount}; excluded: ${summary.excludedCount}\n`,
    );
    if (summary.missingCount > 0) {
      if (options.strict) {
        process.stderr.write(
          `license-bundle: strict mode failed: ${summary.missingCount} missing item(s). Outputs were written for inspection; see THIRD_PARTY_LICENSES.txt section 1 and license-inventory.json "missing".\n`,
        );
        return 1;
      }
      process.stderr.write(
        `license-bundle: warning: ${summary.missingCount} missing item(s) in non-strict mode (internal/test packaging only). See ${INVENTORY_FILE_NAME} "missing"; use --strict as the release gate.\n`,
      );
    }
    if (summary.manualReviewCount > 0) {
      process.stdout.write(
        `Manual review required for ${summary.manualReviewCount} item(s); see ${INVENTORY_FILE_NAME} "manualReview".\n`,
      );
    }
    return 0;
  } catch (error) {
    process.stderr.write(
      `license-bundle: ${error && error.message ? error.message : String(error)}\n`,
    );
    return 2;
  }
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    fileURLToPath(import.meta.url).toLowerCase();

if (isMain) {
  process.exitCode = main();
}
