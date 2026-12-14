#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const root = fileURLToPath(new URL('..', import.meta.url));
const cli = join(root, 'dist', 'cli.js');
const siteDir = join(root, 'site');
const repoUrl = 'https://github.com/antares-ethan/pullplug';

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" fill="none" stroke="#ffbf54" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect width="28" height="28" rx="6" fill="#101316" stroke="none"/><g transform="translate(3 3) scale(0.7857)"><path d="M14 7l5-5m1 11 5-5M10 6l12 12m-2-2-4 4a6 6 0 0 1-8-9l4-3M7 20l-5 5"/></g></svg>\n`;

function replaceOnce(source, target, replacement, label) {
  const index = source.indexOf(target);
  assert.notEqual(index, -1, `Expected ${label} in generated report HTML`);
  assert.equal(source.indexOf(target, index + target.length), -1, `Ambiguous ${label} in generated report HTML`);
  return source.slice(0, index) + replacement + source.slice(index + target.length);
}

const work = await mkdtemp(join(tmpdir(), 'pullplug-pages-'));
const demoOut = join(work, 'demo');

try {
  await promisify(execFile)(process.execPath, [cli, 'demo', '--out', demoOut], {
    cwd: root,
    timeout: 60000,
  });

  const report = JSON.parse(await readFile(join(demoOut, 'report.json'), 'utf8'));
  assert.deepEqual(
    report.scenarios.map((s) => [s.name, s.outcome, s.evidence?.hits, s.evidence?.check]),
    [
      ['Analytics', 'blocked', 1, 'disabled'],
      ['Artwork', 'visual', 1, 'ready'],
      ['Metrics', 'unchanged', 1, 'ready'],
    ],
  );

  let html = await readFile(join(demoOut, 'index.html'), 'utf8');
  html = replaceOnce(
    html,
    '<title>Pullplug · Outage report</title>',
    '<meta name="description" content="Pullplug live interactive demo: cut off one external dependency at a time and compare screenshots and control readiness.">\n' +
      '<link rel="icon" href="favicon.svg" type="image/svg+xml">\n' +
      '<title>Pullplug · Live interactive demo</title>',
    'title tag',
  );
  html = replaceOnce(
    html,
    'footer{border-top:1px solid var(--line);padding:18px 0 28px}a{color:var(--gold)}',
    'footer{border-top:1px solid var(--line);padding:18px 0 28px}a{color:var(--gold)}\n' +
      '.meta{display:flex;align-items:center;gap:12px;flex-wrap:wrap}\n' +
      '.repo{font:13px/1.5 ui-monospace,Consolas,monospace;color:var(--muted);text-decoration:none;border:1px solid var(--line);border-radius:6px;padding:4px 10px;white-space:nowrap;transition:color .15s,border-color .15s,background .15s}\n' +
      '.repo:hover{color:var(--gold);border-color:var(--gold);background:#202327}',
    'footer CSS rule',
  );
  html = replaceOnce(
    html,
    '<code id="site"></code></header>',
    `<div class="meta"><code id="site"></code><a class="repo" href="${repoUrl}" rel="noopener">GitHub ↗</a></div></header>`,
    'header site block',
  );
  html = replaceOnce(
    html,
    "put('mode',report.demo ? 'Offline demo' : 'Local run');",
    "put('mode',report.demo ? 'Interactive demo' : 'Local run');",
    'mode label',
  );
  if (!html.endsWith('\n')) html += '\n';

  await rm(siteDir, { recursive: true, force: true });
  await mkdir(siteDir, { recursive: true, mode: 0o755 });

  const assets = [
    'baseline.png',
    'repeat.png',
    'fault-1.png',
    'fault-2.png',
    'fault-3.png',
    'report.json',
  ];
  for (const file of assets) {
    const dest = join(siteDir, file);
    await copyFile(join(demoOut, file), dest);
    await chmod(dest, 0o644);
  }
  await writeFile(join(siteDir, 'index.html'), html, { mode: 0o644 });
  await writeFile(join(siteDir, 'favicon.svg'), faviconSvg, { mode: 0o644 });
  await writeFile(join(siteDir, '.nojekyll'), '', { mode: 0o644 });

  console.log(`Built GitHub Pages demo bundle in ${siteDir}`);
} finally {
  await rm(work, { recursive: true, force: true });
}
