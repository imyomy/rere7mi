"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type * as React from "react";
import type Mpegts from "mpegts.js";
import { DanmakuCanvas } from "@/features/player/danmaku-canvas";
import type { DanmakuItem, RecordXmlInfo, SuperChatItem } from "@/features/player/danmaku-parser";
import type { DanmakuWorkerRequest, DanmakuWorkerResponse } from "@/features/player/danmaku.worker";
import { PlayerControls, type DanmakuSettings } from "@/features/player/player-controls";
import {
  VibrationController,
  computeVibrationHeatBuckets,
  normalizeVibrationEvents,
  type VibrationMetaResponse,
} from "@/features/player/vibration";
import { usePreferences, type UserPreferences } from "@/lib/storage";
import { getDanmakuUrls, getVideoUrls, type CdnId, type LiveRecord } from "@/lib/upstream";
import { fetchVibrationMeta } from "@/server/records";
import { cn } from "@/lib/utils";

export interface DanmakuState {
  items: readonly DanmakuItem[];
  superChats: readonly SuperChatItem[];
  info: RecordXmlInfo | null;
  loading: boolean;
  error: string | null;
}

export interface VideoPlayerProps {
  record: LiveRecord;
  initialTime?: number;
  /** 加载完成后自动尝试播放；受浏览器自动播放策略限制时静默失败。 */
  autoPlay?: boolean;
  className?: string;
  onProgress?: (timeSec: number, durationSec: number) => void;
  onEnded?: () => void;
  /** 视频暂停时触发，用于立即保存进度并触发同步。 */
  onPause?: () => void;
  onDanmakuStateChange?: (state: DanmakuState) => void;
  onVibrationInfoChange?: (info: { hasEvents: boolean; eventCount: number }) => void;
  theaterMode?: boolean;
  onToggleTheater?: () => void;
  seekRef?: React.MutableRefObject<((timeSec: number) => void) | null>;
}

interface Source {
  path: string;
  cdn: CdnId | "auto";
  /** 当前尝试到的线路下标，失败后自动递增。 */
  attempt: number;
  /** 手动重试计数，用来重新触发加载。 */
  retry: number;
}

const EMPTY_DANMAKU: DanmakuState = { items: [], superChats: [], info: null, loading: false, error: null };
const DANMAKU_PREFERENCE_KEYS = {
  opacity: "danmakuOpacity",
  fontSize: "danmakuFontSize",
  area: "danmakuArea",
  speed: "danmakuSpeed",
  blockKeywords: "danmakuBlockKeywords",
} as const satisfies Record<keyof DanmakuSettings, keyof UserPreferences>;

const TYPING_TARGET =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="slider"], [role="combobox"]';
const INTERACTIVE_TARGET = 'button, a, [role="button"], [role="radio"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="option"]';

function lastBufferedEnd(ranges: TimeRanges): number {
  return ranges.length > 0 ? ranges.end(ranges.length - 1) : 0;
}

function silent(): void {}

