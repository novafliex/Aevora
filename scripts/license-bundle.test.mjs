import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  buildLicenseBundle,
  isValidSpdxExpression,
  nodePlatformMatches,
  parseCargoLock,
} from './license-bundle.mjs';

const SCRIPT_PATH = fileURLToPath(new URL('./license-bundle.mjs', import.meta.url));
const REGISTRY = 'registry+https://github.com/rust-lang/crates.io-index';

const MIT_TEXT =
  'MIT License\n\nCopyright (c) 2026 Synthetic Example\nPermission is granted for synthetic tests.\n';
const APACHE_TEXT =
  'Apache License\nVersion 2.0, January 2004\nSynthetic Apache license text for tests.\n';
const ISC_TEXT =
  'ISC License\n\nCopyright (c) 2026 Synthetic Example\nPermission to use, copy, modify, and distribute for synthetic tests.\n';
const PROJECT_LICENSE_TEXT =
  'PROJECT LICENSE\nAGPL-3.0-or-later synthetic project license text.\n';
const PROJECT_NOTICE_TEXT =
  'PROJECT NOTICE\nSynthetic upstream attribution notice.\n';
const CRATE_A_NOTICE_TEXT =
  'CRATE A NOTICE\nSynthetic third-party notice for crate-a.\n';
const DEV_TOOL_NOTICE_TEXT =
  'DEV TOOL NOTICE\nSynthetic notice for dev-tool.\n';

