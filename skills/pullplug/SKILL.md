---
name: pullplug
description: "Test how a web app behaves when third-party scripts, APIs, CDNs, fonts, or analytics fail by simulating external dependency outages locally in Chromium and comparing screenshots and control readiness. Use for offline/degraded-mode resilience checks, third-party outage testing, and diagnosing what breaks when an external origin is unreachable (模拟第三方依赖失效、断网降级排查、外链挂了怎么降级、检查第三方脚本/CDN/埋点挂掉后页面与按钮是否可用)."
license: MIT
---

# Pullplug

Pullplug loads a web page in a local Chromium browser, blocks one discovered external HTTP(S) origin at a time, and reports control actionability regressions and pixel diffs in an offline HTML + JSON report.

## When to use

- Testing how a web app degrades when third-party scripts, analytics, fonts, images, CDNs, or cross-origin APIs fail.
- Checking whether a critical button or control (`--check CSS`) becomes disabled, missing, ambiguous, or covered when an external dependency cannot load.
- Auditing visual fallbacks and layout stability under single-origin outages before shipping or in CI.

Do **not** use Pullplug for:
- Testing same-origin endpoints, iframe documents, WebSockets, or post-click multi-step flows (Pullplug only intercepts cross-origin HTTP(S) `GET`/`HEAD` non-document subresources on initial load).
- Simulating slow/high-latency responses or specific HTTP error codes (Pullplug aborts matched requests with a network failure).
- Proving that a click handler, download, or checkout actually completes (`--check` performs a Playwright trial click only and never clicks).

## Prerequisites

- **Node.js 22+** and a local Chromium, Chrome, or Edge installation.
- Pullplug is distributed via GitHub Releases rather than npm. Run it using whichever form applies in the workspace:
  - Installed in a project (`devDependencies`): `npx pullplug ...`
  - From a local repo checkout (after `npm run build`): `node dist/cli.js ...`
  - Quick demo directly from the release tarball:
    ```sh
    npx --yes https://github.com/antares-ethan/pullplug/releases/download/v0.1.0/pullplug-0.1.0.tgz demo
    ```
- Pullplug tries Playwright's Chromium headless shell, then stable Chrome and Edge. If browser launch fails, install the matching browser explicitly:
  ```sh
  npx --yes playwright-core@1.65.1 install chromium
  ```
  On Linux environments missing system libraries, run `npx --yes playwright-core@1.65.1 install --with-deps chromium` (or add `--only-shell` in CI).

## Verified CLI Usage

```sh
pullplug demo [--out DIR] [--limit N] [--timeout MS] [--settle MS] [--json]
pullplug <url-or-host[:port]> [--check CSS] [--out DIR] [--limit N] [--timeout MS] [--settle MS] [--json]
```

### Flags and Options

| Flag | Behavior |
| --- | --- |
| `--check CSS` | Run a Playwright trial click (`1500` ms actionability budget) against a single CSS selector. May scroll and hover, **never issues a click**. Omit for visual-only checks. Do not pass `--check` with `demo` (demo always uses `#download`). |
| `--out DIR` | Path to a **new**, writable output directory (default: `pullplug-XXXXXX`). Fails with exit code `2` if `DIR` already exists. |
| `--limit N` | Maximum external origins to test, sorted by origin: integer `1`–`20` (default `8`). Compare `discovered` vs `scenarios.length` in `report.json` to check coverage. |
| `--timeout MS` | Per-navigation `load` timeout in ms: integer `1000`–`60000` (default `15000`). |
| `--settle MS` | Wait delay after `load` in ms: integer `0`–`10000` (default `350`). Increase if late-loaded resources are missed. |
| `--json` | Print only the structured `report.json` payload to stdout. Fatal errors go to stderr (`pullplug: ...`). |
| `-h`, `--help` | Show CLI usage. |
| `-v`, `--version` | Show CLI version. |

Target input rules:
- Accepts an HTTP(S) URL or `host[:port]` (defaults to `http://` when no scheme is given).
- Rejects non-HTTP(S) schemes, whitespace/backslashes, leading `/`, and URLs containing embedded username/password credentials.

## Recommended Workflow

