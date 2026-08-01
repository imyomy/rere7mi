import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as stylex from '@stylexjs/stylex';
import { videoUrl } from '../../api/client';
import type { RecordDanmakuState } from '../../hooks/useRecordDanmaku';
import { useAppStore } from '../../store/appStore';
import { colors } from '../../styles/tokens/colors.stylex';
import { radius } from '../../styles/tokens/radius.stylex';
import { spacing } from '../../styles/tokens/spacing.stylex';
import { typography } from '../../styles/tokens/typography.stylex';
import { CDN_HOSTS, type ManifestFile } from '../../types';
import { scaleDanmakuComments } from '../../utils/danmaku';
import { formatPlaybackTime } from '../../utils/format';
import {
  getHistoryEntry,
  PROGRESS_SAVE_INTERVAL_MS,
  RESUME_END_MARGIN_SECONDS,
  RESUME_MIN_SECONDS,
  updateHistory,
} from '../../utils/playbackHistory';
import { GlassButton } from '../ui/GlassButton';
import { RefreshIcon } from '../ui/icons';
import { DanmakuSizeControl } from './DanmakuSizeControl';
import { PlayerSettingsControl } from './PlayerSettingsControl';
import { WebFullscreenButton } from './WebFullscreenButton';

type PlayerPhase = 'connecting' | 'buffering' | 'playing' | 'error' | 'unsupported';

type PlyrType = typeof import('plyr').default;
type MpegtsType = typeof import('mpegts.js').default;
type DanmakuType = typeof import('danmaku').default;

/** Upstream fallback rule: switch CDN after 20s without playback. */
const LOAD_TIMEOUT_MS = 20_000;

/**
 * Mid-playback stall watchdog: if the video waits (buffering) this long after
 * having started playing, the CDN connection is likely dead — reload the
 * stream at the same position (once per page; afterwards the manual reload
 * button is available).
 */
const BUFFER_STALL_TIMEOUT_MS = 25_000;

interface PlayerLibs {
  Plyr: PlyrType;
  mpegts: MpegtsType;
  Danmaku: DanmakuType;
}

interface VideoPlayerProps {
  record: ManifestFile;
  danmaku: RecordDanmakuState;
}

const spinKeyframes = stylex.keyframes({
  from: { transform: 'rotate(0deg)' },
  to: { transform: 'rotate(360deg)' },
});

const pulseKeyframes = stylex.keyframes({
  '0%': { opacity: 0.35 },
  '50%': { opacity: 1 },
  '100%': { opacity: 0.35 },
});

const styles = stylex.create({
  wrap: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
  },
  stage: {
    position: 'relative',
    width: '100%',
    aspectRatio: '16 / 9',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: '#000',
    boxShadow: '0 20px 60px rgba(0, 0, 0, 0.45)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  // Bilibili-style webpage fullscreen: fill the viewport without the native
  // Fullscreen API. Width/height are explicit, so aspectRatio is ignored.
  stageWebFs: {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9990,
    width: '100vw',
    height: '100dvh',
    borderRadius: 0,
    borderStyle: 'none',
    boxShadow: 'none',
  },
  // Resume chip shown when the record has a saved playback position.
  resumeChip: {
    position: 'absolute',
    top: 12,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 3,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    backgroundColor: 'rgba(8, 8, 14, 0.85)',
    backdropFilter: 'blur(12px)',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
    color: '#f4f3fb',
  },
  resumeText: {
    fontSize: 13,
    whiteSpace: 'nowrap',
  },
  resumeAction: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: 26,
    paddingLeft: 10,
    paddingRight: 10,
    borderStyle: 'none',
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    color: '#ffffff',
    fontFamily: 'inherit',
    fontSize: 12,
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'rgba(255, 111, 165, 0.85)',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: 'var(--plyr-color-main, #ff6fa5)',
      outlineOffset: 2,
    },
  },
  // Stream-reload control in the plyr bar (same skin as the other buttons).
  reloadTrigger: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    marginLeft: 4,
    marginRight: 4,
    borderRadius: radius.sm,
    borderStyle: 'none',
    backgroundColor: 'transparent',
    color: 'var(--plyr-video-control-color, rgba(244, 243, 251, 0.92))',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'var(--plyr-video-control-background-hover, rgba(255, 255, 255, 0.14))',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: 'var(--plyr-color-main, #ff6fa5)',
      outlineOffset: 2,
    },
  },
  video: {
    display: 'block',
    width: '100%',
    height: '100%',
  },
  spinnerWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    pointerEvents: 'none',
    zIndex: 1,
  },
  spinner: {
    width: 34,
    height: 34,
    borderRadius: '50%',
    borderWidth: 3,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderTopColor: colors.accent,
    animationName: spinKeyframes,
    animationDuration: '0.9s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  },
  spinnerText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  statusRow: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 20,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: '50%',
    flexShrink: 0,
  },
  dotOk: {
    backgroundColor: colors.success,
  },
  dotBusy: {
    backgroundColor: colors.accent,
    animationName: pulseKeyframes,
    animationDuration: '1.2s',
    animationTimingFunction: 'ease-in-out',
    animationIterationCount: 'infinite',
  },
  dotError: {
    backgroundColor: colors.danger,
  },
  statusText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  statusTextError: {
    color: colors.danger,
  },
  retryRow: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.md,
  },
});

