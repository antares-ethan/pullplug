import { chromium, errors, type Browser, type Page, type Request } from 'playwright-core';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const viewport = { width: 1280, height: 800 };
const visualThreshold = 0.1;
export class Problem extends Error {}

export async function launch() {
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, timeout: 12000 });
    } catch {
      /* Try the next installed browser. */
    }
  }
  throw new Problem(
    'Cannot launch Chromium, Chrome or Edge. Run npx --yes playwright-core@1.65.1 install chromium and check OS dependencies.',
  );
}

type Check = 'skipped' | 'ready' | 'disabled' | 'missing' | 'ambiguous' | 'not-actionable';
type Options = {
  url: string;
  check?: string;
  out: string;
  limit: number;
  timeout: number;
  settle: number;
  labels?: Map<string, string>;
};

async function trial(page: Page, selector?: string): Promise<Check> {
  if (!selector) return 'skipped';
  const target = page.locator('css=' + selector);
  try {
    await target.click({ trial: true, timeout: 1500 });
    return 'ready';
  } catch (error) {
    let count;
    try {
      count = await target.count();
    } catch {
      throw new Problem('Cannot evaluate --check. Supply one valid CSS selector on a stable page.');
    }
    if (count > 1) return 'ambiguous';
    if (!(error instanceof errors.TimeoutError)) {
      throw new Problem('Trial failed. Check CSS syntax and page stability.');
    }
    if (!count) return 'missing';
    if (await target.isDisabled({ timeout: 300 }).catch(() => false)) return 'disabled';
    return 'not-actionable';
  }
}

function eligible(request: Request) {
  return (
    request.resourceType() !== 'document' &&
    /^(GET|HEAD)$/.test(request.method()) &&
    /^https?:/.test(request.url())
  );
}

async function capture(browser: Browser, opts: Options, file: string, block?: string) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    acceptDownloads: false,
    locale: 'en-US',
    timezoneId: 'UTC',
  });
  const dependencies = new Map<string, Set<string>>();
  let documentStatus = 0;
  let hits = 0;
  let suppressed = 0;
  try {
    // Route both controls too. Playwright disables HTTP caching when routing.
    await context.route('**/*', async (route) => {
      const request = route.request();
      if (!/^(GET|HEAD)$/.test(request.method())) {
        suppressed++;
        return route.abort('blockedbyclient');
      }
      if (block && eligible(request) && new URL(request.url()).origin === block) {
        await route.abort('failed');
        hits++;
        return;
      }
      await route.continue();
    });
    const page = await context.newPage();
    page.on('response', (response) => {
      const req = response.request();
      if (req.isNavigationRequest() && req.frame() === page.mainFrame())
        documentStatus = response.status();
      if (!response.ok() || !eligible(req)) return;
      const key = new URL(req.url()).origin;
      if (!dependencies.has(key)) dependencies.set(key, new Set());
      dependencies.get(key)!.add(req.resourceType());
    });
    const response = await page.goto(opts.url, { waitUntil: 'load', timeout: opts.timeout });
    if (!response?.ok())
      throw new Problem(
        'Document failed (HTTP ' +
          (response?.status() ?? 'unknown') +
          '). Check the target and access.',
      );
    await page.waitForTimeout(opts.settle);
    const check = await trial(page, opts.check);
    const png = await page.screenshot({ animations: 'disabled', caret: 'hide', timeout: 5000 });
    const origin = new URL(page.url()).origin;
    if (!/^https?:/.test(origin)) throw new Problem('Page left HTTP(S). Check redirects.');
    dependencies.delete(origin);
    const result = { origin, check, file, hits, suppressed };
    await writeFile(join(opts.out, file), png, { flag: 'wx', mode: 0o600 });
    return { result, dependencies, png };
  } catch (error) {
    if (error instanceof Problem) throw error;
    if (documentStatus >= 400)
      throw new Problem(
        'Document failed (HTTP ' + documentStatus + '). Check the target and access.',
      );
    throw new Problem('Page load or capture failed. Check URL, server, TLS and --timeout.');
  } finally {
    await context.close();
  }
}