function writeFile(root, relativePath, content) {
  const fullPath = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function writeJson(root, relativePath, value) {
  writeFile(root, relativePath, `${JSON.stringify(value, null, 2)}\n`);
}

function makeCargoPackage(root, {
  name,
  version,
  license,
  source = REGISTRY,
  manifestSubdir = `.cargo-src/${name}-${version}`,
  licenseFile = null,
}) {
  return {
    id: `${source || 'path'}source#${name}@${version}`,
    name,
    version,
    license,
    license_file: licenseFile,
    source,
    manifest_path: path.join(root, ...manifestSubdir.split('/'), 'Cargo.toml'),
  };
}

function writeCargoMetadata(root, packages) {
  const metadataPath = path.join(root, 'cargo-metadata.json');
  writeJson(root, 'cargo-metadata.json', {
    packages,
    workspace_members: packages
      .filter((pkg) => !pkg.source)
      .map((pkg) => pkg.id),
  });
  return metadataPath;
}

function writeCargoLock(root, packages) {
  const blocks = packages.map((pkg) => {
    const lines = ['[[package]]', `name = "${pkg.name}"`, `version = "${pkg.version}"`];
    if (pkg.source) lines.push(`source = "${pkg.source}"`);
    return lines.join('\n');
  });
  writeFile(root, 'Cargo.lock', `version = 3\n\n${blocks.join('\n\n')}\n`);
}

function addNodePackage(root, {
  name,
  version,
  license,
  dev = false,
  optional = false,
  os = undefined,
  cpu = undefined,
  lockLicense = true,
  installed = true,
  packageJson = undefined,
  licenseFiles = undefined,
  nestedLocation = undefined,
}) {
  const lockPath = nestedLocation || `node_modules/${name}`;
  const resolvedName = name;
  const entry = {
    version,
    resolved: `https://registry.npmjs.org/${resolvedName}/-/${resolvedName}-${version}.tgz`,
  };
  if (lockLicense) entry.license = license;
  if (dev) entry.dev = true;
  if (optional) entry.optional = true;
  if (os) entry.os = os;
  if (cpu) entry.cpu = cpu;
  return {
    lockPath,
    entry,
    install() {
      if (!installed) return;
      const pkgJson =
        packageJson !== undefined
          ? packageJson
          : {
              name,
              version,
              ...(license ? { license } : {}),
            };
      writeJson(root, `${lockPath}/package.json`, pkgJson);
      const files =
        licenseFiles !== undefined
          ? licenseFiles
          : { LICENSE: MIT_TEXT };
      for (const [fileName, content] of Object.entries(files)) {
        writeFile(root, `${lockPath}/${fileName}`, content);
      }
    },
  };
}

function createFixture(t, { anomalies = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aevora-license-test-'));
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  writeFile(root, 'LICENSE', PROJECT_LICENSE_TEXT);
  writeFile(root, 'NOTICE', PROJECT_NOTICE_TEXT);
  writeJson(root, 'package.json', {
    name: 'aevora',
    version: '2.8.13',
    license: 'AGPL-3.0-or-later',
    devDependencies: { 'dev-tool': '^1.0.0' },
  });

  // --- Rust fixture packages -------------------------------------------------
  const cargoPackages = [
    makeCargoPackage(root, {
      name: 'aevora-app',
      version: '2.8.13',
      license: 'AGPL-3.0-or-later',
      source: null,
      manifestSubdir: '.',
    }),
    makeCargoPackage(root, {
      name: 'crate-a',
      version: '1.0.0',
      license: 'MIT OR Apache-2.0',
    }),
    makeCargoPackage(root, {
      name: 'crate-b',
      version: '2.0.0',
      license: 'MIT',
      source: 'git+https://example.invalid/crate-b?branch=main#abc123',
      manifestSubdir: '.cargo-src/crate-b',
    }),
    makeCargoPackage(root, {
      name: 'crate-build',
      version: '3.0.0',
      license: 'Apache-2.0',
    }),
  ];
  writeFile(root, '.cargo-src/crate-a-1.0.0/LICENSE-MIT', MIT_TEXT);
  writeFile(root, '.cargo-src/crate-a-1.0.0/LICENSE-APACHE', APACHE_TEXT);
  writeFile(root, '.cargo-src/crate-a-1.0.0/NOTICE', CRATE_A_NOTICE_TEXT);
  writeFile(root, '.cargo-src/crate-b/LICENSE', MIT_TEXT);
  writeFile(root, '.cargo-src/crate-build-3.0.0/LICENSE-APACHE', APACHE_TEXT);

  const cargoLockPackages = [
    { name: 'aevora-app', version: '2.8.13', source: null },
    { name: 'crate-a', version: '1.0.0', source: REGISTRY },
    {
      name: 'crate-b',
      version: '2.0.0',
      source: 'git+https://example.invalid/crate-b?branch=main#abc123',
    },
    { name: 'crate-build', version: '3.0.0', source: REGISTRY },
    { name: 'darwin-only-rust', version: '9.9.9', source: REGISTRY },
  ];

  if (anomalies) {
    const anomalyCrates = [
      {
        name: 'bad-spdx',
        version: '1.0.0',
        license: 'MIT/Apache-2.0',
        files: { LICENSE: 'LEGACY SLASH LICENSE TEXT\n' },
      },
      {
        name: 'no-spdx',
        version: '1.0.0',
        license: null,
        files: { LICENSE: 'NO SPDX LICENSE TEXT\n' },
      },
      {
        name: 'no-text',
        version: '1.0.0',
        license: 'MIT',
        files: { 'README.md': 'No license file is shipped here.\n' },
      },
      {
        name: 'missing-dir',
        version: '1.0.0',
        license: 'MIT',
        files: null,
      },
      {
        name: 'nested-only',
        version: '1.0.0',
        license: 'MIT',
        files: { 'legal/LICENSE': 'NESTED LEGAL LICENSE TEXT\n' },
      },
      {
        name: 'explicit-file',
        version: '1.0.0',
        license: null,
        licenseFile: 'legal/terms.txt',
        files: { 'legal/terms.txt': 'EXPLICIT LICENSE FILE TEXT\n' },
      },
    ];
    for (const crate of anomalyCrates) {
      cargoPackages.push(
        makeCargoPackage(root, {
          name: crate.name,
          version: crate.version,
          license: crate.license,
          licenseFile: crate.licenseFile || null,
        }),
      );
      cargoLockPackages.push({
        name: crate.name,
        version: crate.version,
        source: REGISTRY,
      });
      if (crate.files) {
        for (const [fileName, content] of Object.entries(crate.files)) {
          writeFile(
            root,
            `.cargo-src/${crate.name}-${crate.version}/${fileName}`,
            content,
          );
        }
      }
    }
  }
  writeCargoLock(root, cargoLockPackages);
  const metadataPath = writeCargoMetadata(root, cargoPackages);

  // --- Node fixture packages -------------------------------------------------
  const lockPackages = {
    '': {
      name: 'aevora',
      version: '2.8.13',
      license: 'AGPL-3.0-or-later',
      workspaces: ['libs/core'],
    },
    'libs/core': {
      name: '@seelen-ui/lib',
      version: '2.8.13',
      license: 'AGPL-3.0-or-later',
    },
    'node_modules/@seelen-ui/lib': {
      resolved: 'libs/core',
      link: true,
    },
  };

  const addLocked = (pkg) => {
    lockPackages[pkg.lockPath] = pkg.entry;
    pkg.install();
  };

  // Deliberately insert in non-sorted order to exercise stable sorting.
  const beta = addNodePackage(root, {
    name: 'beta',
    version: '2.0.0',
    license: 'ISC',
    licenseFiles: { LICENSE: ISC_TEXT },
  });
  addLocked(beta);

  const alpha = addNodePackage(root, {
    name: 'alpha',
    version: '1.0.0',
    license: 'MIT',
    licenseFiles: { LICENSE: MIT_TEXT.replace(/\n/g, '\r\n') },
  });
  addLocked(alpha);

  const alphaDuplicate = addNodePackage(root, {
    name: 'alpha',
    version: '1.0.0',
    license: 'MIT',
    nestedLocation: 'node_modules/beta/node_modules/alpha',
    licenseFiles: { LICENSE: MIT_TEXT },
  });
  addLocked(alphaDuplicate);

  const devTool = addNodePackage(root, {
    name: 'dev-tool',
    version: '1.0.0',
    license: 'Apache-2.0',
    dev: true,
    licenseFiles: {
      'LICENSE-APACHE': APACHE_TEXT,
      NOTICE: DEV_TOOL_NOTICE_TEXT,
    },
  });
  addLocked(devTool);

  const winOnly = addNodePackage(root, {
    name: 'win-only',
    version: '1.0.0',
    license: 'MIT',
    optional: true,
    os: ['win32'],
    cpu: ['x64'],
    dev: false,
    licenseFiles: { LICENSE: MIT_TEXT },
  });
  addLocked(winOnly);

  lockPackages['node_modules/darwin-only'] = {
    version: '1.0.0',
    resolved: 'https://registry.npmjs.org/darwin-only/-/darwin-only-1.0.0.tgz',
    license: 'MIT',
    optional: true,
    os: ['darwin'],
    cpu: ['arm64'],
  };
  lockPackages['node_modules/win-arm64-only'] = {
    version: '1.0.0',
    resolved: 'https://registry.npmjs.org/win-arm64-only/-/win-arm64-only-1.0.0.tgz',
    license: 'MIT',
    optional: true,
    os: ['win32'],
    cpu: ['arm64'],
  };
  lockPackages['node_modules/optional-absent'] = {
    version: '1.0.0',
    resolved: 'https://registry.npmjs.org/optional-absent/-/optional-absent-1.0.0.tgz',
    license: 'MIT',
    optional: true,
  };

  // Installed but absent from package-lock.json: must be excluded/explicit.
  writeJson(root, 'node_modules/stray-package/package.json', {
    name: 'stray-package',
    version: '0.1.0',
    license: 'MIT',
  });

  if (anomalies) {
    const legacyFormat = addNodePackage(root, {
      name: 'legacy-format',
      version: '0.2.2',
      license: 'MIT',
      lockLicense: false,
      dev: true,
      packageJson: {
        name: 'legacy-format',
        version: '0.2.2',
        licenses: [{ type: 'MIT', url: 'https://example.invalid/mit' }],
      },
      licenseFiles: { 'README.md': 'Legacy package without a license file.\n' },
    });
    addLocked(legacyFormat);

    const noSpdxNode = addNodePackage(root, {
      name: 'no-spdx-node',
      version: '1.0.0',
      license: undefined,
      lockLicense: false,
      packageJson: { name: 'no-spdx-node', version: '1.0.0' },
      licenseFiles: { LICENSE: 'NODE NO SPDX LICENSE TEXT\n' },
    });
    addLocked(noSpdxNode);

    const noTextNode = addNodePackage(root, {
      name: 'no-text-node',
      version: '1.0.0',
      license: 'MIT',
      packageJson: { name: 'no-text-node', version: '1.0.0', license: 'MIT' },
      licenseFiles: { 'README.md': 'No license file here.\n' },
    });
    addLocked(noTextNode);

    const versionMismatch = addNodePackage(root, {
      name: 'version-mismatch',
      version: '2.0.0',
      license: 'MIT',
      packageJson: { name: 'version-mismatch', version: '1.0.0', license: 'MIT' },
      licenseFiles: { LICENSE: 'VERSION MISMATCH LICENSE\n' },
    });
    addLocked(versionMismatch);

    const licenseMismatch = addNodePackage(root, {
      name: 'license-mismatch',
      version: '1.0.0',
      license: 'MIT',
      packageJson: { name: 'license-mismatch', version: '1.0.0', license: 'Apache-2.0' },
      licenseFiles: { LICENSE: 'LICENSE MISMATCH TEXT\n' },
    });
    addLocked(licenseMismatch);

    lockPackages['node_modules/required-absent'] = {
      version: '1.0.0',
      resolved: 'https://registry.npmjs.org/required-absent/-/required-absent-1.0.0.tgz',
      license: 'MIT',
    };

    const badPkgJson = addNodePackage(root, {
      name: 'bad-pkg-json',
      version: '1.0.0',
      license: 'ISC',
      packageJson: undefined,
      licenseFiles: { LICENSE: 'BAD PKG JSON LICENSE\n' },
    });
    addLocked(badPkgJson);
    // Overwrite the generated package.json with malformed JSON after install().
    writeFile(root, `${badPkgJson.lockPath}/package.json`, '{ not valid json');

    const noResolved = addNodePackage(root, {
      name: 'no-resolved',
      version: '1.0.0',
      license: 'MIT',
      packageJson: { name: 'no-resolved', version: '1.0.0', license: 'MIT' },
      licenseFiles: { LICENSE: 'NO RESOLVED LICENSE\n' },
    });
    delete noResolved.entry.resolved;
    addLocked(noResolved);

    lockPackages['node_modules/malformed-entry'] = { license: 'MIT' };
  }

  writeJson(root, 'package-lock.json', {
    name: 'aevora',
    version: '2.8.13',
    lockfileVersion: 3,
    requires: true,
    packages: lockPackages,
  });

  return { root, metadataPath };
}

function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  });
}

