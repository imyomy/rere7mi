# AGENTS.md

## 项目概览

七海录播台（nana7mi.live 录播回放站）：在线浏览/播放 B 站虚拟主播「七海Nana7mi」的历史录播（FLV）与弹幕。数据来自公开接口，前端为 React SPA，部署在 Cloudflare Pages。

## 技术栈

| 领域     | 选型                                          | 版本（2026-08）                                                               |
| -------- | --------------------------------------------- | ----------------------------------------------------------------------------- |
| 包管理   | pnpm                                          | 11.x                                                                          |
| 框架     | React + Vite + TypeScript                     | React 19.2 / Vite 7 / TS ~5.9                                                 |
| 样式     | StyleX                                        | `@stylexjs/stylex` + `@stylexjs/unplugin`，`useCSSLayers: true`               |
| 组件库   | base-ui                                       | `@base-ui/react`（注意：旧名 `@base-ui-components/react` 已废弃，一律用新名） |
| 状态管理 | zustand                                       | v5                                                                            |
| 播放器   | Vidstack（UI/媒体状态）+ mpegts.js（FLV→MSE） | @vidstack/react 1.15 / mpegts.js 1.8                                          |
| 弹幕     | danmaku（weizhenye/Danmaku，canvas 引擎）     | 2.0.9                                                                         |
| 部署     | Cloudflare Pages（静态 + Pages Functions）    | wrangler 4                                                                    |

参考文档：

- StyleX：<https://github.com/facebook/stylex/raw/refs/heads/main/packages/docs/static/llm/stylex-installation.md>、`.../stylex-authoring.md`
- base-ui：<https://base-ui.com/llms.txt>
- Cloudflare Pages：<https://developers.cloudflare.com/pages/llms.txt>

## 常用命令

```bash
pnpm install                 # 安装
pnpm dev                     # 本地开发，/api/manifest 由 Vite 代理
pnpm build                   # 类型检查（app/node/functions 三个 tsconfig）+ vite build
pnpm pages:dev               # wrangler 本地模拟 Cloudflare Pages（含 Functions，可验证代理）
pnpm pages:deploy            # 构建并部署
```

## 包管理与 pnpm 11 约定

- 所有策略固化在 `pnpm-workspace.yaml`：`blockExoticSubdeps: false`、`allowBuilds`（esbuild/workerd/core-js）、`minimumReleaseAge: 0`。
- `mpegts.js` 的运行时依赖 `webworkify-webpack` 是 git 依赖，必须用 `overrides` 固定到精确 commit（供应链安全），不要升级/移除该 override。
- 新增依赖用 `pnpm add`

## StyleX 规范

- 所有样式写在 `stylex.create()` 中，通过 `{...stylex.props(styles.x)}` 应用；动态/条件样式用 JS 表达式合并。
- `defineVars`（主题 token）与 `defineConsts`（media query 等）必须放在独立的 `.stylex.ts` 文件，且**一个文件只能有这一个导出**（如 `src/styles/tokens/*.stylex.ts`）。
- 用长手属性（`paddingTop` 而非 `padding: 12 16`）、单值简写；动画用 `stylex.keyframes()` 并引用其对象（不要用裸字符串动画名）。
- 入口 `src/index.css` 含 `@stylex;` 指令；`useCSSLayers: true` 开启，全局非 Stylex CSS 不要与 Stylex 属性冲突（未分层规则优先级更高）。
- 与只接受 `className` 的库（base-ui、Vidstack 控件等）配合时，用 `stylex.props(styles.x).className` 取出类名字符串。
- **dev 模式 `stylex.props().className` 是带空格的调试类名**（如 `light__lightTheme x1abc x2def`）；直接 `classList.toggle(className)` 会抛 `InvalidCharacterError` 导致整棵树白屏，必须按空格拆分后逐个 toggle。
- **dev 冷启动首次打开偶发 `Invalid empty selector`**：StyleX 注入的 `<link href="/virtual:stylex.css">` 会与模块 transform 竞争，规则收集不全时 `defineConsts`（breakpoints 等）未解析，`@media` 前奏残留 `var(--xefjyuv)`，lightningcss 直接报错。`vite.config.ts` 的 `stylexDevWarmup` 在监听前预热全部 `src` 模块解决，勿删。
- 主题类（`createTheme` 产物）挂在 `<html>`（`documentElement`）上而不是应用根 div：base-ui portal 弹层渲染到 body，只有挂在 html 上才能继承主题变量。
- 内联 `style={(state) => ...}` 回调里可直接引用 `colors.x` token（编译产物为 `var(--hash)` 字符串），配合 base-ui 状态样式；按属性态（如 `data-highlighted`）则用 `'[data-...]'` 嵌套选择器，StyleX 支持。
- 深色主题的阴影用浅色光晕（如 `rgba(255, 255, 255, 0.1)`）：黑色 `box-shadow` 叠在近黑背景上不可见。主题相关的完整属性值（如 `inputShadow`）放 token，不要散落在组件里。
- **禁止对大量元素使用 `backdrop-filter`**（如列表卡片）：会触发 Chrome 渲染跳动/元素消失。frosted glass 只保留在头部、筛选栏、信息面板、弹层等少量大面；背景色放在固定定位层（`GlobalBackground`），**禁止 `background-attachment: fixed`**。

