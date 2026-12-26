# Pullplug

**Pull the plug. See what breaks.** What happens to your download button when analytics goes down?

Pullplug loads your page in a local Chromium browser, cuts off one observed external origin at a time and compares screenshots and control readiness. No cloud account, API key or network configuration.

**[Live Interactive Demo](https://antares-ethan.github.io/pullplug/)** · [中文快速开始](README.zh-CN.md) · [Full-size report screenshot](docs/report.png) · [Release & checksum](https://github.com/antares-ethan/pullplug/releases/tag/v0.1.0) · [CI](https://github.com/antares-ethan/pullplug/actions/workflows/ci.yml)

## Try the demo

Preview a real report right in your browser with the **[Live Interactive Demo](https://antares-ethan.github.io/pullplug/)**, or generate one locally with **Node.js 22+** and Chrome, Edge or matching Playwright Chromium in a writable folder.

```sh
npx --yes https://github.com/antares-ethan/pullplug/releases/download/v0.1.0/pullplug-0.1.0.tgz demo
```

Open the printed `index.html`. Pick an outage, select **Compare** and drag the slider. Keep the folder together to view it offline.

![Real demo report showing a disabled download button, a missing landscape and an unaffected page](docs/demo.gif)

The demo serves an original wallpaper page and three dependencies on four loopback ports. Analytics accidentally gates the button. Blocking the image changes the view. Losing the metrics script has no detected effect. The expected regression exits **0** in demo mode. The button is a fixture with no download attached.

The first command downloads a GitHub Release and its dependency. Pullplug isn't published to npm. Once installed, the demo needs only loopback access. No browser is installed silently. If launch fails, install the matching browser explicitly.

```sh
npx --yes playwright-core@1.65.1 install chromium
```

On Linux runners missing system libraries, use `install --with-deps chromium`. Pullplug tries Playwright's Chromium headless shell, then stable Chrome and Edge.

## Check your app

Install from the [release](https://github.com/antares-ethan/pullplug/releases/tag/v0.1.0) in a project. Use a safe, authorized test environment.

```sh
npm install -D https://github.com/antares-ethan/pullplug/releases/download/v0.1.0/pullplug-0.1.0.tgz
npx pullplug localhost:3000 --check '#download'
npx pullplug http://localhost:3000 --check '#download' --out outage-run --json
```

| Option | Behavior |
| --- | --- |
| `--check CSS` | Trial click on a single matching control, with a 1.5 s actionability budget. Omit for visual tests only. |
| `--out DIR` | Create a new folder. Defaults to `pullplug-XXXXXX`. Existing folders are refused. |
| `--json` | Print the same structured report as `report.json` on stdout. Fatal errors go to stderr and may leave a partial folder. |
| `--limit N` | First 8 eligible origins sorted by origin, configurable from 1 to 20. Check `discovered` against `scenarios.length` for coverage. |
| `--timeout MS` | Per-navigation load timeout, 15000 by default, 1000–60000. |
| `--settle MS` | Delay after load, 350 by default, 0–10000. Increase for late resources. |
| `--help` / `--version` | Usage or version. |

### Read the evidence

Each pass uses a fresh 1280 × 800 context with service workers blocked, HTTP cache disabled by routing, reduced motion, a fixed locale and UTC. The first load selects HTTP(S) GET/HEAD subresources with 2xx responses outside the final page origin. Scheme, host and port must match exactly. Documents including iframes are excluded. The repeat load checks baseline readiness and identifies unstable pixels.

| Exit | Meaning |
| --- | --- |
| 0 | Selected scenarios completed. `visual` and `unchanged` are observations. Demo allows its expected failure. |
| 1 | `blocked`. The control passed both baselines and failed a trial with an interception. Inspect `evidence.check` for disabled, missing, ambiguous or not-actionable. |
| 2 | Invalid arguments, load or output error, `baseline-failed`, `no-dependencies` or `incomplete`. Includes zero-hit `missed` and `inconclusive` results. Takes precedence over 1. |

Each row lists actual aborted requests in `evidence.hits`. A trial can scroll and hover but **never issues the click**. It cannot prove that a handler, download or transaction works. A visually identical page can still have a blocked control.

A pixel differs when any RGB channel differs by more than 24. Pixels that differed between controls are excluded. A `visual` result requires at least 0.1% of the viewport to differ from both controls. At 50% or more baseline noise visual results are inconclusive. Dynamic content, timing and trial-induced scrolling can still affect results. Reproduce suspicious changes before assigning cause.

### CI

Commit the dev dependency and lockfile. After `npm ci` and starting your test server, add these steps to a Linux job.

```yaml
- run: npx playwright-core install --with-deps --only-shell chromium
- name: Check download readiness under outages
  run: npx pullplug localhost:3000 --check '#download' --out outage-run --json
```

The shell propagates exit codes. Review `outage-run/report.json` and screenshots locally before sharing. See [our browser tests](.github/workflows/ci.yml).

## Install as an Agent Skill

```sh
npx skills add antares-ethan/pullplug --skill pullplug
```

## Scope and privacy

- Only run against pages you have permission to test. Loads are real and repeated. Pullplug blocks routed methods other than GET and HEAD on every pass. This can change app behavior. Page scripts, GETs, redirects, hover events and sockets can still cause side effects. Use disposable data and a trusted environment.
- Interception stays inside the browser. Redirect hops may escape routing. WebSockets, same-origin proxies, post-click flows and late resources can fall outside coverage. Zero hits never count as success. This simulates aborted requests, not high latency or specific server responses.
- Reports store origins, resource types, counts, checks and PNGs. They omit selectors, URL paths, queries, fragments, request bodies, headers and cookies. URL credentials are rejected. **Origins, screenshots and shell history can contain secrets.** Keep artifacts private. Pullplug sends no telemetry.

[Contributing and running from source](CONTRIBUTING.md) · [MIT](LICENSE)
