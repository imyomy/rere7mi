import { describe, expect, spyOn, test } from 'bun:test'
import {
  MANIFEST_URL,
  CDN_NODES,
  getDanmakuUrls,
  getOrderedCdnNodes,
  getVideoUrls,
  getVibrationMetaUrl,
  encodeRelativePath,
  stripExtension,
} from '@/lib/upstream'
import type { RawManifestFile, RawManifestResponse } from '@/lib/upstream'
import {
  PREBUILT_ARCHIVE_URL,
  buildArchiveIndex,
  encodeCompactArchive,
  getArchiveIndex,
  hydrateCompactArchive,
  resetArchiveCacheForTest,
} from '@/server/manifest'
import { queryArchiveList, queryQuickSearch, queryRecordDetail, queryVibrationMeta } from '@/server/records'

const SESSION_A = '20240119_七海Nana7mi_看看'

function file(relativePath: string, date: string, time: string, title: string, fileSize: number): RawManifestFile {
  return {
    relative_path: relativePath,
    filename: relativePath.slice(relativePath.lastIndexOf('/') + 1),
    date,
    time,
    title,
    file_size: fileSize,
  }
}

/** 10 场 2022 年的直播，日期与体积各不相同。 */
const oldSessions: RawManifestFile[] = Array.from({ length: 10 }, (_, i) => {
  const n = i + 1
  return file(`2022${String(n).padStart(2, '0')}15_七海Nana7mi_直播${n}/2022${String(n).padStart(2, '0')}15_七海Nana7mi_直播${n}_200000.flv`,
    `2022${String(n).padStart(2, '0')}15`, '200000', `直播${n}`, n * 1000)
})

const raw: RawManifestResponse = {
  generated_at: '2027-01-01T05:40:15',
  total_files: 20,
  files: [
    // 同一场直播的两个分段，上游顺序是乱的
    file(`${SESSION_A}/${SESSION_A}_195638.flv`, '20240119', '195638', '看看', 743342594),
    file(`${SESSION_A}/${SESSION_A}_195626.flv`, '20240119', '195626', '看看', 4004860),
    file('20231230_七海Nana7mi_权力的游戏前传！/20231230_七海Nana7mi_权力的游戏前传！_025639.flv', '20231230', '025639', '权力的游戏前传！', 664872276),
    file('20250101_七海Nana7mi_新年/20250101_七海Nana7mi_新年_000001.mp4', '20250101', '000001', '新年', 100),
    // 没有目录的文件按 `date_title` 归组
    file('20230701_七海Nana7mi_唱歌_120000.flv', '20230701', '120000', '唱歌', 500),
    ...oldSessions,
    // 脏数据
    file('.deleted/.video_transcode_tmp/20240119_x.a3e9c74fb48a.partial.mp4', '00000000', '000000', 'x', 1232932005),
    file('.video_transcode_tmp/20251001_x.a14c8386e201.partial.mp4', '00000000', '000000', 'x', 1164967980),
    file('20230101_七海Nana7mi_坏日期/20230101_七海Nana7mi_坏日期_100000.flv', '00000000', '100000', '坏日期', 1),
    file('20230102_七海Nana7mi_坏日期2/20230102_七海Nana7mi_坏日期2_100000.flv', '2023010a', '100000', '坏日期2', 1),
    file('', '20230103', '100000', '空路径', 1),
  ],
}

const index = buildArchiveIndex(raw)

describe('buildArchiveIndex: 过滤', () => {
  test('剔除 .deleted/ 与 .video_transcode_tmp/ 等隐藏目录', () => {
    const paths = index.records.map((record) => record.relativePath)
    expect(paths.some((p) => p.includes('.deleted'))).toBe(false)
    expect(paths.some((p) => p.includes('.video_transcode_tmp'))).toBe(false)
  })

  test('剔除 00000000、非法日期与空路径', () => {
    const titles = index.records.map((record) => record.title)
    expect(titles).not.toContain('坏日期')
    expect(titles).not.toContain('坏日期2')
    expect(titles).not.toContain('空路径')
  })

  test('只保留 15 个有效文件、14 场直播', () => {
    expect(index.records).toHaveLength(15)
    expect(index.sessions).toHaveLength(14)
    expect(index.recordMap.size).toBe(15)
    expect(index.sessionIndexMap.size).toBe(14)
  })
})

