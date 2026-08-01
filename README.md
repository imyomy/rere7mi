# 七海录播台 · Nana7mi Live Records

B 站虚拟主播「七海Nana7mi」历史录播在线回放站。基于公开接口 `storage.nana7mi.live/manifest` 与 CDN 直连播放，支持 FLV 在线播放与 B 站格式弹幕。

## 功能

- 录播清单浏览：顶栏搜索（标题/文件名）、日期范围、排序（日期/标题/大小）、升/降序、分页（每页 50 条）
- 播放页：mpegts.js 转 FLV 为 MSE 播放，plyr 控件皮肤，CDN 容错（`cdn → cdn3 → cdn2`，20s 超时或加载失败自动切换）
- 弹幕：解析 BililiveRecorder XML（普通弹幕 / SC / 礼物 / 上船），canvas 引擎渲染，开关与字号可调（持久化到 `localStorage`：`nana7mi-show-danmaku` / `nana7mi-danmaku-scale`），播放器控件栏：独立的「弹」按钮菜单（弹幕开关 + 自定义字号 30–150%）与设置（齿轮）二级菜单（播放速度 0.5×–2×、循环播放），设置持久化到 localStorage，随 plyr 控制栏显隐/全屏；另有网页全屏按钮（铺满视口，非原生全屏，Esc 退出）与原生画中画按钮（小窗播放，仅支持 `pictureInPictureEnabled` 的浏览器显示，PiP 激活期间自动隐藏页内弹幕层）
- 深链：`/?record=<URL 编码的 relative_path>` 直达播放页；筛选条件同步到 URL query，可分享/回退
- 主题：浅色/深色切换（顶栏按钮，`localStorage` key `nana7mi-theme`，首次访问跟随系统偏好），浅色主题通过 `stylex.createTheme` 覆盖颜色 token
- 播放进度记忆：播放中每 5s（暂停/结束/离开时）写入 localStorage，再次打开时弹出「上次播放到 …」续播提示（继续 / 从头）
- 播放历史：顶栏时钟按钮进入 `?view=history` 页面，列出最近 100 条播放记录（标题/日期/进度条/继续播放/删除/清空），数据本地持久化
- 跨设备数据同步：8 位匿名同步码 + 自带 Cloudflare 凭证（Account ID / KV Namespace ID / API Token），数据写入用户自己的 KV 命名空间，本站零 KV 占用；同步播放历史、播放进度与设置（主题/弹幕开关与字号/播放速率/循环播放）；自动同步频率可在 30 秒～1 小时间配置，进入页面立即同步、隐藏/关闭页面时立即同步
- 悬浮快捷操作（FAB）：展开式按钮，返回最上方 / 返回最下方
- 现代化 UI：StyleX 原子 CSS + 克制的 frosted glass（`backdrop-filter`），base-ui 无样式组件（Select / Switch / Tooltip）

## 技术栈

- React 19 + Vite 7 + TypeScript 5.9
- [StyleX](https://stylexjs.com)（`@stylexjs/stylex` + `@stylexjs/unplugin`，`useCSSLayers`）
- [base-ui](https://base-ui.com)（`@base-ui/react`）
- [zustand](https://github.com/pmndrs/zustand) 状态管理
- [mpegts.js](https://github.com/xqq/mpegts.js)（FLV 解码）+ [plyr](https://github.com/sampotts/plyr)（播放器 UI）+ [danmaku](https://github.com/weizhenye/Danmaku)（弹幕）
- Cloudflare Pages（静态托管 + Pages Functions：`functions/api/manifest.ts` 清单代理、`functions/api/sync.ts` 同步代理）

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

验证同步 Function：

```bash
pnpm build
pnpm exec wrangler pages dev dist   # /api/sync 为同源代理，无需任何 Cloudflare 绑定
```

## 部署到 Cloudflare Pages

两种方式任选：

- 命令行：`pnpm pages:deploy`（需先 `wrangler login`）
- 控制台：新建 Pages 项目，构建命令 `pnpm build`，输出目录 `dist`，Node 版本 ≥ 20

说明：

- 静态产物直接部署；`functions/api/manifest.ts` 会在同域代理清单 JSON（`storage.nana7mi.live` 未返回 CORS 头，浏览器跨域读不了），边缘缓存 5 分钟
- 站点路由基于 URL query（与上游一致），不依赖路径路由；CF Pages 对无 `404.html` 的项目默认启用 SPA 回退，任意路径都会返回 `index.html`
- 播放/弹幕请求带 `Access-Control-Allow-Origin: *`，可跨域直连 CDN

## 跨设备数据同步

使用方法：

1. 点顶栏「数据同步」按钮，打开同步设置
2. 填写 Cloudflare 凭证（Account ID / KV Namespace ID / API Token），点击「保存并同步」
3. 生成同步码（或输入另一台设备的同步码）绑定设备
4. 可自定义「自动同步频率」（30 秒～1 小时，默认 1 分钟）；进入页面立即同步一次，页面隐藏/关闭时再同步一次

工作原理：

- 同步码（8 位，不含易混淆字符 `0/O/1/I/L`）作为云端 KV 的 key `sync:<code>`，同码设备共享数据
- 同步使用用户自带的 Cloudflare 凭证，数据写入用户自己的 KV 命名空间；浏览器无法直连 Cloudflare API（无 CORS），由本站 `functions/api/sync.ts` 同源代理转发，本站不存储凭证
- 历史条目按 `updatedAt` 逐条合并（首次绑定为并集，不丢数据；之后支持删除传播）；设置按最后修改方整体生效
- 建议创建最小权限 API Token（Workers KV Storage → Edit，资源限定到自己的命名空间），并在「数据同步」设置中保管好同步码
