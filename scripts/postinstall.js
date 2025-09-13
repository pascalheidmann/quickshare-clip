#!/usr/bin/env node
// Copies qrcodejs browser build from node_modules to ./vendor/qrcode.min.js
// This avoids committing third-party code while keeping the app load-from-file friendly.

const fs = require('fs');
const path = require('path');

function ensureDirSync(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function pickSourceFile(base) {
  const candidates = [
    'qrcode.min.js',
    'qrcode.js',
    path.join('dist', 'qrcode.min.js'),
    path.join('build', 'qrcode.min.js'),
  ];
  for (const rel of candidates) {
    const p = path.join(base, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function main() {
  let pkgRoot;
  try {
    const pkgJson = require.resolve('qrcodejs/package.json', { paths: [process.cwd()] });
    pkgRoot = path.dirname(pkgJson);
  } catch (e) {
    console.error('Could not resolve qrcodejs package. Did you run `npm install`?');
    process.exit(1);
  }

  const src = pickSourceFile(pkgRoot);
  if (!src) {
    console.error('Could not locate qrcodejs build in package. Checked common locations.');
    process.exit(1);
  }

  const destDir = path.join(process.cwd(), 'vendor');
  const dest = path.join(destDir, 'qrcode.min.js');
  ensureDirSync(destDir);

  fs.copyFileSync(src, dest);
  console.log(`Copied ${path.relative(process.cwd(), src)} -> ${path.relative(process.cwd(), dest)}`);
}

main();