describe('buildArchiveIndex: 分组', () => {
  const sessionA = index.sessions.find((s) => s.key === SESSION_A)!

  test('多分段场次按时间先后排列', () => {
    expect(sessionA.parts.map((p) => p.time)).toEqual(['195626', '195638'])
    expect(sessionA.startTime).toBe('195626')
    expect(sessionA.endTime).toBe('195638')
    expect(sessionA.primaryRecordPath).toBe(`${SESSION_A}/${SESSION_A}_195626.flv`)
    expect(sessionA.partCount).toBe(2)
    expect(sessionA.totalSize).toBe(743342594 + 4004860)
  })

  test('recordMap 记录每个分段所属场次与序号', () => {
    const second = index.recordMap.get(`${SESSION_A}/${SESSION_A}_195638.flv`)!
    expect(second.partIndex).toBe(1)
    expect(second.session).toBe(sessionA)
  })

  test('无目录文件按 `date_title` 归组，并识别 mp4', () => {
    const lone = index.records.find((r) => r.title === '唱歌')!
    expect(lone.sessionKey).toBe('20230701_唱歌')
    expect(lone.format).toBe('flv')
    const mp4 = index.records.find((r) => r.title === '新年')!
    expect(mp4.format).toBe('mp4')
    expect(mp4.year).toBe('2025')
    expect(mp4.month).toBe('01')
  })

  test('场次与文件默认按时间降序', () => {
    expect(index.sessions.slice(0, 4).map((s) => s.key)).toEqual([
      '20250101_七海Nana7mi_新年',
      SESSION_A,
      '20231230_七海Nana7mi_权力的游戏前传！',
      '20230701_唱歌',
    ])
    const times = index.records.map((r) => `${r.date}${r.time}`)
    expect([...times].sort().reverse()).toEqual(times)
  })
})

describe('buildArchiveIndex: 杂项目录拆分', () => {
  const legacy = '21452505-七海Nana7mi'
  const part = (date: string, time: string, title: string) =>
    file(`${legacy}/录制-21452505-${date}-${time}-001-${title}.flv`, date, time, title, 1)
  const split = buildArchiveIndex({
    generated_at: '',
    total_files: 6,
    files: [
      // 同一天同标题的两个分段 → 一场
      part('20230214', '210029', '唱歌'),
      part('20230214', '213500', '唱歌'),
      // 同一天不同标题 → 另一场
      part('20230214', '230000', '游戏'),
      // 不同日期同标题 → 另一场
      part('20230215', '210000', '唱歌'),
      file('YouTube/20250211 来玩一会GTA！！ [七海Nana7mi] (abc).mp4', '20250211', '000000', '来玩一会GTA！！', 1),
      file('YouTube/20241218 随便玩玩动森吧！ [七海Nana7mi] (xyz).mp4', '20241218', '000000', '随便玩玩动森吧！', 1),
    ],
  })

  test('同日期同标题的分段归为一场', () => {
    const singing = split.sessions.find((s) => s.key === `${legacy}/20230214_唱歌`)!
    expect(singing.partCount).toBe(2)
    expect(singing.startTime).toBe('210029')
    expect(singing.endTime).toBe('213500')
    expect(singing.primaryRecordPath).toContain('210029')
  })

  test('不同日期或标题拆成不同的场次', () => {
    expect(split.sessions.map((s) => s.key)).toEqual([
      'YouTube/20250211_来玩一会GTA！！',
      'YouTube/20241218_随便玩玩动森吧！',
      `${legacy}/20230215_唱歌`,
      `${legacy}/20230214_游戏`,
      `${legacy}/20230214_唱歌`,
    ])
    expect(split.overview.yearlyStats.map((y) => [y.year, y.sessions, y.files])).toEqual([
      ['2025', 1, 1],
      ['2024', 1, 1],
      ['2023', 3, 4],
    ])
    // 每个分段的 recordMap 条目都指向自己的场次
    expect(split.records.map((r) => split.recordMap.get(r.relativePath)!.session.key)).toContain(
      `${legacy}/20230214_游戏`,
    )
  })

  test('日期开头的专用目录仍按目录名归组', () => {
    const dedicated = index.sessions.find((s) => s.key === SESSION_A)!
    expect(dedicated.partCount).toBe(2)
    expect(dedicated.parts.every((p) => p.sessionKey === SESSION_A)).toBe(true)
  })
})

