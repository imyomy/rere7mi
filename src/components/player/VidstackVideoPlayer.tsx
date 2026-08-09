import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  DefaultMenuCheckbox,
  DefaultMenuItem,
  DefaultVideoLayout,
  defaultLayoutIcons,
} from '@vidstack/react/player/layouts/default';
import {
  MediaPlayer,
  MediaProvider,
  PIPButton,
  type MediaPlayerInstance,
  type MediaProviderAdapter,
  type PlayerSrc,
  isVideoProvider,
  useMediaState,
} from '@vidstack/react';
import { PictureInPictureExitIcon, PictureInPictureIcon } from '@vidstack/react/icons';
import '@vidstack/react/player/styles/base.css';
import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';
import { videoUrl } from '../../api/client';
import type { RecordDanmakuState } from '../../hooks/useRecordDanmaku';
import { useAppStore } from '../../store/appStore';
import { colors } from '../../styles/tokens/colors.stylex';
import { radius } from '../../styles/tokens/radius.stylex';
import { spacing } from '../../styles/tokens/spacing.stylex';
import { typography } from '../../styles/tokens/typography.stylex';
import { CDN_HOSTS, PLAYBACK_RATES, type ManifestFile, type PlaybackRate } from '../../types';
import { scaleDanmakuComments } from '../../utils/danmaku';
import { formatPlaybackTime } from '../../utils/format';
import {
  getHistoryEntry,
  PROGRESS_SAVE_INTERVAL_MS,
  RESUME_END_MARGIN_SECONDS,
  RESUME_MIN_SECONDS,
  updateHistory,
} from '../../utils/playbackHistory';
import { RefreshIcon } from '../ui/icons';
import { DanmakuSizeControl } from './DanmakuSizeControl';

type PlayerPhase = 'connecting' | 'buffering' | 'playing' | 'error' | 'unsupported';
type DanmakuType = typeof import('danmaku').default;
type MpegtsType = typeof import('mpegts.js').default;
type MpegtsPlayer = ReturnType<MpegtsType['createPlayer']>;

const LOAD_TIMEOUT_MS = 20_000;
const BUFFER_STALL_TIMEOUT_MS = 25_000;

