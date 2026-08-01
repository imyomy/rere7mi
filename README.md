# 七海录播台 · Nana7mi Live Records

B 站虚拟主播「七海Nana7mi」历史录播在线回放站。基于公开接口 `storage.nana7mi.live/manifest` 与 CDN 直连播放，支持 FLV 在线播放与 B 站格式弹幕。

## 功能

- 录播清单浏览：顶栏搜索（标题/文件名）、日期范围、排序（日期/标题/大小）、升/降序、分页（每页 50 条）
- 播放页：mpegts.js 转 FLV 为 MSE 播放，plyr 控件皮肤，CDN 容错（`cdn → cdn3 → cdn2`，20s 超时或加载失败自动切换）
- 弹幕：解析 BililiveRecorder XML（普通弹幕 / SC / 礼物 / 上船），canvas 引擎渲染，开关与字号可调（持久化到 `localStorage`：`nana7mi-show-danmaku` / `nana7mi-danmaku-scale`），播放器控件栏：独立的「弹」按钮菜单（弹幕开关 + 自定义字号 30–150%）与设置（齿轮）二级菜单（播放速度 0.5×–2×、循环播放），设置持久化到 localStorage，随 plyr 控制栏显隐/全屏；另有网页全屏按钮（铺满视口，非原生全屏，Esc 退出）
- 深链：`/?record=<URL 编码的 relative_path>` 直达播放页；筛选条件同步到 URL query，可分享/回退
- 主题：浅色/深色切换（顶栏按钮，`localStorage` key `nana7mi-theme`，首次访问跟随系统偏好），浅色主题通过 `stylex.createTheme` 覆盖颜色 token
- 播放进度记忆：播放中每 5s（暂停/结束/离开时）写入 localStorage，再次打开时弹出「上次播放到 …」续播提示（继续 / 从头）
- 播放历史：顶栏时钟按钮进入 `?view=history` 页面，列出最近 100 条播放记录（标题/日期/进度条/继续播放/删除/清空），数据本地持久化
- 跨设备数据同步：8 位匿名同步码 + 自带同步服务端点（BYO Endpoint），同步播放历史、播放进度与设置（主题/弹幕开关与字号/播放速率/循环播放）；自动同步频率可在 30 秒～1 小时间配置，进入页面立即同步、隐藏/关闭页面时立即同步
- 悬浮快捷操作（FAB）：展开式按钮，返回最上方 / 返回最下方
- 现代化 UI：StyleX 原子 CSS + 克制的 frosted glass（`backdrop-filter`），base-ui 无样式组件（Select / Switch / Tooltip）

## 技术栈

