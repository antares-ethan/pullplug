# Contributing

Use Node.js 22+ and a clean working tree. Chrome or Edge works locally. To match CI, install Chromium explicitly.

```sh
npm ci
npx playwright-core install chromium
npm test
node dist/cli.js demo
npm pack
```

Tests launch real browsers against ephemeral loopback servers. Use local fixtures, include a failing case for behavior changes and verify the report on desktop and narrow screens. Please keep dependencies small and document changes to JSON, exit codes and privacy behavior.

For bug reports include the OS, browser, Node and Pullplug versions, a minimal local reproduction and the expected outcome. Remove sensitive origins, paths, screenshots and tokens. Open a pull request against main with your changes and the commands you ran.
