# nana7mi.live 接口文档

> 七海录播台：B 站虚拟主播「七海Nana7mi」的录播回放站（Vue 3 SPA + FLV 播放器 + 弹幕）。
> 文档基于对前端源码与线上接口的实测整理，验证时间：2026-08-01。

---

## 1. 域名与服务矩阵

| 域名 | 用途 | 基础设施 | 实测状态（2026-08-01） |
| --- | --- | --- | --- |
| `nana7mi.live` | 主站，SPA 静态托管（index.html / assets） | Cloudflare | ✅ 正常 |
| `storage.nana7mi.live` | 录播清单 manifest（唯一 JSON 数据接口） | Cloudflare | ✅ 正常 |
| `cdn.nana7mi.live` | 视频 / 弹幕 CDN（前端第 1 优先级） | Azure Front Door（azureedge.net） | ❌ 文件 404，且 HTTPS 证书仅覆盖 `*.azureedge.net`，不匹配该域名 |
| `cdn3.nana7mi.live` | 视频 / 弹幕 CDN（前端第 2 优先级） | Cloudflare | ✅ 正常 |
| `cdn2.nana7mi.live` | 视频 / 弹幕 CDN（前端第 3 优先级） | 未知 | ❌ TLS handshake 返回 internal error，不可用 |

- 前端 CDN 容错顺序：`cdn → cdn3 → cdn2`，视频加载失败或 20s 超时后自动切换下一个；实际可用的是 `cdn3`。
- 主站任意路径均返回 `index.html`（SPA 回退），站点路由完全依赖 URL query 参数。

---

## 2. 接口列表

### 2.1 获取录播清单

- **方法**：`GET`
- **地址**：`https://storage.nana7mi.live/manifest`
- **无参数**，无需鉴权。
- **响应头**：`Content-Type: application/json`，`Accept-Ranges: bytes`，`ETag`，`Last-Modified`。
- **响应体**：

```json
{
  "generated_at": "2026-08-01T05:40:13.570096",
  "total_files": 8006,
  "files": [
    {
      "relative_path": "20240119_七海Nana7mi_看看/20240119_七海Nana7mi_看看_195638.flv",
      "filename": "20240119_七海Nana7mi_看看_195638.flv",
      "date": "20240119",
      "time": "195638",
      "title": "看看",
      "file_size": 743342594
    }
  ]
}
```

**字段说明**：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `generated_at` | string | 清单生成时间（ISO 8601） |
| `total_files` | number | 文件总数 |
| `files[]` | array | 录播文件列表 |
| `files[].relative_path` | string | 相对路径，含文件夹与 `.flv` 后缀；用于拼接 CDN 视频/弹幕地址 |
| `files[].filename` | string | 文件名（含 `.flv` 后缀） |
| `files[].date` | string | 日期，`YYYYMMDD`（个别历史文件为 `00000000`） |
| `files[].time` | string | 开始时间，`HHMMSS` |
| `files[].title` | string | 直播标题 |
| `files[].file_size` | number | 文件字节数 |

**实测数据**（2026-08-01）：`total_files = 8006`，总大小约 `21.35 TB`，覆盖日期范围 `00000000 ~ 20260730`，共 1401 个直播日。清单中偶见 `.deleted/`、`_partial.mp4` 等目录/文件，属源站同步遗留，前端过滤后展示。

### 2.2 拉流播放视频（FLV）

- **方法**：`GET`
- **地址**：`https://cdn{1,2,3}.nana7mi.live/<URL 编码后的 relative_path>`
  - 示例：`https://cdn3.nana7mi.live/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5_024352.flv`
- **编码规则**：对 `relative_path` 按 `/` 切分，对每一段做 `encodeURIComponent`（即 URL 编码每个路径段，`/` 保持为路径分隔符）。
- **响应**：`Content-Type: video/x-flv`；支持 HTTP Range（206 Partial Content），前端用 flv.js（mpegts）播放，故可用 Range 做流式加载。
- **响应头**：`Access-Control-Allow-Origin: *`（允许跨域直连播放）。
- **状态**：仅 `cdn3` 实测可用（206），`cdn` 返回 404，`cdn2` TLS 握手失败。

### 2.3 获取弹幕（Bilibili XML）

- **方法**：`GET`
- **地址**：`https://cdn{1,2,3}.nana7mi.live/<URL 编码后的 relative_path 去掉扩展名>.xml`
  - 示例：`https://cdn3.nana7mi.live/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5_024352.xml`
