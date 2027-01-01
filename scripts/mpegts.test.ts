import { expect, test } from 'bun:test'
import { runInNewContext } from 'node:vm'
import { patchMpegts } from './mpegts'

// Expose the bundled constructors in a test-only VM. Only the browser's
// SourceBuffer and media element are simulated.
const scope: any = { setTimeout, clearTimeout, self: {}, navigator: { userAgent: 'test' }, console }
scope.self = scope.window = scope
let code = patchMpegts().replace('export default', 'globalThis.lib =')
for (const [name, method] of Object.entries({
  Loading: '_recoverQuota', MSE: '_doAppendSegments', Remuxer: '_remuxAudio',
})) {
  code = code.replace('e.prototype.' + method + '=', `globalThis.${name}=e,e.prototype.${method}=`)
}
runInNewContext(code, scope)

const ranges = (start: number, end: number) => ({ length: 1, start: () => start, end: () => end })

function setup(now: number) {
  const media = Object.assign(new EventTarget(), { currentTime: now, buffered: ranges(0, now + 18) })
  const engine = scope.lib.createPlayer({ type: 'flv', url: 'test' })._player_engine
  const config = { lazyLoad: true, lazyLoadMaxDuration: 60, lazyLoadRecoverDuration: 30,
    autoCleanupMaxBackwardDuration: 45, autoCleanupMinBackwardDuration: 20 }
  const calls: string[] = []
  engine._media_element = media
  const loading = engine._loading_controller = new scope.Loading(config, media,
    () => calls.push('pause'), () => calls.push('resume'))
  const mse = engine._mse_controller = new scope.MSE(config)
  mse._mediaSource = { readyState: 'open' }
  mse.on('buffer_full', () => engine._onMSEBufferFull())
  mse.on('update_end', () => engine._onMSEUpdateEnd())
  const sb = mse._sourceBuffers.video = {
    updating: false, full: true, buffered: media.buffered,
    remove(start: number, end: number) {
      calls.push(`remove ${start}-${end}`)
      this.updating = true
    },
    appendBuffer(data: Uint8Array) {
      calls.push('append ' + data[0])
      if (this.full) throw new DOMException('full', 'QuotaExceededError')
      this.updating = true
    },
  }
  function tick(time: number) {
    media.currentTime = time
    media.dispatchEvent(new Event('timeupdate'))
  }
  function done() {
    sb.updating = false
    mse._onSourceBufferUpdateEnd()
  }
  const append = (id: number) => mse.appendMediaSegment({ type: 'video', data: Uint8Array.of(id) })
  return { append, tick, done, calls, config, sb, loading, mse, engine }
}

test('quota removes only old data, drains FIFO on updateend and waits for low water', () => {
  const { append, done, calls, config, sb, tick, loading } = setup(20)
  append(1)
  append(2)
  expect(calls).toEqual(['append 1', 'pause', 'remove 0-15'])
  expect(config.lazyLoadMaxDuration).toBeCloseTo(10.8)
  expect(config.lazyLoadRecoverDuration).toBeCloseTo(5.4)
  sb.full = false
  done()
  done()
  done()
  loading.resumeTransmuxer()
  tick(32)
  expect(calls).toEqual(['append 1', 'pause', 'remove 0-15', 'append 1', 'append 2'])
  tick(33)
  tick(34)
  expect(calls.slice(5)).toEqual(['resume'])
})

test('no old data and repeated failures retry at most once per second of progress', () => {
  const { append, tick, done, calls, loading } = setup(0)
  append(1)
  for (let i = 0; i < 30; i++) {
    tick(i / 10)
    done()
  }
  expect(calls).toEqual(['append 1', 'pause', 'append 1', 'append 1'])
  tick(6)
  done()
  tick(6.1)
  done()
  expect(calls.slice(4)).toEqual(['remove 0-1', 'append 1'])
  loading.destroy()
  tick(8)
  expect(calls).toHaveLength(6)
})

test('AAC resets on seek, rebases extreme drift after seek and fills small gaps', () => {
  const mux = new scope.Remuxer({ fixAudioTimestampGap: true })
  mux._audioMeta = { codec: 'mp4a.40.2', originalCodec: 'mp4a.40.2', channelCount: 2, refSampleDuration: 20 }
  mux._dtsBase = 0
  mux._dtsBaseInited = true
  mux._audioNextDts = 100
  mux.seek(900000)
  expect(mux._audioNextDts).toBeUndefined()
  let segment: any
  mux.onMediaSegment = (_type: string, result: any) => { segment = result }
  function sample(dts: number) {
    mux._remuxAudio({ type: 'audio', id: 2, sequenceNumber: 0, length: 1,
      samples: [{ unit: Uint8Array.of(1), dts, pts: dts }] }, true)
  }
  sample(100)
  sample(900000)
  expect(segment.sampleCount).toBe(1)
  expect(segment.info.beginDts).toBe(900000)
  sample(900100)
  expect(segment.sampleCount).toBe(5)
})

test('unbuffered seek discards the blocked queue without resuming the old request', () => {
  const { append, tick, calls, engine, mse, loading, sb } = setup(0)
  append(1)
  Object.assign(sb, { abort() {} })
  engine._transmuxer = { seek: (ms: number) => calls.push('seek ' + ms) }
  engine._onRequiredUnbufferedSeek(900000)
  tick(900)
  expect(calls).toEqual(['append 1', 'pause', 'remove 0-18', 'seek 900000'])
  expect(mse._hasPendingSegments()).toBe(false)
  expect(loading._paused).toBe(false)
})

test('dist patch rejects missing and duplicate anchors', () => {
  const anchor = 'seek=function(e){this._audioStashedLastSample=null'
  expect(() => patchMpegts('')).toThrow('Expected one')
  expect(() => patchMpegts(anchor + anchor)).toThrow('Expected one')
})