describe('buildArchiveIndex: 概览统计', () => {
  const { overview } = index

  test('总数、体积与时间范围', () => {
    expect(overview.totalSessions).toBe(14)
    expect(overview.totalFiles).toBe(15)
    expect(overview.totalSizeBytes).toBe(index.sessions.reduce((sum, s) => sum + s.totalSize, 0))
    expect(overview.earliestDate).toBe('20220115')
    expect(overview.latestDate).toBe('20250101')
    expect(overview.generatedAt).toBe('2027-01-01T05:40:15')
  })

  test('年度统计按年份降序', () => {
    expect(overview.yearlyStats.map((y) => y.year)).toEqual(['2025', '2024', '2023', '2022'])
    expect(overview.yearlyStats.find((y) => y.year === '2022')).toEqual({
      year: '2022',
      sessions: 10,
      files: 10,
      totalSize: 55000,
    })
    expect(overview.yearlyStats.find((y) => y.year === '2024')).toEqual({
      year: '2024',
      sessions: 1,
      files: 2,
      totalSize: 743342594 + 4004860,
    })
    expect(index.availableYears).toEqual(['2025', '2024', '2023', '2022'])
  })

  test('最近 8 场与最大的 5 场（不含 parts）', () => {
    const strip = ({ parts: _parts, ...rest }: (typeof index.sessions)[number]) => rest
    expect(overview.latestSessions).toEqual(index.sessions.slice(0, 8).map(strip))
    expect(overview.largestSessions.map((s) => s.key)).toEqual([
      SESSION_A,
      '20231230_七海Nana7mi_权力的游戏前传！',
      '20221015_七海Nana7mi_直播10',
      '20220915_七海Nana7mi_直播9',
      '20220815_七海Nana7mi_直播8',
    ])
  })
})

describe('URL 工具', () => {
  test('逐段编码中文与特殊字符，保留 /', () => {
    expect(encodeRelativePath(`${SESSION_A}/${SESSION_A}_195626.flv`)).toBe(
      '20240119_%E4%B8%83%E6%B5%B7Nana7mi_%E7%9C%8B%E7%9C%8B/20240119_%E4%B8%83%E6%B5%B7Nana7mi_%E7%9C%8B%E7%9C%8B_195626.flv',
    )
    expect(encodeRelativePath('a+b c#?.mp4')).toBe('a%2Bb%20c%23%3F.mp4')
  })

  test('去掉最后一个扩展名', () => {
    expect(stripExtension('a/b/c.flv')).toBe('a/b/c')
    expect(stripExtension('a/b.partial.mp4')).toBe('a/b.partial')
    expect(stripExtension('a/b')).toBe('a/b')
  })

  test('默认按优先级排序，不改动原数组', () => {
    expect(getOrderedCdnNodes().map((n) => n.id)).toEqual(['cdn3', 'cdn', 'cdn2'])
    expect(getOrderedCdnNodes('auto').map((n) => n.id)).toEqual(['cdn3', 'cdn', 'cdn2'])
    expect(getOrderedCdnNodes('cdn2').map((n) => n.id)).toEqual(['cdn2', 'cdn3', 'cdn'])
    expect(getOrderedCdnNodes('cdn').map((n) => n.id)).toEqual(['cdn', 'cdn3', 'cdn2'])
    expect(CDN_NODES.map((n) => n.id)).toEqual(['cdn3', 'cdn', 'cdn2'])
  })

  test('视频、弹幕、振动地址', () => {
    const path = `${SESSION_A}/${SESSION_A}_195626.flv`
    const encoded = encodeRelativePath(path)
    const video = getVideoUrls(path)
    expect(video.map((v) => v.node.id)).toEqual(['cdn3', 'cdn', 'cdn2'])
    expect(video[1].url).toBe(`https://cdn.nana7mi.live/${encoded}`)
    expect(getDanmakuUrls(path, 'cdn')[0].url).toBe(`https://cdn.nana7mi.live/${stripExtension(encoded)}.xml`)
    expect(getVibrationMetaUrl(path)).toBe(`https://storage.nana7mi.live/${stripExtension(encoded)}.meta`)
  })
})

