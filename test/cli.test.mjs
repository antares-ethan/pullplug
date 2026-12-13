import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../dist/scan.js';
import { render } from '../dist/report.js';

const cli =
  process.env.PULLPLUG_TEST_CLI ?? fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const cwd = await mkdtemp(join(tmpdir(), 'pullplug-test-'));
const servers = [];
after(async () => {
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
  }
  await rm(cwd, { recursive: true, force: true });
});

async function serve(handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

async function run(code, ...args) {
  const result = await promisify(execFile)(process.execPath, [cli, ...args], {
    cwd,
    timeout: 60000,
  }).then(
    (r) => ({ ...r, code: 0 }),
    (e) => e,
  );
  assert.equal(result.code, code, result.stderr || result.stdout || result.message);
  return result;
}

async function scan(code, url, name, ...args) {
  const { stdout } = await run(code, url, '--out', name, '--json', '--settle', '100', ...args);
  const report = JSON.parse(stdout);
  assert.equal(report.exitCode, code);
  assert.deepEqual(report, JSON.parse(await readFile(join(cwd, name, 'report.json'))));
  return report;
}

test('help, version, validation and redacted diagnostics', async () => {
  assert.match((await run(0, '-h')).stdout, /--check/);
  assert.equal((await run(0, '--version')).stdout.trim(), '0.1.0');
  for (const args of [
    ['file:///secret'],
    ['https://user:secret@localhost'],
    ['demo', '--limit', '21'],
    ['demo', '--timeout', 'oops'],
    ['demo', '--secret'],
    ['demo', '--check', ''],
  ]) {
    const result = await run(2, ...args);
    assert.doesNotMatch(result.stderr + result.stdout, /secret/);
    assert.match(result.stderr, /pullplug:/);
  }
});

test('demo runs real browser outages, preserves evidence and closes servers', async () => {
  const report = await scan(0, 'demo', 'demo');
  assert.equal(report.baseline.check, 'ready');
  assert.equal(report.repeat.check, 'ready');
  assert.equal(report.discovered, 3);
  assert.deepEqual(
    report.scenarios.map((s) => [s.name, s.outcome, s.evidence.hits, s.evidence.check]),
    [
      ['Analytics', 'blocked', 1, 'disabled'],
      ['Artwork', 'visual', 1, 'ready'],
      ['Metrics', 'unchanged', 1, 'ready'],
    ],
  );
  assert.ok(report.scenarios[1].changedPercent > 10);
  assert.equal(report.scenarios[2].changedPercent, 0);
  for (const item of [report.baseline, ...report.scenarios]) {
    await assert.rejects(fetch(item.origin, { signal: AbortSignal.timeout(1000) }));
  }

  const browser = await launch();
  try {
    const page = await browser.newPage({ offline: true });
    const scriptErrors = [];
    page.on('pageerror', (error) => scriptErrors.push(error));
    await page.goto(pathToFileURL(join(cwd, 'demo', 'index.html')).href);
    assert.match(await page.innerText('#evidence'), /disabled/);
    await page.getByRole('button', { name: /Artwork/ }).click();
    await page.locator('#split').click();
    await page.locator('#slider').press('ArrowRight');
    assert.equal(await page.locator('#slider').inputValue(), '51');
    assert.equal(await page.getAttribute('#after', 'src'), report.scenarios[1].evidence.file);
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(
        await page.evaluate(async () => {
          await Promise.all([...document.images].map((i) => i.decode()));
          return [...document.images].every((i) => i.naturalWidth === 1280);
        }),
        true,
      );
    }
    assert.deepEqual(scriptErrors, []);
  } finally {
    await browser.close();
  }
});

test('same hostname with distinct ports, no click, no POST, no private request data', async () => {
  let sideEffects = 0,
    requests = 0;
  const service = await serve((req, res) => {
    requests++;
    res.setHeader('Content-Type', 'text/javascript');
    res.end('document.querySelector("button").disabled=false;');
  });
  const origin = await serve((req, res) => {
    if (req.method !== 'GET' || req.url === '/clicked') sideEffects++;
    res.setHeader('Set-Cookie', 'secret=secret');
    res.setHeader('Content-Type', 'text/html');
    res.end(`<button disabled onclick="fetch('/clicked')">Go</button>
      <script src="${service}/secret?key=secret"></script>
      <script>fetch('/secret',{method:'POST',body:'secret'})</script>`);
  });
  const result = await scan(
    1,
    origin.slice(7) + '/secret?token=secret#secret',
    'isolated',
    '--check',
    'button',
  );
  assert.equal(requests, 2);
  assert.equal(sideEffects, 0);
  assert.ok(result.baseline.suppressed >= 1);
  assert.equal(result.scenarios.length, 1);
  assert.equal(result.scenarios[0].origin, service);
  assert.equal(result.scenarios[0].outcome, 'blocked');
  assert.doesNotMatch(
    JSON.stringify(result) + (await readFile(join(cwd, 'isolated', 'index.html'), 'utf8')),
    /secret/,
  );
  assert.doesNotMatch(render({ ...result, extra: '</script><img src=x>' }), /<\/script><img/);
});