## base-ui 使用约定

- 按子路径导入：`import { Select } from '@base-ui/react/select'`、`Switch`、`Tooltip` 同理。
- 组件无样式，状态相关样式（选中/高亮/开关）用 `style={(state) => ...}` 函数或取出 class 名 + 数据属性处理；弹层（Popup/Positioner）注意 `sideOffset` 与 zIndex。
- 项目里现有封装：`src/components/ui/SelectField.tsx`（通用下拉）、`DanmakuSwitch.tsx`（弹幕开关）、`GlassButton.tsx`（玻璃按钮）。

## 状态与 URL 同步（易踩坑）

- 全局状态在 `src/store/appStore.ts`（manifest、filters、showDanmaku、theme、danmakuScale）；派生数据用 hook（`useSortedRecords`）计算。
- `setFilters` 必须做相等判断（相同值返回原 state），否则 URL↔store 双向同步会死循环。
- `src/hooks/useUrlState.ts` 基于 `useSyncExternalStore` 提供响应式 query 读写：`getSnapshot` **必须返回稳定引用**（URL 未变时复用同一 `URLSearchParams` 对象），否则触发 React #185 无限渲染。
- **store→URL 回写必须读实时 store**：`useFilterUrlSync` 的 store→URL effect 用 `useAppStore.getState().filters`，不要用渲染闭包里的 `filters`。子组件 effect（如 HomePage 页码钳制 `setFilters({page: totalPages})`）会在同一次 commit 里先改掉 store，父组件 effect 拿旧闭包把旧值（如越界 `page=999`）写回 URL，与 URL→store 互相触发死循环（React #185 / Maximum update depth exceeded）。带越界 `page` 的 URL（如 `?page=999`）即可复现，改动后需回归校验。
- 路由完全走 URL query：`?record=<encodeURIComponent(relative_path)>` 深链播放页；筛选参数 `search/startDate/endDate/sortBy/sortOrder/page`，写回 URL 时保留未知参数（如 `record`）。
- 进播放页的链接（卡片、上一场/下一场）必须携带当前筛选参数（用 `applyFiltersToParams`），返回按钮 = 当前 URL 去掉 `record`，否则回列表会丢 `?page=`；首页 page 越界钳制只在 `status === 'ready'` 时执行，避免清单加载中把深链的 `?page=` 清掉。

## 接口与数据约定

- manifest 必须经同域 `/api/manifest` 获取（开发走 Vite 代理，生产走 `functions/api/manifest.ts`）：上游 `storage.nana7mi.live` **没有 CORS 头**，浏览器跨域直读会被拦截。
- 视频/弹幕 URL 编码：按路径段逐段 `encodeURIComponent`，`/` 保留（见 `src/api/client.ts` 的 `encodePath`）。
- CDN 容错顺序为 `cdn3 → cdn → cdn2`（当前仅 cdn3 可用），播放 20s 未起播或 mpegts 报错即切换（`src/components/player/VidstackVideoPlayer.tsx`）。
- 弹幕 XML（BililiveRecorder 格式）解析在 `src/utils/danmaku.ts`：`<d>` 自带视频相对时间；SC/礼物/上船只有 epoch 时间戳，用 `<BililiveRecorderRecordInfo start_time>` 换算。
- 清单过滤：剔除 `.deleted/` 目录与非 `.flv` 文件；日期 `00000000` 显示"未知日期"，日期筛选时排除。
- 读 localStorage 数值时先判 `raw === null` 再 `Number()`：`Number(null) === 0`（不是 NaN），不判会拿 0 当合法值，默认值被钳到最小档（弹幕字号首访变成 70% 的教训）。
- 弹幕偏好持久化：开关 `nana7mi-show-danmaku`、字号 `nana7mi-danmaku-scale`（0.7–1.5 倍，调节按钮位于播放器控件栏，改动时按比例重写弹幕 `font` 并重建实例）。主题持久化：`nana7mi-theme`（浅色值在 `src/styles/themes/light.stylex.ts`，主题类挂在 `<html>` 上，见 `App.tsx`）。