function readOutputs(root) {
  const outDir = path.join(root, 'target', 'release');
  return {
    outDir,
    txt: fs.readFileSync(path.join(outDir, 'THIRD_PARTY_LICENSES.txt'), 'utf8'),
    jsonText: fs.readFileSync(path.join(outDir, 'license-inventory.json'), 'utf8'),
    json: JSON.parse(
      fs.readFileSync(path.join(outDir, 'license-inventory.json'), 'utf8'),
    ),
  };
}

function hasMissing(json, ecosystem, name, issue) {
  return json.missing.some(
    (item) =>
      item.ecosystem === ecosystem && item.name === name && item.issue === issue,
  );
}

function hasReview(json, ecosystem, name, issue) {
  return json.manualReview.some(
    (item) =>
      item.ecosystem === ecosystem && item.name === name && item.issue === issue,
  );
}

test('SPDX syntax validation accepts valid expressions and rejects legacy placeholders', () => {
  for (const valid of [
    'MIT',
    'MIT OR Apache-2.0',
    'Apache-2.0 WITH LLVM-exception',
    '(MIT OR Apache-2.0) AND BSD-3-Clause',
    'MIT AND (Apache-2.0 OR ISC)',
    'LicenseRef-Custom-1',
  ]) {
    assert.equal(isValidSpdxExpression(valid), true, valid);
  }
  for (const invalid of [
    '',
    'MIT/Apache-2.0',
    'Apache-2.0 / MIT',
    'MIT and Apache-2.0',
    'UNKNOWN',
    'UNLICENSED',
    'SEE LICENSE IN LICENSE',
    'Apache License 2.0',
    'MIT OR',
    '()',
    'MIT (Apache-2.0)',
    null,
  ]) {
    assert.equal(isValidSpdxExpression(invalid), false, String(invalid));
  }
});

