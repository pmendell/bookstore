const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const sourceDir = path.join(rootDir, 'dist', 'bookstore', 'browser');
const targetDir = path.join(rootDir, 'server-public');

if (!fs.existsSync(sourceDir)) {
  console.error(`ERROR: Angular build output not found at:\n  ${sourceDir}`);
  console.error('Run "npm run build:client" first.');
  process.exit(1);
}

fs.rmSync(targetDir, { recursive: true, force: true });
fs.mkdirSync(targetDir, { recursive: true });
copyDir(sourceDir, targetDir);

console.log(`Copied Angular build to server-public (${countFiles(targetDir)} files)`);

function copyDir(source, target) {
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const sourcePath = path.join(source, entry.name);
    const targetPath = path.join(target, entry.name);

    if (entry.isDirectory()) {
      fs.mkdirSync(targetPath, { recursive: true });
      copyDir(sourcePath, targetPath);
      continue;
    }

    fs.copyFileSync(sourcePath, targetPath);
  }
}

function countFiles(directory) {
  let total = 0;

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    total += entry.isDirectory() ? countFiles(path.join(directory, entry.name)) : 1;
  }

  return total;
}