export function VideoPlayer({ record, danmaku }: VideoPlayerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const layerRef = useRef<HTMLElement | null>(null);
  const danmakuRef = useRef<InstanceType<DanmakuType> | null>(null);
  const [danmakuMount, setDanmakuMount] = useState<HTMLElement | null>(null);
  const [settingsMount, setSettingsMount] = useState<HTMLElement | null>(null);
  const [webFsMount, setWebFsMount] = useState<HTMLElement | null>(null);
  const [webFullscreen, setWebFullscreen] = useState(false);
  const [streamSeq, setStreamSeq] = useState(0);
  const [reloadMount, setReloadMount] = useState<HTMLElement | null>(null);
  // Position to restore after a stream reload / CDN switch.
  const reloadPositionRef = useRef<number | null>(null);
  // Only auto-reload once per record page, so a persistent stall doesn't loop.
  const autoReloadedRef = useRef(false);
  // Native PiP shows only the video frame and blanks the in-page stage;
  // the danmaku layer is hidden while PiP is active and restored on exit.
  const pipActiveRef = useRef(false);
  const bufferingTimerRef = useRef<number | null>(null);
  const hadPlaybackRef = useRef(false);
  // Saved playback position offered for resume ("上次播放到 …"). Null hides
  // the chip; it is dismissed once the user resumes/restarts or watches past
  // the saved point.
  const [resume, setResume] = useState<{ position: number } | null>(null);

  // Recreate the mpegts player (same CDN) at the current position — the
  // in-page equivalent of refreshing the page.
  const reloadStream = () => {
    const video = videoRef.current;
    if (!video) return;
    reloadPositionRef.current = video.currentTime;
    setStreamSeq((seq) => seq + 1);
  };

  const showDanmaku = useAppStore((state) => state.showDanmaku);
  const danmakuScale = useAppStore((state) => state.danmakuScale);
  const playbackRate = useAppStore((state) => state.playbackRate);
  const loopPlayback = useAppStore((state) => state.loopPlayback);
  const [libs, setLibs] = useState<PlayerLibs | null>(null);
  const [cdnIndex, setCdnIndex] = useState(0);
  const [phase, setPhase] = useState<PlayerPhase>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hostShort = CDN_HOSTS[cdnIndex].replace('https://', '');

  // Rebuild the stage with scaled fonts when the user changes danmaku size.
  const scaledComments = useMemo(
    () => scaleDanmakuComments(danmaku.comments, danmakuScale),
    [danmaku.comments, danmakuScale],
  );

  // Player libraries (plyr / mpegts.js / danmaku) are heavy; load them on
  // demand so the record list stays fast.
  useEffect(() => {
    let cancelled = false;
    void Promise.all([import('plyr'), import('mpegts.js'), import('danmaku')]).then(
      ([plyrModule, mpegtsModule, danmakuModule]) => {
        if (cancelled) return;
        setLibs({
          Plyr: plyrModule.default,
          mpegts: mpegtsModule.default,
          Danmaku: danmakuModule.default,
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  // Show a resume chip when the record has a meaningful saved position.
  useEffect(() => {
    const entry = getHistoryEntry(record.relative_path);
    if (
      entry &&
      entry.position > RESUME_MIN_SECONDS &&
      (entry.duration <= 0 || entry.position < entry.duration - RESUME_END_MARGIN_SECONDS)
    ) {
      setResume({ position: entry.position });
    }
  }, [record.relative_path]);

  // Persist playback progress (throttled + on pause/end/unmount) and feed the
  // history list. Declared before the plyr effect so its cleanup flush runs
  // before plyr.destroy() resets the video's currentTime.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let lastSave = 0;
    const save = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      updateHistory(record.relative_path, {
        title: record.title,
        date: record.date,
        time: record.time,
        duration,
        position: video.currentTime,
      });
    };
    const onTimeUpdate = () => {
      const now = Date.now();
      if (now - lastSave >= PROGRESS_SAVE_INTERVAL_MS) {
        lastSave = now;
        save();
      }
      // Auto-hide the chip once playback advances past the saved point.
      setResume((current) =>
        current && video.currentTime > current.position + 3 ? null : current,
      );
    };
    const onPause = () => save();
    const onEnded = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      updateHistory(record.relative_path, {
        title: record.title,
        date: record.date,
        time: record.time,
        duration,
        position: duration,
      });
    };
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
      save();
    };
  }, [record]);

  // Plyr skin around the video element + an imperative danmaku layer
  // inside the plyr container so it follows fullscreen.
  useEffect(() => {
    if (!libs) return;
    const video = videoRef.current;
    if (!video) return;

    let plyr: InstanceType<PlyrType> | null = null;
    try {
      plyr = new libs.Plyr(video, {
        controls: [
          'play-large',
          'play',
          'progress',
          'current-time',
          'duration',
          'mute',
          'volume',
          'pip',
          'fullscreen',
        ],
        seekTime: 10,
        hideControls: true,
        keyboard: { focused: true, global: false },
        tooltips: { controls: true, seek: true },
        storage: { enabled: false },
        i18n: {
          play: '播放',
          pause: '暂停',
          seek: '快进',
          played: '已播放',
          buffered: '缓冲',
          currentTime: '当前时间',
          duration: '总时长',
          volume: '音量',
          mute: '静音',
          unmute: '取消静音',
          pip: '小窗播放',
          enterFullscreen: '进入全屏',
          exitFullscreen: '退出全屏',
        },
      });
    } catch {
      setPhase('error');
      setErrorMsg('播放器初始化失败');
      return;
    }

    const container = plyr.elements.container;
    const wrapper =
      container.querySelector<HTMLElement>('.plyr__video-wrapper') ?? container;
    const layer = document.createElement('div');
    layer.className = 'danmaku-layer';
    wrapper.appendChild(layer);
    layerRef.current = layer;

    // Hosts for the settings + webpage-fullscreen controls, inserted into the
    // plyr control bar so they behave like native controls (auto-hide,
    // fullscreen). plyr wraps mute + slider in a .plyr__volume container, so
    // anchor on that container (a direct child of the bar) — insertBefore
    // requires a direct-child reference node.
    const controlsBar = container.querySelector<HTMLElement>('.plyr__controls');
    if (controlsBar) {
      const muteButton = controlsBar.querySelector('[data-plyr="mute"]');
      const volumeAnchor = muteButton?.closest('.plyr__controls > *') ?? null;

      // Danmaku control, then settings, both to the left of the volume
      // cluster; web fullscreen to the left of the native fullscreen button.
      const danmakuMount = document.createElement('div');
      danmakuMount.className = 'plyr__controls__item';
      controlsBar.insertBefore(danmakuMount, volumeAnchor);
      setDanmakuMount(danmakuMount);

      const settingsMount = document.createElement('div');
      settingsMount.className = 'plyr__controls__item';
      controlsBar.insertBefore(settingsMount, volumeAnchor);
      setSettingsMount(settingsMount);

      const fsButton = controlsBar.querySelector('[data-plyr="fullscreen"]');
      const fsAnchor = fsButton?.closest('.plyr__controls > *') ?? null;

      // Stream reload sits left of the webpage-fullscreen button.
      const reloadMount = document.createElement('div');
      reloadMount.className = 'plyr__controls__item';
      controlsBar.insertBefore(reloadMount, fsAnchor);
      setReloadMount(reloadMount);

      const webFsMount = document.createElement('div');
      webFsMount.className = 'plyr__controls__item';
      controlsBar.insertBefore(webFsMount, fsAnchor);
      setWebFsMount(webFsMount);
    }

    return () => {
      layerRef.current = null;
      setDanmakuMount(null);
      setSettingsMount(null);
      setReloadMount(null);
      setWebFsMount(null);
      try {
        plyr?.destroy();
      } catch {
        // plyr already torn down
      }
      // Restore the video element into the React-owned tree before unmount
      // so React can remove it cleanly (plyr.destroy detaches it).
      if (video.parentNode !== rootRef.current) {
        rootRef.current?.appendChild(video);
      }
    };
  }, [libs]);

  // Webpage fullscreen: lock body scroll so the fixed stage behaves like a
  // separate view, and let Escape exit (unless a settings menu handled it).
  useEffect(() => {
    if (!webFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        setWebFullscreen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [webFullscreen]);

  // Apply persisted playback rate / loop to the video element (survives CDN
  // switches since mpegts reuses the same element).
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate]);
  useEffect(() => {
    if (videoRef.current) videoRef.current.loop = loopPlayback;
  }, [loopPlayback]);

  // mpegts.js stream with CDN fallback: cdn -> cdn3 -> cdn2. Re-runs when
  // cdnIndex or streamSeq changes (CDN switch / manual or watchdog reload),
  // restoring the previous playback position.
  useEffect(() => {
    if (!libs) return;
    if (!libs.mpegts.isSupported()) {
      setPhase('unsupported');
      return;
    }
    const video = videoRef.current;
    if (!video) return;

    const url = videoUrl(CDN_HOSTS[cdnIndex], record.relative_path);
    let disposed = false;

    // Position to restore from a reload/CDN switch, consumed once.
    const resumePosition = reloadPositionRef.current;
    reloadPositionRef.current = null;
    hadPlaybackRef.current = false;

    setPhase('connecting');
    setErrorMsg(null);

    const player = libs.mpegts.createPlayer(
      { type: 'flv', isLive: false, url },
      { enableWorker: false, enableStashBuffer: true, autoCleanupSourceBuffer: true },
    );
    player.attachMediaElement(video);
    player.load();
    void Promise.resolve(player.play()).catch(() => {
      // Autoplay may be blocked until the user interacts; plyr's play button covers it.
    });

    const timeoutId = window.setTimeout(() => {
      if (!disposed) tryNextCdn();
    }, LOAD_TIMEOUT_MS);

    const clearStallWatchdog = () => {
      if (bufferingTimerRef.current !== null) {
        window.clearTimeout(bufferingTimerRef.current);
        bufferingTimerRef.current = null;
      }
    };

    const handleLoadedMetadata = () => {
      if (disposed || resumePosition === null) return;
      if (Number.isFinite(resumePosition) && resumePosition > 0) {
        try {
          video.currentTime = resumePosition;
        } catch {
          // not seekable yet — ignore, playback continues from the start
        }
      }
    };
    const handlePlaying = () => {
      if (disposed) return;
      hadPlaybackRef.current = true;
      clearStallWatchdog();
      window.clearTimeout(timeoutId);
      setPhase('playing');
    };
    const handleWaiting = () => {
      if (disposed) return;
      setPhase('buffering');
      // Only self-heal stalls that happen after playback started; the initial
      // connect stall is covered by LOAD_TIMEOUT_MS + CDN switch.
      if (!hadPlaybackRef.current || bufferingTimerRef.current !== null) return;
      bufferingTimerRef.current = window.setTimeout(() => {
        bufferingTimerRef.current = null;
        if (disposed || autoReloadedRef.current) return;
        // CDN connection is likely dead (data stopped flowing but the socket
        // is still open). One automatic in-place reload per page.
        autoReloadedRef.current = true;
        reloadPositionRef.current = video.currentTime;
        setStreamSeq((seq) => seq + 1);
      }, BUFFER_STALL_TIMEOUT_MS);
    };
    const handleError = () => {
      if (!disposed) tryNextCdn();
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    player.on(libs.mpegts.Events.ERROR, handleError);

    function tryNextCdn() {
      window.clearTimeout(timeoutId);
      clearStallWatchdog();
      if (disposed) return;
      if (cdnIndex >= CDN_HOSTS.length - 1) {
        setPhase('error');
        setErrorMsg('所有 CDN 节点均无法加载该视频，请稍后重试');
        return;
      }
      // Keep the current position across the CDN switch.
      reloadPositionRef.current = videoRef.current?.currentTime ?? 0;
      setCdnIndex(cdnIndex + 1);
    }

    return () => {
      disposed = true;
      clearStallWatchdog();
      window.clearTimeout(timeoutId);
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      player.off(libs.mpegts.Events.ERROR, handleError);
      try {
        player.destroy();
      } catch {
        // already destroyed
      }
    };
  }, [libs, cdnIndex, streamSeq, record.relative_path]);

  // Create the danmaku stage once comments are parsed.
  useEffect(() => {
    if (!libs) return;
    const layer = layerRef.current;
    const video = videoRef.current;
    if (!layer || !video || danmaku.status !== 'ready') return;
    if (danmaku.comments.length === 0) return;

    const instance = new libs.Danmaku({
      container: layer,
      media: video,
      engine: 'canvas',
      comments: scaledComments,
      speed: 144,
    });
    if (!useAppStore.getState().showDanmaku) instance.hide();
    danmakuRef.current = instance;

    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(layer);

    return () => {
      observer.disconnect();
      instance.destroy();
      danmakuRef.current = null;
    };
  }, [libs, danmaku, scaledComments]);

  // Toggle danmaku visibility without recreating the stage.
  useEffect(() => {
    const instance = danmakuRef.current;
    if (!instance) return;
    if (showDanmaku && !pipActiveRef.current) instance.show();
    else instance.hide();
  }, [showDanmaku]);

  // Hide the danmaku layer while the video is in native picture-in-picture.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onEnter = () => {
      pipActiveRef.current = true;
      danmakuRef.current?.hide();
    };
    const onLeave = () => {
      pipActiveRef.current = false;
      if (useAppStore.getState().showDanmaku) danmakuRef.current?.show();
    };
    video.addEventListener('enterpictureinpicture', onEnter);
    video.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter);
      video.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, []);

  const busy = phase === 'connecting' || phase === 'buffering';
  const statusText =
    phase === 'connecting'
      ? `正在连接 ${hostShort}…`
      : phase === 'buffering'
        ? '缓冲中…'
        : phase === 'playing'
          ? `正在播放 · ${hostShort}`
          : phase === 'unsupported'
            ? '当前浏览器不支持 MSE，无法播放 FLV 视频'
            : errorMsg ?? '播放失败';

  return (
    <div {...stylex.props(styles.wrap)}>
      <div ref={rootRef} {...stylex.props(styles.stage, webFullscreen && styles.stageWebFs)}>
        <video ref={videoRef} playsInline preload="auto" {...stylex.props(styles.video)} />
        {danmakuMount && createPortal(<DanmakuSizeControl />, danmakuMount)}
        {settingsMount && createPortal(<PlayerSettingsControl />, settingsMount)}
        {reloadMount &&
          createPortal(
            <button
              type="button"
              aria-label="重载视频流"
              title="重载视频流"
              onClick={reloadStream}
              {...stylex.props(styles.reloadTrigger)}
            >
              <RefreshIcon />
            </button>,
            reloadMount,
          )}
        {webFsMount && (
          createPortal(
            <WebFullscreenButton
              webFullscreen={webFullscreen}
              onToggle={() => setWebFullscreen((value) => !value)}
            />,
            webFsMount,
          )
        )}
        {resume && phase !== 'error' && phase !== 'unsupported' && (
          <div {...stylex.props(styles.resumeChip)}>
            <span {...stylex.props(styles.resumeText)}>
              上次播放到 {formatPlaybackTime(resume.position)}
            </span>
            <button
              type="button"
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                video.currentTime = resume.position;
                setResume(null);
                void video.play().catch(() => {
                  // autoplay may be blocked; plyr's play button covers it
                });
              }}
              {...stylex.props(styles.resumeAction)}
            >
              继续
            </button>
            <button
              type="button"
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                video.currentTime = 0;
                setResume(null);
                void video.play().catch(() => {
                  // autoplay may be blocked; plyr's play button covers it
                });
              }}
              {...stylex.props(styles.resumeAction)}
            >
              从头
            </button>
          </div>
        )}
        {busy && (
          <div {...stylex.props(styles.spinnerWrap)}>
            <div {...stylex.props(styles.spinner)} />
            <span {...stylex.props(styles.spinnerText)}>
              {phase === 'connecting' ? `连接 ${hostShort}` : '缓冲中'}
            </span>
          </div>
        )}
      </div>
      <div {...stylex.props(styles.statusRow)}>
        <span
          {...stylex.props(
            styles.statusDot,
            phase === 'playing' && styles.dotOk,
            busy && styles.dotBusy,
            (phase === 'error' || phase === 'unsupported') && styles.dotError,
          )}
        />
        <span
          {...stylex.props(
            styles.statusText,
            (phase === 'error' || phase === 'unsupported') && styles.statusTextError,
          )}
        >
          {statusText}
        </span>
      </div>
      {phase === 'error' && (
        <div {...stylex.props(styles.retryRow)}>
          <GlassButton variant="accent" onClick={() => setCdnIndex(0)}>
            <RefreshIcon />
            重试
          </GlassButton>
        </div>
      )}
    </div>
  );
}