test('Node platform matcher follows npm os/cpu allow and deny lists', () => {
  assert.equal(nodePlatformMatches({}, 'win32', 'x64'), true);
  assert.equal(nodePlatformMatches({ os: ['win32'], cpu: ['x64'] }, 'win32', 'x64'), true);
  assert.equal(nodePlatformMatches({ os: ['darwin'] }, 'win32', 'x64'), false);
  assert.equal(nodePlatformMatches({ os: ['win32'], cpu: ['arm64'] }, 'win32', 'x64'), false);
  assert.equal(nodePlatformMatches({ os: ['!win32'] }, 'win32', 'x64'), false);
  assert.equal(nodePlatformMatches({ os: ['!darwin'] }, 'win32', 'x64'), true);
  assert.equal(nodePlatformMatches({ os: ['linux', '!win32'] }, 'win32', 'x64'), false);
});

test('Cargo.lock parser extracts package blocks and ignores arrays', () => {
  const parsed = parseCargoLock(`
version = 3

[[package]]
name = "alpha"
version = "1.2.3"
source = "registry+https://github.com/rust-lang/crates.io-index"
dependencies = [
 "beta",
]

[[package]]
name = "workspace-member"
version = "0.1.0"

[[patch.unused]]
name = "ignored-patch"
version = "9.9.9"
source = "registry+https://github.com/rust-lang/crates.io-index"
`);
  assert.deepEqual(parsed, [
    {
      name: 'alpha',
      version: '1.2.3',
      source: 'registry+https://github.com/rust-lang/crates.io-index',
    },
    { name: 'workspace-member', version: '0.1.0', source: null },
  ]);
});

