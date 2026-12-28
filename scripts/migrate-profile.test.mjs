// Synthetic tests for scripts/migrate-profile.mjs (Aevora Phase 1, ADR 001).
// Run with: node --test scripts/migrate-profile.test.mjs
//
// Every test builds its own throw-away directory under os.tmpdir() and never
// touches real user profiles, the registry, services, scheduled tasks or the
// desktop. No third-party packages are used.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./migrate-profile.mjs', import.meta.url));
const migrator = await import('./migrate-profile.mjs');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function removeSynthetic(target) {
  let st;
  try {
    st = fs.lstatSync(target);
  } catch {
    return;
  }
  if (st.isSymbolicLink()) {
    try {
      fs.unlinkSync(target);
    } catch {
      try {
        fs.rmdirSync(target);
      } catch {
        // best effort for synthetic test leftovers
      }
    }
    return;
  }
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(target)) removeSynthetic(path.join(target, name));
    try {
      fs.rmdirSync(target);
    } catch {
      // best effort
    }
    return;
  }
  try {
    fs.unlinkSync(target);
  } catch {
    // best effort
  }
}

function createWorkspace(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'aevora-migrate-test-'));
  t.after(() => removeSynthetic(root));
  const roaming = path.join(root, 'AppData', 'Roaming');
  const source = path.join(roaming, 'com.seelen.seelen-ui');
  const target = path.join(roaming, 'com.novafliex.aevora');
  const state = path.join(roaming, 'com.novafliex.aevora.migration');
  fs.mkdirSync(source, { recursive: true });
  return { root, roaming, source, target, state };
}

function writeRel(root, rel, content) {
  const abs = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return abs;
}

function readRel(root, rel) {
  return fs.readFileSync(path.join(root, ...rel.split('/')));
}

function readRelText(root, rel) {
  return readRel(root, rel).toString('utf8');
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/** Independent recursive file snapshot: rel path -> { size, sha256 }. */
function snapshotDir(root) {
  const out = {};
  (function walk(dir, rel) {
    for (const name of fs.readdirSync(dir).sort()) {
      const abs = path.join(dir, name);
      const st = fs.lstatSync(abs);
      const relPath = rel === '' ? name : `${rel}/${name}`;
      if (st.isSymbolicLink()) throw new Error(`unexpected symlink/junction in snapshot: ${relPath}`);
      if (st.isDirectory()) walk(abs, relPath);
      else out[relPath] = { size: st.size, sha256: sha256(fs.readFileSync(abs)) };
    }
  })(root, '');
  return out;
}

function existsNoFollow(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return false;
    throw error;
  }
}

function runNode(args) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: 120000,
    windowsHide: true,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error ?? null,
  };
}

function runJson(args) {
  const result = runNode([...args, '--json']);
  let json;
  try {
    json = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(
      `expected JSON on stdout (status=${result.status})\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}\nparse: ${error.message}`,
    );
  }
  return { ...result, json };
}

function expectFailure(result, expectedCode) {
  assert.notEqual(result.status, 0, `expected non-zero exit; stdout=${result.stdout} stderr=${result.stderr}`);
  assert.equal(result.json.ok, false, `expected ok:false; got ${result.stdout}`);
  if (expectedCode !== undefined) {
    if (Array.isArray(expectedCode)) assert.ok(expectedCode.includes(result.json.error.code), `unexpected error code ${result.json.error.code}: ${result.json.error.message}`);
    else assert.equal(result.json.error.code, expectedCode, `unexpected error: ${JSON.stringify(result.json.error)}`);
  }
  assert.equal(typeof result.json.error.message, 'string');
}

function makeSourceOnly(ws) {
  writeRel(ws.source, 'settings.json', '{"language":"en"}\n');
}

const EXCLUDED_FILES = [
  'permissions.json',
  '.backup',
  'cache/cached-icon.bin',
  'logs/Aevora.log',
  'logs/old.log.bak',
  'WebView2/Default/Cookies',
  'session/tokens.json',
  'Local Storage/leveldb/0001.ldb',
  'data/@local/aevora-notes/cache/artifact.bin',
];

/**
 * Build a synthetic legacy profile containing wallpapers, layouts, Dock
 * entries, lyrics, transparency, widget code/data, unknown fields, numbers
 * beyond 2^53 and files that must be excluded from migration.
 */
function buildFixture(ws) {
  const src = ws.source;
  const target = ws.target;
  const srcJson = src.replace(/\\/g, '\\\\');
  const srcFwd = src.replace(/\\/g, '/');
  const targetJson = target.replace(/\\/g, '\\\\');
  const targetFwd = target.replace(/\\/g, '/');

  writeRel(
    src,
    'settings.json',
    `{
  "byApp": {},
  "monitorsV3": {
    "MON-A": {
      "byWidget": {},
      "dock": {
        "position": "Bottom",
        "size": 44,
        "background": "${srcJson}\\\\wallpapers\\\\dock.png"
      }
    }
  },
  "activeThemes": ["@user/Classic"],
  "themeOpacity": 0.85,
  "lyrics": {
    "enabled": true,
    "sourceDir": "${srcFwd}/data/@local/aevora-music/lyrics"
  },
  "layoutBackup": "${srcJson}\\\\aevora-layouts.json",
  "externalWallpaper": "C:\\\\Users\\\\Public\\\\Pictures\\\\keep.png",
  "prefixLookalike": "${srcJson}-backup\\\\keep.json",
  "unknownFutureField": {
    "schema": 99,
    "hugeId": 123456789012345678901234567890,
    "hugeNegative": -987654321098765432109876543210,
    "hugeExponent": 1e400,
    "preciseDecimal": 0.123456789012345678901234567890,
    "nested": { "path": "${srcJson}\\\\data\\\\@local\\\\aevora-notes\\\\notes.json" }
  }
}
`,
  );
  const appearance = '{"version":1,"glassOpacity":65,"unknownAppearanceKey":{"keep":true}}\n';
  writeRel(src, 'aevora-appearance.json', appearance);
  writeRel(
    src,
    'aevora-wallpaper.json',
    `{
  "version": 1,
  "original": "${srcJson}\\\\data\\\\aevora-wallpaper-original.png",
  "restored": "${srcJson}\\\\data\\\\aevora-wallpaper-restored.png",
  "unknownFlag": true
}
`,
  );
  writeRel(
    src,
    'aevora-layouts.json',
    `{
  "revision": 9007199254740993123,
  "layouts": [
    { "id": "desktop-main", "wallpaper": "${srcJson}\\\\wallpapers\\\\dock.png", "futureField": { "huge": 12345678901234567890123 } }
  ]
}
`,
  );
  writeRel(
    src,
    'aevora-desktop-edit.json',
    `{"overrides":{},"defaults":{},"lastLayout":"${srcJson}\\\\aevora-layouts.json"}`,
  );
  writeRel(
    src,
    'data/@local/aevora-notes/notes.json',
    `{"note":"synthetic note","attachment":"${srcJson}\\\\data\\\\@local\\\\aevora-notes\\\\img.png","bigCounter":9007199254740993,"lyricsLine":"hello world"}`,
  );
  writeRel(
    src,
    'plugins/@user/example/plugin.json',
    `{"id":"@user/example","path":"${srcJson}\\\\plugins\\\\example","bigVersion":9007199254740995}`,
  );
  writeRel(
    src,
    'themes/classic/theme.yml',
    `name: Classic\nimages:\n  wallpaper: ${src}\\wallpapers\\dock.png\nopacity: 0.9\nunknown:\n  keep: true\n`,
  );
  writeRel(src, 'data/@local/aevora-music/lyrics.lrc', `[ti:Synthetic]\n[00:01.00]lyrics-cache: ${src}/lyrics/song.lrc\n`);
  writeRel(
    src,
    'widgets/@local/aevora-notes/index.html',
    `<div id="aevora-notes"></div><script>window.__migratedPath = "${srcFwd}/data";</script>\n`,
  );
  const widgetJs = "export const widget = { id: '@local/aevora-notes', version: 3 };\n";
  writeRel(src, 'widgets/@local/aevora-notes/widget.js', widgetJs);
  const dockPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from(srcFwd, 'utf8'),
    Buffer.from([0, 1, 2, 255]),
  ]);
  writeRel(src, 'wallpapers/dock.png', dockPng);
  const notePng = Buffer.from([0, 255, 1, 2, 3, 4]);
  writeRel(src, 'data/@local/aevora-notes/img.png', notePng);
  const iconPack = '{"id":"@user/custom-icons","entries":[]}\n';
  writeRel(src, 'iconpacks/custom/pack.json', iconPack);
  const unknownBin = Buffer.from(`synthetic binary payload ${srcFwd}/keep`, 'utf8');
  writeRel(src, 'unknown-future.bin', unknownBin);
  // Untouched JSON containing only numbers beyond 2^53: copied verbatim.
  const untouchedNumbers = '{"huge": 123456789012345678901234567890, "n": 1.50}\n';
  writeRel(src, 'aevora-untouched-numbers.json', untouchedNumbers);

  writeRel(src, 'permissions.json', '{"@local/aevora-notes":{"run":"Allowed"}}\n');
  writeRel(src, '.backup', '{"pending":true}\n');
  writeRel(src, 'cache/cached-icon.bin', Buffer.from([9, 8, 7]));
  writeRel(src, 'logs/Aevora.log', 'synthetic log line\n');
  writeRel(src, 'logs/old.log.bak', 'old synthetic log\n');
  writeRel(src, 'WebView2/Default/Cookies', Buffer.from('synthetic cookies'));
  writeRel(src, 'session/tokens.json', '{"access":"synthetic-do-not-migrate"}\n');
  writeRel(src, 'Local Storage/leveldb/0001.ldb', Buffer.from('synthetic storage'));
  writeRel(src, 'data/@local/aevora-notes/cache/artifact.bin', Buffer.from([4, 5, 6]));

  return {
    src,
    target,
    srcJson,
    targetJson,
    srcFwd,
    targetFwd,
    appearance,
    widgetJs,
    dockPng,
    notePng,
    iconPack,
    unknownBin,
    untouchedNumbers,
  };
}