- React 19 + Vite 7 + TypeScript 5.9
- [StyleX](https://stylexjs.com)（`@stylexjs/stylex` + `@stylexjs/unplugin`，`useCSSLayers`）
- [base-ui](https://base-ui.com)（`@base-ui/react`）
- [zustand](https://github.com/pmndrs/zustand) 状态管理
- [mpegts.js](https://github.com/xqq/mpegts.js)（FLV 解码）+ [plyr](https://github.com/sampotts/plyr)（播放器 UI）+ [danmaku](https://github.com/weizhenye/Danmaku)（弹幕）
- Cloudflare Pages（静态托管 + `functions/api/manifest.ts` Pages Function）

## 本地开发

```bash
pnpm install
pnpm dev        # http://localhost:5173（/api/manifest 由 Vite 代理；/api/sync 由内存 mock 提供，
                # 开两个标签页即可体验跨设备同步，重启 dev 后 mock 数据重置）
```

构建与验证：

```bash
pnpm build                  # 类型检查 + 产物到 dist/
pnpm pages:dev              # wrangler 本地模拟 Cloudflare Pages（含 Pages Function）
pnpm pages:deploy           # 构建并部署到 Cloudflare Pages
```

验证同步 Function（本地 miniflare 内存 KV）：

```bash
pnpm build
pnpm exec wrangler pages dev dist --kv SYNC_KV   # 模拟带 SYNC_KV 绑定的生产环境
```

## 部署到 Cloudflare Pages

两种方式任选：

- 命令行：`pnpm pages:deploy`（需先 `wrangler login`）
- 控制台：新建 Pages 项目，构建命令 `pnpm build`，输出目录 `dist`，Node 版本 ≥ 20

说明：

- 静态产物直接部署；`functions/api/manifest.ts` 会在同域代理清单 JSON（`storage.nana7mi.live` 未返回 CORS 头，浏览器跨域读不了），边缘缓存 5 分钟
- 站点路由基于 URL query（与上游一致），不依赖路径路由；CF Pages 对无 `404.html` 的项目默认启用 SPA 回退，任意路径都会返回 `index.html`
- 播放/弹幕请求带 `Access-Control-Allow-Origin: *`，可跨域直连 CDN

## 跨设备数据同步（自带同步服务）

主站默认**不**配置任何云端存储（`functions/api/sync.ts` 在未绑定 KV 时返回 501）

使用方法：

1. 点顶栏「数据同步」按钮，打开同步设置
2. 生成同步码（或输入另一台设备的同步码）绑定设备
3. 可自定义「自动同步频率」（30 秒～1 小时，默认 1 分钟）；进入页面立即同步一次，页面隐藏/关闭时再同步一次

工作原理：

- 同步码（8 位，不含易混淆字符 `0/O/1/I/L`）即访问凭证，作为云端 KV 的 key `sync:<code>`；知道同步码即可读写对应数据，请勿泄露
- 历史条目按 `updatedAt` 逐条合并（首次绑定为并集，不丢数据；之后支持删除传播）；设置按最后修改方整体生效
- 同步服务地址可填写为任意兼容端点（默认使用本站 `/api/sync`）；数据跨域读写，Function 带 `Access-Control-Allow-Origin: *` 与 OPTIONS 预检支持

## 架构与关键点

- **数据流**：`/api/manifest`（Pages Function）→ zustand store → 派生过滤/排序（`useSortedRecords`）→ 列表页；播放页独立拉取弹幕 XML（`useRecordDanmaku`）
- **URL 同步**：`src/hooks/useUrlState.ts` 基于 `useSyncExternalStore` 提供响应式 query 读写；注意 `getSnapshot` 必须返回稳定引用（URL 未变时复用同一 `URLSearchParams`），否则触发 React #185 无限渲染
- **CDN 容错**：`src/components/player/VideoPlayer.tsx` 按 `cdn → cdn3 → cdn2` 顺序尝试，`mpegts` 报错或 20s 未起播则切换；当前仅 `cdn3` 可用（`cdn` 证书失效、`cdn2` TLS 异常）
- **弹幕时间轴**：`<d>` 自带视频相对时间；SC/礼物/上船只有 epoch 时间戳，用 `<BililiveRecorderRecordInfo start_time>` 换算
- **播放器库按需加载**：plyr / mpegts.js / danmaku 在进入播放页时才动态 `import()`，列表页首包约 125 KB gzip
- **弹幕层**：canvas 注入到 plyr 容器内（`pointer-events: none`），全屏时仍覆盖视频；开关只调用 `show()/hide()` 不重建；调整字号时按比例重写每条弹幕的 `font` 并重建实例（从当前播放时间继续）
- **主题**：颜色 token 在 `src/styles/tokens/colors.stylex.ts`，浅色值在 `src/styles/themes/light.stylex.ts`（`createTheme`）；主题类挂在 `<html>` 上（`App.tsx` 的 `useLayoutEffect`），base-ui 弹层 portal 也能继承；`index.html` 内联脚本在首帧前设置 `data-theme`（`color-scheme`/`light-dark()` 处理原生控件与 body 底色）
- **FAB**：`src/components/Fab.tsx` 接收 `actions` 数组，新增入口只需追加一个 action

## pnpm 11 说明（已固化在仓库配置中）

- `pnpm-workspace.yaml`：`blockExoticSubdeps: false` + `overrides` 将 mpegts.js 的 git 依赖 `webworkify-webpack` 固定到精确 commit；`allowBuilds` 放行 esbuild/workerd/core-js 构建脚本；新项目关闭 `minimumReleaseAge` 策略
- 锁文件已提交（`pnpm-lock.yaml`），部署环境直接 `pnpm install --frozen-lockfile` 即可复现

## 已知限制

- FLV 播放依赖 MSE，不支持 MSE 的浏览器（如旧版 iOS Safari）无法播放，页面会给出提示
- 个别历史文件日期为 `00000000`（显示"未知日期"），日期范围筛选时会排除
- 上游清单约 2.1 MB / 8000+ 条，首次加载由边缘缓存加速