1. **Sanity-check the environment (optional):** Run `pullplug demo --out pullplug-demo --json` to confirm Chromium launches cleanly. The built-in 4-port loopback fixture tests three origins (`Analytics` -> `blocked`, `Artwork` -> `visual`, `Metrics` -> `unchanged`) and exits `0`.
2. **Run against the user's local or authorized test URL:**
   ```sh
   npx pullplug localhost:3000 --check '#download' --out outage-run --json
   ```
   Choose a fresh `--out` directory for each run and pass `--json` when parsing results programmatically.
3. **Inspect the output directory:**
   - `report.json` (`schemaVersion: 1`): complete machine-readable report.
   - `index.html`: offline self-contained report viewer with **Baseline**, **Compare** (drag slider), and **Outage** views. Keep the directory intact so relative PNGs load.
   - `baseline.png`, `repeat.png`, and `fault-1.png` ... `fault-N.png`: 1280×800 screenshots captured with `reducedMotion: 'reduce'`, `serviceWorkers: 'block'`, disabled HTTP cache, `en-US` locale, and `UTC` timezone.
4. **Interpret status, scenario outcomes, and exit codes:**

   | Exit | Meaning |
   | --- | --- |
   | `0` | Selected scenarios completed (`status: "complete"`, or `demo` with its intentional `blocked` regression). `visual` and `unchanged` do not fail CI. |
   | `1` | Control regression (`status: "regression"`): at least one scenario is `blocked` (control was `ready` in both baselines, interception had `hits > 0`, and trial failed). |
   | `2` | Invalid arguments, launch/load/output failure, `baseline-failed`, `no-dependencies`, or `incomplete` (any scenario is `missed` or `inconclusive`). Exit `2` takes precedence over `1`. |

   Scenario `outcome` values:
   - `blocked`: Control failed actionability under interception. Check `evidence.check` (`disabled`, `missing`, `ambiguous`, or `not-actionable`) and `evidence.hits`. Note: a visually identical page can still be `blocked`.
   - `visual`: Control stayed `ready` (or `skipped`), `noisePercent < 50`, and `changedPercent >= 0.1` (RGB channel diff > 24 outside unstable baseline pixels). Inspect `baseline.png` vs `fault-N.png` to confirm whether the visual degradation is acceptable or broken.
   - `unchanged`: Interception hit (`hits > 0`), control remained ready (or skipped), and visual change stayed below `0.1%`.
   - `missed`: `evidence.hits === 0` (the dependency was not requested again on that pass). Never treat zero hits as safe.
   - `inconclusive`: Capture/comparison failed, page origin changed during the pass, or `noisePercent >= 50` (too much baseline instability for visual diffing). Check `reason`.

5. **Troubleshoot non-complete runs:**
   - `baseline-failed`: Verify `--check` matches exactly one visible, enabled element in both baselines, check redirects, or increase `--settle`.
   - `no-dependencies`: No eligible cross-origin 2xx `GET`/`HEAD` subresources were observed in the first load. Confirm external origins actually load on initial render or raise `--settle`.
   - `incomplete`: Inspect `reason` and `evidence.hits` in `report.json`, check dynamic content / baseline noise (`noisePercent`), or raise `--timeout` / `--settle`.
   - `discovered > scenarios.length`: Raise `--limit` (up to `20`) to test additional origins.
6. **Verify fixes:** After decoupling critical controls from optional third-party origins or adding graceful fallbacks, re-run Pullplug into a new `--out` directory and confirm the regression clears.

## Safety and Privacy Boundaries

- **Authorized local/test targets only:** Run Pullplug only against local development servers or explicitly authorized staging/test URLs using disposable test data. Never run it against production sites or third-party sites without permission.
- **Side-effect awareness:** Pullplug performs real, repeated page loads (2 baselines + up to `limit` fault passes). It aborts routed non-`GET`/`HEAD` requests (`suppressed` count in `report.json`), which can alter app behavior, while scripts, `GET` requests, redirects, hover events, and WebSockets can still trigger side effects.
- **No access-control or CAPTCHA bypass:** Never use Pullplug or surrounding automation to bypass authentication, paywalls, access controls, anti-bot challenges, or CAPTCHAs. Never embed credentials in URLs.
- **Artifact hygiene:** Reports intentionally omit CSS selectors, URL paths, query strings, fragments, request bodies, headers, and cookies, but **origins, screenshots, and shell history can still contain secrets or sensitive UI data**. Keep report folders private and review screenshots before sharing.
