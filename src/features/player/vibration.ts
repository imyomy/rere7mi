export interface VibrationEvent {
  start_ms: number
  end_ms: number
  l: number
  r: number
}

export interface VibrationMetaResponse {
  version?: number
  extracted_at?: string
  complete?: boolean
  events?: VibrationEvent[]
}

export interface VibrationStatus {
  eventCount: number
  enabled: boolean
  supported: boolean
  vibrateApi: boolean
  gamepadCount: number
  rumbleGamepadCount: number
  gamepadArmed: boolean
  activeIntensity: number
}

const MAX_MAGNITUDE = 65535
/** 单次下发的最长效果时长；更长的事件由循环续发。 */
const MAX_EFFECT_MS = 1000
const MIN_EFFECT_MS = 16
/** 采样型事件 `start_ms === end_ms` 只是一个瞬间，按这么长的脉冲处理（略长于 60Hz 采样间隔）。 */
const PULSE_HOLD_MS = 50
/** 相邻采样强度变化小于这个比例时不重复下发效果。 */
const MAGNITUDE_TOLERANCE = MAX_MAGNITUDE * 0.05

function clampMagnitude(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(MAX_MAGNITUDE, Math.max(0, value)) : 0
}

/** 校验并整理原始事件：丢弃非法项，强度截断到 0..65535，按开始时间排序。 */
export function normalizeVibrationEvents(raw: unknown): VibrationEvent[] {
  if (!Array.isArray(raw)) return []
  const events: VibrationEvent[] = []
  for (const entry of raw as unknown[]) {
    if (!entry || typeof entry !== 'object') continue
    const { start_ms, end_ms, l, r } = entry as Partial<VibrationEvent>
    if (typeof start_ms !== 'number' || !Number.isFinite(start_ms)) continue
    if (typeof end_ms !== 'number' || !Number.isFinite(end_ms) || end_ms < start_ms) continue
    events.push({ start_ms, end_ms, l: clampMagnitude(l), r: clampMagnitude(r) })
  }
  return events.sort((a, b) => a.start_ms - b.start_ms)
}

/** 事件的生效终点：有时长的事件到 `end_ms`，瞬间采样则保持一个短脉冲。 */
function activeEndMs(event: VibrationEvent): number {
  return event.end_ms > event.start_ms ? event.end_ms : event.start_ms + PULSE_HOLD_MS
}

/** 返回 `timeMs` 时刻生效的事件下标，没有时为 -1。 */
export function findActiveVibrationEventIndex(events: readonly VibrationEvent[], timeMs: number): number {
  let low = 0
  let high = events.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (events[mid].start_ms <= timeMs) low = mid + 1
    else high = mid
  }
  const index = low - 1
  return index >= 0 && timeMs <= activeEndMs(events[index]) ? index : -1
}

/** 把事件按时间摊成 `bucketCount` 个 0..1 的强度桶，供进度条渲染热度。 */
export function computeVibrationHeatBuckets(
  events: readonly VibrationEvent[],
  durationSec: number,
  bucketCount = 100,
): number[] {
  if (bucketCount <= 0 || !(durationSec > 0)) return new Array<number>(Math.max(0, bucketCount)).fill(0)
  const buckets = new Array<number>(bucketCount).fill(0)
  for (const event of events) {
    const intensity = Math.max(event.l, event.r) / MAX_MAGNITUDE
    const first = Math.min(bucketCount - 1, Math.floor((event.start_ms / 1000 / durationSec) * bucketCount))
    // 结束时刻恰好落在桶边界时不算进下一个桶；瞬间采样至少落在开始所在的桶。
    const last = Math.max(
      first,
      Math.min(bucketCount - 1, Math.ceil((event.end_ms / 1000 / durationSec) * bucketCount) - 1),
    )
    for (let index = first; index <= last; index++) {
      buckets[index] = Math.max(buckets[index], intensity)
    }
  }
  return buckets
}

/** Firefox 旧实现只有 `hapticActuators[].pulse`，TS 的 DOM lib 尚未收录。 */
interface LegacyHapticGamepad extends Gamepad {
  hapticActuators?: Array<{ pulse(intensity: number, duration: number): Promise<boolean> }>
}

function getHapticActuator(gamepad: Gamepad) {
  return (gamepad as LegacyHapticGamepad).hapticActuators?.[0]
}

function hasRumble(gamepad: Gamepad | null): gamepad is Gamepad {
  return !!gamepad && (!!gamepad.vibrationActuator || !!getHapticActuator(gamepad))
}

function getRumbleGamepads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return []
  return Array.from(navigator.getGamepads()).filter(hasRumble)
}

export class VibrationController {
  private events: VibrationEvent[] = []
  private video: HTMLVideoElement | null = null
  private status: VibrationStatus
  private readonly listeners = new Set<(status: VibrationStatus) => void>()
  private frame: number | null = null
  private activeIndex = -1
  private effectEndMs = -1
  private lastL = 0
  private lastR = 0

  constructor() {
    this.status = {
      eventCount: 0,
      enabled: false,
      supported: false,
      vibrateApi: typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function',
      gamepadCount: 0,
      rumbleGamepadCount: 0,
      gamepadArmed: false,
      activeIntensity: 0,
    }
  }