export function VideoPlayer({
  record,
  initialTime = 0,
  autoPlay = false,
  className,
  onProgress,
  onEnded,
  onPause,
  onDanmakuStateChange,
  onVibrationInfoChange,
  theaterMode = false,
  onToggleTheater,
  seekRef,
}: VideoPlayerProps): React.ReactElement {
  const { preferences, updatePreferences } = usePreferences();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const setVideo = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element;
    setVideoEl(element);
  }, []);

  const [source, setSource] = useState<Source>(() => ({
    path: record.relativePath,
    cdn: preferences.preferredCdn,
    attempt: 0,
    retry: 0,
  }));
  if (source.path !== record.relativePath) {
    setSource({ path: record.relativePath, cdn: preferences.preferredCdn, attempt: 0, retry: 0 });
  }
  const videoUrls = useMemo(() => getVideoUrls(record.relativePath, source.cdn), [record.relativePath, source.cdn]);
  const activeCdn = videoUrls[source.attempt % videoUrls.length].node;

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [webFullscreen, setWebFullscreen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [danmaku, setDanmaku] = useState<DanmakuState>(EMPTY_DANMAKU);
  const [vibrationMeta, setVibrationMeta] = useState<VibrationMetaResponse | null>(null);
  const [vibrationController] = useState(() => new VibrationController());
  const vibrationStatus = useSyncExternalStore(
    vibrationController.subscribe,
    vibrationController.getStatus,
    vibrationController.getStatus,
  );
  const vibrationEvents = useMemo(() => normalizeVibrationEvents(vibrationMeta?.events), [vibrationMeta]);
  const vibrationHeat = useMemo(
    () => computeVibrationHeatBuckets(vibrationEvents, duration),
    [vibrationEvents, duration],
  );

  const callbacksRef = useRef({ onProgress, onEnded, onPause, onDanmakuStateChange, onVibrationInfoChange });
  const initialTimeRef = useRef(initialTime);
  /** 切换线路、手动重试或缓冲停滞自愈时保留的断点。 */
  const resumeTargetRef = useRef<{ timeSec: number; play: boolean } | null>(null);
  const stallAttemptsRef = useRef(0);
  useEffect(() => {
    callbacksRef.current = { onProgress, onEnded, onPause, onDanmakuStateChange, onVibrationInfoChange };
    initialTimeRef.current = initialTime;
  });

  // 切换录像时重置与源无关的界面状态。
  useEffect(() => {
    resumeTargetRef.current = null;
    stallAttemptsRef.current = 0;
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setError(null);
    setDanmaku(EMPTY_DANMAKU);
    setVibrationMeta(null);
  }, [record.relativePath]);

  useEffect(() => {
    setPipSupported(document.pictureInPictureEnabled);
    const onFullscreenChange = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // 媒体元素事件 → React 状态。
  useEffect(() => {
    if (!videoEl) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => {
      setPlaying(false);
      callbacksRef.current.onPause?.();
    };
    const onEnded = () => {
      setPlaying(false);
      callbacksRef.current.onEnded?.();
    };
    const onDurationChange = () => setDuration(Number.isFinite(videoEl.duration) ? videoEl.duration : 0);
    const onProgress = () => setBuffered(lastBufferedEnd(videoEl.buffered));
    const onVolumeChange = () => {
      setVolume(videoEl.volume);
      setMuted(videoEl.muted);
    };
    const onTimeUpdate = () => callbacksRef.current.onProgress?.(videoEl.currentTime, videoEl.duration);
    videoEl.addEventListener("play", onPlay);
    videoEl.addEventListener("pause", onPause);
    videoEl.addEventListener("ended", onEnded);
    videoEl.addEventListener("durationchange", onDurationChange);
    videoEl.addEventListener("loadedmetadata", onDurationChange);
    videoEl.addEventListener("progress", onProgress);
    videoEl.addEventListener("volumechange", onVolumeChange);
    videoEl.addEventListener("timeupdate", onTimeUpdate);
    return () => {
      videoEl.removeEventListener("play", onPlay);
      videoEl.removeEventListener("pause", onPause);
      videoEl.removeEventListener("ended", onEnded);
      videoEl.removeEventListener("durationchange", onDurationChange);
      videoEl.removeEventListener("loadedmetadata", onDurationChange);
      videoEl.removeEventListener("progress", onProgress);
      videoEl.removeEventListener("volumechange", onVolumeChange);
      videoEl.removeEventListener("timeupdate", onTimeUpdate);
    };
  }, [videoEl]);

  // 播放中按帧同步进度，让进度条与弹幕保持流畅。
  useEffect(() => {
    if (!videoEl) return;
    let frame = 0;
    const tick = () => {
      setCurrentTime(videoEl.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [videoEl]);

  useEffect(() => {
    if (videoEl) videoEl.volume = volume;
  }, [videoEl, volume]);

  useEffect(() => {
    if (videoEl) videoEl.muted = muted;
  }, [videoEl, muted]);

  useEffect(() => {
    if (videoEl) videoEl.playbackRate = preferences.playbackRate;
  }, [videoEl, preferences.playbackRate]);

  // 加载视频源：FLV 走 mpegts.js，MP4 直接交给 <video>；失败时自动切换下一条线路。
  useEffect(() => {
    if (!videoEl) return;
    const entry = videoUrls[source.attempt % videoUrls.length];
    let cancelled = false;
    let player: Mpegts.Player | null = null;
    let appliedInitialTime = false;

    const fail = (message: string, tryNext: boolean) => {
      if (cancelled) return;
      if (tryNext && source.attempt + 1 < videoUrls.length) {
        setSource((prev) => ({ ...prev, attempt: prev.attempt + 1 }));
      } else {
        setLoading(false);
        setError(message);
      }
    };
    const onError = () => fail("视频加载失败", true);
    const onLoaded = () => {
      if (cancelled) return;
      setLoading(false);
      if (!appliedInitialTime) {
        appliedInitialTime = true;
        const resume = resumeTargetRef.current;
        resumeTargetRef.current = null;
        const startAt = resume ? resume.timeSec : initialTimeRef.current;
        if (startAt > 0 && Number.isFinite(videoEl.duration) && startAt < videoEl.duration) {
          videoEl.currentTime = startAt;
        }
        if (resume ? resume.play : autoPlay) {
          videoEl.play().catch(silent);
        }
      }
    };

    // 停滞自愈：先跳过微小缓冲空洞；若卡死在缓冲末尾（如 mpegts.js BUFFER_FULL/lazyLoad 挂起），则原地重连。
    let stallTimer: number | null = null;
    let lastProgressedTime = -1;
    let lastProgressAt = 0;
    const clearStallTimer = () => {
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer);
        stallTimer = null;
      }
    };
    const scheduleStallCheck = () => {
      if (cancelled || videoEl.paused || videoEl.ended || stallTimer !== null) return;
      stallTimer = window.setTimeout(() => {
        stallTimer = null;
        if (cancelled || videoEl.paused || videoEl.ended || videoEl.readyState >= 3) return;
        const t = videoEl.currentTime;
        const ranges = videoEl.buffered;
        for (let i = 0; i < ranges.length; i++) {
          const start = ranges.start(i);
          if (start > t && start - t <= 3) {
            videoEl.currentTime = start + 0.05;
            return;
          }
        }
        if (stallAttemptsRef.current >= 2) return;
        stallAttemptsRef.current += 1;
        resumeTargetRef.current = { timeSec: t, play: true };
        setSource((prev) => ({ ...prev, retry: prev.retry + 1 }));
      }, 3000);
    };
    const onTimePlaying = () => {
      clearStallTimer();
      const t = videoEl.currentTime;
      if (lastProgressedTime < 0) {
        lastProgressedTime = t;
        lastProgressAt = performance.now();
        return;
      }
      if (Math.abs(t - lastProgressedTime) >= 0.5 && performance.now() - lastProgressAt > 2000) {
        stallAttemptsRef.current = 0;
        lastProgressedTime = t;
        lastProgressAt = performance.now();
      }
    };

    setLoading(true);
    setError(null);
    videoEl.addEventListener("error", onError);
    videoEl.addEventListener("canplay", onLoaded);
    videoEl.addEventListener("loadedmetadata", onLoaded);
    videoEl.addEventListener("waiting", scheduleStallCheck);
    videoEl.addEventListener("stalled", scheduleStallCheck);
    videoEl.addEventListener("playing", onTimePlaying);
    videoEl.addEventListener("timeupdate", onTimePlaying);

    void (async () => {
      if (record.format === "mp4") {
        videoEl.src = entry.url;
        videoEl.load();
        return;
      }
      try {
        const mpegts = (await import("mpegts.js")).default;
        if (cancelled) return;
        if (!mpegts.isSupported()) {
          fail("当前浏览器不支持播放 FLV 视频", false);
          return;
        }
        // 收紧前后向缓冲窗口（45s + 60s = 105s），避免高码率 1080p/1440p 录播撞穿 SourceBuffer 配额触发 BUFFER_FULL 死锁。
        player = mpegts.createPlayer(
          { type: "flv", isLive: false, url: entry.url },
          {
            enableStashBuffer: false,
            lazyLoad: true,
            lazyLoadMaxDuration: 60,
            lazyLoadRecoverDuration: 30,
            autoCleanupSourceBuffer: true,
            autoCleanupMaxBackwardDuration: 45,
            autoCleanupMinBackwardDuration: 20,
            fixAudioTimestampGap: true,
          },
        );
        player.on(mpegts.Events.ERROR, (errorType: string) => {
          const networkError = errorType === mpegts.ErrorTypes.NETWORK_ERROR;
          fail(networkError ? "线路连接失败" : "视频解码失败", networkError);
        });
        player.attachMediaElement(videoEl);
        player.load();
      } catch (exception) {
        fail(exception instanceof Error ? exception.message : "播放器加载失败", false);
      }
    })();

    return () => {
      cancelled = true;
      clearStallTimer();
      videoEl.removeEventListener("error", onError);
      videoEl.removeEventListener("canplay", onLoaded);
      videoEl.removeEventListener("loadedmetadata", onLoaded);
      videoEl.removeEventListener("waiting", scheduleStallCheck);
      videoEl.removeEventListener("stalled", scheduleStallCheck);
      videoEl.removeEventListener("playing", onTimePlaying);
      videoEl.removeEventListener("timeupdate", onTimePlaying);
      if (player) {
        player.detachMediaElement();
        player.unload();
        player.destroy();
      }
      videoEl.removeAttribute("src");
      videoEl.load();
    };
  }, [videoEl, videoUrls, source, record.format, autoPlay]);

  const seek = useCallback((timeSec: number) => {
    const video = videoRef.current;
    if (!video) return;
    const max = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Number.POSITIVE_INFINITY;
    video.currentTime = Math.min(Math.max(0, timeSec), max);
  }, []);

  useEffect(() => {
    if (!seekRef) return;
    seekRef.current = seek;
    return () => {
      seekRef.current = null;
    };
  }, [seek, seekRef]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(silent);
    else video.pause();
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (video) video.muted = !video.muted;
  }, []);

  const changeVolume = useCallback((next: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = Math.min(1, Math.max(0, next));
    video.muted = false;
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(silent);
    } else {
      setWebFullscreen(false);
      containerRef.current?.requestFullscreen().catch(silent);
    }
  }, []);

  const toggleWebFullscreen = useCallback(() => {
    setWebFullscreen((prev) => {
      if (!prev && document.fullscreenElement) {
        document.exitFullscreen().catch(silent);
      }
      return !prev;
    });
  }, []);

  useEffect(() => {
    if (!webFullscreen) return;
    const root = document.documentElement;
    const prevBodyOverflow = document.body.style.overflow;
    root.dataset.webFullscreen = "true";
    document.body.style.overflow = "hidden";
    const onEscape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return;
      setWebFullscreen(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => {
      delete root.dataset.webFullscreen;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener("keydown", onEscape);
    };
  }, [webFullscreen]);

  const togglePip = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(silent);
    else video.requestPictureInPicture().catch(silent);
  }, []);

  const toggleDanmaku = useCallback(() => {
    updatePreferences({ danmakuEnabled: !preferences.danmakuEnabled });
  }, [updatePreferences, preferences.danmakuEnabled]);

  const toggleVibration = useCallback(() => {
    updatePreferences({ vibrationEnabled: !preferences.vibrationEnabled });
  }, [updatePreferences, preferences.vibrationEnabled]);

  const onDanmakuSettingsChange = useCallback(
    (patch: Partial<DanmakuSettings>) => {
      const updates: Partial<UserPreferences> = {};
      for (const key of Object.keys(patch) as (keyof DanmakuSettings)[]) {
        (updates as Record<string, unknown>)[DANMAKU_PREFERENCE_KEYS[key]] = patch[key];
      }
      updatePreferences(updates);
    },
    [updatePreferences],
  );

  // 弹幕：Worker 中解析，只在开启弹幕时按需加载。
  const workerRef = useRef<Worker | null>(null);
  const danmakuRequestRef = useRef(0);
  const danmakuEnabled = preferences.danmakuEnabled;
  useEffect(() => {
    if (!danmakuEnabled) return;
    const worker =
      workerRef.current ??
      (workerRef.current = new Worker(new URL("./danmaku.worker.ts", import.meta.url), { type: "module" }));
    worker.onmessage = (event: MessageEvent<DanmakuWorkerResponse>) => {
      const message = event.data;
      if (message.requestId !== danmakuRequestRef.current) return;
      if (message.type === "loaded") {
        setDanmaku({
          items: message.data.items,
          superChats: message.data.superChats,
          info: message.data.info,
          loading: false,
          error: null,
        });
      } else {
        setDanmaku((prev) => ({ ...prev, loading: false, error: message.message }));
      }
    };
    worker.onerror = () => {
      setDanmaku((prev) => ({ ...prev, loading: false, error: "弹幕加载失败" }));
    };
    const requestId = (danmakuRequestRef.current += 1);
    setDanmaku((prev) => ({ ...prev, loading: true, error: null }));
    worker.postMessage({
      type: "load",
      requestId,
      urls: getDanmakuUrls(record.relativePath, source.cdn).map((entry) => entry.url),
    } satisfies DanmakuWorkerRequest);
  }, [record.relativePath, source.cdn, danmakuEnabled]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    callbacksRef.current.onDanmakuStateChange?.(danmaku);
  }, [danmaku]);

  // 震动：经服务端代理拉取 .meta（避开存储源站缺少 CORS 头；返回 null 表示没有轨道），交给控制器驱动手柄。
  useEffect(() => {
    let cancelled = false;
    setVibrationMeta(null);
    fetchVibrationMeta({ data: { record: record.relativePath } })
      .then((meta: VibrationMetaResponse | null) => {
        if (!cancelled) setVibrationMeta(meta);
      })
      .catch(silent);
    return () => {
      cancelled = true;
    };
  }, [record.relativePath]);

  useEffect(() => {
    vibrationController.load(vibrationMeta);
  }, [vibrationController, vibrationMeta]);

  useEffect(() => {
    vibrationController.setEnabled(preferences.vibrationEnabled);
  }, [vibrationController, preferences.vibrationEnabled]);

  useEffect(() => {
    vibrationController.attachToVideo(videoEl);
    return () => vibrationController.detach();
  }, [vibrationController, videoEl]);

  const eventCount = vibrationEvents.length;
  useEffect(() => {
    callbacksRef.current.onVibrationInfoChange?.({ hasEvents: eventCount > 0, eventCount });
  }, [eventCount]);

  // 键盘快捷键，输入框与滑块聚焦时不拦截。
  const actions = {
    togglePlay,
    seek,
    changeVolume,
    toggleMute,
    toggleFullscreen,
    toggleWebFullscreen,
    toggleDanmaku,
    toggleVibration,
    onToggleTheater,
  };
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest(TYPING_TARGET)) return;
      const actions = actionsRef.current;
      switch (event.key) {
        case " ":
          if (target.closest(INTERACTIVE_TARGET)) return;
          event.preventDefault();
          actions.togglePlay();
          break;
        case "k":
          actions.togglePlay();
          break;
        case "ArrowLeft":
          event.preventDefault();
          actions.seek((videoRef.current?.currentTime ?? 0) - 5);
          break;
        case "ArrowRight":
          event.preventDefault();
          actions.seek((videoRef.current?.currentTime ?? 0) + 5);
          break;
        case "ArrowUp":
          event.preventDefault();
          actions.changeVolume((videoRef.current?.volume ?? 1) + 0.1);
          break;
        case "ArrowDown":
          event.preventDefault();
          actions.changeVolume((videoRef.current?.volume ?? 1) - 0.1);
          break;
        case "m":
          actions.toggleMute();
          break;
        case "f":
          actions.toggleFullscreen();
          break;
        case "d":
          actions.toggleDanmaku();
          break;
        case "t":
          actions.onToggleTheater?.();
          break;
        case "w":
        case "W":
          actions.toggleWebFullscreen();
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      className={cn(
        "overflow-hidden bg-black",
        webFullscreen
          ? "fixed inset-0 z-40 rounded-none"
          : "relative aspect-video w-full rounded-[24px]",
        className,
      )}
      ref={containerRef}
    >
      <video className="absolute inset-0 size-full" onClick={togglePlay} playsInline ref={setVideo} />
      <DanmakuCanvas
        area={preferences.danmakuArea}
        blockKeywords={preferences.danmakuBlockKeywords}
        enabled={preferences.danmakuEnabled}
        fontSize={preferences.danmakuFontSize}
        items={danmaku.items}
        opacity={preferences.danmakuOpacity}
        speed={preferences.danmakuSpeed}
        video={videoEl}
      />
      <PlayerControls
        buffered={buffered}
        cdn={{
          active: activeCdn,
          value: source.cdn,
          onChange: (cdn) => {
            const video = videoRef.current;
            if (video && video.currentTime > 0) {
              resumeTargetRef.current = { timeSec: video.currentTime, play: !video.paused };
            }
            stallAttemptsRef.current = 0;
            setSource((prev) => ({ ...prev, cdn, attempt: 0 }));
          },
        }}
        currentTime={currentTime}
        danmakuEnabled={preferences.danmakuEnabled}
        danmakuSettings={{
          opacity: preferences.danmakuOpacity,
          fontSize: preferences.danmakuFontSize,
          area: preferences.danmakuArea,
          speed: preferences.danmakuSpeed,
          blockKeywords: preferences.danmakuBlockKeywords,
        }}
        duration={duration}
        error={error}
        fullscreen={fullscreen}
        loading={loading}
        muted={muted}
        onNextCdn={() => {
          const video = videoRef.current;
          if (video && video.currentTime > 0) {
            resumeTargetRef.current = { timeSec: video.currentTime, play: true };
          }
          stallAttemptsRef.current = 0;
          setSource((prev) => ({ ...prev, attempt: (prev.attempt + 1) % videoUrls.length }));
        }}
        onDanmakuSettingsChange={onDanmakuSettingsChange}
        onRateChange={(playbackRate) => updatePreferences({ playbackRate })}
        onRetry={() => {
          const video = videoRef.current;
          if (video && video.currentTime > 0) {
            resumeTargetRef.current = { timeSec: video.currentTime, play: true };
          }
          stallAttemptsRef.current = 0;
          setSource((prev) => ({ ...prev, retry: prev.retry + 1 }));
        }}
        onSeek={seek}
        onToggleDanmaku={toggleDanmaku}
        onToggleFullscreen={toggleFullscreen}
        onToggleMute={toggleMute}
        onTogglePip={togglePip}
        onTogglePlay={togglePlay}
        onToggleTheater={onToggleTheater}
        onToggleVibration={toggleVibration}
        onToggleWebFullscreen={toggleWebFullscreen}
        onVolumeChange={changeVolume}
        pipSupported={pipSupported}
        playbackRate={preferences.playbackRate}
        playing={playing}
        theaterMode={theaterMode}
        volume={volume}
        webFullscreen={webFullscreen}
        vibration={
          eventCount > 0
            ? { enabled: preferences.vibrationEnabled, status: vibrationStatus, heat: vibrationHeat }
            : null
        }
      />
    </div>
  );
}