test('complete synthetic fixture: builds deterministic, deduplicated, safe outputs and passes strict mode', (t) => {
  const { root, metadataPath } = createFixture(t);

  const normal = runCli([
    '--root',
    root,
    '--cargo-metadata',
    metadataPath,
  ]);
  assert.equal(normal.status, 0, normal.stderr);
  const first = readOutputs(root);
  const inv = first.json;

  assert.equal(inv.schemaVersion, 1);
  assert.equal(inv.generator, 'scripts/license-bundle.mjs');
  assert.equal(inv.target.rust, 'x86_64-pc-windows-msvc');
  assert.deepEqual(inv.target.node, { os: 'win32', cpu: 'x64' });
  assert.equal(inv.mode.strict, false);
  assert.deepEqual(inv.project, {
    name: 'aevora',
    version: '2.8.13',
    license: 'AGPL-3.0-or-later',
    licenseFiles: [
      {
        id: inv.project.licenseFiles[0].id,
        name: 'LICENSE',
        scope: 'root',
        sha256: inv.project.licenseFiles[0].sha256,
      },
    ],
    noticeFiles: [
      {
        id: inv.project.noticeFiles[0].id,
        name: 'NOTICE',
        scope: 'root',
        sha256: inv.project.noticeFiles[0].sha256,
      },
    ],
  });

  assert.equal(inv.missing.length, 0);
  assert.equal(inv.manualReview.length, 0);
  assert.equal(inv.summary.missingCount, 0);
  assert.equal(inv.summary.manualReviewCount, 0);
  assert.equal(inv.summary.rustPackageCount, 3);
  assert.equal(inv.summary.nodePackageCount, 4);
  assert.equal(inv.summary.packageCount, 7);
  assert.deepEqual(
    inv.packages.map((pkg) => `${pkg.ecosystem}:${pkg.name}@${pkg.version}`),
    [
      'rust:crate-a@1.0.0',
      'rust:crate-b@2.0.0',
      'rust:crate-build@3.0.0',
      'node:alpha@1.0.0',
      'node:beta@2.0.0',
      'node:dev-tool@1.0.0',
      'node:win-only@1.0.0',
    ],
  );

  const crateA = inv.packages.find((pkg) => pkg.name === 'crate-a');
  const crateB = inv.packages.find((pkg) => pkg.name === 'crate-b');
  const crateBuild = inv.packages.find((pkg) => pkg.name === 'crate-build');
  const alpha = inv.packages.find((pkg) => pkg.name === 'alpha');
  const beta = inv.packages.find((pkg) => pkg.name === 'beta');
  const devTool = inv.packages.find((pkg) => pkg.name === 'dev-tool');
  const winOnly = inv.packages.find((pkg) => pkg.name === 'win-only');

  assert.ok(crateA && crateB && crateBuild && alpha && beta && devTool && winOnly);
  assert.equal(crateA.spdx, 'MIT OR Apache-2.0');
  assert.equal(crateA.spdxSource, 'cargo-metadata');
  assert.equal(crateB.source, 'git+https://example.invalid/crate-b?branch=main#abc123');
  assert.equal(alpha.spdx, 'MIT');
  assert.equal(alpha.spdxSource, 'package-lock.json');
  assert.equal(alpha.devOnly, false);
  assert.deepEqual(alpha.locations, [
    'node_modules/alpha',
    'node_modules/beta/node_modules/alpha',
  ]);
  assert.equal(beta.devOnly, false);
  assert.equal(devTool.devOnly, true);
  assert.equal(winOnly.devOnly, false);
  assert.equal(winOnly.spdx, 'MIT');
  assert.equal(devTool.licenseFiles.some((file) => file.name === 'LICENSE-APACHE'), true);
  assert.equal(devTool.noticeFiles.some((file) => file.name === 'NOTICE'), true);
  assert.equal(crateA.noticeFiles.some((file) => file.name === 'NOTICE'), true);

  // Same license text across Rust and Node packages resolves to one document.
  const alphaLicenseId = alpha.licenseFiles[0].id;
  const crateBLicenseId = crateB.licenseFiles[0].id;
  const crateAApache = crateA.licenseFiles.find((file) => file.name === 'LICENSE-APACHE');
  const crateBuildApache = crateBuild.licenseFiles.find((file) => file.name === 'LICENSE-APACHE');
  const devToolApache = devTool.licenseFiles.find((file) => file.name === 'LICENSE-APACHE');
  assert.equal(crateBLicenseId, alphaLicenseId);
  assert.equal(crateAApache.id, crateBuildApache.id);
  assert.equal(crateAApache.id, devToolApache.id);

  // 4 distinct license texts + 3 distinct notice texts.
  assert.equal(inv.summary.licenseDocumentCount, 4);
  assert.equal(inv.summary.noticeDocumentCount, 3);
  assert.equal(inv.summary.documentCount, 7);
  assert.equal(inv.documents.length, 7);
  assert.equal(inv.documents.some((doc) => doc.id === alphaLicenseId), true);

  // Workspace and non-target exclusions are explicit and explainable.
  assert.equal(inv.summary.excludedCount, 9);
  assert.equal(inv.excluded.workspace.length, 4);
  assert.equal(
    inv.excluded.workspace.some(
      (item) => item.ecosystem === 'rust' && item.name === 'aevora-app',
    ),
    true,
  );
  assert.equal(
    inv.excluded.workspace.some(
      (item) =>
        item.ecosystem === 'node' &&
        item.name === '@seelen-ui/lib' &&
        item.linkTarget === 'libs/core',
    ),
    true,
  );
  assert.equal(
    inv.excluded.workspace.some(
      (item) => item.ecosystem === 'node' && item.name === 'aevora',
    ),
    true,
  );
  assert.equal(inv.excluded.nonTargetPlatform.length, 3);
  assert.equal(
    inv.excluded.nonTargetPlatform.some(
      (item) => item.ecosystem === 'rust' && item.name === 'darwin-only-rust',
    ),
    true,
  );
  assert.equal(
    inv.excluded.nonTargetPlatform.some(
      (item) => item.ecosystem === 'node' && item.name === 'darwin-only',
    ),
    true,
  );
  assert.equal(
    inv.excluded.nonTargetPlatform.some(
      (item) => item.ecosystem === 'node' && item.name === 'win-arm64-only',
    ),
    true,
  );
  assert.equal(
    inv.excluded.nonTargetPlatform.every((item) => typeof item.reason === 'string' && item.reason.length > 0),
    true,
  );
  assert.deepEqual(
    inv.excluded.optionalNotInstalled.map((item) => item.name),
    ['optional-absent'],
  );
  assert.deepEqual(
    inv.excluded.unlistedInstalled.map((item) => item.name),
    ['stray-package'],
  );

  // Full texts are copied from source, deduplicated, normalized to LF, and
  // contain no generated local absolute paths.
  assert.equal(first.txt.includes('\r'), false);
  for (const text of [
    PROJECT_LICENSE_TEXT,
    PROJECT_NOTICE_TEXT,
    CRATE_A_NOTICE_TEXT,
    DEV_TOOL_NOTICE_TEXT,
    MIT_TEXT,
    APACHE_TEXT,
    ISC_TEXT,
  ]) {
    assert.equal(first.txt.includes(text.trimEnd()), true, text);
  }
  assert.equal(first.txt.split(MIT_TEXT.trimEnd()).length - 1, 1);
  assert.equal(first.txt.split(APACHE_TEXT.trimEnd()).length - 1, 1);
  assert.equal(first.txt.includes('Status: COMPLETE'), true);
  assert.equal(first.txt.includes('[L0001]'), true);
  assert.equal(first.txt.includes('[N0001]'), true);
  assert.equal(first.txt.includes('[node] alpha 1.0.0'), true);
  assert.equal(first.txt.includes('[rust] crate-a 1.0.0'), true);
  assert.equal(first.txt.includes('(dev-only)'), true);

  const rootForward = root.replace(/\\/g, '/');
  for (const output of [first.txt, first.jsonText]) {
    assert.equal(output.includes(root), false, 'Windows absolute path leaked');
    assert.equal(output.includes(rootForward), false, 'POSIX absolute path leaked');
  }

  // Re-running is byte-for-byte deterministic.
  const secondRun = runCli([
    '--root',
    root,
    '--cargo-metadata',
    metadataPath,
  ]);
  assert.equal(secondRun.status, 0, secondRun.stderr);
  const second = readOutputs(root);
  assert.equal(second.txt, first.txt);
  assert.equal(second.jsonText, first.jsonText);

  // Strict mode succeeds when there are no missing items and records the mode.
  const strict = runCli([
    '--root',
    root,
    '--cargo-metadata',
    metadataPath,
    '--strict',
  ]);
  assert.equal(strict.status, 0, strict.stderr);
  const strictOut = readOutputs(root);
  assert.equal(strictOut.json.mode.strict, true);
  assert.equal(strictOut.json.missing.length, 0);
});

