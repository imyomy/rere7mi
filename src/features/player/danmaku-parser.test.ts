import { describe, expect, it } from 'bun:test'
import { findDanmakuStartIndex, parseBililiveXml } from './danmaku-parser'

const SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<i>
<chatserver>chat.bilibili.com</chatserver>
<mission>0</mission>
<maxlimit>1000</maxlimit>
<state>0</state>
<real_name>0</real_name>
<source>k-v</source>
<BililiveRecorderRecordInfo roomid="21452505" shortid="0" name="七海Nana7mi" title="【B限】歌回 &amp; 杂谈" areanameparent="虚拟主播" areanamechild="虚拟Gamer" start_time="2024-01-19 19:56:38" />
<d p="1.5,1,25,16777215,1704662208,0,abc123,1">第一条 &lt;弹幕&gt;</d>
<d p="0.25,1,25,16777215,1704662208,0,def456,2">早到的弹幕</d>
<d p="3,4,25,16777215,1704662208,0,aaa,3">底部弹幕</d>
<d p="3,5,25,16777215,1704662208,0,bbb,4">顶部弹幕</d>
<d p="4,6,25,16777215,1704662208,0,ccc,5">逆向滚动按普通滚动处理</d>
<d p="5,1,18,16711680,1704662208,0,ddd,6">小字红色</d>
<d p="6,1,36,255,1704662208,0,eee,7">大字 #0000ff</d>
<d p="7,1,25,16777215,1704662208,0,fff,8"></d>
<d p="abc,1,25,16777215,1704662208,0,ggg,9">时间非法</d>
<d p="8,1,25,16777215,1704662208,0,hhh,10">实体 &amp; &quot;引号&quot; &apos;单引号&apos; &#123;花括号&#125; &#x1f600;</d>
<d p="8.5,1,25,16777215,1704662208,0,iii,11">&amp;lt; 只反转一次</d>
<sc ts="2" user="用户甲" price="30">SC 有点贵</sc>
<sc price="100" ts="1" user="用户乙">属性顺序不同的 SC</sc>
<sc ts="9" user="用户丙" price="500"></sc>
<gift ts="1" user="观众" giftname="辣条" price="0">1</gift>
<guard ts="2" user="舰长" level="3" price="198000">1</guard>
</i>`

describe('parseBililiveXml', () => {
  const data = parseBililiveXml(SAMPLE)

  it('解析录播信息', () => {
    expect(data.info).toEqual({
      roomId: '21452505',
      name: '七海Nana7mi',
      title: '【B限】歌回 & 杂谈',
      areaParent: '虚拟主播',
      areaChild: '虚拟Gamer',
      startTime: '2024-01-19 19:56:38',
    })
  })

  it('缺少录播信息时返回 null', () => {
    expect(parseBililiveXml('<i></i>').info).toBeNull()
  })

  it('按时间升序排列并跳过空文本与非法时间', () => {
    expect(data.items.map((item) => item.text)).toEqual([
      '早到的弹幕',
      '第一条 <弹幕>',
      '底部弹幕',
      '顶部弹幕',
      '逆向滚动按普通滚动处理',
      '小字红色',
      '大字 #0000ff',
      '实体 & "引号" \'单引号\' {花括号} 😀',
      '&lt; 只反转一次',
    ])
    expect(data.items.map((item) => item.id)).toEqual([...Array(9).keys()])
  })

  it('识别滚动、底部、顶部模式', () => {
    const modes = Object.fromEntries(data.items.map((item) => [item.text, item.mode]))
    expect(modes['第一条 <弹幕>']).toBe('scroll')
    expect(modes['底部弹幕']).toBe('bottom')
    expect(modes['顶部弹幕']).toBe('top')
    expect(modes['逆向滚动按普通滚动处理']).toBe('scroll')
  })

  it('格式化颜色、字号与用户哈希', () => {
    const red = data.items.find((item) => item.text === '小字红色')!
    const big = data.items.find((item) => item.text === '大字 #0000ff')!
    expect(red.color).toBe('#ff0000')
    expect(red.fontSize).toBe(18)
    expect(big.color).toBe('#0000ff')
    expect(big.fontSize).toBe(36)
    expect(data.items[0].userHash).toBe('def456')
  })

  it('解析醒目留言并按时间排序', () => {
    expect(data.superChats).toEqual([
      { id: 0, time: 1, user: '用户乙', price: 100, text: '属性顺序不同的 SC' },
      { id: 1, time: 2, user: '用户甲', price: 30, text: 'SC 有点贵' },
    ])
  })

  it('解析带 user/raw 等额外属性的真实录播姬弹幕并跳过缺少 p 属性的标签', () => {
    const xml = `<i>
<d p="2.207,1,25,16777215,1794350085901,0,23923683,0" user="天字一号串" raw="[[0,1,25,16777215]]">哦咩得多</d>
<d user="无p">跳过</d>
<d xp="1,1,25,16777215,0,0,xyz,1">不要误匹配xp</d>
</i>`
    expect(parseBililiveXml(xml).items).toEqual([
      {
        id: 0,
        time: 2.207,
        mode: 'scroll',
        fontSize: 25,
        color: '#ffffff',
        userHash: '23923683',
        text: '哦咩得多',
      },
    ])
  })
})

describe('findDanmakuStartIndex', () => {
  const items = [{ time: 1 }, { time: 3 }, { time: 3 }, { time: 7 }]

  it('返回第一个不早于目标时间的下标', () => {
    expect(findDanmakuStartIndex(items, 0)).toBe(0)
    expect(findDanmakuStartIndex(items, 1)).toBe(0)
    expect(findDanmakuStartIndex(items, 2)).toBe(1)
    expect(findDanmakuStartIndex(items, 3)).toBe(1)
    expect(findDanmakuStartIndex(items, 4)).toBe(3)
    expect(findDanmakuStartIndex(items, 99)).toBe(4)
  })

  it('空列表返回 0', () => {
    expect(findDanmakuStartIndex([], 5)).toBe(0)
  })
})