// ---------------------------------------------------------------------------
// Pure-unit tests
// ---------------------------------------------------------------------------

describe('pure helpers', () => {
  test('relocator rewrites only paths inside the old profile root', () => {
    const src = 'C:\\Users\\Example\\AppData\\Roaming\\com.seelen.seelen-ui';
    const dst = 'C:\\Users\\Example\\AppData\\Roaming\\com.novafliex.aevora';
    const srcFwd = src.replace(/\\/g, '/');
    const dstFwd = dst.replace(/\\/g, '/');
    const { relocateString } = migrator.makeRelocator(src, dst);

    assert.deepEqual(relocateString(`${src}\\wallpapers\\a.png`), { value: `${dst}\\wallpapers\\a.png`, count: 1 });
    assert.deepEqual(relocateString(src), { value: dst, count: 1 });
    assert.deepEqual(relocateString(`${srcFwd}/data/@local/x/notes.json`), {
      value: `${dstFwd}/data/@local/x/notes.json`,
      count: 1,
    });
    assert.deepEqual(relocateString(`file:///${srcFwd}/a.png`), { value: `file:///${dstFwd}/a.png`, count: 1 });
    assert.deepEqual(relocateString(`open=${src}\\a`), { value: `open=${dst}\\a`, count: 1 });
    assert.deepEqual(relocateString(`${src}\\a|${srcFwd}/b`), { value: `${dst}\\a|${dstFwd}/b`, count: 2 });
    // Case-insensitive Windows matching.
    assert.deepEqual(relocateString(`${src.toLowerCase()}\\a`), { value: `${dst}\\a`, count: 1 });
    // Lookalikes / different roots must not be rewritten.
    assert.equal(relocateString(`${src}-backup\\keep.json`).count, 0);
    assert.equal(relocateString(`${src}x\\keep.json`).count, 0);
    assert.equal(relocateString(`D:\\Other\\com.seelen.seelen-ui\\keep.json`).count, 0);
    assert.equal(relocateString(`C:\\Users\\Public\\Pictures\\keep.png`).count, 0);
    assert.equal(relocateString('plain text').count, 0);
  });

  test('exclusion classification covers permissions, caches, logs, sessions and webview data', () => {
    assert.equal(migrator.classifyExclusion('permissions.json')?.rule, 'permission-grant');
    assert.equal(migrator.classifyExclusion('cache/x.bin')?.rule, 'cache');
    assert.equal(migrator.classifyExclusion('data/a/Cache/x.bin')?.rule, 'cache');
    assert.equal(migrator.classifyExclusion('logs/Aevora.log')?.rule, 'logs');
    assert.equal(migrator.classifyExclusion('data/a/session/token.json')?.rule, 'session');
    assert.equal(migrator.classifyExclusion('WebView2/Default/Cookies')?.rule, 'webview-data');
    assert.equal(migrator.classifyExclusion('Local Storage/leveldb/0001.ldb')?.rule, 'webview-data');
    assert.equal(migrator.classifyExclusion('.backup')?.rule, 'cloud-sync-state');
    assert.equal(migrator.classifyExclusion('other.log')?.rule, 'logs');
    assert.equal(migrator.classifyExclusion('data/@local/widget/permissions.json')?.rule, 'permission-grant');
    assert.equal(migrator.classifyExclusion('settings.json'), null);
    assert.equal(migrator.classifyExclusion('aevora-appearance.json'), null);
    assert.equal(migrator.classifyExclusion('wallpapers/dock.png'), null);
    assert.equal(migrator.classifyExclusion('data/@local/aevora-notes/cache-notes/notes.json'), null);
  });

  test('isSameOrNested detects overlap case-insensitively on Windows', () => {
    assert.equal(migrator.isSameOrNested('C:\\Data\\com.novafliex.aevora', 'C:\\data\\com.novafliex.aevora'), true);
    assert.equal(migrator.isSameOrNested('C:\\Data\\com.seelen.seelen-ui\\sub', 'C:\\Data\\com.seelen.seelen-ui'), true);
    assert.equal(migrator.isSameOrNested('C:\\Data\\com.seelen.seelen-ui', 'C:\\Data\\com.novafliex.aevora'), false);
    assert.equal(migrator.isSameOrNested('C:\\Data\\com.novafliex.aevora.migration', 'C:\\Data\\com.novafliex.aevora'), false);
  });

  test('isSameOrNested distinguishes parent traversal from a child beginning with two dots', () => {
    const root = path.resolve('profile-root');
    assert.equal(migrator.isSameOrNested(root, root), true);
    assert.equal(migrator.isSameOrNested(path.join(root, '..backup'), root), true);
    assert.equal(migrator.isSameOrNested(path.join(root, '..backup', 'nested'), root), true);
    assert.equal(migrator.isSameOrNested(path.dirname(root), root), false);
    assert.equal(migrator.isSameOrNested(path.join(path.dirname(root), '..backup'), root), false);
  });

  test('lossless JSON parsing preserves big integers and raw numeric literals', () => {
    const text = '{"big":123456789012345678901234567890,"neg":-9007199254740993,"exp":1e400,"f":1.50}';
    const { value, hasBom } = migrator.parseJsonLossless(text);
    assert.equal(hasBom, false);
    assert.equal(
      JSON.stringify(value),
      '{"big":123456789012345678901234567890,"neg":-9007199254740993,"exp":1e400,"f":1.50}',
    );
  });
});

// ---------------------------------------------------------------------------
// Dry-run and successful apply
// ---------------------------------------------------------------------------