test('anomaly fixture: reports omissions/anomalies, never fabricates texts, and strict mode fails while writing outputs', (t) => {
  const { root, metadataPath } = createFixture(t, { anomalies: true });

  const normal = runCli(['--root', root, '--cargo-metadata', metadataPath]);
  assert.equal(normal.status, 0, normal.stderr);
  const normalOut = readOutputs(root);
  const inv = normalOut.json;

  // Expected missing items (clean packages contribute none).
  assert.equal(inv.missing.length, 9);
  for (const [ecosystem, name, issue] of [
    ['rust', 'no-spdx', 'missing-spdx'],
    ['rust', 'no-text', 'missing-license-text'],
    ['rust', 'missing-dir', 'package-source-unavailable'],
    ['rust', 'explicit-file', 'missing-spdx'],
    ['node', 'legacy-format', 'missing-license-text'],
    ['node', 'no-spdx-node', 'missing-spdx'],
    ['node', 'no-text-node', 'missing-license-text'],
    ['node', 'required-absent', 'package-not-installed'],
    ['node', 'malformed-entry', 'malformed-package-lock-entry'],
  ]) {
    assert.equal(
      hasMissing(inv, ecosystem, name, issue),
      true,
      `missing ${ecosystem}:${name}:${issue}`,
    );
  }

  // Missing packages are still represented where an identity is available,
  // but no license files/text are invented for them.
  const legacyFormat = inv.packages.find((pkg) => pkg.name === 'legacy-format');
  assert.ok(legacyFormat);
  assert.equal(legacyFormat.spdx, 'MIT');
  assert.equal(legacyFormat.spdxSource, 'installed-package.json#licenses');
  assert.deepEqual(legacyFormat.licenseFiles, []);
  assert.equal(legacyFormat.noticeFiles.length, 0);
  assert.equal(legacyFormat.devOnly, true);

  const requiredAbsent = inv.packages.find((pkg) => pkg.name === 'required-absent');
  assert.ok(requiredAbsent);
  assert.deepEqual(requiredAbsent.licenseFiles, []);
  assert.deepEqual(requiredAbsent.locations, ['node_modules/required-absent']);
  assert.equal(requiredAbsent.spdx, 'MIT');

  const noSpdxNode = inv.packages.find((pkg) => pkg.name === 'no-spdx-node');
  assert.ok(noSpdxNode);
  assert.equal(noSpdxNode.spdx, null);
  assert.equal(noSpdxNode.spdxSource, null);
  assert.equal(noSpdxNode.licenseFiles.length, 1);

  const explicitFile = inv.packages.find((pkg) => pkg.name === 'explicit-file');
  assert.ok(explicitFile);
  assert.equal(explicitFile.spdx, null);
  assert.equal(explicitFile.licenseFiles.length, 1);
  assert.equal(explicitFile.licenseFiles[0].name, 'legal/terms.txt');
  assert.equal(explicitFile.licenseFiles[0].scope, 'declared');

  const versionMismatch = inv.packages.find((pkg) => pkg.name === 'version-mismatch');
  assert.ok(versionMismatch);
  assert.equal(versionMismatch.version, '2.0.0');
  assert.equal(versionMismatch.installedVersion, '1.0.0');
  assert.equal(versionMismatch.spdx, 'MIT');

  // Manual review items.
  for (const [ecosystem, name, issue] of [
    ['rust', 'bad-spdx', 'non-spdx-expression'],
    ['rust', 'nested-only', 'nested-license-text'],
    ['node', 'legacy-format', 'legacy-licenses-field'],
    ['node', 'version-mismatch', 'installed-version-mismatch'],
    ['node', 'license-mismatch', 'declared-license-mismatch'],
    ['node', 'bad-pkg-json', 'unreadable-installed-package-json'],
    ['node', 'no-resolved', 'missing-source-metadata'],
  ]) {
    assert.equal(
      hasReview(inv, ecosystem, name, issue),
      true,
      `review ${ecosystem}:${name}:${issue}`,
    );
  }
  assert.equal(inv.manualReview.length, 7);

  const badSpdx = inv.packages.find((pkg) => pkg.name === 'bad-spdx');
  assert.equal(badSpdx.spdx, 'MIT/Apache-2.0');
  assert.equal(badSpdx.spdxSource, 'cargo-metadata');
  assert.equal(badSpdx.licenseFiles.length, 1);

  const nestedOnly = inv.packages.find((pkg) => pkg.name === 'nested-only');
  assert.equal(nestedOnly.licenseFiles.length, 1);
  assert.equal(nestedOnly.licenseFiles[0].name, 'legal/LICENSE');
  assert.equal(nestedOnly.licenseFiles[0].scope, 'nested');
  assert.equal(nestedOnly.noticeFiles.length, 0);

  const licenseMismatch = inv.packages.find((pkg) => pkg.name === 'license-mismatch');
  assert.equal(licenseMismatch.spdx, 'MIT');
  assert.equal(licenseMismatch.spdxSource, 'package-lock.json');

  const noResolved = inv.packages.find((pkg) => pkg.name === 'no-resolved');
  assert.equal(noResolved.source, 'npm-unresolved');

  const badPkgJson = inv.packages.find((pkg) => pkg.name === 'bad-pkg-json');
  assert.equal(badPkgJson.spdx, 'ISC');
  assert.equal(badPkgJson.licenseFiles.length, 1);

  // No fabricated legacy MIT text: only real files from the fixture appear.
  assert.equal(normalOut.txt.includes('Permission is hereby granted'), false);
  assert.equal(normalOut.txt.includes('legacy-format'), true);
  assert.equal(normalOut.txt.includes('license text cannot be collected'), true);
  assert.equal(normalOut.txt.includes('INCOMPLETE - 9 missing item(s)'), true);
  assert.equal(normalOut.txt.includes('2. MANUAL REVIEW ITEMS'), true);

  // Strict mode still writes evidence, then exits non-zero.
  const strict = runCli([
    '--root',
    root,
    '--cargo-metadata',
    metadataPath,
    '--strict',
  ]);
  assert.equal(strict.status, 1, strict.stderr);
  assert.match(strict.stderr, /strict mode failed: 9 missing item/);
  const strictOut = readOutputs(root);
  assert.equal(strictOut.json.mode.strict, true);
  assert.equal(strictOut.json.missing.length, 9);
  assert.equal(strictOut.json.manualReview.length, 7);
  assert.equal(strictOut.txt.includes('INCOMPLETE - 9 missing item(s)'), true);
  assert.equal(strictOut.txt.includes('Mode: strict'), true);
  // Strict only fails on missing; manual review items remain a separate list.
  assert.equal(strictOut.json.missing.some((item) => item.issue === 'non-spdx-expression'), false);
});

