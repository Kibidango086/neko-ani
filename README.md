# 🐾 Neko-Ani

[Demo](https://neko-ani.kibidango.top)

一个结合 **Bangumi** 的简洁在线看番网站。灵感来自 [Animeko](https://github.com/open-ani/animeko)。

产品形态仍然是纯网站：Vite + React 19 + **Cult UI / shadcn-ui** 前端（Motion 动效）、Vercel Serverless API、Tampermonkey 油猴脚本负责片源站点的 CORS 桥接、Browserless 负责动态播放页的视频地址解析。

## ✨ 功能

- **新番日历**：按星期查看 Bangumi 放送表，自动定位今天。
- **我的追番**：读取 Bangumi 收藏列表（在看 / 想看 / 看过 / 搁置 / 抛弃），显示观看进度。
- **搜索番剧**：Bangumi v0 搜索、分页加载、结果缓存。
- **番剧详情**：海报、评分、排名、标签、简介、追番状态管理（切换收藏类型、±1 集、标记完成）。
- **多片源聚合**：兼容 Animeko 订阅格式（`web-selector` 与 `json-api`），支持官方 `mediaSources` / 旧版 `exportedMediaSourceDataList` / 单个导出数据源 / 数组；按 `tier` 排序，并发搜索并流式展示每个片源的结果。
- **片源解析**：完整实现 `a` / `indexed` / `json-path-indexed` 搜索格式，`index-grouped` / `no-channel` 线路与剧集格式，支持 `linkTemplate`、`rawBaseUrl`、`matchChannelName`、命名分组正则、Kotlin 内联标志 `(?i)`、`searchUseOnlyFirstWord` / `searchRemoveSpecial` 关键词归一化。
- **视频提取**：直连页面优先（含 macCMS `player_xxxx` 的 `encrypt=1/2` 本地解码），支持 `matchNestedUrl` 嵌套播放页、iframe / `<video>` / `<source>`、自定义 `matchVideoUrl`（含 `^...$` 锚定与命名分组 `v`）；失败时交给 Browserless 渲染、网络请求捕获与自动点击播放。
- **在线播放**：HLS（hls.js，按需加载）与 MP4 原生播放；HLS 通过油猴桥接拉取 m3u8 / 分片，并按片源配置附带 Referer / User-Agent / Cookie；原生视频跨域失败时自动回退到油猴拉取 Blob 播放。
- **片源诊断**：设置页可输入关键词，一键测试所有已配置片源的搜索结果与剧集解析，快速定位失效片源。
- **响应式动效**：页面切换、Tab 方向滑动、星期/线路/筛选切换、卡片悬停揭示、进度数字滚动、可展开面板均由 Motion 驱动，并遵循系统 `prefers-reduced-motion` 设置；桌面侧栏与移动底栏自适应切换。
- **自动同步进度**（可选）：打开剧集时自动把 Bangumi 进度更新到对应集数。
- **设置**：Bangumi Token、Browserless Keys（多 Key 轮换）、片源 JSON 编辑/校验/导入导出、缓存管理。
- **兼容迁移**：自动迁移旧版本的 `bangumi_token` / `source_json` / `browserless_endpoints`。

## 🏗️ 架构

```
src/
  shared/        纯函数与共享类型（前端 / API / 油猴脚本共用）
    types.ts         领域类型
    source-schema.ts 片源订阅解析与校验（web-selector / json-api）
    source-parser.ts 搜索关键词归一化、HTML/JSON 搜索结果与剧集解析
    jsonpath.ts      轻量 JSONPath 求值器（json-api 数据源）
    template.ts      `{var}` 模板与请求头解析
    regex.ts         Kotlin/Java 正则兼容层
    video.ts         视频地址清洗、候选选择、macCMS 解码、URL 安全校验
    cache.ts         内存 LRU + localStorage 两级 TTL 缓存
    async.ts         并发限制、重试、取消
    version.ts       版本比较与油猴版本常量
  core/          基础设施
    config.ts        环境与缓存 TTL
    storage.ts       localStorage 封装与旧配置迁移
    settings.tsx     设置 Context（Token / Keys / 片源）
    bridge.ts        油猴 Bridge 客户端（HTTP 请求、等待注入）
    userscript.tsx   油猴脚本状态检测
  data/          数据层
    bangumi/         Bangumi API 客户端 + 带缓存/去重的 Repository
    sources/         片源搜索、剧集获取、视频解析服务（含 json-api 引擎）
  mechanisms/    机制
    player/          hls.js Bridge Loader、VideoPlayer
  features/      页面
    home/ search/ details/ settings/ watch/
  components/    通用组件
    ui/             基于 shadcn/ui 与 Cult UI 的基础组件
                    （DirectionAwareTabs / TextAnimate / RollingNumber / ShiftCard / Expandable 等）
  styles/        Tailwind v4 + shadcn 主题令牌（中性暗色 + 单一琥珀强调色）
  userscript/    油猴脚本源码（构建为 neko-helper.user.js）
api/
  _lib/          Serverless 公共逻辑（HTTP、Browserless、视频提取）
  extract-video.ts
  helper.user.js 的源码入口 helper.user.ts
  health.ts
scripts/
  build-userscript.mjs  构建油猴脚本 + 生成 api/_generated/userscript.ts
tests/          Vitest 单元测试
```

### 关键设计

- **片源解析只写一份**：`src/shared/source-parser.ts`、`src/data/sources/json-api.ts` 同时被前端和测试使用；油猴脚本只负责通用 CORS 请求（`GM_xmlhttpRequest`），不再重复实现解析逻辑。
- **UI 基于 Cult UI + shadcn/ui**：通过 shadcn 注册表引入 Cult UI 组件（DirectionAwareTabs、TextAnimate、RollingNumber、ShiftCard、Expandable），其余基础控件（Button / Input / Textarea / Label / Switch / Select / Progress / Spinner / Skeleton）为 shadcn 风格封装，动效统一使用 `motion/react`；`components.json` 已配置 `@cult-ui` 注册表，后续可直接用 `npx shadcn@latest add @cult-ui/{name}` 扩展。
- **设计约束（Kill AI Slop）**：全站只使用一个琥珀色强调色；中性暗色背景与清晰的字号/留白层级；不使用蓝紫渐变、渐变文字、毛玻璃、发光圆点、emoji、徽章/药丸堆叠、同色图标砖、超大阴影或彩色左边框卡片；所有装饰性动效都可被 `prefers-reduced-motion` 关闭。
- **数据请求链路**：Bangumi API 优先直连（支持 CORS），失败时回退到油猴 Bridge；片源站点抓取强制走 Bridge；视频解析走 `/api/extract-video`。
- **缓存**：公共数据（番剧、搜索、日历、片源搜索、剧集）持久化到 localStorage（带 TTL）；含 Token 的收藏数据只放内存缓存。
- **性能**：片源搜索并发 4、按片源流式更新；HLS 仅在播放时动态加载；页面路由懒加载；请求去重与 Abort 取消。
- **安全**：`/api/extract-video` 仅允许同源（或 `ALLOWED_ORIGINS` 白名单）、限流、请求体校验、URL 内网地址拦截、重定向逐跳校验、Browserless 主机白名单；不再在服务端使用 `eval` 以外的用户代码路径（`extractFunction` 仅在 Browserless 沙箱页面内执行）。

## 🚀 本地开发

要求 Node.js >= 20。

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。开发服务器内置了 `/api/helper.user.js`、`/api/health`、`/api/extract-video` 路由（通过 Vite SSR 加载），无需安装 Vercel CLI 即可调试完整流程。

常用脚本：

```bash
npm run dev          # 构建油猴脚本并启动 Vite
npm run build        # 构建油猴脚本 + 类型检查 + 生产构建
npm run typecheck    # TypeScript 严格检查
npm test             # Vitest 单元测试
npm run preview      # 预览生产构建
```

> `neko-helper.user.js` 和 `api/_generated/userscript.ts` 由 `npm run build:userscript` 自动生成，请修改 `src/userscript/main.ts` 后重新构建，不要手动编辑生成文件。

## ⚙️ 使用配置

### 1. Bangumi Token

1. 前往 <https://next.bgm.tv/demo/access-token> 生成 Token。
2. 打开站点的 **设置** 页面填入并保存。

Token 仅保存在浏览器 localStorage，用于读取收藏和更新观看进度。

### 2. 油猴脚本（片源搜索/播放必需）

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开站点，顶部横幅点击 **安装脚本**（或直接访问 `/api/helper.user.js`）。
3. 刷新页面，横幅消失即表示 v3.0 已就绪。

脚本只做一件事：暴露 `window.NEKO_ANI_BRIDGE.fetch(url, options)`，通过 `GM_xmlhttpRequest` 绕过跨域和 Referer 限制。自定义域名部署时，请在 `scripts/build-userscript.mjs` 的 `@match` 中加入你的域名后重新构建。

### 3. Browserless

视频地址解析需要 Browserless：

- 在 [browserless.io](https://browserless.io/) 注册获取 API Key；
- 在 **设置 → Browserless API Keys** 添加一个或多个 Key（自动轮换）；
- 或在服务端设置环境变量 `BROWSERLESS_URL` 作为默认值。

### 4. 片源订阅

在 **设置 → 片源配置（JSON）** 粘贴 Animeko 订阅格式：

```json
{
  "exportedMediaSourceDataList": {
    "mediaSources": [
      {
        "factoryId": "example",
        "version": 1,
        "arguments": {
          "name": "示例源",
          "tier": 10,
          "searchConfig": {
            "searchUrl": "https://example.com/search?q={keyword}",
            "subjectFormatId": "a",
            "selectorSubjectFormatA": { "selectLists": ".result-item" },
            "channelFormatId": "index-grouped",
            "selectorChannelFormatFlattened": {
              "selectChannelNames": ".channel-tab a",
              "matchChannelName": "^(?<ch>.+?)(\\d+)?$",
              "selectEpisodeLists": ".episode-list",
              "selectEpisodesFromList": "a",
              "matchEpisodeSortFromName": "第\\s*(?<ep>.+)\\s*[话集]"
            },
            "matchVideo": {
              "enableNestedUrl": true,
              "matchNestedUrl": "^.+m3u8.+\\?",
              "matchVideoUrl": "(?<v>https?://[^\\s]+\\.(m3u8|mp4)(\\?.*)?$)",
              "cookies": "quality=1080",
              "addHeadersToVideo": { "referer": "" }
            }
          }
        }
      }
    ]
  }
}
```

保存前会实时校验并列出有效片源、错误和警告；支持格式化、导入文件、导出文件。配置完成后可在 **设置 → 片源诊断** 中输入关键词，查看每个片源的搜索结果数与首条结果的剧集解析数。

> 提示：部分站点使用 Cloudflare 或自定义播放器加密（如 macCMS `encrypt=3`），需要配置 Browserless 才能完成渲染与视频地址捕获；无 Browserless 时仍可完成搜索、选源与剧集解析。

## ☁️ 部署到 Vercel

仓库已包含 `vercel.json`：

- 静态资源与 `/api/*` 优先命中文件系统 / Serverless Functions；
- 其余路径回退到 `index.html`（支持 BrowserRouter 刷新和分享链接）。

Vercel 构建命令使用 `vercel-build`（即 `npm run build`，会先生成油猴脚本）。

可选环境变量（见 `.env.example`）：

| 变量 | 说明 |
| --- | --- |
| `VITE_API_URL` | 前端 API 基址，默认 `/api` |
| `BROWSERLESS_URL` | 服务端默认 Browserless API Key 或完整 URL |
| `BROWSERLESS_ALLOWED_HOSTS` | 允许客户端自定义 URL 的 Browserless 主机白名单，默认 `chrome.browserless.io` |
| `ALLOWED_ORIGINS` | 允许跨域调用 API 的前端 Origin，逗号分隔；留空表示仅同源 |

## 🔒 安全说明

- Bangumi Token 与 Browserless Key 存在浏览器 localStorage，请勿在公共设备上保存。
- `/api/extract-video` 默认只允许同源请求，防止服务端默认 Browserless Key 被其他网站盗用；如需跨域部署请显式配置 `ALLOWED_ORIGINS`。
- 视频解析会拦截内网 / 本机地址并对重定向逐跳校验，避免 SSRF。
- 片源配置中的 `extractFunction` 会在 Browserless 浏览器上下文中执行，请只使用可信来源的订阅配置。

## 🧪 测试

`tests/` 覆盖片源搜索/剧集解析、JSONPath 与模板、订阅校验（含 json-api）、json-api 引擎、视频地址工具与 macCMS 解码、缓存 TTL/LRU、版本比较、并发与重试工具函数。CI 配置位于 `.github/workflows/ci.yml`。

## 📄 开源协议

MIT
