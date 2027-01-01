# AGENTS.md

Rere7mi 是七海 Nana7mi 直播录播档案馆（`nana7mi.live` 重构版），提供录播检索、概览统计、FLV/MP4 播放、B 站 XML 弹幕、震动元数据联动、收藏与观看进度记录。

## 技术栈

- **运行时与包管理**：Bun（`bun install` / `bun test` / `bun run`）
- **应用框架**：Vite 8 + React 19 + TanStack Start / Router / Query
- **样式与组件**：Tailwind CSS v4 + Base UI（`@base-ui/react`）+ Motion（`LazyMotion`）+ `unplugin-icons`（`@iconify-json/material-symbols`）
- **播放与主题**：`mpegts.js` 1.8.2（构建期补丁）、Material Color Utilities（莫奈取色）
- **双端部署**：Cloudflare Workers（默认，`@cloudflare/vite-plugin` + `cf`）与 Vercel（`nitro`）

## 常用命令

```bash
bun run dev           # 启动本地开发服务（0.0.0.0:3000；Paseo 使用 web script）
bun run typecheck     # TypeScript 类型检查（tsc --noEmit）
bun run test          # 运行单元测试（bun test）
bun run build         # 构建 Cloudflare Workers 产物（默认目标）
bun run build:vercel  # 构建 Vercel / Nitro 产物（DEPLOY_TARGET=vercel）
```

部署命令：
- **Cloudflare Workers**：`bunx cf deploy`（配置见 `cloudflare.config.ts`，站点 `https://rere7mi.hiyomy.workers.dev/`）
- **Vercel**：`vercel deploy --prod -y`（项目名 `rere7mi`，站点 `https://rere7mi.vercel.app/`）

> `vite.config.ts` 会按 `DEPLOY_TARGET=vercel` 或 `VERCEL` 环境变量在 `nitro()` 和 `cloudflare()` 之间切换。改动 Vite 配置、SSR 或服务端逻辑时，两套构建都应验证通过。

## 目录结构

```text
src/
├── routes/           # TanStack Router 文件路由（__root, index, watch, overview, favorites, settings）
├── routeTree.gen.ts  # 自动生成的路由树，不要手动修改
├── router.tsx        # Router 与 QueryClient 初始化
├── server/           # Server Functions 与服务端索引逻辑
│   ├── manifest.ts   # 索引加载、紧凑格式编解码、内存缓存与回退
│   └── records.ts    # createServerFn 与可单测的纯查询函数
├── features/         # 按页面/领域划分的业务模块
│   ├── archive/      # 录播列表、工具栏、场次详情抽屉
│   ├── watch/        # 观看页布局与分 P / 邻近场次导航
│   ├── player/       # video-player、danmaku-canvas、danmaku.worker、vibration 等
│   ├── overview/     # 档案概览与年度统计
│   ├── favorites/    # 收藏与历史记录
│   └── settings/     # CDN、弹幕、主题与莫奈取色设置
├── components/
│   ├── ui/           # Base UI 基础组件
│   ├── layout/       # 侧边栏、顶栏、命令面板、路由兜底页
│   └── icons/        # 自定义 SVG 图标
├── integrations/     # MotionProvider（LazyMotion strict）
└── lib/              # upstream、storage、theme/monet、cdn-speed-test、format 等
scripts/
├── build-manifest.ts # GitHub Actions 定时生成紧凑 archive.json
└── mpegts.ts         # 构建期 mpegts.js 1.8.2 补丁（配对 mpegts.test.ts）
```

## 核心架构与注意点

### 1. 双源录播索引与 SSR 负载控制
- `src/server/manifest.ts` 优先拉取 GitHub orphan `data` 分支的预处理紧凑索引（`.github/workflows/sync-manifest.yml` 每 20 分钟运行 `scripts/build-manifest.ts` 更新），带 5 分钟 TTL、ETag 与并发去重；不可用时静默回退到上游 `https://storage.nana7mi.live/manifest`。
- 如需调整 `CompactArchive` 结构，必须同步更新 `encodeCompactArchive`、`hydrateCompactArchive`、`scripts/build-manifest.ts` 与 `src/server/manifest.test.ts`。
- 列表与概览接口（`fetchArchiveList`、`fetchOverviewStats`、`searchQuickArchive`）只返回去掉 `parts` 的 `LiveSessionListItem`，控制 SSR 脱水体积；仅 `/watch` 的 `fetchRecordDetail` 返回完整分 P。