- **响应**：`Content-Type: text/xml`，mikufans 录播姬（BililiveRecorder）格式，兼容 B 站视频弹幕 XML。
- **根元素 `<i>`**，主要子元素：

| 元素 | 属性 | 说明 |
| --- | --- | --- |
| `<chatserver>` | - | 弹幕服务器（`chat.bilibili.com`） |
| `<chatid>` / `<mission>` / `<maxlimit>` / `<state>` / `<real_name>` / `<source>` | - | 标准弹幕 XML 头部 |
| `<BililiveRecorder version="..."/>` | - | 录制器版本 |
| `<BililiveRecorderRecordInfo .../>` | `roomid`（直播间 21452505）、`shortid`、`name`（主播名）、`title`、`areanameparent`、`areanamechild`、`start_time` | 录制场次信息 |
| `<d p="...">内容</d>` | `p`（B 站标准弹幕参数）、`user`、`raw`（原始 JSON） | 弹幕 |
| `<sc ...>内容</sc>` | `user`、`uid`、`time`（显示时长）、`price`、`ts` | SuperChat 醒目留言 |
| `<gift .../>` | `user`、`uid`、`giftname`、`giftcount`、`ts` | 礼物 |
| `<guard .../>` | `user`、`uid`、`level`、`count`、`ts` | 舰长/上船 |

- `<d>` 的 `p` 属性（B 站标准，逗号分隔）：`出现时间(秒), 弹幕模式(1滚动/4底部/5顶部), 字号, 颜色(十进制RGB), 发送时间戳(ms), 弹幕池, 用户ID哈希, 弹幕ID`。
- 实测样例（`20260717` 场次，含 2222 条弹幕、7 条 SC、3 条舰长）：

```xml
<d p="2.415,1,25,16777215,1784223105406,0,24060602,0" user="你会梦见电子羊吗" raw="...">弹幕文本</d>
```

- 注意：部分场次（如某些小文件）弹幕 XML 可能为空（无 `<d>/<sc>/<gift>/<guard>` 元素），仅含头部与场次信息。

### 2.4 静态资源

- **地址**：`https://nana7mi.live/assets/index-<hash>.js`、`https://nana7mi.live/assets/index-<hash>.css`
- 入口：`GET https://nana7mi.live/` 返回 `index.html`，其中引用带内容哈希的 JS/CSS 资源。

---

## 3. 前端 URL 查询参数（非服务端接口，前端本地过滤/排序）

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| `search` | 文本 | 按标题 / 文件名模糊搜索（不区分大小写） |
| `startDate` / `endDate` | `YYYY-MM-DD` | 日期范围过滤（前端去掉 `-` 后与 `date` 比较） |
| `sortBy` | `date`（默认） / `title` / `size` | 排序字段 |
| `sortOrder` | `desc`（默认） / `asc` | 排序方向 |
| `page` | 正整数，默认 1 | 分页页码，每页 50 条 |
| `record` | URL 编码的 `relative_path` | 深链接：进入指定录播的播放页 |

- 弹幕显示开关存于 `localStorage`：key `nana7mi-show-danmaku`，值为 `"true"` / `"false"`，默认开启。

---

## 4. 实测 curl 示例

```bash
# 1) 获取清单
curl -s "https://storage.nana7mi.live/manifest" -H "User-Agent: Mozilla/5.0"

# 2) 拉取视频前 1KB（验证 Range / FLV）
curl -s -r 0-1023 \
  "https://cdn3.nana7mi.live/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5_024352.flv"

# 3) 获取弹幕 XML
curl -s \
  "https://cdn3.nana7mi.live/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5/20231118_%E4%B8%83%E6%B5%B7Nana7mi_%E7%8E%A9%E5%95%A5_024352.xml"
```

---

## 5. 注意事项

1. **URL 编码**：视频/弹幕路径含中文与全角字符，必须按路径段逐段编码，不能整串编码（`/` 需保留）。
2. **CDN 现状**：`cdn` / `cdn2` 已失效，前端靠容错逻辑落到 `cdn3`；直接访问 `cdn.nana7mi.live` 会因证书（`*.azureedge.net`）不匹配而握手失败。
3. **CORS**：CDN 响应含 `Access-Control-Allow-Origin: *`，视频/弹幕支持跨域请求；manifest 与页面无跨域限制需求。
4. **无鉴权**：全部接口为公开 GET，无 token / cookie / 签名。
5. **播放依赖**：FLV 播放需要支持 MSE 的浏览器（flv.js / mpegts.js），不支持时前端直接报错。