describe('dry-run and apply', () => {
  test('dry-run is the default, writes nothing, and reports the plan', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const before = snapshotDir(ws.source);

    const result = runJson(['--source', ws.source, '--target', ws.target]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.json.ok, true);
    assert.equal(result.json.mode, 'dry-run');
    assert.equal(result.json.applied, false);
    assert.equal(result.json.target, ws.target);
    assert.equal(result.json.stateDir, ws.state);
    assert.equal(result.json.plan.losslessNumbers, true);
    assert.ok(result.json.plan.relocationCount >= 10);
    assert.ok(result.json.plan.relocationCount > 0);
    const relocatedPaths = result.json.plan.relocatedFiles.map((entry) => entry.path);
    for (const expected of [
      'settings.json',
      'aevora-wallpaper.json',
      'aevora-layouts.json',
      'aevora-desktop-edit.json',
      'data/@local/aevora-notes/notes.json',
      'plugins/@user/example/plugin.json',
      'themes/classic/theme.yml',
      'data/@local/aevora-music/lyrics.lrc',
      'widgets/@local/aevora-notes/index.html',
    ]) {
      assert.ok(relocatedPaths.includes(expected), `expected relocation preview for ${expected}`);
    }
    const excludedPaths = result.json.excluded.map((entry) => entry.path);
    for (const excluded of EXCLUDED_FILES) assert.ok(excludedPaths.includes(excluded), `expected exclusion of ${excluded}`);

    // Nothing was written anywhere.
    assert.equal(existsNoFollow(ws.state), false, 'dry-run must not create the state directory');
    assert.equal(existsNoFollow(ws.target), false, 'dry-run must not create the target');
    assert.deepEqual(snapshotDir(ws.source), before, 'dry-run must not change the source');

    // Explicit --dry-run behaves the same and cannot be combined with --apply.
    const explicit = runNode(['--source', ws.source, '--target', ws.target, '--dry-run']);
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.equal(existsNoFollow(ws.state), false);
    const conflict = runJson(['--source', ws.source, '--target', ws.target, '--dry-run', '--apply']);
    assert.notEqual(conflict.status, 0);
    assert.equal(conflict.json.error.code, 'USAGE');
    assert.equal(existsNoFollow(ws.state), false);
  });

  test('apply migrates preserved data, relocates paths, excludes private state and records a manifest', (t) => {
    const ws = createWorkspace(t);
    const fx = buildFixture(ws);
    const beforeSource = snapshotDir(ws.source);

    const result = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    assert.equal(result.status, 0, `stderr=${result.stderr} stdout=${result.stdout}`);
    assert.equal(result.json.ok, true);
    assert.equal(result.json.mode, 'apply');
    assert.equal(result.json.applied, true);
    assert.equal(result.json.status, 'pending-startup-verification');
    assert.match(result.json.migrationId, /^[0-9TZ]+-[0-9a-f]{8}$/);
    assert.equal(result.json.source, ws.source);
    assert.equal(result.json.target, ws.target);
    assert.equal(result.json.stateDir, ws.state);

    // Source is byte-for-byte untouched.
    assert.deepEqual(snapshotDir(ws.source), beforeSource, 'source profile must never change');

    const manifestPath = result.json.manifestPath;
    assert.equal(path.dirname(manifestPath), path.join(ws.state, 'manifests'));
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.schemaVersion, 1);
    assert.equal(manifest.tool, 'aevora-profile-migration');
    assert.equal(manifest.migrationId, result.json.migrationId);
    assert.equal(manifest.status, 'pending-startup-verification');
    assert.equal(manifest.sourceUnchanged, true);
    assert.equal(manifest.startupVerification.status, 'pending');
    assert.equal(manifest.startupVerification.required, true);
    assert.equal(manifest.acceptance.status, 'pending');
    assert.equal(manifest.rollback.status, 'none');
    assert.equal(manifest.publication.sameVolumeAtomicRename, true);
    assert.equal(typeof manifest.publication.targetDev, 'string');
    assert.equal(typeof manifest.publication.targetIno, 'string');
    assert.equal(path.parse(manifest.stagingDir).root.toLowerCase(), path.parse(ws.target).root.toLowerCase());
    assert.equal(existsNoFollow(manifest.stagingDir), false, 'staging directory should be consumed by the publish');
    assert.ok(manifest.history.some((entry) => entry.action === 'apply-published'));
    assert.ok(manifest.history.some((entry) => entry.action === 'backup-verified'));

    // Complete backup of every source file (including excluded ones), per-file hashes.
    const backupDir = path.join(ws.state, 'backups', manifest.migrationId);
    assert.equal(manifest.backup.dir, backupDir);
    assert.equal(manifest.backup.verified, true);
    assert.equal(manifest.backup.fileCount, Object.keys(beforeSource).length);
    assert.equal(manifest.backup.files.length, Object.keys(beforeSource).length);
    assert.deepEqual(snapshotDir(backupDir), beforeSource, 'backup must equal the original source tree');
    for (const entry of manifest.backup.files) {
      assert.equal(entry.sha256, beforeSource[entry.path].sha256, `backup hash for ${entry.path}`);
      assert.equal(entry.size, beforeSource[entry.path].size);
    }

    // Every migrated file record matches source and target hashes.
    const targetSnapshot = snapshotDir(ws.target);
    const sourceAfter = snapshotDir(ws.source);
    assert.equal(manifest.files.length, Object.keys(targetSnapshot).length);
    for (const entry of manifest.files) {
      assert.equal(entry.sourceSha256, sourceAfter[entry.path].sha256, `source hash recorded for ${entry.path}`);
      assert.equal(entry.outputSha256, targetSnapshot[entry.path].sha256, `target hash recorded for ${entry.path}`);
      assert.equal(entry.outputSize, targetSnapshot[entry.path].size);
    }
    assert.equal(manifest.summary?.includedFiles ?? manifest.plan.includedFiles, manifest.files.length);
    assert.equal(result.json.summary.targetFiles, manifest.files.length);
    assert.equal(result.json.summary.targetTreeSha256, manifest.publication.treeSha256);

    // Excluded data is absent from the new profile but retained in source and backup.
    for (const excluded of EXCLUDED_FILES) {
      assert.equal(existsNoFollow(path.join(ws.target, ...excluded.split('/'))), false, `${excluded} must be excluded`);
      assert.ok(beforeSource[excluded], `${excluded} must exist in source fixture`);
      assert.ok(sourceAfter[excluded], `${excluded} must remain in source`);
      assert.ok(snapshotDir(backupDir)[excluded], `${excluded} must remain in backup`);
    }
    assert.ok(manifest.excluded.some((entry) => entry.path === 'permissions.json' && entry.rule === 'permission-grant'));
    assert.ok(manifest.excluded.some((entry) => entry.path === 'session/tokens.json' && entry.rule === 'session'));
    assert.ok(manifest.excluded.some((entry) => entry.path === 'WebView2/Default/Cookies' && entry.rule === 'webview-data'));
    assert.equal(existsNoFollow(path.join(ws.target, 'permissions.json')), false);

    // Byte-identical files.
    assert.equal(readRelText(ws.target, 'aevora-appearance.json'), fx.appearance);
    assert.deepEqual(readRel(ws.target, 'aevora-appearance.json'), Buffer.from(fx.appearance, 'utf8'));
    assert.equal(readRelText(ws.target, 'widgets/@local/aevora-notes/widget.js'), fx.widgetJs);
    assert.deepEqual(readRel(ws.target, 'wallpapers/dock.png'), fx.dockPng, 'binary wallpaper untouched');
    assert.deepEqual(readRel(ws.target, 'data/@local/aevora-notes/img.png'), fx.notePng);
    assert.equal(readRelText(ws.target, 'iconpacks/custom/pack.json'), fx.iconPack);
    assert.deepEqual(readRel(ws.target, 'unknown-future.bin'), fx.unknownBin);
    assert.equal(readRelText(ws.target, 'aevora-untouched-numbers.json'), fx.untouchedNumbers);
    // Transparency preserved.
    assert.deepEqual(JSON.parse(readRelText(ws.target, 'aevora-appearance.json')), {
      version: 1,
      glassOpacity: 65,
      unknownAppearanceKey: { keep: true },
    });

    // settings.json: paths relocated, big numbers and unknown fields preserved.
    const settingsRaw = readRelText(ws.target, 'settings.json');
    assert.ok(settingsRaw.includes('"hugeId": 123456789012345678901234567890'), settingsRaw);
    assert.ok(settingsRaw.includes('"hugeNegative": -987654321098765432109876543210'));
    assert.ok(settingsRaw.includes('"hugeExponent": 1e400'));
    assert.ok(settingsRaw.includes('"preciseDecimal": 0.123456789012345678901234567890'));
    const settings = JSON.parse(settingsRaw);
    assert.equal(settings.monitorsV3['MON-A'].dock.background, `${fx.target}\\wallpapers\\dock.png`);
    assert.equal(settings.monitorsV3['MON-A'].dock.position, 'Bottom');
    assert.equal(settings.monitorsV3['MON-A'].dock.size, 44);
    assert.equal(settings.lyrics.sourceDir, `${fx.targetFwd}/data/@local/aevora-music/lyrics`);
    assert.equal(settings.lyrics.enabled, true);
    assert.equal(settings.layoutBackup, `${fx.target}\\aevora-layouts.json`);
    assert.equal(settings.themeOpacity, 0.85);
    assert.equal(settings.externalWallpaper, 'C:\\Users\\Public\\Pictures\\keep.png');
    assert.equal(settings.prefixLookalike, `${fx.src}-backup\\keep.json`);
    assert.equal(settings.unknownFutureField.schema, 99);
    assert.equal(settings.unknownFutureField.nested.path, `${fx.target}\\data\\@local\\aevora-notes\\notes.json`);
    assert.equal(settingsRaw.split(fx.srcJson).length - 1, 1, 'only the intentionally kept prefix lookalike may contain the old root');
    assert.ok(settingsRaw.includes(`${fx.srcJson}-backup`));

    // Other JSON configs and widget data.
    const layoutsRaw = readRelText(ws.target, 'aevora-layouts.json');
    assert.ok(layoutsRaw.includes('"revision": 9007199254740993123'), layoutsRaw);
    assert.ok(layoutsRaw.includes('"huge": 12345678901234567890123'));
    const layouts = JSON.parse(layoutsRaw);
    assert.equal(layouts.layouts[0].id, 'desktop-main');
    assert.equal(layouts.layouts[0].wallpaper, `${fx.target}\\wallpapers\\dock.png`);
    const wallpaper = JSON.parse(readRelText(ws.target, 'aevora-wallpaper.json'));
    assert.equal(wallpaper.original, `${fx.target}\\data\\aevora-wallpaper-original.png`);
    assert.equal(wallpaper.restored, `${fx.target}\\data\\aevora-wallpaper-restored.png`);
    assert.equal(wallpaper.unknownFlag, true);
    const desktopEdit = JSON.parse(readRelText(ws.target, 'aevora-desktop-edit.json'));
    assert.equal(desktopEdit.lastLayout, `${fx.target}\\aevora-layouts.json`);
    const notesRaw = readRelText(ws.target, 'data/@local/aevora-notes/notes.json');
    assert.ok(notesRaw.includes('"bigCounter": 9007199254740993'), notesRaw);
    const notes = JSON.parse(notesRaw);
    assert.equal(notes.note, 'synthetic note');
    assert.equal(notes.lyricsLine, 'hello world');
    assert.equal(notes.attachment, `${fx.target}\\data\\@local\\aevora-notes\\img.png`);
    const pluginRaw = readRelText(ws.target, 'plugins/@user/example/plugin.json');
    assert.ok(pluginRaw.includes('"bigVersion": 9007199254740995'));
    assert.equal(JSON.parse(pluginRaw).path, `${fx.target}\\plugins\\example`);

    // Text configs and widget code with absolute paths.
    const theme = readRelText(ws.target, 'themes/classic/theme.yml');
    assert.ok(theme.includes(`${fx.target}\\wallpapers\\dock.png`));
    assert.ok(theme.includes('unknown:\n  keep: true'));
    assert.equal(theme.includes(fx.src), false);
    const lrc = readRelText(ws.target, 'data/@local/aevora-music/lyrics.lrc');
    assert.ok(lrc.includes(`${fx.target}/lyrics/song.lrc`));
    assert.ok(lrc.includes('[ti:Synthetic]'));
    const html = readRelText(ws.target, 'widgets/@local/aevora-notes/index.html');
    assert.ok(html.includes(`${fx.targetFwd}/data`));

    // Recorded file actions.
    const actionByPath = Object.fromEntries(manifest.files.map((entry) => [entry.path, entry]));
    assert.equal(actionByPath['aevora-appearance.json'].action, 'copied');
    assert.equal(actionByPath['settings.json'].action, 'relocated-json');
    assert.ok(actionByPath['settings.json'].relocations > 0);
    assert.equal(actionByPath['themes/classic/theme.yml'].action, 'relocated-text');
    assert.equal(actionByPath['wallpapers/dock.png'].action, 'copied');
    assert.equal(actionByPath['widgets/@local/aevora-notes/widget.js'].action, 'copied');
    assert.equal(actionByPath['permissions.json'], undefined);
  });

  test('staging is isolated on the same volume before the atomic publish', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    let seen = null;
    const report = migrator.applyMigration({
      source: ws.source,
      target: ws.target,
      state: ws.state,
      hooks: {
        beforePublish: ({ stagingProfileDir, target, backupDir }) => {
          const inProgressManifest = JSON.parse(
            fs.readFileSync(path.join(ws.state, 'manifests', `${reportMigrationId(ws)}.json`), 'utf8'),
          );
          seen = {
            sameVolume:
              path.parse(stagingProfileDir).root.toLowerCase() === path.parse(target).root.toLowerCase(),
            stagingInsideTarget: migrator.isSameOrNested(stagingProfileDir, target),
            stagingInsideSource: migrator.isSameOrNested(stagingProfileDir, ws.source),
            stagingExists: fs.existsSync(stagingProfileDir),
            targetExists: existsNoFollow(target),
            backupExists: fs.existsSync(backupDir),
            manifestStatus: inProgressManifest.status,
          };
        },
      },
    });
    assert.equal(report.ok, true);
    assert.ok(seen, 'beforePublish hook must run');
    assert.equal(seen.sameVolume, true);
    assert.equal(seen.stagingInsideTarget, false);
    assert.equal(seen.stagingInsideSource, false);
    assert.equal(seen.stagingExists, true);
    assert.equal(seen.targetExists, false, 'target must not exist before the atomic publish');
    assert.equal(seen.backupExists, true);
    assert.equal(seen.manifestStatus, 'in-progress');
    assert.equal(fs.existsSync(ws.target), true);
  });

  test('repeating apply refuses to overwrite target, manifest, backup or source', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const first = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    assert.equal(first.status, 0, first.stderr);

    const sourceBefore = snapshotDir(ws.source);
    const targetBefore = snapshotDir(ws.target);
    const manifestBefore = fs.readFileSync(first.json.manifestPath, 'utf8');
    const stateBefore = snapshotDir(ws.state);
    const stateEntriesBefore = listTopDirs(ws.state);

    const second = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(second, 'TARGET_EXISTS');
    assert.deepEqual(snapshotDir(ws.source), sourceBefore);
    assert.deepEqual(snapshotDir(ws.target), targetBefore);
    assert.equal(fs.readFileSync(first.json.manifestPath, 'utf8'), manifestBefore, 'manifest must not be overwritten');
    assert.deepEqual(snapshotDir(ws.state), stateBefore, 'no extra backup/staging/manifest may be written');
    assert.deepEqual(listTopDirs(ws.state), stateEntriesBefore);

    // Even with an explicit fresh state directory, an existing target is refused before writes.
    const otherState = path.join(ws.root, 'other-state');
    const third = runJson(['--source', ws.source, '--target', ws.target, '--state', otherState, '--apply']);
    expectFailure(third, 'TARGET_EXISTS');
    assert.equal(existsNoFollow(otherState), false);
    assert.deepEqual(snapshotDir(ws.target), targetBefore);
  });
});

