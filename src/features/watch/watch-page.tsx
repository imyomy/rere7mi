"use client";

import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import CheckIcon from "~icons/material-symbols/check-rounded";
import DownloadIcon from "~icons/material-symbols/download-rounded";
import FavoriteOutlineIcon from "~icons/material-symbols/favorite-outline-rounded";
import FavoriteIcon from "~icons/material-symbols/favorite-rounded";
import ForumIcon from "~icons/material-symbols/forum-outline-rounded";
import InfoIcon from "~icons/material-symbols/info-outline-rounded";
import KeyboardIcon from "~icons/material-symbols/keyboard-rounded";
import LinkIcon from "~icons/material-symbols/link-rounded";
import LiveTvIcon from "~icons/material-symbols/live-tv-outline-rounded";
import MovieIcon from "~icons/material-symbols/movie-outline-rounded";
import PlaylistPlayIcon from "~icons/material-symbols/playlist-play-rounded";
import SkipNextIcon from "~icons/material-symbols/skip-next-rounded";
import SkipPreviousIcon from "~icons/material-symbols/skip-previous-rounded";
import VibrationIcon from "~icons/material-symbols/mobile-vibrate-rounded";
import VideoLibraryIcon from "~icons/material-symbols/video-library-outline-rounded";
import { CopyButton } from "@/components/layout/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConnectedButtonGroup, ConnectedButtonGroupItem } from "@/components/ui/button-group";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { SegmentedList, SegmentedListActionItem, SegmentedListItem } from "@/components/ui/segmented-list";
import { toastManager } from "@/components/ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { DanmakuPanel } from "@/features/player/danmaku-panel";
import { VideoPlayer, type DanmakuState } from "@/features/player/video-player";
import { formatBytes, formatCount, formatDate, formatDuration, formatTime } from "@/lib/format";
import { useFavorites, usePreferences, useWatchHistory } from "@/lib/storage";
import type { WatchHistoryItem } from "@/lib/storage";
import { SYNC_FLUSH_EVENT, SYNC_PULLED_EVENT } from "@/lib/sync-config";
import { getVideoUrls, type RecordDetailResult } from "@/lib/upstream";
import { cn } from "@/lib/utils";

export interface WatchPageProps {
  detail: RecordDetailResult | null;
  startTime?: number;
}

type SideTab = "danmaku" | "parts" | "details";

const EMPTY_DANMAKU: DanmakuState = {
  items: [],
  superChats: [],
  info: null,
  loading: false,
  error: null,
};

const EMPTY_VIBRATION = { hasEvents: false, eventCount: 0 };
const PROGRESS_SAVE_INTERVAL_MS = 5000;

const SHORTCUTS: ReadonlyArray<{ keys: readonly string[]; label: string }> = [
  { keys: ["Space", "K"], label: "播放 / 暂停" },
  { keys: ["←", "→"], label: "快退 / 快进 5 秒" },
  { keys: ["↑", "↓"], label: "调整音量" },
  { keys: ["D"], label: "开关弹幕" },
  { keys: ["T"], label: "剧场模式" },
  { keys: ["W"], label: "网页全屏" },
  { keys: ["F"], label: "全屏" },
  { keys: ["M"], label: "静音" },
];

export function WatchPage({ detail, startTime }: WatchPageProps): React.ReactElement {
  const [theaterMode, setTheaterMode] = useState(false);
  const [tab, setTab] = useState<SideTab>("danmaku");

  if (!detail) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <MovieIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>未找到该录播</EmptyTitle>
          <EmptyDescription>该录播可能不存在或路径已变更，请返回列表重新选择。</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link to="/" />}>返回录播列表</Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <WatchPageContent
      detail={detail}
      key={detail.record.relativePath}
      onTabChange={setTab}
      onToggleTheater={() => setTheaterMode((prev) => !prev)}
      startTime={startTime}
      tab={tab}
      theaterMode={theaterMode}
    />
  );
}

interface WatchPageContentProps {
  detail: RecordDetailResult;
  startTime?: number;
  theaterMode: boolean;
  onToggleTheater: () => void;
  tab: SideTab;
  onTabChange: (tab: SideTab) => void;
}

