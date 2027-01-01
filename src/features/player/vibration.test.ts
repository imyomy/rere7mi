import { describe, expect, it } from 'bun:test'
import {
  computeVibrationHeatBuckets,
  findActiveVibrationEventIndex,
  normalizeVibrationEvents,
  type VibrationEvent,
} from './vibration'

const event = (start_ms: number, end_ms: number, l = 100, r = 200): VibrationEvent => ({
  start_ms,
  end_ms,
  l,
  r,
})

describe('normalizeVibrationEvents', () => {
  it('非数组返回空列表', () => {
    expect(normalizeVibrationEvents(null)).toEqual([])
    expect(normalizeVibrationEvents({ events: [] })).toEqual([])
  })

  it('丢弃时间非法或结束早于开始的条目', () => {
    const raw = [
      event(0, 100),
      { start_ms: 10, end_ms: 5, l: 1, r: 1 },
      { start_ms: 'a', end_ms: 5, l: 1, r: 1 },
      { start_ms: 0, end_ms: Number.NaN, l: 1, r: 1 },
      { start_ms: 0, end_ms: Number.POSITIVE_INFINITY, l: 1, r: 1 },
      null,
      'text',
    ]
    expect(normalizeVibrationEvents(raw)).toEqual([event(0, 100)])
  })

  it('强度截断到 0..65535，缺失时为 0', () => {
    const [only] = normalizeVibrationEvents([{ start_ms: 0, end_ms: 1, l: 999999, r: -50 }])
    expect(only).toEqual({ start_ms: 0, end_ms: 1, l: 65535, r: 0 })
    const [missing] = normalizeVibrationEvents([{ start_ms: 0, end_ms: 1 }])
    expect(missing).toEqual({ start_ms: 0, end_ms: 1, l: 0, r: 0 })
  })

  it('按开始时间排序', () => {
    const events = normalizeVibrationEvents([event(300, 400), event(100, 200), event(200, 500)])
    expect(events.map((item) => item.start_ms)).toEqual([100, 200, 300])
  })
})

describe('findActiveVibrationEventIndex', () => {
  const events = [event(0, 100), event(200, 300, 1, 1), event(200, 300, 2, 2), event(1000, 1500)]

  it('返回包含当前时间的事件下标', () => {
    expect(findActiveVibrationEventIndex(events, 0)).toBe(0)
    expect(findActiveVibrationEventIndex(events, 50)).toBe(0)
    expect(findActiveVibrationEventIndex(events, 100)).toBe(0)
    expect(findActiveVibrationEventIndex(events, 250)).toBe(2)
    expect(findActiveVibrationEventIndex(events, 1200)).toBe(3)
  })

  it('落在事件之间时返回 -1', () => {
    expect(findActiveVibrationEventIndex(events, -1)).toBe(-1)
    expect(findActiveVibrationEventIndex(events, 150)).toBe(-1)
    expect(findActiveVibrationEventIndex(events, 301)).toBe(-1)
    expect(findActiveVibrationEventIndex(events, 9999)).toBe(-1)
    expect(findActiveVibrationEventIndex([], 0)).toBe(-1)
  })

  it('60Hz 瞬间采样按短脉冲处理，不受小数时间影响', () => {
    const samples = [event(566, 566), event(583, 583), event(600, 600)]
    expect(findActiveVibrationEventIndex(samples, 565.9)).toBe(-1)
    expect(findActiveVibrationEventIndex(samples, 566)).toBe(0)
    expect(findActiveVibrationEventIndex(samples, 570.4)).toBe(0)
    expect(findActiveVibrationEventIndex(samples, 590)).toBe(1)
    expect(findActiveVibrationEventIndex(samples, 650)).toBe(2)
    expect(findActiveVibrationEventIndex(samples, 651)).toBe(-1)
  })
})

describe('computeVibrationHeatBuckets', () => {
  it('恰好落在桶边界的瞬间采样不会丢失', () => {
    expect(computeVibrationHeatBuckets([event(2000, 2000, 65535, 65535)], 10, 5)).toEqual([0, 1, 0, 0, 0])
  })
  it('把事件摊到对应时间桶并归一化强度', () => {
    const buckets = computeVibrationHeatBuckets([event(0, 1000, 65535, 0), event(2500, 2600, 0, 32767)], 10, 10)
    expect(buckets).toEqual([1, 0, 32767 / 65535, 0, 0, 0, 0, 0, 0, 0])
  })

  it('同一桶内取最大强度', () => {
    const buckets = computeVibrationHeatBuckets([event(0, 100, 1000, 0), event(50, 150, 0, 30000)], 1, 4)
    expect(buckets[0]).toBeCloseTo(30000 / 65535)
  })

  it('时长非法或桶数非法时返回全零', () => {
    expect(computeVibrationHeatBuckets([event(0, 100)], 0, 3)).toEqual([0, 0, 0])
    expect(computeVibrationHeatBuckets([event(0, 100)], 10, 0)).toEqual([])
  })

  it('超出时长的事件被截断在最后一个桶', () => {
    const buckets = computeVibrationHeatBuckets([event(15000, 20000, 65535, 65535)], 10, 5)
    expect(buckets).toEqual([0, 0, 0, 0, 1])
  })
})