function reportMigrationId(ws) {
  const manifestsDir = path.join(ws.state, 'manifests');
  const files = fs.readdirSync(manifestsDir).filter((name) => name.endsWith('.json'));
  assert.equal(files.length, 1);
  return path.basename(files[0], '.json');
}

function listTopDirs(stateDir) {
  return fs
    .readdirSync(stateDir, { withFileTypes: true })
    .map((entry) => `${entry.isDirectory() ? 'd' : 'f'}:${entry.name}`)
    .sort();
}

// ---------------------------------------------------------------------------
// Explicit acceptance lifecycle
// ---------------------------------------------------------------------------

describe('startup verification and explicit acceptance', () => {
  test('requires startup verification, explicit confirmation, and rejects repeats and post-accept rollback', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const applied = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    assert.equal(applied.status, 0, applied.stderr);
    const manifestPath = applied.json.manifestPath;

    const status = runJson(['--manifest', manifestPath, '--status']);
    assert.equal(status.status, 0, status.stderr);
    assert.equal(status.json.status, 'pending-startup-verification');
    assert.equal(status.json.targetMatchesManifest, true);
    assert.equal(status.json.backupIntact, true);
    assert.equal(status.json.sourceUnchanged, true);

    // Acceptance before startup verification is refused.
    const tooEarly = runJson(['--manifest', manifestPath, '--accept', '--confirm-accept']);
    expectFailure(tooEarly, 'INVALID_STATE');
    assert.equal(readManifest(manifestPath).status, 'pending-startup-verification');

    // Confirmation without --accept is a usage error.
    const confirmAlone = runJson(['--manifest', manifestPath, '--confirm-accept']);
    assert.equal(confirmAlone.status, 2);
    assert.equal(confirmAlone.json.error.code, 'USAGE');

    // Record startup verification.
    const verified = runJson(['--manifest', manifestPath, '--verify-startup', '--note', 'synthetic launch check passed']);
    assert.equal(verified.status, 0, verified.stderr);
    assert.equal(verified.json.status, 'startup-verified');
    assert.equal(verified.json.startupVerification.status, 'passed');
    assert.equal(verified.json.startupVerification.note, 'synthetic launch check passed');
    assert.equal(typeof verified.json.startupVerification.verifiedAt, 'string');
    let manifest = readManifest(manifestPath);
    assert.equal(manifest.status, 'startup-verified');
    assert.equal(manifest.acceptance.status, 'pending');

    // Repeating verification is refused and does not overwrite the record.
    const verifiedAgain = runJson(['--manifest', manifestPath, '--verify-startup']);
    expectFailure(verifiedAgain, 'INVALID_STATE');
    assert.deepEqual(readManifest(manifestPath), manifest);

    // Acceptance without explicit confirmation is refused.
    const noConfirm = runJson(['--manifest', manifestPath, '--accept']);
    expectFailure(noConfirm, 'CONFIRMATION_REQUIRED');
    assert.equal(readManifest(manifestPath).status, 'startup-verified');

    // Explicit acceptance succeeds and is recorded.
    const accepted = runJson(['--manifest', manifestPath, '--accept', '--confirm-accept']);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.equal(accepted.json.status, 'accepted');
    manifest = readManifest(manifestPath);
    assert.equal(manifest.status, 'accepted');
    assert.equal(manifest.acceptance.status, 'accepted');
    assert.equal(manifest.acceptance.confirmation, '--accept --confirm-accept');
    assert.equal(manifest.acceptance.explicit, true);
    assert.equal(manifest.acceptance.backupVerifiedAtAcceptance, true);
    assert.equal(typeof manifest.acceptance.acceptedAt, 'string');

    // Repeated acceptance refuses and preserves the original record.
    const acceptedBytes = fs.readFileSync(manifestPath, 'utf8');
    const acceptedAgain = runJson(['--manifest', manifestPath, '--accept', '--confirm-accept']);
    expectFailure(acceptedAgain, 'ALREADY_ACCEPTED');
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), acceptedBytes);

    // Accepted migrations are protected from automatic rollback.
    const targetBefore = snapshotDir(ws.target);
    const rollback = runJson(['--manifest', manifestPath, '--rollback']);
    expectFailure(rollback, 'ALREADY_ACCEPTED');
    assert.deepEqual(snapshotDir(ws.target), targetBefore);
    assert.equal(readManifest(manifestPath).status, 'accepted');
    assert.equal(fs.existsSync(path.join(ws.state, 'quarantine')), true);
    assert.deepEqual(fs.readdirSync(path.join(ws.state, 'quarantine')), []);
  });

  test('acceptance refuses when the backup has been damaged', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const applied = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    assert.equal(applied.status, 0, applied.stderr);
    const manifestPath = applied.json.manifestPath;
    const manifest = readManifest(manifestPath);
    // Synthetic test damages one backup file to prove acceptance verifies the backup hashes.
    fs.appendFileSync(path.join(manifest.backup.dir, 'aevora-appearance.json'), '\n');
    const verified = runJson(['--manifest', manifestPath, '--verify-startup']);
    assert.equal(verified.status, 0, verified.stderr);
    const accepted = runJson(['--manifest', manifestPath, '--accept', '--confirm-accept']);
    expectFailure(accepted, 'VERIFICATION_FAILED');
    assert.equal(readManifest(manifestPath).status, 'startup-verified');
  });
});