function WatchPageContent({
  detail,
  startTime,
  theaterMode,
  onToggleTheater,
  tab,
  onTabChange,
}: WatchPageContentProps): React.ReactElement {
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const { isFavorite, toggleFavorite } = useFavorites();
  const { getProgress, recordProgress } = useWatchHistory();
  const { record, session, partIndex, nextPart, prevSession, nextSession } = detail;

  const seekRef = useRef<((timeSec: number) => void) | null>(null);
  const [danmakuState, setDanmakuState] = useState<DanmakuState>(EMPTY_DANMAKU);
  const [vibrationInfo, setVibrationInfo] = useState(EMPTY_VIBRATION);
  const [currentTime, setCurrentTime] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const explicitStartTime = startTime !== undefined && startTime > 0 ? startTime : undefined;
  const [savedResumeTime, setSavedResumeTime] = useState(0);
  const resumeResolvedRef = useRef(explicitStartTime !== undefined);
  const hasRecordedRef = useRef(false);

  // 首次读到本条录播的本地进度时锁定初始跳转点，避免播放中写入进度导致其不断变化。
  useEffect(() => {
    if (resumeResolvedRef.current || hasRecordedRef.current) return;
    const saved = getProgress(record.relativePath);
    if (!saved) return;
    resumeResolvedRef.current = true;
    const isResumable =
      saved.positionSec > 5 && (saved.durationSec <= 0 || saved.positionSec < saved.durationSec - 10);
    if (isResumable) {
      setSavedResumeTime(saved.positionSec);
    }
  }, [getProgress, record.relativePath]);

  const initialTime = explicitStartTime ?? savedResumeTime;

  const latestProgressRef = useRef<{ timeSec: number; durationSec: number } | null>(null);
  const currentTimeRef = useRef(0);
  const lastSyncPromptRef = useRef<number | null>(null);
  const lastSavedAtRef = useRef(0);
  const recordProgressRef = useRef(recordProgress);
  const metaRef = useRef({ record, session });
  useEffect(() => {
    recordProgressRef.current = recordProgress;
    metaRef.current = { record, session };
  });

  const saveProgress = useCallback((timeSec: number, durationSec: number): boolean => {
    if (!Number.isFinite(timeSec) || !Number.isFinite(durationSec) || timeSec <= 0 || durationSec <= 0) {
      return false;
    }
    const { record: currentRecord, session: currentSession } = metaRef.current;
    hasRecordedRef.current = true;
    lastSavedAtRef.current = Date.now();
    recordProgressRef.current({
      relativePath: currentRecord.relativePath,
      sessionKey: currentSession.key,
      title: currentRecord.title,
      date: currentRecord.date,
      time: currentRecord.time,
      fileSize: currentRecord.fileSize,
      positionSec: timeSec,
      durationSec,
    });
    return true;
  }, []);

  // 暂停、播完或离开页面时立即保存并推送进度，让另一台设备能接着看。
  const flushProgress = useCallback(() => {
    const latest = latestProgressRef.current;
    if (latest && saveProgress(latest.timeSec, latest.durationSec)) {
      window.dispatchEvent(new Event(SYNC_FLUSH_EVENT));
    }
  }, [saveProgress]);

  // 离开页面或切换分段前刷新最后一次有效进度。
  useEffect(() => {
    return () => {
      flushProgress();
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, [flushProgress]);

  const handleProgress = useCallback(
    (timeSec: number, durationSec: number) => {
      setCurrentTime(timeSec);
      currentTimeRef.current = timeSec;
      latestProgressRef.current = { timeSec, durationSec };
      if (Date.now() - lastSavedAtRef.current >= PROGRESS_SAVE_INTERVAL_MS) {
        saveProgress(timeSec, durationSec);
      }
    },
    [saveProgress],
  );

  const handleEnded = useCallback(() => {
    flushProgress();
    if (preferences.autoPlayNextPart && nextPart) {
      toastManager.add({ title: "即将连播下一分段", type: "info" });
      void navigate({ to: "/watch", search: { record: nextPart.relativePath } });
    }
  }, [navigate, nextPart, preferences.autoPlayNextPart, flushProgress]);

  const handleSeek = useCallback((timeSec: number) => {
    seekRef.current?.(timeSec);
  }, []);

  // 其他设备同步来本条录播的有效进度时，提示是否跳转过去。
  useEffect(() => {
    const onPulled = (event: Event) => {
      const remote = (event as CustomEvent<{ history: WatchHistoryItem[] }>).detail.history.find(
        (item) => item.relativePath === record.relativePath,
      );
      if (!remote || remote.positionSec <= 5) return;
      if (remote.durationSec > 0 && remote.positionSec >= remote.durationSec - 10) return;
      if (Math.abs(remote.positionSec - currentTimeRef.current) <= 10) return;
      if (lastSyncPromptRef.current === remote.positionSec) return;
      lastSyncPromptRef.current = remote.positionSec;
      toastManager.add({
        title: `同步到其他设备的进度 ${formatDuration(remote.positionSec)}`,
        type: "info",
        actionProps: { children: "跳转", onClick: () => handleSeek(remote.positionSec) },
      });
    };
    window.addEventListener(SYNC_PULLED_EVENT, onPulled);
    return () => window.removeEventListener(SYNC_PULLED_EVENT, onPulled);
  }, [record.relativePath, handleSeek]);

  const handleCopyTimestampLink = useCallback(async () => {
    const sec = Math.max(0, Math.floor(currentTime));
    const url = new URL("/watch", window.location.origin);
    url.searchParams.set("record", record.relativePath);
    if (sec > 0) url.searchParams.set("t", String(sec));
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedLink(true);
      toastManager.add({
        title: sec > 0 ? `已复制 ${formatDuration(sec)} 时间点链接` : "已复制播放链接",
        type: "success",
      });
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      toastManager.add({
        title: "复制链接失败",
        description: "请手动复制浏览器地址栏链接。",
        type: "error",
      });
    }
  }, [currentTime, record.relativePath]);

  const favorited = isFavorite(session.key);
  const downloadUrl = getVideoUrls(record.relativePath, preferences.preferredCdn)[0].url;
  const info = danmakuState.info;
  const areaLabel = [info?.areaParent, info?.areaChild].filter(Boolean).join(" / ");

  return (
    <div
      className={cn(
        "grid items-start gap-6",
        theaterMode
          ? "grid-cols-1"
          : "lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]",
      )}
    >
      <div className="flex min-w-0 flex-col gap-4">
        <VideoPlayer
          initialTime={initialTime}
          onDanmakuStateChange={setDanmakuState}
          onEnded={handleEnded}
          onPause={flushProgress}
          onProgress={handleProgress}
          onToggleTheater={onToggleTheater}
          onVibrationInfoChange={setVibrationInfo}
          record={record}
          seekRef={seekRef}
          theaterMode={theaterMode}
        />

        <section className="flex flex-col gap-3.5 rounded-[20px] bg-card p-4 sm:p-5">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 className="font-semibold text-base text-foreground leading-snug sm:text-lg">
              {record.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-muted-foreground text-xs tabular-nums sm:text-sm">
              <span>
                {formatDate(record.date)} {formatTime(record.time)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                P{partIndex + 1} / {session.partCount}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(record.fileSize)}</span>
              <Badge size="sm" variant="secondary">
                {record.format.toUpperCase()}
              </Badge>
              {(areaLabel || info?.roomId) && (
                <Badge size="sm" variant="outline">
                  <LiveTvIcon aria-hidden="true" />
                  {areaLabel || `房间 ${info?.roomId}`}
                </Badge>
              )}
              {vibrationInfo.hasEvents && (
                <Badge size="sm" variant="info">
                  <VibrationIcon aria-hidden="true" />
                  震动轨道 · {vibrationInfo.eventCount} 段
                </Badge>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-border/50 border-t pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() =>
                  toggleFavorite({
                    kind: "session",
                    id: session.key,
                    title: session.title,
                    date: session.date,
                    primaryRecordPath: session.primaryRecordPath,
                    fileSize: session.totalSize,
                    partCount: session.partCount,
                  })
                }
                size="sm"
                type="button"
                variant={favorited ? "default" : "secondary"}
              >
                {favorited ? (
                  <FavoriteIcon aria-hidden="true" />
                ) : (
                  <FavoriteOutlineIcon aria-hidden="true" />
                )}
                {favorited ? "已收藏" : "收藏"}
              </Button>

              <Button onClick={handleCopyTimestampLink} size="sm" type="button" variant="secondary">
                {copiedLink ? <CheckIcon aria-hidden="true" /> : <LinkIcon aria-hidden="true" />}
                {copiedLink ? "已复制" : "复制链接"}
              </Button>

              <Button
                render={<a href={downloadUrl} rel="noreferrer" target="_blank" />}
                size="sm"
                variant="secondary"
              >
                <DownloadIcon aria-hidden="true" />
                下载
              </Button>
            </div>

            {(prevSession || nextSession) && (
              <div className="flex items-center gap-2">
                {prevSession && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          render={
                            <Link search={{ record: prevSession.primaryRecordPath }} to="/watch" />
                          }
                          size="sm"
                          variant="secondary"
                        />
                      }
                    >
                      <SkipPreviousIcon aria-hidden="true" />
                      上一场
                    </TooltipTrigger>
                    <TooltipPopup>
                      {formatDate(prevSession.date)} · {prevSession.title}
                    </TooltipPopup>
                  </Tooltip>
                )}

                {nextSession && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          render={
                            <Link search={{ record: nextSession.primaryRecordPath }} to="/watch" />
                          }
                          size="sm"
                          variant="secondary"
                        />
                      }
                    >
                      下一场
                      <SkipNextIcon aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup>
                      {formatDate(nextSession.date)} · {nextSession.title}
                    </TooltipPopup>
                  </Tooltip>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <aside
        className={cn(
          "flex min-w-0 flex-col gap-3 rounded-[20px] bg-card p-3",
          theaterMode
            ? "min-h-[380px] lg:h-[480px]"
            : "min-h-[420px] lg:sticky lg:top-20 lg:h-[calc(100dvh-10rem)]",
        )}
      >
        <ConnectedButtonGroup
          aria-label="侧栏视图"
          className="w-full"
          onValueChange={(value) => onTabChange(value as SideTab)}
          size="sm"
          value={tab}
        >
          <ConnectedButtonGroupItem value="danmaku">
            <ForumIcon aria-hidden="true" />
            弹幕
            {danmakuState.items.length > 0 && (
              <span className="text-xs opacity-75 tabular-nums">
                {formatCount(danmakuState.items.length)}
              </span>
            )}
          </ConnectedButtonGroupItem>
          <ConnectedButtonGroupItem value="parts">
            <PlaylistPlayIcon aria-hidden="true" />
            分 P ({session.partCount})
          </ConnectedButtonGroupItem>
          <ConnectedButtonGroupItem value="details">
            <InfoIcon aria-hidden="true" />
            详情
          </ConnectedButtonGroupItem>
        </ConnectedButtonGroup>

        {tab === "danmaku" && (
          <div className="-mx-3 -mb-3 min-h-0 flex-1">
            <DanmakuPanel
              currentTime={currentTime}
              error={danmakuState.error}
              items={danmakuState.items}
              loading={danmakuState.loading}
              onSeek={handleSeek}
              superChats={danmakuState.superChats}
            />
          </div>
        )}

        {tab === "parts" && (
          <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            <SegmentedList className="[--card:var(--background)]">
              {session.parts.map((part, index) => {
                const isActive = part.relativePath === record.relativePath;
                return (
                  <SegmentedListActionItem
                    description={
                      <span className="line-clamp-1 font-mono text-xs break-all" title={part.filename}>
                        {part.filename}
                      </span>
                    }
                    key={part.relativePath}
                    render={<Link search={{ record: part.relativePath }} to="/watch" />}
                    selected={isActive}
                    title={
                      <span className="flex items-center gap-2">
                        <Badge
                          className="tabular-nums"
                          size="sm"
                          variant={isActive ? "default" : "secondary"}
                        >
                          P{index + 1}
                        </Badge>
                        <span className="tabular-nums">{formatTime(part.time)}</span>
                      </span>
                    }
                    trailing={
                      <span className="flex items-center gap-1.5">
                        <Badge
                          className={
                            isActive
                              ? "border-selected-foreground/30 text-selected-foreground"
                              : undefined
                          }
                          size="sm"
                          variant="outline"
                        >
                          {part.format.toUpperCase()}
                        </Badge>
                        <span className="text-xs tabular-nums">{formatBytes(part.fileSize)}</span>
                      </span>
                    }
                  />
                );
              })}
            </SegmentedList>
          </div>
        )}

        {tab === "details" && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-gutter:stable]">
            <SegmentedList className="[--card:var(--background)]">
              <SegmentedListItem
                description={<span className="font-mono text-xs break-all">{record.filename}</span>}
                icon={<VideoLibraryIcon />}
                title="文件名"
              />
              <SegmentedListItem
                description={<span className="font-mono text-xs break-all">{record.relativePath}</span>}
                icon={<LinkIcon />}
                title="相对路径"
                trailing={<CopyButton size="xs" value={record.relativePath} />}
              />
              {info && (
                <SegmentedListItem
                  description={
                    <span className="flex flex-col gap-0.5 text-xs">
                      {(info.roomId || info.name) && (
                        <span>
                          {[info.name, info.roomId ? `房间 ${info.roomId}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                      {areaLabel && <span>分区：{areaLabel}</span>}
                      {info.startTime && <span className="tabular-nums">开播：{info.startTime}</span>}
                    </span>
                  }
                  icon={<LiveTvIcon />}
                  title="直播间信息"
                />
              )}
              <SegmentedListItem
                description={
                  vibrationInfo.hasEvents ? `${vibrationInfo.eventCount} 段` : "无震动轨道"
                }
                icon={<VibrationIcon />}
                title="震动轨道"
              />
            </SegmentedList>

            <SegmentedList className="[--card:var(--background)]">
              {SHORTCUTS.map((shortcut) => (
                <SegmentedListItem
                  key={shortcut.label}
                  icon={shortcut === SHORTCUTS[0] ? <KeyboardIcon /> : undefined}
                  title={shortcut.label}
                  trailing={
                    <KbdGroup>
                      {shortcut.keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </KbdGroup>
                  }
                />
              ))}
            </SegmentedList>
          </div>
        )}
      </aside>
    </div>
  );
}