const styles = stylex.create({
  wrap: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
  },
  player: {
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
  danmakuLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    pointerEvents: 'none',
    zIndex: 2,
  },
  resumeChip: {
    position: 'absolute',
    top: 12,
    left: '50%',
    transform: 'translateX(-50%)',
    zIndex: 20,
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
    color: '#fff',
    fontFamily: 'inherit',
    fontSize: 12,
    cursor: 'pointer',
    ':hover': {
      backgroundColor: colors.accent,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  reloadButton: {
    width: 34,
    height: 34,
    color: '#f4f3fb',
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

const translations = {
  Announcements: '提示',
  Accessibility: '辅助功能',
  AirPlay: '隔空播放',
  Audio: '音频',
  Auto: '自动',
  Boost: '增强',
  Captions: '字幕',
  'Caption Styles': '字幕样式',
  'Captions look like this': '字幕预览',
  Chapters: '章节',
  'Closed-Captions Off': '关闭字幕',
  'Closed-Captions On': '开启字幕',
  Connected: '已连接',
  Continue: '继续',
  Connecting: '连接中',
  Default: '默认',
  Disabled: '禁用',
  Disconnected: '已断开',
  'Display Background': '背景',
  Download: '下载',
  'Enter Fullscreen': '进入全屏',
  'Enter PiP': '进入画中画',
  'Exit Fullscreen': '退出全屏',
  'Exit PiP': '退出画中画',
  Font: '字体',
  Family: '字体系列',
  Fullscreen: '全屏',
  'Google Cast': '投屏',
  'Keyboard Animations': '键盘动画',
  LIVE: '直播',
  Loop: '循环播放',
  Mute: '静音',
  Normal: '正常',
  Off: '关闭',
  Pause: '暂停',
  Play: '播放',
  Playback: '播放',
  PiP: '画中画',
  Quality: '画质',
  Replay: '重播',
  Reset: '重置',
  'Seek Backward': '后退',
  'Seek Forward': '前进',
  Seek: '跳转',
  Settings: '设置',
  'Skip To Live': '跳转到直播点',
  Speed: '播放速度',
  Size: '大小',
  Color: '颜色',
  Opacity: '不透明度',
  Shadow: '阴影',
  Text: '文字',
  'Text Background': '文字背景',
  Track: '轨道',
  Unmute: '取消静音',
  Volume: '音量',
};

interface VidstackVideoPlayerProps {
  record: ManifestFile;
  danmaku: RecordDanmakuState;
}

function ReloadButton({ onReload }: { onReload: () => void }) {
  return (
    <button
      type="button"
      aria-label="重载视频流"
      title="重载视频流"
      className={`vds-button ${stylex.props(styles.reloadButton).className}`}
      onClick={onReload}
    >
      <RefreshIcon />
    </button>
  );
}

function MobilePIPButton() {
  const pipActive = useMediaState('pictureInPicture');

  return (
    <PIPButton
      className="vds-pip-button vds-button"
      aria-label={pipActive ? '退出小窗播放' : '小窗播放'}
      title={pipActive ? '退出小窗播放' : '小窗播放'}
    >
      {pipActive ? <PictureInPictureExitIcon className="vds-icon" /> : <PictureInPictureIcon className="vds-icon" />}
    </PIPButton>
  );
}

function DanmakuOverlay({
  video,
  layer,
  danmaku,
}: {
  video: HTMLVideoElement | null;
  layer: HTMLElement | null;
  danmaku: RecordDanmakuState;
}) {
  const showDanmaku = useAppStore((state) => state.showDanmaku);
  const danmakuScale = useAppStore((state) => state.danmakuScale);
  const pipActive = useMediaState('pictureInPicture');
  const danmakuRef = useRef<InstanceType<DanmakuType> | null>(null);
  const visibilityRef = useRef({ showDanmaku, pipActive });
  const scaledComments = useMemo(
    () => scaleDanmakuComments(danmaku.comments, danmakuScale),
    [danmaku.comments, danmakuScale],
  );

  useEffect(() => {
    if (!video || !layer || danmaku.status !== 'ready' || scaledComments.length === 0) {
      return;
    }

    let cancelled = false;
    let instance: InstanceType<DanmakuType> | null = null;
    let cleanupResize = () => {};
    void import('danmaku').then(({ default: Danmaku }) => {
      if (cancelled) return;
      instance = new Danmaku({
        container: layer,
        media: video,
        engine: 'canvas',
        comments: scaledComments,
        speed: 144,
      });
      danmakuRef.current = instance;
      if (!visibilityRef.current.showDanmaku || visibilityRef.current.pipActive) instance.hide();
      const observer = new ResizeObserver(() => instance?.resize());
      observer.observe(layer);
      cleanupResize = () => observer.disconnect();
    });

    return () => {
      cancelled = true;
      cleanupResize();
      instance?.destroy();
      if (danmakuRef.current === instance) danmakuRef.current = null;
    };
  }, [danmaku.status, layer, scaledComments, video]);

  useEffect(() => {
    visibilityRef.current = { showDanmaku, pipActive };
  }, [pipActive, showDanmaku]);

  useEffect(() => {
    const instance = danmakuRef.current;
    if (!instance) return;
    if (showDanmaku && !pipActive) instance.show();
    else instance.hide();
  }, [pipActive, showDanmaku]);

  return null;
}

export function VidstackVideoPlayer({ record, danmaku }: VidstackVideoPlayerProps) {
  const playerRef = useRef<MediaPlayerInstance>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [cdnIndex, setCdnIndex] = useState(0);
  const [streamKey, setStreamKey] = useState(0);
  const [phase, setPhase] = useState<PlayerPhase>('connecting');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resume, setResume] = useState<{ position: number } | null>(null);

  const playbackRate = useAppStore((state) => state.playbackRate);
  const setPlaybackRate = useAppStore((state) => state.setPlaybackRate);
  const loopPlayback = useAppStore((state) => state.loopPlayback);
  const setLoopPlayback = useAppStore((state) => state.setLoopPlayback);
  const reloadPositionRef = useRef<number | null>(null);
  const autoReloadedRef = useRef(false);
  const hadPlaybackRef = useRef(false);
  const switchingCdnRef = useRef(false);
  const cdnIndexRef = useRef(0);
  const lastProgressSaveRef = useRef(0);

  const hostShort = CDN_HOSTS[cdnIndex].replace('https://', '');
  const source = useMemo(
    // Vidstack owns the native video element; mpegts.js replaces its source
    // with an MSE pipeline after the provider is ready.
    () =>
      ({
        src: videoUrl(CDN_HOSTS[cdnIndex], record.relative_path),
        type: 'video/mp4',
      }) as unknown as PlayerSrc,
    [cdnIndex, record.relative_path],
  );

  useEffect(() => {
    cdnIndexRef.current = cdnIndex;
  }, [cdnIndex]);

  const saveProgress = useCallback(
    (position?: number, duration?: number) => {
      const player = playerRef.current;
      const currentPosition = position ?? player?.currentTime ?? 0;
      const currentDuration = duration ?? player?.duration ?? 0;
      updateHistory(record.relative_path, {
        title: record.title,
        date: record.date,
        time: record.time,
        duration: Number.isFinite(currentDuration) ? currentDuration : 0,
        position: Number.isFinite(currentPosition) ? currentPosition : 0,
      });
    },
    [record],
  );

  useEffect(() => {
    const entry = getHistoryEntry(record.relative_path);
    if (
      entry &&
      entry.position > RESUME_MIN_SECONDS &&
      (entry.duration <= 0 || entry.position < entry.duration - RESUME_END_MARGIN_SECONDS)
    ) {
      setResume({ position: entry.position });
    }
    return () => saveProgress();
  }, [record.relative_path, saveProgress]);

  const tryNextCdn = useCallback(() => {
    if (switchingCdnRef.current) return;
    const currentIndex = cdnIndexRef.current;
    reloadPositionRef.current = playerRef.current?.currentTime ?? 0;
    if (currentIndex >= CDN_HOSTS.length - 1) {
      setPhase('error');
      setErrorMsg('所有 CDN 节点均无法加载该视频，请稍后重试');
      return;
    }
    switchingCdnRef.current = true;
    setCdnIndex(currentIndex + 1);
    setPhase('connecting');
  }, []);

  useEffect(() => {
    if (phase !== 'connecting') return;
    const timeoutId = window.setTimeout(tryNextCdn, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timeoutId);
  }, [phase, streamKey, tryNextCdn]);

  useEffect(() => {
    if (!video) return;

    let cancelled = false;
    let player: MpegtsPlayer | null = null;
    void import('mpegts.js').then(({ default: mpegts }) => {
      if (cancelled) return;
      if (!mpegts.isSupported()) {
        setPhase('unsupported');
        setErrorMsg('当前浏览器不支持 MSE，无法播放 FLV 视频');
        return;
      }

      player = mpegts.createPlayer(
        {
          type: 'flv',
          isLive: false,
          url: videoUrl(CDN_HOSTS[cdnIndex], record.relative_path),
        },
        { enableWorker: false, enableStashBuffer: true, autoCleanupSourceBuffer: true },
      );
      player.on(mpegts.Events.ERROR, () => {
        if (!cancelled) tryNextCdn();
      });
      player.attachMediaElement(video);
      player.load();
    });

    return () => {
      cancelled = true;
      try {
        player?.destroy();
      } catch {
        // The video element may already be detached by the provider.
      }
    };
  }, [cdnIndex, record.relative_path, streamKey, tryNextCdn, video]);

  const clearStallTimer = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);
  const stallTimerRef = useRef<number | null>(null);

  const handleLoadStart = useCallback(() => {
    switchingCdnRef.current = false;
    setPhase('connecting');
    setErrorMsg(null);
    clearStallTimer();
  }, [clearStallTimer]);

  const handleLoadedMetadata = useCallback(() => {
    const position = reloadPositionRef.current;
    reloadPositionRef.current = null;
    if (position === null || !playerRef.current || position <= 0) return;
    try {
      playerRef.current.currentTime = position;
    } catch {
      // The MSE timeline was not seekable yet; playback continues from zero.
    }
  }, []);

  const handlePlaying = useCallback(() => {
    hadPlaybackRef.current = true;
    clearStallTimer();
    setPhase('playing');
  }, [clearStallTimer]);

  const handleWaiting = useCallback(() => {
    setPhase('buffering');
    if (!hadPlaybackRef.current || stallTimerRef.current !== null) return;
    stallTimerRef.current = window.setTimeout(() => {
      stallTimerRef.current = null;
      if (autoReloadedRef.current) return;
      autoReloadedRef.current = true;
      reloadPositionRef.current = playerRef.current?.currentTime ?? 0;
      setStreamKey((key) => key + 1);
      setPhase('connecting');
    }, BUFFER_STALL_TIMEOUT_MS);
  }, []);

  const handleTimeUpdate = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (Date.now() - lastProgressSaveRef.current >= PROGRESS_SAVE_INTERVAL_MS) {
      lastProgressSaveRef.current = Date.now();
      saveProgress();
    }
    setResume((current) =>
      current && player.currentTime > current.position + 3 ? null : current,
    );
  }, [saveProgress]);

  const handleEnded = useCallback(() => {
    const duration = playerRef.current?.duration ?? 0;
    saveProgress(duration, duration);
  }, [saveProgress]);

  const handleRateChange = useCallback(
    (rate: number) => {
      if (PLAYBACK_RATES.includes(rate as PlaybackRate)) {
        setPlaybackRate(rate as PlaybackRate);
      }
    },
    [setPlaybackRate],
  );

  const handleProviderSetup = useCallback((provider: MediaProviderAdapter) => {
    setVideo(isVideoProvider(provider) ? provider.video : null);
  }, []);

  const reloadStream = useCallback(() => {
    reloadPositionRef.current = playerRef.current?.currentTime ?? 0;
    setStreamKey((key) => key + 1);
    setPhase('connecting');
  }, []);

  const continueFromResume = useCallback(() => {
    const position = resume?.position;
    if (position === undefined || !playerRef.current) return;
    playerRef.current.currentTime = position;
    setResume(null);
    void playerRef.current.play().catch(() => {});
  }, [resume]);

  const restartFromBeginning = useCallback(() => {
    if (!playerRef.current) return;
    playerRef.current.currentTime = 0;
    setResume(null);
    void playerRef.current.play().catch(() => {});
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
      <MediaPlayer
        key={`${record.relative_path}:${streamKey}`}
        ref={playerRef}
        className={`vidstack-player ${stylex.props(styles.player).className}`}
        title={record.title}
        src={source}
        preload="auto"
        autoPlay
        playsInline
        fullscreenOrientation="landscape"
        playbackRate={playbackRate}
        loop={loopPlayback}
        onProviderSetup={handleProviderSetup}
        onProviderChange={(provider) => setVideo(provider && isVideoProvider(provider) ? provider.video : null)}
        onLoadStart={handleLoadStart}
        onLoadedMetadata={handleLoadedMetadata}
        onPlaying={handlePlaying}
        onWaiting={handleWaiting}
        onError={tryNextCdn}
        onTimeUpdate={handleTimeUpdate}
        onPause={() => saveProgress()}
        onEnded={handleEnded}
        onRateChange={handleRateChange}
        onLoopChange={setLoopPlayback}
      >
        <MediaProvider />
        <div ref={layerRef} {...stylex.props(styles.danmakuLayer)} />
        <DanmakuOverlay video={video} layer={layerRef.current} danmaku={danmaku} />
        {resume && phase !== 'error' && phase !== 'unsupported' && (
          <div {...stylex.props(styles.resumeChip)}>
            <span {...stylex.props(styles.resumeText)}>
              上次播放到 {formatPlaybackTime(resume.position)}
            </span>
            <button
              type="button"
              onClick={continueFromResume}
              {...stylex.props(styles.resumeAction)}
            >
              继续
            </button>
            <button
              type="button"
              onClick={restartFromBeginning}
              {...stylex.props(styles.resumeAction)}
            >
              从头
            </button>
          </div>
        )}
        <DefaultVideoLayout
          icons={defaultLayoutIcons}
          colorScheme="dark"
          playbackRates={[...PLAYBACK_RATES]}
          seekStep={10}
          translations={translations}
          slots={{
            smallLayout: {
              pipButton: <MobilePIPButton />,
            },
            afterPipButton: (
              <ReloadButton onReload={reloadStream} />
            ),
            settingsMenuItemsEnd: (
              <>
                <DanmakuSizeControl />
                <DefaultMenuItem label="循环播放">
                  <DefaultMenuCheckbox
                    label="循环播放"
                    checked={loopPlayback}
                    onChange={setLoopPlayback}
                  />
                </DefaultMenuItem>
              </>
            ),
          }}
        />
      </MediaPlayer>
      <div {...stylex.props(styles.statusRow)}>
        <span
          aria-hidden="true"
          {...stylex.props(styles.statusDot, busy ? styles.dotBusy : phase === 'error' ? styles.dotError : styles.dotOk)}
        />
        <span {...stylex.props(phase === 'error' ? styles.statusTextError : styles.statusText)}>
          {statusText}
        </span>
        {phase === 'error' && (
          <div {...stylex.props(styles.retryRow)}>
            <button type="button" onClick={reloadStream} {...stylex.props(styles.resumeAction)}>
              重试
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