function readManifest(manifestPath) {
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

// ---------------------------------------------------------------------------
// Rollback
// ---------------------------------------------------------------------------

describe('rollback', () => {
  test('quarantines only the new target, deletes nothing, keeps source/backup, and refuses repeats', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const beforeSource = snapshotDir(ws.source);
    const applied = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    assert.equal(applied.status, 0, applied.stderr);
    const manifestPath = applied.json.manifestPath;
    const manifest = readManifest(manifestPath);
    const publishedSnapshot = snapshotDir(ws.target);
    const backupDir = manifest.backup.dir;
    const backupSnapshot = snapshotDir(backupDir);

    const rolled = runJson(['--manifest', manifestPath, '--rollback']);
    assert.equal(rolled.status, 0, `stderr=${rolled.stderr} stdout=${rolled.stdout}`);
    assert.equal(rolled.json.ok, true);
    assert.equal(rolled.json.status, 'rolled-back');
    assert.equal(rolled.json.targetAbsent, true);
    assert.equal(rolled.json.sourceIntact, true);
    assert.equal(rolled.json.backupIntact, true);
    assert.equal(rolled.json.backupDir, backupDir);
    assert.equal(existsNoFollow(ws.target), false, 'new target must be isolated out of the original path');
    assert.equal(existsNoFollow(rolled.json.quarantinedTarget), true);
    assert.deepEqual(
      snapshotDir(rolled.json.quarantinedTarget),
      publishedSnapshot,
      'all migrated files must be preserved byte-for-byte in quarantine',
    );
    assert.equal(migrator.isSameOrNested(rolled.json.quarantinedTarget, path.join(ws.state, 'quarantine')), true);
    assert.equal(rolled.json.manifestPath, manifestPath);

    const afterManifest = readManifest(manifestPath);
    assert.equal(afterManifest.status, 'rolled-back');
    assert.equal(afterManifest.rollback.status, 'completed');
    assert.equal(afterManifest.rollback.reason, 'user-requested');
    assert.equal(afterManifest.rollback.targetAbsent, true);
    assert.equal(afterManifest.rollback.sourceIntact, true);
    assert.equal(afterManifest.rollback.quarantinedTarget, rolled.json.quarantinedTarget);
    assert.equal(afterManifest.rollback.error, null);
    assert.equal(afterManifest.history.at(-1).action, 'rolled-back');

    // Source and backup are untouched; nothing was deleted.
    assert.deepEqual(snapshotDir(ws.source), beforeSource);
    assert.deepEqual(snapshotDir(backupDir), backupSnapshot);

    // Repeat rollback is refused without changing the manifest or quarantine.
    const manifestBytes = fs.readFileSync(manifestPath, 'utf8');
    const repeat = runJson(['--manifest', manifestPath, '--rollback']);
    expectFailure(repeat, 'ALREADY_ROLLED_BACK');
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), manifestBytes);
    assert.deepEqual(snapshotDir(rolled.json.quarantinedTarget), publishedSnapshot);

    const status = runJson(['--manifest', manifestPath, '--status']);
    assert.equal(status.status, 0, status.stderr);
    assert.equal(status.json.status, 'rolled-back');
    assert.equal(status.json.targetMatchesManifest, false);
    assert.equal(status.json.backupIntact, true);
  });

  test('rollback refuses a target directory that is not the one created by this migration', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const applied = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    assert.equal(applied.status, 0, applied.stderr);
    const manifestPath = applied.json.manifestPath;
    const manifest = readManifest(manifestPath);

    // Simulate a different directory appearing at the target path.
    const movedAside = path.join(ws.root, 'moved-migrated-profile');
    fs.renameSync(ws.target, movedAside);
    writeRel(ws.target, 'stranger.txt', 'not created by the migration');
    const manifestBytes = fs.readFileSync(manifestPath, 'utf8');

    const refused = runJson(['--manifest', manifestPath, '--rollback']);
    expectFailure(refused, 'TARGET_MISMATCH');
    assert.equal(existsNoFollow(ws.target), true);
    assert.equal(readRelText(ws.target, 'stranger.txt'), 'not created by the migration');
    assert.equal(fs.existsSync(path.join(ws.state, 'quarantine', `${manifest.migrationId}-rollback`)), false);
    assert.equal(fs.readFileSync(manifestPath, 'utf8'), manifestBytes, 'refused rollback must not rewrite the manifest');
    assert.ok(fs.existsSync(movedAside));
  });

  test('a failure after publish automatically quarantines the new target and records the failure rollback', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const beforeSource = snapshotDir(ws.source);
    let hookSawTarget = false;

    let caught = null;
    try {
      migrator.applyMigration({
        source: ws.source,
        target: ws.target,
        state: ws.state,
        hooks: {
          afterPublish: ({ target }) => {
            hookSawTarget = existsNoFollow(target);
            const manifestFile = fs.readdirSync(path.join(ws.state, 'manifests'))[0];
            const manifestAtHook = JSON.parse(fs.readFileSync(path.join(ws.state, 'manifests', manifestFile), 'utf8'));
            assert.equal(manifestAtHook.status, 'in-progress');
            throw new Error('synthetic post-publish failure');
          },
        },
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof migrator.MigrationError, `expected MigrationError, got ${caught}`);
    assert.equal(hookSawTarget, true);
    const details = caught.details;
    assert.ok(details && details.manifestPath, 'error must carry manifest details');
    assert.equal(details.rollback.status, 'completed');
    assert.equal(details.rollback.reason, 'apply-failed');
    assert.equal(details.rollback.error, 'synthetic post-publish failure');
    assert.equal(details.rollback.targetAbsent, true);
    assert.equal(existsNoFollow(ws.target), false, 'failed publish must not remain at the target path');
    assert.equal(existsNoFollow(details.rollback.quarantinedTarget), true);
    assert.equal(details.rollback.sourceIntact, true);
    assert.deepEqual(snapshotDir(ws.source), beforeSource);

    const manifest = readManifest(details.manifestPath);
    assert.equal(manifest.status, 'rolled-back');
    assert.equal(manifest.rollback.status, 'completed');
    assert.equal(manifest.rollback.reason, 'apply-failed');
    assert.equal(manifest.rollback.error, 'synthetic post-publish failure');
    assert.equal(manifest.rollback.targetAbsent, true);
    assert.equal(manifest.rollback.sourceIntact, true);
    assert.equal(typeof manifest.publication.targetDev, 'string');
    assert.equal(typeof manifest.publication.targetIno, 'string');
    assert.equal(manifest.history.at(-1).action, 'apply-failed-rollback');
    assert.ok(snapshotDir(details.rollback.quarantinedTarget)['settings.json']);

    // Backup of the unchanged original source is retained.
    const backupDir = path.join(ws.state, 'backups', manifest.migrationId);
    assert.deepEqual(snapshotDir(backupDir), beforeSource);

    // The failure rollback is recorded and cannot be repeated over.
    const repeat = runJson(['--manifest', details.manifestPath, '--rollback']);
    expectFailure(repeat, 'ALREADY_ROLLED_BACK');
  });

  test('records a failed rollback and never moves a directory whose identity no longer matches', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    const beforeSource = snapshotDir(ws.source);
    const displaced = path.join(ws.root, 'displaced-migrated-profile');
    const strangerContent = 'stranger directory created after publish';

    let caught = null;
    try {
      migrator.applyMigration({
        source: ws.source,
        target: ws.target,
        state: ws.state,
        hooks: {
          afterPublish: () => {
            // Simulate the published directory being replaced before the tool
            // could record/finish: the identity at the target path changes.
            fs.renameSync(ws.target, displaced);
            fs.mkdirSync(ws.target);
            fs.writeFileSync(path.join(ws.target, 'stranger.txt'), strangerContent);
            throw new Error('synthetic failure after target was replaced');
          },
        },
      });
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof migrator.MigrationError);
    const details = caught.details;
    assert.equal(details.rollback.status, 'failed');
    assert.equal(details.rollback.reason, 'apply-failed');
    assert.match(details.rollback.rollbackError, /identity changed|refusing to move/);
    // The stranger directory is left untouched and the displaced profile was
    // never deleted by the migration tool.
    assert.equal(readRelText(ws.target, 'stranger.txt'), strangerContent);
    assert.deepEqual(fs.readdirSync(ws.target), ['stranger.txt']);
    assert.equal(existsNoFollow(path.join(displaced, 'settings.json')), true);
    assert.deepEqual(snapshotDir(ws.source), beforeSource);

    const manifest = readManifest(details.manifestPath);
    assert.equal(manifest.status, 'rollback-failed');
    assert.equal(manifest.rollback.status, 'failed');
    assert.equal(manifest.rollback.targetAbsent, false);
    assert.equal(manifest.rollback.error, 'synthetic failure after target was replaced');
    assert.equal(manifest.rollback.quarantinedTarget, null);
    assert.equal(typeof manifest.publication.targetDev, 'string');

    // The failure state is readable through the CLI and a retry still refuses
    // to touch the foreign directory at the target path.
    const status = runJson(['--manifest', details.manifestPath, '--status']);
    assert.equal(status.status, 0, status.stderr);
    assert.equal(status.json.status, 'rollback-failed');
    assert.equal(status.json.targetMatchesManifest, false);
    const retry = runJson(['--manifest', details.manifestPath, '--rollback']);
    expectFailure(retry, 'TARGET_MISMATCH');
    assert.equal(readRelText(ws.target, 'stranger.txt'), strangerContent);
    assert.equal(readManifest(details.manifestPath).status, 'rollback-failed');
  });
});