describe('queryArchiveList', () => {
  test('默认返回场次视图并分页', () => {
    const page1 = queryArchiveList(index, { pageSize: 10 })
    expect(page1.total).toBe(14)
    expect(page1.page).toBe(1)
    expect(page1.totalPages).toBe(2)
    expect(page1.sessions).toHaveLength(10)
    expect(page1.files).toEqual([])

    const page2 = queryArchiveList(index, { pageSize: 10, page: 2 })
    expect(page2.sessions).toHaveLength(4)
    expect(page2.totalSessions).toBe(14)
    expect(page2.totalFiles).toBe(15)
    expect(page2.availableYears).toEqual(['2025', '2024', '2023', '2022'])
  })

  test('pageSize 限制在 1..100', () => {
    expect(queryArchiveList(index, { pageSize: 1000 }).pageSize).toBe(100)
    expect(queryArchiveList(index, { pageSize: 0 }).pageSize).toBe(30)
  })

  test('文件视图返回所有分段', () => {
    const result = queryArchiveList(index, { view: 'files' })
    expect(result.view).toBe('files')
    expect(result.total).toBe(15)
    expect(result.sessions).toEqual([])
    expect(result.files[0].title).toBe('新年')
  })

  test('搜索对标题、文件名、日期、场次 key 做不区分大小写的子串匹配', () => {
    expect(queryArchiveList(index, { search: 'nana7mi' }).total).toBe(14)
    expect(queryArchiveList(index, { search: '看看' }).total).toBe(1)
    expect(queryArchiveList(index, { search: '20231230' }).total).toBe(1)
    expect(queryArchiveList(index, { search: '不存在的标题' }).total).toBe(0)
    expect(queryArchiveList(index, { view: 'files', search: 'NANA7MI_看看' }).total).toBe(2)
  })

  test('按年份与日期范围过滤', () => {
    expect(queryArchiveList(index, { year: '2022' }).total).toBe(10)
    expect(queryArchiveList(index, { year: '1999' }).total).toBe(0)
    expect(queryArchiveList(index, { startDate: '2023-01-01', endDate: '2024-12-31' }).total).toBe(3)
    expect(queryArchiveList(index, { startDate: '20240101' }).total).toBe(2)
    expect(queryArchiveList(index, { endDate: '20221231' }).total).toBe(10)
  })

  test('排序：标题、分段数、体积', () => {
    // 标题排序依赖 locale，用 ASCII 标题单独验证
    const titled = buildArchiveIndex({
      generated_at: '',
      total_files: 3,
      files: [
        file('20240101_七海Nana7mi_b/20240101_七海Nana7mi_b_100000.flv', '20240101', '100000', 'b', 1),
        file('20240102_七海Nana7mi_c/20240102_七海Nana7mi_c_100000.flv', '20240102', '100000', 'c', 1),
        file('20240103_七海Nana7mi_a/20240103_七海Nana7mi_a_100000.flv', '20240103', '100000', 'a', 1),
      ],
    })
    expect(queryArchiveList(titled, { sortBy: 'title' }).sessions.map((s) => s.title)).toEqual(['a', 'b', 'c'])
    expect(queryArchiveList(titled, { sortBy: 'title', sortOrder: 'desc' }).sessions.map((s) => s.title)).toEqual(['c', 'b', 'a'])

    expect(queryArchiveList(index, { sortBy: 'parts' }).sessions[0].partCount).toBe(2)
    // 默认：体积大的在前，显式 asc 时小的在前
    const sizesDesc = index.sessions.map((s) => s.totalSize).sort((a, b) => b - a)
    expect(queryArchiveList(index, { sortBy: 'size' }).sessions.map((s) => s.totalSize)).toEqual(sizesDesc)
    expect(queryArchiveList(index, { sortBy: 'size', sortOrder: 'asc' }).sessions.map((s) => s.totalSize)).toEqual(
      [...sizesDesc].reverse(),
    )
    expect(queryArchiveList(index, { view: 'files', sortBy: 'size', sortOrder: 'asc' }).files[0].fileSize).toBe(100)
    // parts 对文件无意义，退回按时间
    expect(queryArchiveList(index, { view: 'files', sortBy: 'parts' }).files[0].title).toBe('新年')
  })
})

