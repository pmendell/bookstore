const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const [target, output] = process.argv.slice(2);

if (!target || !output) {
  console.error('Usage: node scripts/run-pkg.cjs <target> <output>');
  process.exit(1);
}

const pkgBin = path.join(__dirname, '..', 'node_modules', '@yao-pkg', 'pkg', 'lib-es5', 'bin.js');
const nodePath = findNode22();

if (!nodePath) {
  console.error('Packaging requires Node.js 22 or newer.');
  console.error('Install Node 22, or set URL_BOOKMARKS_PKG_NODE to a Node 22 executable.');
  process.exit(1);
}

// Package the project root so pkg reads package.json `bin` + `pkg.assets`.
//
// Frontend packages must stay in devDependencies: pkg walks `dependencies`
// and embeds them in the binary even when server.cjs never requires them.
//
// --public --no-bytecode ships JS as source. Bytecode generation for
// node22-x64 targets fails when cross-compiling from other hosts/arches
// (this machine is not a native node22-x64 builder), which is what
// produced the earlier "Failed to generate V8 bytecode" warnings.
const result = spawnSync(
  nodePath,
  [pkgBin, '.', '--public', '--no-bytecode', '--target', target, '--output', output],
  {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
  },
);

process.exit(result.status ?? 1);

function findNode22() {
  const major = Number(process.versions.node.split('.')[0]);

  // Prefer an actual Node 22 when packaging node22-* targets.
  if (major === 22) {
    return process.execPath;
  }

  if (process.env.URL_BOOKMARKS_PKG_NODE && isExecutable(process.env.URL_BOOKMARKS_PKG_NODE)) {
    return process.env.URL_BOOKMARKS_PKG_NODE;
  }

  const nvmDir = path.join(os.homedir(), '.nvm', 'versions', 'node');

  if (fs.existsSync(nvmDir)) {
    const candidates = fs
      .readdirSync(nvmDir)
      .filter((version) => /^v22\./.test(version))
      .sort()
      .reverse()
      .map((version) => path.join(nvmDir, version, 'bin', 'node'));

    const match = candidates.find(isExecutable);
    if (match) {
      return match;
    }
  }

  if (major > 22) {
    return process.execPath;
  }

  return '';
}

function isExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