  subscribe = (listener: (status: VibrationStatus) => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getStatus = () => this.status

  load(meta: VibrationMetaResponse | null) {
    this.stop()
    this.events = normalizeVibrationEvents(meta?.events)
    this.update({ eventCount: this.events.length })
    this.syncLoop()
  }

  setEnabled(enabled: boolean) {
    this.update({ enabled })
    if (!enabled) this.stop()
    this.syncLoop()
  }

  attachToVideo(video: HTMLVideoElement | null) {
    this.detach()
    this.video = video
    if (!video) return
    video.addEventListener('play', this.onPlay)
    video.addEventListener('seeking', this.stop)
    video.addEventListener('seeked', this.syncLoop)
    video.addEventListener('ended', this.stop)
    video.addEventListener('pause', this.stop)
    document.addEventListener('visibilitychange', this.syncLoop)
    this.syncLoop()
  }

  detach() {
    const video = this.video
    if (video) {
      video.removeEventListener('play', this.onPlay)
      video.removeEventListener('seeking', this.stop)
      video.removeEventListener('seeked', this.syncLoop)
      video.removeEventListener('ended', this.stop)
      video.removeEventListener('pause', this.stop)
      document.removeEventListener('visibilitychange', this.syncLoop)
    }
    this.video = null
    this.stop()
  }

  /** 立即停止当前震动并取消循环，下次 play/seeked 时恢复。 */
  stop = () => {
    this.cancelLoop()
    if (this.activeIndex !== -1 || this.effectEndMs !== -1) this.rumble(getRumbleGamepads(), 0, 0, 0)
    this.activeIndex = -1
    this.effectEndMs = -1
    this.lastL = 0
    this.lastR = 0
    this.update({ activeIntensity: 0 })
  }

  private readonly onPlay = () => {
    this.activeIndex = -1
    this.effectEndMs = -1
    this.syncLoop()
  }

  private readonly syncLoop = () => {
    const video = this.video
    const shouldRun =
      !!video && this.status.enabled && !video.paused && !video.ended && !document.hidden && this.events.length > 0
    if (shouldRun && this.frame === null) {
      this.frame = requestAnimationFrame(this.tick)
    } else if (!shouldRun) {
      this.cancelLoop()
    }
  }

  private cancelLoop() {
    if (this.frame === null) return
    cancelAnimationFrame(this.frame)
    this.frame = null
  }

  private readonly tick = () => {
    this.frame = null
    const video = this.video
    if (!video || !this.status.enabled || video.paused || video.ended || document.hidden) return

    const gamepads = this.pollGamepads()
    const timeMs = video.currentTime * 1000
    const index = findActiveVibrationEventIndex(this.events, timeMs)
    if (index === -1) {
      if (this.activeIndex !== -1) {
        this.rumble(gamepads, 0, 0, 0)
        this.activeIndex = -1
        this.effectEndMs = -1
        this.lastL = 0
        this.lastR = 0
        this.update({ activeIntensity: 0 })
      }
    } else {
      const event = this.events[index]
      // 60Hz 采样流里强度几乎不变时不逐帧重复下发，只在效果快到期或强度明显变化时续发。
      const intensityChanged =
        Math.abs(event.l - this.lastL) >= MAGNITUDE_TOLERANCE || Math.abs(event.r - this.lastR) >= MAGNITUDE_TOLERANCE
      if (timeMs >= this.effectEndMs || intensityChanged) {
        const duration = Math.min(MAX_EFFECT_MS, Math.max(MIN_EFFECT_MS, activeEndMs(event) - timeMs))
        this.rumble(gamepads, event.l, event.r, duration)
        this.effectEndMs = timeMs + duration
        this.activeIndex = index
        this.lastL = event.l
        this.lastR = event.r
        this.update({ activeIntensity: Math.max(event.l, event.r) / MAX_MAGNITUDE })
      }
    }
    if (this.frame === null) this.frame = requestAnimationFrame(this.tick)
  }

  private pollGamepads(): Gamepad[] {
    let armed = this.status.gamepadArmed
    let gamepadCount = 0
    const rumbleGamepads: Gamepad[] = []
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      for (const gamepad of navigator.getGamepads()) {
        if (!gamepad) continue
        gamepadCount++
        if (hasRumble(gamepad)) rumbleGamepads.push(gamepad)
        if (gamepad.buttons.some((button) => button.pressed)) armed = true
      }
    }
    this.update({
      gamepadCount,
      rumbleGamepadCount: rumbleGamepads.length,
      gamepadArmed: armed,
      supported: this.status.vibrateApi || rumbleGamepads.length > 0,
    })
    return rumbleGamepads
  }

  private rumble(gamepads: readonly Gamepad[], l: number, r: number, duration: number) {
    const strongMagnitude = l / MAX_MAGNITUDE
    const weakMagnitude = r / MAX_MAGNITUDE
    for (const gamepad of gamepads) {
      const actuator = gamepad.vibrationActuator
      if (actuator) {
        actuator.playEffect('dual-rumble', { startDelay: 0, duration, strongMagnitude, weakMagnitude }).catch(() => {})
      } else {
        getHapticActuator(gamepad)?.pulse(Math.max(strongMagnitude, weakMagnitude), duration).catch(() => {})
      }
    }
    if (this.status.vibrateApi) {
      navigator.vibrate(strongMagnitude === 0 && weakMagnitude === 0 ? 0 : duration)
    }
  }

  private update(patch: Partial<VibrationStatus>) {
    let changed = false
    for (const key of Object.keys(patch) as (keyof VibrationStatus)[]) {
      if (this.status[key] !== patch[key]) {
        changed = true
        break
      }
    }
    if (!changed) return
    this.status = { ...this.status, ...patch }
    for (const listener of this.listeners) listener(this.status)
  }
}
