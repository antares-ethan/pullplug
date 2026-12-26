# Pullplug 中文快速开始

拔掉一项外部依赖，看看页面哪里坏了。Pullplug 用本机 Chromium 逐个模拟资源请求失败，记录真实拦截次数、截图变化和控件可操作性。无需 API key 或云端账号。

**[在线交互演示（Live Interactive Demo）](https://antares-ethan.github.io/pullplug/)** · [English README](README.md) · [Release 与校验和](https://github.com/antares-ethan/pullplug/releases/tag/v0.1.0)

## 先跑演示

可以直接在浏览器中打开 **[在线交互演示](https://antares-ethan.github.io/pullplug/)** 体验真实报告，或在本地使用 Node.js 22+ 和本机 Chrome、Edge 或匹配的 Playwright Chromium 在可写目录运行以下命令。

```sh
npx --yes https://github.com/antares-ethan/pullplug/releases/download/v0.1.0/pullplug-0.1.0.tgz demo
```

首用从 [GitHub Release](https://github.com/antares-ethan/pullplug/releases/tag/v0.1.0) 下载包并安装依赖，项目没有发布到 npm。找不到浏览器时，请显式运行 `npx --yes playwright-core@1.65.1 install chromium`。Linux 缺少系统依赖时使用 `install --with-deps chromium`。

打开终端输出的 `index.html`，选择场景，点击 **Compare** 拖动滑块。保留同目录图片即可离线查看。

![真实浏览器生成的报告](docs/report.png)

演示只使用本机四个端口。统计脚本失效会让下载按钮禁用，图片失效只改变画面，非关键脚本失效没有检测到变化。演示故意包含故障，正常跑完退出码为 0。按钮只用于检测，没有绑定真实下载。

## 检查自己的测试页面

```sh
npm install -D https://github.com/antares-ethan/pullplug/releases/download/v0.1.0/pullplug-0.1.0.tgz
npx pullplug localhost:3000 --check '#download' --out outage-run --json
```

- `--check` 使用唯一 CSS 选择器，检查浏览器是否能执行点击。检查可能触发滚动和悬停，不实际点击，无法证明下载或交易成功。省略时只检查画面。
- `--out` 必须是新目录，省略时自动创建。`--json` 在标准输出打印同目录 `report.json` 的内容。致命错误写入标准错误流，可能留下部分文件。
- 首轮仅选取成功返回 2xx 的跨来源 GET/HEAD 子资源，排除文档，协议、主机和端口精确匹配。每轮独立上下文，禁用 HTTP 缓存，阻止 Service Worker。`--limit` 默认 8，最多 20。加载超时 `--timeout` 默认 15000 毫秒。延迟请求可增大 `--settle`，默认 350 毫秒。
- 两次基线之间不稳定的像素会被排除。视觉变化阈值为视口的 0.1%。基线噪声达到 50% 时视觉结果无法判断。动态内容仍可能产生误报，请结合截图复核。
- 退出码 **0** 表示选定场景完成，视觉变化不阻断 CI。**1** 表示两轮基线可操作、拦截命中后控件不可操作。**2** 表示错误、基线异常、无依赖、未命中或无法判断，优先于 1。详见 [CI 示例和完整说明](README.md#ci)。

仅测试获授权且允许重复加载的安全页面。工具在浏览器本地拦截，阻止路由捕获到的非 GET/HEAD 方法，可能影响应用行为。脚本、GET 请求、重定向和 WebSocket 仍可能产生副作用。重定向后续请求、同源代理和较晚加载的资源可能漏测。

报告不记录 URL 路径、查询、凭据、Cookie、请求头、请求体或选择器。**来源、截图和命令历史仍可能包含敏感信息**，分享前请检查。

## 作为 Agent Skill 安装

```sh
npx skills add antares-ethan/pullplug --skill pullplug
```