test('missing project LICENSE/NOTICE and fatal input errors are handled distinctly', (t) => {
  const { root, metadataPath } = createFixture(t);
  fs.rmSync(path.join(root, 'LICENSE'));
  fs.rmSync(path.join(root, 'NOTICE'));

  const strict = runCli([
    '--root',
    root,
    '--cargo-metadata',
    metadataPath,
    '--strict',
  ]);
  assert.equal(strict.status, 1, strict.stderr);
  const out = readOutputs(root);
  assert.equal(hasMissing(out.json, 'project', 'aevora', 'missing-project-license'), true);
  assert.equal(hasMissing(out.json, 'project', 'aevora', 'missing-project-notice'), true);
  assert.equal(out.json.project.licenseFiles.length, 0);
  assert.equal(out.json.project.noticeFiles.length, 0);

  const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aevora-license-empty-'));
  t.after(() => fs.rmSync(emptyRoot, { recursive: true, force: true }));
  const fatal = runCli([
    '--root',
    emptyRoot,
    '--cargo-metadata',
    metadataPath,
  ]);
  assert.equal(fatal.status, 2);
  assert.match(fatal.stderr, /Could not read package-lock\.json/);

  const badMetadataRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aevora-license-badmeta-'));
  t.after(() => fs.rmSync(badMetadataRoot, { recursive: true, force: true }));
  const badMetaFile = path.join(badMetadataRoot, 'bad-meta.json');
  fs.writeFileSync(badMetaFile, '{ not json', 'utf8');
  const fatalMeta = runCli([
    '--root',
    root,
    '--cargo-metadata',
    badMetaFile,
  ]);
  assert.equal(fatalMeta.status, 2);
  assert.match(fatalMeta.stderr, /not valid JSON/);
});

test('buildLicenseBundle API can be called with a synthetic cargo metadata object', (t) => {
  const { root, metadataPath } = createFixture(t);
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  const result = buildLicenseBundle({
    root,
    cargoMetadata: metadata,
    strict: false,
  });
  assert.equal(result.inventory.summary.packageCount, 7);
  assert.equal(result.inventory.missing.length, 0);
  assert.equal(result.json.endsWith('\n'), true);
  assert.equal(result.text.endsWith('\n'), true);
});