describe('queryRecordDetail', () => {
  const first = `${SESSION_A}/${SESSION_A}_195626.flv`
  const second = `${SESSION_A}/${SESSION_A}_195638.flv`

  test('返回分段上下文与相邻场次', () => {
    const detail = queryRecordDetail(index, second)!
    expect(detail.partIndex).toBe(1)
    expect(detail.prevPart?.relativePath).toBe(first)
    expect(detail.nextPart).toBeNull()
    expect(detail.prevSession).toEqual({
      key: '20231230_七海Nana7mi_权力的游戏前传！',
      title: '权力的游戏前传！',
      date: '20231230',
      primaryRecordPath: '20231230_七海Nana7mi_权力的游戏前传！/20231230_七海Nana7mi_权力的游戏前传！_025639.flv',
    })
    expect(detail.nextSession?.key).toBe('20250101_七海Nana7mi_新年')
  })

  test('最新与最早场次的相邻场次边界', () => {
    const latest = queryRecordDetail(index, '20250101_七海Nana7mi_新年/20250101_七海Nana7mi_新年_000001.mp4')!
    expect(latest.nextSession).toBeNull()
    expect(latest.prevSession?.key).toBe(SESSION_A)

    const earliest = queryRecordDetail(index, '20220115_七海Nana7mi_直播1/20220115_七海Nana7mi_直播1_200000.flv')!
    expect(earliest.prevSession).toBeNull()
    expect(earliest.nextSession?.key).toBe('20220215_七海Nana7mi_直播2')
  })

  test('接受 URL 编码后的 record 参数', () => {
    expect(queryRecordDetail(index, encodeURIComponent(first))?.record.relativePath).toBe(first)
  })

  test('找不到时返回 null', () => {
    expect(queryRecordDetail(index, 'nope.flv')).toBeNull()
    expect(queryRecordDetail(index, '%E0%A4%A')).toBeNull()
  })
})

describe('queryQuickSearch', () => {
  test('空关键词返回最近 6 场', () => {
    const result = queryQuickSearch(index, '  ')
    expect(result.sessions).toEqual(index.sessions.slice(0, 6).map(({ parts: _parts, ...rest }) => rest))
    expect(result.files).toEqual([])
  })

  test('关键词同时匹配场次与文件，各最多 6 条', () => {
    const result = queryQuickSearch(index, '直播')
    expect(result.sessions).toHaveLength(6)
    expect(result.files).toHaveLength(6)
    expect(queryQuickSearch(index, '直播', 3).sessions).toHaveLength(3)
    expect(queryQuickSearch(index, '看看').files).toHaveLength(2)
  })
})