### 2. 上游数据规范与 CDN 线路（见 `api-spec.json` 与 `src/lib/upstream.ts`）
- 数据清洗：丢弃路径中任意段以 `.` 开头的隐藏/临时文件，以及非 8 位或 `00000000` 日期记录。
- 场次分组：`YYYYMMDD_` 开头的专用目录按目录名聚合；杂项目录（如 `21452505-七海Nana7mi/`、`YouTube/`）与根目录文件按 `<folder>/<date>_<title>`（根目录为 `<date>_<title>`）聚合。
- 路径编码：构造视频/弹幕/震动 URL 时始终使用 `encodeRelativePath` 逐段编码，保留 `/` 分隔符。
- CDN 默认优先级为 `cdn3`（Cloudflare）→ `cdn` → `cdn2`，播放器会在失败时自动按序切换线路。

### 3. FLV 播放与 `mpegts.js` 构建期补丁
- `vite.config.ts` 中的 `mpegts-recovery` 前置插件会拦截 `mpegts.js`，由 `scripts/mpegts.ts` 对 `mpegts.js@1.8.2` 的 UMD 产物做精确锚点替换并导出为 ESM，解决：
  - `QuotaExceededError` / `BUFFER_FULL` 后的原地清理旧缓冲、等待 `updateend` 重试写入、动态收紧预加载窗口并在缓冲回落后自动恢复拉流；
  - 未缓冲区间 Seek 时取消旧的配额恢复任务；
  - Seek 后立即 `insertDiscontinuity()`，并对超过 100 帧的 AAC 时间戳跳变重新对时，避免生成数万帧静音。
- `scripts/mpegts.ts` 使用严格单次锚点匹配，升级 `mpegts.js` 会直接触发构建失败；升级时需同步核对 `scripts/mpegts.ts` 与 `scripts/mpegts.test.ts`，并在真实浏览器验证 FLV 长播与 Seek。
- `src/features/player/video-player.tsx` 仍保留 3 秒停滞检测与原地重连作为最终兜底。
- 弹幕 XML 解析在 Web Worker（`src/features/player/danmaku.worker.ts`）中完成，渲染在 `<canvas>`（`src/features/player/danmaku-canvas.tsx`）。

### 4. 首屏性能、SSR 水合与动画约束
- `MotionProvider` 开启了 `<LazyMotion features={loadFeatures} strict>`：组件内必须使用 `motion/react-m` 的 `m.*`，**不要**导入 `motion/react` 的 `motion.*`。
- 重型客户端模块（`mpegts.js`、`@/lib/monet`、`CommandPalette`）保持动态导入或 `lazy`，避免膨胀首屏入口包。
- 客户端持久化状态（`src/lib/storage.ts`）通过 `useSyncExternalStore` + `getServer` 在 SSR 和首帧水合时返回默认值；主题防闪烁由 `src/routes/__root.tsx` 注入 `THEME_INIT_SCRIPT` 处理。新增 `localStorage` 状态时沿用同一模式，避免 hydration mismatch。

## 编码规范与验收

- **TypeScript**：开启了 `strict`、`noUnusedLocals`、`noUnusedParameters`、`verbatimModuleSyntax`（类型导入必须写 `import type`）；路径别名统一用 `@/*`。
- **图标与文案**：图标优先使用 `~icons/material-symbols/*` 或 `src/components/icons/`；界面文案为简体中文（`zh-CN`）。
- **设计原则**：保持实现简洁、不过度封装与过度防御；服务端查询和解析逻辑尽量保持纯函数以便 `bun test` 覆盖。
- **变更验证**：提交前运行 `bun run typecheck && bun run test && bun run build`；涉及路由、UI、主题或播放器改动时，应在真实浏览器中实测验证。
