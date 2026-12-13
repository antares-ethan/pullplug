#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { demo } from './demo.js';
import { launch, scan, Problem } from './scan.js';
import { render } from './report.js';

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const help = `Pullplug ${version}  /  Pull the plug. See what breaks.

  pullplug demo
  pullplug localhost:3000 --check '#download'
  pullplug https://app.example --out results --json

  --check CSS      Trial click on a single control (no click issued)
  --out DIR        New report folder (default pullplug-XXXXXX)
  --limit N        Test 1–20 external origins (default 8)
  --timeout MS     Navigation timeout 1000–60000 (default 15000)
  --settle MS      Delay after load 0–10000 (default 350)
  --json           Print only report JSON to stdout
  -h, --help       Show usage
  -v, --version    Show version

Only test authorized, safe pages. Real loads can have side effects.
Screenshots may contain sensitive data. Review before sharing.
Exit 0 complete (includes demo), 1 control regression, 2 error or inconclusive.`;

function bounded(input: string, min: number, max: number, option: string) {
  if (!/^\d+$/.test(input) || +input < min || +input > max) {
    throw new Problem(`Use --${option} with an integer from ${min} to ${max}.`);
  }
  return +input;
}

function target(input: string) {
  try {
    if (/[\\\s]/.test(input)) throw Error();
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'http://' + input);
    if (
      /^[a-z][\w+.-]*:/i.test(input) &&
      !/^https?:\/\//i.test(input) &&
      !/^[\w.-]+:\d+([/?#]|$)/.test(input)
    )
      throw Error();
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || input.startsWith('/'))
      throw Error();
    return url.href;
  } catch {
    throw new Problem('Expected HTTP(S) URL or host[:port] without credentials.');
  }
}

async function output(name?: string) {
  try {
    if (name === undefined) return await mkdtemp('pullplug-');
    if (!name.trim() || /[\x00-\x1f]/.test(name)) throw Error();
    await mkdir(dirname(name), { recursive: true, mode: 0o700 });
    await mkdir(name, { mode: 0o700 });
    return name;
  } catch {
    throw new Problem('Cannot create report. Use --out with a new, writable directory.');
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      json: { type: 'boolean' },
      out: { type: 'string' },
      check: { type: 'string' },
      limit: { type: 'string', default: '8' },
      timeout: { type: 'string', default: '15000' },
      settle: { type: 'string', default: '350' },
    },
  });
  if (values.version) return console.log(version);
  if (values.help || !process.argv.slice(2).length) return console.log(help);
  if (positionals.length !== 1 || !positionals[0] || values.check?.trim() === '') {
    throw new Problem('Supply one target and a nonempty --check if used. See --help.');
  }
  const [input] = positionals;
  const options = {
    limit: bounded(values.limit, 1, 20, 'limit'),
    timeout: bounded(values.timeout, 1000, 60000, 'timeout'),
    settle: bounded(values.settle, 0, 10000, 'settle'),
  };
  const isDemo = input === 'demo';
  if (isDemo && values.check !== undefined)
    throw new Problem('Demo uses --check #download. Omit --check or specify a URL.');
  const url = isDemo ? '' : target(input);
  const browser = await launch();
  let fixture;
  try {
    const out = await output(values.out);
    if (isDemo)
      fixture = await demo().catch(() => {
        throw new Problem('Cannot start demo. Allow local loopback servers.');
      });
    if (!values.json)
      console.log(`⚡ Pullplug ${version}  /  ${isDemo ? 'Offline demo' : new URL(url).origin}`);
    const report = await scan(browser, {
      ...options,
      out,
      url: fixture?.url ?? url,
      labels: fixture?.labels,
      check: isDemo ? '#download' : values.check,
    });
    const json = JSON.stringify(report, null, 2);
    for (const [file, content] of [
      ['report.json', json + '\n'],
      ['index.html', render(report)],
    ]) {
      await writeFile(join(out, file), content, { flag: 'wx', mode: 0o600 });
    }
    process.exitCode = report.exitCode;
    if (values.json) return console.log(json);
    const { baseline, repeat, scenarios, status } = report;
    console.log(
      `  baseline ×2    ${baseline.check} / ${repeat.check}   ·   ${report.noisePercent}% noise`,
    );
    for (const { outcome, name, evidence, changedPercent, reason } of scenarios) {
      const proof = evidence
        ? `${evidence.hits} hit(s)   ${evidence.check}   Δ ${changedPercent?.toFixed(3) ?? '?'}%`
        : '';
      console.log(`  ${outcome.padEnd(14)} ${name.padEnd(14)} ${proof} ${reason ?? ''}`.trimEnd());
    }
    console.log(`  ${status}   ·   ${scenarios.length}/${report.discovered} origins tested`);
    if (status === 'baseline-failed')
      console.log('  Check --check selector, redirects or --settle before retrying.');
    if (status === 'no-dependencies')
      console.log('  No successful external resources. Check the target or increase --settle.');
    if (status === 'incomplete')
      console.log('  Check timing, redirects and failed captures in the report.');
    if (isDemo) console.log('  Demo injects an intentional control failure.');
    console.log(`  → ${join(out, 'index.html')}   ·   Review screenshots before sharing.`);
  } finally {
    fixture?.close();
    await browser.close();
  }
}

main().catch((error) => {
  process.exitCode = 2;
  const message =
    error instanceof Problem
      ? error.message
      : String(error.code).startsWith('ERR_PARSE_ARGS')
        ? 'Invalid arguments. See --help.'
        : 'Run failed. Check browser availability, page stability and output permissions.';
  console.error('pullplug: ' + message);
});