describe('queryVibrationMeta', () => {
  const validPath = `${SESSION_A}/${SESSION_A}_195626.flv`

  test('不在 manifest 中或为空时直接返回 null，不发起请求', async () => {
    const spy = spyOn(globalThis, 'fetch')
    try {
      expect(await queryVibrationMeta(index, '')).toBeNull()
      expect(await queryVibrationMeta(index, 'http://169.254.169.254/latest/meta-data')).toBeNull()
      expect(await queryVibrationMeta(index, 'nope.flv')).toBeNull()
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  test('命中真实记录（含 URL 编码）时代理请求 .meta 并返回 JSON', async () => {
    const payload = { version: 1, complete: true, events: [{ start_ms: 0, end_ms: 100, l: 1000, r: 2000 }] }
    const spy = spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload), { status: 200 }))
    try {
      expect(await queryVibrationMeta(index, encodeURIComponent(validPath))).toEqual(payload)
      expect(spy).toHaveBeenCalledTimes(1)
      expect(spy.mock.calls[0]?.[0]).toBe(getVibrationMetaUrl(validPath))
    } finally {
      spy.mockRestore()
    }
  })

  test('上游返回 404 或非 2xx 时返回 null', async () => {
    const spy = spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(new Response('Error', { status: 502 }))
    try {
      expect(await queryVibrationMeta(index, validPath)).toBeNull()
      expect(await queryVibrationMeta(index, validPath)).toBeNull()
    } finally {
      spy.mockRestore()
    }
  })
})

describe('encodeCompactArchive / hydrateCompactArchive', () => {
  test('紧凑编码再水合后与 buildArchiveIndex 完全一致', () => {
    const raw: RawManifestResponse = {
      generated_at: '2027-01-01T08:00:00',
      total_files: 6,
      files: [
        file(`${SESSION_A}/${SESSION_A}_195638.flv`, '20240119', '195638', '看看', 700),
        file(`${SESSION_A}/${SESSION_A}_001000.flv`, '20240120', '001000', '跨日续播', 300),
        file('21452505-七海Nana7mi/录制-1.flv', '20220302', '200000', '三月快乐', 500),
        file('21452505-七海Nana7mi/录制-2.flv', '20220302', '210000', '三月快乐', 400),
        file('single.mp4', '20250501', '120000', '根目录单文件', 900),
        file('.deleted/skip.mp4', '20250502', '120000', '脏数据', 100),
      ],
    }
    const built = buildArchiveIndex(raw)
    const compact = encodeCompactArchive(built)
    // 确认同日同标题确实被压缩省略
    const partSame = compact.s.find((s) => s[0].startsWith('21452505-'))![6][1]
    expect(partSame).toHaveLength(4)
    expect(partSame[1]).toBe('')

    const hydrated = hydrateCompactArchive(JSON.parse(JSON.stringify(compact)))
    expect(hydrated.sessions).toEqual(built.sessions)
    expect(hydrated.records).toEqual(built.records)
    expect(hydrated.availableYears).toEqual(built.availableYears)
    expect(hydrated.overview).toEqual(built.overview)
    expect([...hydrated.sessionIndexMap.entries()]).toEqual([...built.sessionIndexMap.entries()])
    expect([...hydrated.recordMap.entries()]).toEqual([...built.recordMap.entries()])
  })
})

