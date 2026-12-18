// Builds the static site into dist/ for Vercel and Firebase Hosting.
// Source layout (apps/web):
//   index.html, projects.html, resume.html
//   src/css, src/js
//   assets/frames, assets/images
// dist/ mirrors that layout exactly, so every path works the same locally and in production.

const fs = require('fs');
const path = require('path');

const webDir = __dirname;
const distDir = path.join(webDir, 'dist');

const HTML_FILES = ['index.html', 'projects.html', 'resume.html'];
const DIRS = ['src', 'assets'];

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const file of HTML_FILES) {
  fs.copyFileSync(path.join(webDir, file), path.join(distDir, file));
}

for (const dir of DIRS) {
  fs.cpSync(path.join(webDir, dir), path.join(distDir, dir), { recursive: true });
}

console.log(`[build] Wrote ${HTML_FILES.length} pages and ${DIRS.join(', ')}/ to dist/`);