// ---------------------------------------------------------------------------
// Bad JSON and other apply failures
// ---------------------------------------------------------------------------

describe('failure handling', () => {
  test('malformed JSON in a dry-run fails without writing anything', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    writeRel(ws.source, 'settings.json', '{"broken": [1, 2,');
    const before = snapshotDir(ws.source);
    const result = runJson(['--source', ws.source, '--target', ws.target]);
    expectFailure(result, 'INVALID_JSON');
    assert.match(result.json.error.message, /settings\.json/);
    assert.equal(existsNoFollow(ws.target), false);
    assert.equal(existsNoFollow(ws.state), false);
    assert.deepEqual(snapshotDir(ws.source), before);
  });

  test('malformed JSON during apply keeps the verified backup, quarantines staging and publishes nothing', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    writeRel(ws.source, 'aevora-appearance.json', '{"glassOpacity":70}\n');
    writeRel(ws.source, 'data/@local/broken.json', '{"broken": tru}\n');
    writeRel(ws.source, 'permissions.json', '{"@local/x":{"run":"Allowed"}}\n');
    const before = snapshotDir(ws.source);

    const result = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(result, 'INVALID_JSON');
    assert.match(result.json.error.message, /data\/@local\/broken\.json/);
    const manifestPath = result.json.error.details.manifestPath;
    assert.ok(manifestPath && fs.existsSync(manifestPath), 'failure manifest must be kept');
    const manifest = readManifest(manifestPath);
    assert.equal(manifest.status, 'rolled-back');
    assert.equal(manifest.rollback.status, 'completed');
    assert.equal(manifest.rollback.reason, 'apply-failed');
    assert.match(manifest.rollback.error, /invalid JSON/);
    assert.equal(manifest.rollback.targetAbsent, true);
    assert.equal(existsNoFollow(ws.target), false, 'nothing may be published on failure');
    // Full backup is retained and verified against the original source.
    const backupDir = path.join(ws.state, 'backups', manifest.migrationId);
    assert.equal(manifest.backup.dir, backupDir);
    assert.equal(manifest.backup.verified, true);
    assert.deepEqual(snapshotDir(backupDir), before);
    // Partial staging was quarantined, not deleted and not published.
    assert.ok(manifest.rollback.quarantinedStaging);
    assert.equal(existsNoFollow(manifest.rollback.quarantinedStaging), true);
    assert.equal(existsNoFollow(manifest.stagingDir), false, 'staging container was isolated');
    assert.equal(migrator.isSameOrNested(manifest.rollback.quarantinedStaging, path.join(ws.state, 'quarantine')), true);
    assert.ok(snapshotDir(manifest.rollback.quarantinedStaging)['profile/aevora-appearance.json'], 'earlier staged file kept in quarantine');
    assert.equal(snapshotDir(manifest.rollback.quarantinedStaging)['profile/settings.json'], undefined);
    // Source untouched; backup of excluded permission file retained only in backup/source.
    assert.deepEqual(snapshotDir(ws.source), before);
    assert.ok(snapshotDir(backupDir)['permissions.json']);
    // Rollback cannot be applied on top of the already failed migration.
    const repeat = runJson(['--manifest', manifestPath, '--rollback']);
    expectFailure(repeat, 'ALREADY_ROLLED_BACK');
  });

  test('existing target is refused before any state is created', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    fs.mkdirSync(ws.target, { recursive: true });
    writeRel(ws.target, 'existing.txt', 'user data that must not be touched');
    const before = snapshotDir(ws.target);

    const result = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(result, 'TARGET_EXISTS');
    assert.equal(existsNoFollow(ws.state), false, 'state must not be created when target exists');
    assert.deepEqual(snapshotDir(ws.target), before);
  });

  test('a failed backup write leaves source untouched, publishes nothing and records the failure', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    // Pre-create a file where the backup directory needs to be created for a chosen id is not predictable;
    // instead block state creation by making --state a regular file.
    const stateFile = path.join(ws.root, 'state-is-a-file');
    fs.writeFileSync(stateFile, 'synthetic file blocking state directory');
    const before = snapshotDir(ws.source);
    const result = runJson(['--source', ws.source, '--target', ws.target, '--state', stateFile, '--apply']);
    expectFailure(result, 'INVALID_PATH');
    assert.equal(fs.readFileSync(stateFile, 'utf8'), 'synthetic file blocking state directory');
    assert.equal(existsNoFollow(ws.target), false);
    assert.deepEqual(snapshotDir(ws.source), before);
  });
});