describe('getArchiveIndex: 预处理优先 + ETag + 上游回退', () => {
  const TTL_MS = 5 * 60 * 1000
  const manifestV1: RawManifestResponse = {
    generated_at: '2027-01-01T00:00:00',
    total_files: 1,
    files: [file(`${SESSION_A}/${SESSION_A}_195626.flv`, '20240119', '195626', '看看', 100)],
  }
  const manifestV2: RawManifestResponse = {
    generated_at: '2027-01-01T01:00:00',
    total_files: 1,
    files: [file('20240120_七海Nana7mi_新场次/20240120_七海Nana7mi_新场次_200000.flv', '20240120', '200000', '新场次', 200)],
  }
  const compactV1 = encodeCompactArchive(buildArchiveIndex(manifestV1))
  const compactV2 = encodeCompactArchive(buildArchiveIndex(manifestV2))

  test('优先读取预处理索引，TTL 过期后带 If-None-Match，304 复用原索引', async () => {
    resetArchiveCacheForTest()
    let now = 1_000_000
    const nowSpy = spyOn(Date, 'now').mockImplementation(() => now)
    let jsonCalls = 0
    const notModified = new Response(null, { status: 304 })
    notModified.json = async () => {
      jsonCalls++
      throw new Error('304 must not call json()')
    }
    const fetchSpy = spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(compactV1), {
        status: 200,
        headers: { ETag: '"p1"' },
      }))
      .mockResolvedValueOnce(notModified)
    try {
      const first = await getArchiveIndex()
      expect(first.overview.generatedAt).toBe('2027-01-01T00:00:00')
      expect(fetchSpy.mock.calls[0]?.[0]).toBe(PREBUILT_ARCHIVE_URL)

      now += TTL_MS - 1
      expect(await getArchiveIndex()).toBe(first)
      expect(fetchSpy).toHaveBeenCalledTimes(1)

      now += 2
      const second = await getArchiveIndex()
      expect(second).toBe(first)
      expect(jsonCalls).toBe(0)
      expect(fetchSpy.mock.calls[1]?.[0]).toBe(PREBUILT_ARCHIVE_URL)
      const secondHeaders = fetchSpy.mock.calls[1]?.[1]?.headers as Record<string, string>
      expect(secondHeaders['If-None-Match']).toBe('"p1"')
    } finally {
      fetchSpy.mockRestore()
      nowSpy.mockRestore()
      resetArchiveCacheForTest()
    }
  })

  test('预处理源 404 时平滑回退上游 manifest，且不串用 ETag', async () => {
    resetArchiveCacheForTest()
    let now = 2_000_000
    const nowSpy = spyOn(Date, 'now').mockImplementation(() => now)
    const fetchSpy = spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(compactV1), {
        status: 200,
        headers: { ETag: '"prebuilt-etag"' },
      }))
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(manifestV2), {
        status: 200,
        headers: { ETag: '"upstream-etag"' },
      }))
    try {
      const first = await getArchiveIndex()
      expect(first.overview.generatedAt).toBe('2027-01-01T00:00:00')

      now += TTL_MS + 1
      const second = await getArchiveIndex()
      expect(second).not.toBe(first)
      expect(second.sessions[0].title).toBe('新场次')
      expect(fetchSpy.mock.calls[1]?.[0]).toBe(PREBUILT_ARCHIVE_URL)
      expect(fetchSpy.mock.calls[2]?.[0]).toBe(MANIFEST_URL)
      const upstreamHeaders = fetchSpy.mock.calls[2]?.[1]?.headers as Record<string, string>
      expect(upstreamHeaders['If-None-Match']).toBeUndefined()
    } finally {
      fetchSpy.mockRestore()
      nowSpy.mockRestore()
      resetArchiveCacheForTest()
    }
  })

  test('预处理源与上游均返回 200 新 ETag 时正常刷新', async () => {
    resetArchiveCacheForTest()
    let now = 2_500_000
    const nowSpy = spyOn(Date, 'now').mockImplementation(() => now)
    const fetchSpy = spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(compactV1), {
        status: 200,
        headers: { ETag: '"p1"' },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify(compactV2), {
        status: 200,
        headers: { ETag: '"p2"' },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
    try {
      const first = await getArchiveIndex()
      now += TTL_MS + 1
      const second = await getArchiveIndex()
      expect(second).not.toBe(first)
      expect(second.sessions[0].title).toBe('新场次')

      now += TTL_MS + 1
      expect(await getArchiveIndex()).toBe(second)
      const thirdHeaders = fetchSpy.mock.calls[2]?.[1]?.headers as Record<string, string>
      expect(thirdHeaders['If-None-Match']).toBe('"p2"')
    } finally {
      fetchSpy.mockRestore()
      nowSpy.mockRestore()
      resetArchiveCacheForTest()
    }
  })

  test('缓存过期且双源均失败时回退到旧缓存', async () => {
    resetArchiveCacheForTest()
    let now = 3_000_000
    const nowSpy = spyOn(Date, 'now').mockImplementation(() => now)
    const fetchSpy = spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(compactV1), {
        status: 200,
        headers: { ETag: '"p1"' },
      }))
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockResolvedValueOnce(new Response('Server Error', { status: 500 }))
    try {
      const first = await getArchiveIndex()
      now += TTL_MS + 1
      expect(await getArchiveIndex()).toBe(first)
      expect(fetchSpy).toHaveBeenCalledTimes(3)
    } finally {
      fetchSpy.mockRestore()
      nowSpy.mockRestore()
      resetArchiveCacheForTest()
    }
  })
})