test('existing output folder stays untouched', async () => {
  const before = await readdir(cwd);
  assert.match((await run(2, 'demo', '--out', '.')).stderr, /writable directory/);
  assert.deepEqual(await readdir(cwd), before);
});

test('failed baseline stops faults and reports the failed check', async () => {
  const url = await serve((_, res) => res.end('<button disabled>Unavailable</button>'));
  const result = await scan(2, url, 'failed', '--check', 'button');
  assert.equal(result.status, 'baseline-failed');
  assert.equal(result.baseline.check, 'disabled');
  assert.deepEqual(result.scenarios, []);
});

test('documents, failed resources and same-origin requests do not qualify', async () => {
  const external = await serve((req, res) => {
    if (req.url === '/bad') res.statusCode = 404;
    res.end('test');
  });
  const url = await serve((req, res) =>
    res.end(
      req.url === '/'
        ? `<iframe src="${external}/"></iframe><img src="${external}/bad"><script src="/local"></script>`
        : '',
    ),
  );
  assert.equal((await scan(2, url, 'none')).status, 'no-dependencies');
});

test('a disappearing dependency is missed even if the screenshot changes', async () => {
  let loads = 0;
  const external = await serve((_, res) => res.end('window.ok=true;'));
  const url = await serve((req, res) =>
    res.end(
      req.url === '/' && ++loads < 3
        ? `<script src="${external}/"></script>`
        : '<body style="background:red">',
    ),
  );
  const result = await scan(2, url, 'miss');
  assert.equal(result.scenarios[0].outcome, 'missed');
  assert.equal(result.scenarios[0].evidence.hits, 0);
  assert.ok(result.scenarios[0].changedPercent > 80);
});

test('a varying background is excluded and the origin limit is visible', async () => {
  let loads = 0;
  const a = await serve((_, res) => res.end(''));
  const b = await serve((_, res) => res.end(''));
  const url = await serve((req, res) =>
    res.end(
      req.url === '/'
        ? `<body style="background:${++loads % 2 ? 'red' : 'blue'}"><script src="${a}"></script><script src="${b}"></script>`
        : '',
    ),
  );
  const result = await scan(2, url, 'noise', '--limit', '1');
  assert.ok(result.noisePercent > 90);
  assert.equal(result.discovered, 2);
  assert.equal(result.scenarios.length, 1);
  assert.equal(result.scenarios[0].outcome, 'inconclusive');
  assert.equal(result.scenarios[0].evidence.check, 'skipped');
});

test('HTTP failure and navigation timeout give safe errors', async () => {
  const url = await serve((req, res) => {
    if (req.url.startsWith('/hang')) return;
    res.writeHead(503).end();
  });
  assert.match((await run(2, url + '/secret')).stderr, /HTTP 503/);
  const result = await run(2, url + '/hang?token=secret', '--timeout', '1000');
  assert.match(result.stderr, /timeout/);
  assert.doesNotMatch(result.stderr, /secret/);
});

test('fresh contexts isolate storage and a covered control fails actionability', async () => {
  const service = await serve((_, res) => res.end('document.querySelector("div").remove();'));
  const url = await serve((_, res) =>
    res.end(`<button>Go</button>
    <div style="position:fixed;inset:0;background:transparent"></div>
    <script>if(localStorage.first)document.querySelector("button").disabled=true;
    localStorage.first=1;</script><script src="${service}"></script>`),
  );
  const result = await scan(1, url, 'covered', '--check', 'button');
  assert.equal(result.repeat.check, 'ready');
  assert.equal(result.scenarios[0].evidence.check, 'not-actionable');
  assert.ok(result.scenarios[0].changedPercent < result.visualThreshold);
});

test('a hidden or missing selector is not a passing baseline', async () => {
  const url = await serve((_, res) => res.end('<main>Nothing here</main>'));
  const result = await scan(2, url, 'missing', '--check', '#download');
  assert.equal(result.baseline.check, 'missing');
  assert.equal(result.status, 'baseline-failed');
});

test('a partial noisy region does not trigger a visual change', async () => {
  const service = await serve((_, res) => res.end(''));
  let loads = 0;
  const url = await serve((req, res) =>
    res.end(
      req.url === '/'
        ? `<div style="height:150px;background:${++loads === 1 ? 'blue' : loads === 2 ? 'red' : 'green'}"></div><script src="${service}"></script>`
        : '',
    ),
  );
  const result = await scan(0, url, 'masked');
  assert.ok(result.noisePercent > 12);
  assert.equal(result.scenarios[0].changedPercent, 0);
  assert.equal(result.scenarios[0].outcome, 'unchanged');
});