// ---------------------------------------------------------------------------
// Paths, overlap, links and dangerous inputs
// ---------------------------------------------------------------------------

describe('path and link safety', () => {
  test('rejects migration state and targets nested under a two-dot-prefixed child', {
    skip: process.platform !== 'win32',
  }, (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    const child = path.join(ws.source, '..backup');
    fs.mkdirSync(child);
    const before = snapshotDir(ws.source);
    const nestedTarget = path.join(child, 'com.novafliex.aevora');
    assert.throws(() => migrator.resolveMigrationPaths({ source: ws.source, target: nestedTarget }), {
      code: 'PATH_OVERLAP',
    });
    assert.throws(() => migrator.resolveMigrationPaths({ source: ws.source, target: ws.target, state: child }), {
      code: 'PATH_OVERLAP',
    });
    assert.deepEqual(snapshotDir(ws.source), before);
    assert.equal(existsNoFollow(ws.target), false);
    assert.equal(existsNoFollow(nestedTarget), false);
  });

  test('rejects wrong profile identifiers, relative/UNC/device/system/traversal paths and overlaps', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);

    const wrongSource = runJson(['--source', `${ws.source}-old`, '--target', ws.target, '--apply']);
    expectFailure(wrongSource, 'INVALID_PROFILE_PATH');
    const wrongTarget = runJson(['--source', ws.source, '--target', `${ws.target}-2`, '--apply']);
    expectFailure(wrongTarget, 'INVALID_PROFILE_PATH');

    const relative = runJson(['--source', 'com.seelen.seelen-ui', '--target', ws.target]);
    expectFailure(relative, 'INVALID_PATH');
    const unc = runJson(['--source', ws.source, '--target', '\\\\server\\share\\com.novafliex.aevora']);
    expectFailure(unc, 'DANGEROUS_PATH');
    const device = runJson(['--source', `\\\\?\\${ws.source}`, '--target', ws.target]);
    expectFailure(device, 'DANGEROUS_PATH');
    const driveRoot = runJson(['--source', 'C:\\', '--target', ws.target]);
    expectFailure(driveRoot, ['DANGEROUS_PATH', 'INVALID_PROFILE_PATH']);
    const traversal = runJson([
      '--source',
      ws.source,
      '--target',
      `${ws.roaming}\\..\\Roaming\\com.novafliex.aevora`,
      '--apply',
    ]);
    expectFailure(traversal, 'DANGEROUS_PATH');
    const systemState = runJson([
      '--source',
      ws.source,
      '--target',
      ws.target,
      '--state',
      path.join(path.parse(ws.root).root, 'Windows', 'aevora-migration-test-never-create'),
      '--apply',
    ]);
    expectFailure(systemState, 'DANGEROUS_PATH');
    const embeddedColon = runJson(['--source', ws.source, '--target', `${ws.target}:stream`]);
    expectFailure(embeddedColon, 'INVALID_PATH');

    const targetInsideSource = runJson([
      '--source',
      ws.source,
      '--target',
      path.join(ws.source, 'com.novafliex.aevora'),
      '--apply',
    ]);
    expectFailure(targetInsideSource, 'PATH_OVERLAP');

    const nestedTarget = path.join(ws.root, 'nested', 'com.novafliex.aevora');
    const nestedSource = path.join(nestedTarget, 'com.seelen.seelen-ui');
    writeRel(nestedSource, 'settings.json', '{"language":"en"}\n');
    const sourceInsideTarget = runJson([
      '--source',
      nestedSource,
      '--target',
      nestedTarget,
      '--apply',
    ]);
    expectFailure(sourceInsideTarget, 'PATH_OVERLAP');

    const stateInsideSource = runJson([
      '--source',
      ws.source,
      '--target',
      ws.target,
      '--state',
      path.join(ws.source, 'migration-state'),
      '--apply',
    ]);
    expectFailure(stateInsideSource, 'PATH_OVERLAP');
    const stateInsideTarget = runJson([
      '--source',
      ws.source,
      '--target',
      ws.target,
      '--state',
      path.join(ws.target, 'migration-state'),
      '--apply',
    ]);
    expectFailure(stateInsideTarget, 'PATH_OVERLAP');
    const stateIsParentOfSource = runJson([
      '--source',
      ws.source,
      '--target',
      ws.target,
      '--state',
      ws.roaming,
      '--apply',
    ]);
    expectFailure(stateIsParentOfSource, 'PATH_OVERLAP');

    const missingSource = runJson([
      '--source',
      path.join(ws.roaming, 'does-not-exist', 'com.seelen.seelen-ui'),
      '--target',
      ws.target,
      '--apply',
    ]);
    expectFailure(missingSource, 'SOURCE_NOT_FOUND');
    const missingParent = runJson([
      '--source',
      ws.source,
      '--target',
      path.join(ws.root, 'missing-parent', 'com.novafliex.aevora'),
      '--apply',
    ]);
    expectFailure(missingParent, 'TARGET_PARENT_MISSING');

    // None of the rejected commands wrote anything.
    assert.equal(existsNoFollow(ws.state), false);
    assert.equal(existsNoFollow(ws.target), false);
    assert.equal(readRelText(ws.source, 'settings.json'), '{"language":"en"}\n');
    assert.deepEqual(fs.readdirSync(ws.source), ['settings.json']);

    // Missing arguments are usage errors (exit code 2).
    const noArgs = runJson([]);
    assert.equal(noArgs.status, 2);
    assert.equal(noArgs.json.error.code, 'USAGE');
    const applyOnly = runJson(['--apply']);
    assert.equal(applyOnly.status, 2);
    const missingManifest = runJson(['--rollback']);
    assert.equal(missingManifest.status, 2);
  });

  test('rejects cross-volume state directories when another drive exists', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    const ownDrive = path.parse(ws.root).root.toLowerCase();
    let otherDrive = null;
    for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
      const candidate = `${letter}:\\`;
      if (`${letter.toLowerCase()}:\\` === ownDrive) continue;
      try {
        if (fs.existsSync(candidate)) {
          otherDrive = candidate;
          break;
        }
      } catch {
        // ignore unavailable drives
      }
    }
    if (!otherDrive) {
      t.skip('no second drive available to exercise the cross-volume check');
      return;
    }
    const result = runJson([
      '--source',
      ws.source,
      '--target',
      ws.target,
      '--state',
      path.join(otherDrive, 'aevora-migration-test-cross-volume-state'),
      '--apply',
    ]);
    expectFailure(result, 'CROSS_VOLUME');
    assert.equal(existsNoFollow(path.join(otherDrive, 'aevora-migration-test-cross-volume-state')), false);
    assert.equal(existsNoFollow(ws.target), false);
  });

});

