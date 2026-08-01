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
import { GlassButton } from '../ui/GlassButton';
import { RefreshIcon } from '../ui/icons';
import { PlayerSettingsControl } from './PlayerSettingsControl';
import { WebFullscreenButton } from './WebFullscreenButton';

type PlayerPhase = 'connecting' | 'buffering' | 'playing' | 'error' | 'unsupported';

type PlyrType = typeof import('plyr').default;
type MpegtsType = typeof import('mpegts.js').default;
type DanmakuType = typeof import('danmaku').default;

/** Upstream fallback rule: switch CDN after 20s without playback. */
const LOAD_TIMEOUT_MS = 20_000;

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
  const [settingsMount, setSettingsMount] = useState<HTMLElement | null>(null);
  const [webFsMount, setWebFsMount] = useState<HTMLElement | null>(null);
  const [webFullscreen, setWebFullscreen] = useState(false);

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
      const settingsMount = document.createElement('div');
      settingsMount.className = 'plyr__controls__item';
      const muteButton = controlsBar.querySelector('[data-plyr="mute"]');
      const volumeAnchor = muteButton?.closest('.plyr__controls > *') ?? null;
      controlsBar.insertBefore(settingsMount, volumeAnchor);
      setSettingsMount(settingsMount);

      const webFsMount = document.createElement('div');
      webFsMount.className = 'plyr__controls__item';
      const fsButton = controlsBar.querySelector('[data-plyr="fullscreen"]');
      const fsAnchor = fsButton?.closest('.plyr__controls > *') ?? null;
      controlsBar.insertBefore(webFsMount, fsAnchor);
      setWebFsMount(webFsMount);
    }

    return () => {
      layerRef.current = null;
      setSettingsMount(null);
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

  // mpegts.js stream with CDN fallback: cdn -> cdn3 -> cdn2.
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

    const handlePlaying = () => {
      if (disposed) return;
      window.clearTimeout(timeoutId);
      setPhase('playing');
    };
    const handleWaiting = () => {
      if (!disposed) setPhase('buffering');
    };
    const handleError = () => {
      if (!disposed) tryNextCdn();
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('waiting', handleWaiting);
    player.on(libs.mpegts.Events.ERROR, handleError);

    function tryNextCdn() {
      window.clearTimeout(timeoutId);
      if (disposed) return;
      if (cdnIndex >= CDN_HOSTS.length - 1) {
        setPhase('error');
        setErrorMsg('所有 CDN 节点均无法加载该视频，请稍后重试');
        return;
      }
      setCdnIndex(cdnIndex + 1);
    }

    return () => {
      disposed = true;
      window.clearTimeout(timeoutId);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('waiting', handleWaiting);
      player.off(libs.mpegts.Events.ERROR, handleError);
      try {
        player.destroy();
      } catch {
        // already destroyed
      }
    };
  }, [libs, cdnIndex, record.relative_path]);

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
    if (showDanmaku) instance.show();
    else instance.hide();
  }, [showDanmaku]);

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
        {settingsMount && createPortal(<PlayerSettingsControl />, settingsMount)}
        {webFsMount && (
          createPortal(
            <WebFullscreenButton
              webFullscreen={webFullscreen}
              onToggle={() => setWebFullscreen((value) => !value)}
            />,
            webFsMount,
          )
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