type Capture = Awaited<ReturnType<typeof capture>>;
type Outcome = 'blocked' | 'visual' | 'unchanged' | 'missed' | 'inconclusive';
type Scenario = {
  origin: string;
  name: string;
  types: string[];
  outcome: Outcome;
  evidence?: Capture['result'];
  changedPercent?: number;
  reason?: string;
};

function ready(control: Capture) {
  return ['ready', 'skipped'].includes(control.result.check);
}

// Decode only browser-produced screenshots in a separate, empty context.
async function compare(page: Page, images: Buffer[]) {
  return page.evaluate(
    async (urls) => {
      const frames = await Promise.all(
        urls.map(async (url) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          return ctx.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      const [a, b, fault] = frames;
      let noisy = 0,
        changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        const differs = (x: Uint8ClampedArray, y: Uint8ClampedArray) =>
          Math.abs(x[i] - y[i]) > 24 ||
          Math.abs(x[i + 1] - y[i + 1]) > 24 ||
          Math.abs(x[i + 2] - y[i + 2]) > 24;
        if (differs(a, b)) noisy++;
        else if (fault && differs(a, fault) && differs(b, fault)) changed++;
      }
      const percent = (n: number) => Number(((400 * n) / a.length).toFixed(5));
      return { noisy: percent(noisy), changed: percent(changed) };
    },
    images.map((buffer) => 'data:image/png;base64,' + buffer.toString('base64')),
  );
}

export async function scan(browser: Browser, opts: Options) {
  const first = await capture(browser, opts, 'baseline.png');
  const second = await capture(browser, opts, 'repeat.png');
  const baseline = first.result;
  const repeat = second.result;
  const scenarios: Scenario[] = [];
  const viewer = await browser.newPage();
  try {
    const controls = [first.png, second.png];
    const { noisy } = await compare(viewer, controls);
    const found = [...first.dependencies].sort(([a], [b]) => a.localeCompare(b));
    if (opts.labels) {
      const order = [...opts.labels.keys()];
      found.sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
    }
    const metadata = {
      schemaVersion: 1,
      demo: !!opts.labels,
      viewport,
      visualThreshold,
      settleMs: opts.settle,
      timeoutMs: opts.timeout,
      baseline,
      repeat,
      noisePercent: noisy,
      discovered: found.length,
      scenarios,
    };
    if (!ready(first) || !ready(second) || baseline.origin !== repeat.origin) {
      return { ...metadata, status: 'baseline-failed', exitCode: 2 };
    }
    if (!found.length) return { ...metadata, status: 'no-dependencies', exitCode: 2 };

    for (const [origin, types] of found.slice(0, opts.limit)) {
      const row: Scenario = {
        origin,
        name: opts.labels?.get(origin) ?? origin,
        types: [...types].sort(),
        outcome: 'inconclusive',
      };
      scenarios.push(row);
      try {
        const fault = await capture(browser, opts, `fault-${scenarios.length}.png`, origin);
        row.evidence = fault.result;
        row.changedPercent = (await compare(viewer, [...controls, fault.png])).changed;
        if (!fault.result.hits) row.outcome = 'missed';
        else if (baseline.origin !== fault.result.origin) row.reason = 'Page origin changed';
        else if (!ready(fault)) row.outcome = 'blocked';
        else if (noisy >= 50) row.reason = 'At least half the baseline pixels are unstable';
        else row.outcome = row.changedPercent >= visualThreshold ? 'visual' : 'unchanged';
      } catch (err) {
        row.reason = err instanceof Problem ? err.message : 'Capture or comparison failed';
      }
    }
    const incomplete = scenarios.some((row) => ['missed', 'inconclusive'].includes(row.outcome));
    const blocked = scenarios.some((row) => row.outcome === 'blocked');
    const status = incomplete ? 'incomplete' : blocked ? 'regression' : 'complete';
    return { ...metadata, status, exitCode: incomplete ? 2 : blocked && !opts.labels ? 1 : 0 };
  } finally {
    await viewer.close();
  }
}

export type Report = Awaited<ReturnType<typeof scan>>;