describe('symbolic links and junctions', () => {
  test('rejects a junction inside the source tree before writing anything', (t) => {
    const ws = createWorkspace(t);
    buildFixture(ws);
    const outside = path.join(ws.root, 'outside-target');
    writeRel(outside, 'secret.txt', 'outside data');
    const junctionPath = path.join(ws.source, 'linked-outside');
    fs.symlinkSync(outside, junctionPath, 'junction');
    const sourceFiles = listSourceWithoutLinks(ws.source);

    const dry = runJson(['--source', ws.source, '--target', ws.target]);
    expectFailure(dry, 'SYMLINK_REJECTED');
    assert.match(dry.json.error.message, /linked-outside|symbolic link|junction/i);
    assert.equal(existsNoFollow(ws.state), false);
    assert.equal(existsNoFollow(ws.target), false);

    const apply = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(apply, 'SYMLINK_REJECTED');
    assert.equal(existsNoFollow(ws.state), false, 'no backup/manifest should be written after link rejection');
    assert.equal(existsNoFollow(ws.target), false);
    assert.deepEqual(listSourceWithoutLinks(ws.source), sourceFiles);
    assert.equal(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'outside data');
  });

  test('rejects a source path or state path that is itself a junction', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    const aliasParent = path.join(ws.root, 'alias');
    fs.mkdirSync(aliasParent, { recursive: true });
    const aliasSource = path.join(aliasParent, 'com.seelen.seelen-ui');
    fs.symlinkSync(ws.source, aliasSource, 'junction');

    const viaAlias = runJson(['--source', aliasSource, '--target', ws.target, '--apply']);
    expectFailure(viaAlias, 'SYMLINK_REJECTED');
    assert.equal(existsNoFollow(ws.target), false);
    assert.equal(existsNoFollow(ws.state), false);

    const outsideState = path.join(ws.root, 'outside-state');
    fs.mkdirSync(outsideState, { recursive: true });
    fs.symlinkSync(outsideState, ws.state, 'junction');
    const stateAlias = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(stateAlias, 'SYMLINK_REJECTED');
    assert.equal(existsNoFollow(ws.target), false);
    assert.deepEqual(fs.readdirSync(outsideState), []);
  });

  test('rejects a target path that already exists as a junction', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    const victim = path.join(ws.root, 'outside-victim');
    writeRel(victim, 'keep.txt', 'outside data must stay');
    fs.symlinkSync(victim, ws.target, 'junction');

    const result = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(result, 'SYMLINK_REJECTED');
    assert.equal(existsNoFollow(ws.target), true, 'the pre-existing junction is left in place');
    assert.equal(fs.readFileSync(path.join(victim, 'keep.txt'), 'utf8'), 'outside data must stay');
    assert.deepEqual(fs.readdirSync(victim), ['keep.txt']);
    assert.equal(existsNoFollow(ws.state), false);
  });

  test('rejects a file symbolic link inside the source when the OS permits creating one', (t) => {
    const ws = createWorkspace(t);
    makeSourceOnly(ws);
    const outsideFile = path.join(ws.root, 'outside-file.txt');
    fs.writeFileSync(outsideFile, 'outside file');
    const linkPath = path.join(ws.source, 'linked-file.txt');
    try {
      fs.symlinkSync(outsideFile, linkPath, 'file');
    } catch (error) {
      if (error && ['EPERM', 'EACCES', 'UNKNOWN'].includes(error.code)) {
        t.skip(`file symlinks are not permitted in this environment (${error.code}); junction coverage still applies`);
        return;
      }
      throw error;
    }
    const result = runJson(['--source', ws.source, '--target', ws.target, '--apply']);
    expectFailure(result, 'SYMLINK_REJECTED');
    assert.equal(existsNoFollow(ws.target), false);
    assert.equal(existsNoFollow(ws.state), false);
    assert.equal(fs.readFileSync(outsideFile, 'utf8'), 'outside file');
  });
});

function listSourceWithoutLinks(root) {
  const out = {};
  (function walk(dir, rel) {
    for (const name of fs.readdirSync(dir).sort()) {
      const abs = path.join(dir, name);
      const st = fs.lstatSync(abs);
      const relPath = rel === '' ? name : `${rel}/${name}`;
      if (st.isSymbolicLink()) {
        out[relPath] = 'link';
      } else if (st.isDirectory()) {
        walk(abs, relPath);
      } else {
        out[relPath] = sha256(fs.readFileSync(abs));
      }
    }
  })(root, '');
  return out;
}