## 数据同步（BYO Credentials，勿改坏合并语义）

- 模式：**自带 Cloudflare 凭证（BYO Credentials）**。主站零 KV 绑定、不存储凭证；用户在同步设置里填自己的 Account ID / KV Namespace ID / API Token（存 localStorage `nana7mi-sync-credentials`）。浏览器无法直连 Cloudflare KV API（无 CORS），由 `functions/api/sync.ts` 同源 POST 代理转发：读 `{accountId, namespaceId, token, code}`，写再加 `payload`，凭证经 `Authorization` 头转发上游、不落盘。`vite.config.ts` 的 `syncDevMock` 提供同协议内存版 `/api/sync`（不校验凭证），`pnpm dev` 双标签页即可联调（重启即清空）。
- 同步码 8 位、字符集不含易混淆字符（`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`），作为 KV key `sync:<code>` 与访问凭证；服务端与前端共用同一校验规则（`src/utils/sync.ts` 的 `SYNC_CODE_RE` / `functions/api/sync.ts` 的 `CODE_RE`），改字符集要两边同步。
- 载荷 v1：`{ v, history, historyChangedAt, settings, settingsChangedAt }`。合并语义在 `mergePayloads`：历史按条目 `updatedAt` 取新；首次绑定（`initialized=false`）并集不丢数据，之后按 `historyChangedAt` 较新一方传播删除；设置整体以 `settingsChangedAt` 较新一方生效。`detectLocalChanges` 在每次同步前根据哈希变化 bump 对应 changedAt，**不要绕过**（否则删除传播与设置覆盖会错乱）。
- 节奏：进入页面立即同步一次 → 按 `nana7mi-sync-interval`（30s–1h，默认 60s）周期同步 → `visibilitychange`/`pagehide` 时立即再同步（keepalive flush）。引擎在 `src/hooks/useSyncEngine.ts`，状态在 `appStore`（`syncStatus/syncCode/syncInterval/syncLastSyncedAt/syncError/syncHistoryRev`，无 `syncEndpoint`）；未配置凭证时引擎置 `unavailable`，401/403/404/429 等上游错误映射为中文提示；同步合并落地后 `syncHistoryRev+1`，历史页据此刷新。

## 播放器约定

- Vidstack、mpegts.js / danmaku 播放相关代码**必须懒加载**（`import()` 仅在进入播放页时执行），保持列表页首包小。
- 使用 Vidstack `MediaPlayer`、`MediaProvider` 与 `DefaultVideoLayout` 管理媒体状态和控件；默认 video provider 准备好后，直接将 mpegts.js 挂载到原生 `<video>`，不改写 Vidstack provider，也不依赖内部模块路径。
- 自定义控件通过 `DefaultVideoLayout` 的 slots 接入；弹幕层作为播放器内容层渲染，开关只调 `show()/hide()`，字号调整时重建实例并从当前播放时间继续。
- 弹幕字号缩放：danmaku 引擎用 `style.font` 度量文本，按比例重写每条弹幕 `font` 的 px 值即可缩放（见 `scaleDanmakuComments`）；字号控件做成「单个按钮 + 弹层面板」，不要把 −/值/+ 直接摊在控制栏上。
- provider 销毁时必须销毁 mpegts.js 实例，避免 MSE source buffer 和事件监听泄漏。

## Cloudflare Pages 约定

- 静态产物 `dist/` + `functions/` 目录；本地 wrangler 配置为 `wrangler.jsonc`（`pages_build_output_dir = "dist"`）。
- SPA 回退：CF Pages 对无顶层 `404.html` 的项目默认启用（任意路径返回 index.html），**不需要 `_redirects`**（写了反而在 wrangler dev 报循环警告）。
- manifest 代理函数边缘缓存 5 分钟（`Cache-Control: s-maxage=300`），响应带 `Access-Control-Allow-Origin: *`。

## 代码风格

- 代码注释用英文；UI 文案用简体中文；命名清晰、避免过度抽象。
- 保持类型严格（`tsc` 严格模式），新增功能需同步更新 `README.md`/`AGENTS.md` 相关章节。
