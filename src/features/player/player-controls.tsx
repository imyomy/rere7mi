"use client";

import { useEffect, useRef, useState } from "react";
import type React from "react";
import FullscreenExitIcon from "~icons/material-symbols/close-fullscreen-rounded";
import ErrorIcon from "~icons/material-symbols/error-rounded";
import FullscreenIcon from "~icons/material-symbols/fullscreen-rounded";
import SubtitlesOffIcon from "~icons/material-symbols/subtitles-off-rounded";
import SubtitlesIcon from "~icons/material-symbols/subtitles-rounded";
import PauseIcon from "~icons/material-symbols/pause-rounded";
import PictureInPictureIcon from "~icons/material-symbols/picture-in-picture-alt-rounded";
import MoreHorizIcon from "~icons/material-symbols/more-horiz";
import PlayIcon from "~icons/material-symbols/play-arrow-rounded";
import SettingsIcon from "~icons/material-symbols/settings-rounded";
import SpeedIcon from "~icons/material-symbols/speed-rounded";
import TheaterIcon from "~icons/material-symbols/width-wide-outline";
import WebFullscreenIcon from "~icons/material-symbols/fit-screen-outline-rounded";
import WebFullscreenExitIcon from "~icons/material-symbols/fit-screen-rounded";
import VibrationIcon from "~icons/material-symbols/mobile-vibrate-rounded";
import VolumeDownIcon from "~icons/material-symbols/volume-down-rounded";
import VolumeOffIcon from "~icons/material-symbols/volume-off-rounded";
import VolumeUpIcon from "~icons/material-symbols/volume-up-rounded";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConnectedButtonGroup, ConnectedButtonGroupItem } from "@/components/ui/button-group";
import { Input } from "@/components/ui/input";
import { Menu, MenuGroup, MenuGroupLabel, MenuRadioGroup, MenuRadioItem, MenuTrigger, MenuPopup } from "@/components/ui/menu";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import type { VibrationStatus } from "@/features/player/vibration";
import { CDN_NODES, type CdnId, type CdnNode } from "@/lib/upstream";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface DanmakuSettings {
  opacity: number;
  fontSize: number;
  area: 0.25 | 0.5 | 0.75 | 1;
  speed: number;
  blockKeywords: readonly string[];
}

export interface PlayerControlsProps {
  currentTime: number;
  duration: number;
  /** 已缓冲到的秒数。 */
  buffered: number;
  playing: boolean;
  volume: number;
  muted: boolean;
  playbackRate: number;
  danmakuEnabled: boolean;
  danmakuSettings: DanmakuSettings;
  onDanmakuSettingsChange: (patch: Partial<DanmakuSettings>) => void;
  /** 没有震动轨道时为 null，不显示按钮。 */
  vibration: { enabled: boolean; status: VibrationStatus; heat: readonly number[] } | null;
  cdn: { active: CdnNode | null; value: CdnId | "auto"; onChange: (value: CdnId | "auto") => void };
  theaterMode: boolean;
  /** 不传时隐藏剧场模式按钮。 */
  onToggleTheater?: () => void;
  webFullscreen: boolean;
  onToggleWebFullscreen: () => void;
  fullscreen: boolean;
  pipSupported: boolean;
  loading: boolean;
  error: string | null;
  onTogglePlay: () => void;
  onSeek: (timeSec: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onRateChange: (rate: number) => void;
  onToggleDanmaku: () => void;
  onToggleVibration: () => void;
  onTogglePip: () => void;
  onToggleFullscreen: () => void;
  onRetry: () => void;
  onNextCdn: () => void;
}

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const DANMAKU_AREAS: readonly (0.25 | 0.5 | 0.75 | 1)[] = [0.25, 0.5, 0.75, 1];
const HIDE_DELAY_MS = 3000;

const CONTROL_BUTTON_CLASS =
  "text-white hover:bg-white/15 hover:text-white focus-visible:ring-white/60";

function ControlButton({
  label,
  active = false,
  className,
  children,
  ...props
}: { label: string; active?: boolean } & React.ComponentProps<typeof Button>): React.ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            className={cn(CONTROL_BUTTON_CLASS, active ? "bg-white/20" : "bg-transparent", className)}
            size="icon-sm"
            variant="ghost"
            {...props}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

function splitKeywords(text: string): string[] {
  return text
    .split(/[\s,，、]+/)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** 把指针在条上的位置换算成 0..1 的比例，支持拖动。 */
function useDragRatio(onRatio: (ratio: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const onRatioRef = useRef(onRatio);
  useEffect(() => {
    onRatioRef.current = onRatio;
  });

  const ratioAt = (clientX: number) => {
    const element = ref.current;
    if (!element) return 0;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 ? clamp01((clientX - rect.left) / rect.width) : 0;
  };

  return {
    ref,
    dragging,
    ratioAt,
    dragHandlers: {
      onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        onRatioRef.current(ratioAt(event.clientX));
      },
      onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        onRatioRef.current(ratioAt(event.clientX));
      },
      onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        setDragging(false);
      },
      onPointerCancel: () => setDragging(false),
    },
  };
}

function SeekBar({
  currentTime,
  duration,
  buffered,
  heat,
  onSeek,
}: {
  currentTime: number;
  duration: number;
  buffered: number;
  heat: readonly number[];
  onSeek: (timeSec: number) => void;
}): React.ReactElement {
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const { ref, dragging, ratioAt, dragHandlers } = useDragRatio((ratio) => {
    if (duration > 0) onSeek(ratio * duration);
  });
  const progress = duration > 0 ? clamp01(currentTime / duration) : 0;
  const bufferedRatio = duration > 0 ? clamp01(buffered / duration) : 0;

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    onSeek(currentTime + (event.key === "ArrowLeft" ? -5 : 5));
  };

  return (
    <div
      aria-label="播放进度"
      aria-valuemax={duration}
      aria-valuemin={0}
      aria-valuenow={currentTime}
      aria-valuetext={formatDuration(currentTime)}
      className="group/seek relative h-5 cursor-pointer touch-none"
      onKeyDown={onKeyDown}
      ref={ref}
      role="slider"
      tabIndex={0}
      {...dragHandlers}
      onPointerLeave={() => setHoverRatio(null)}
      onPointerMove={(event) => {
        dragHandlers.onPointerMove(event);
        setHoverRatio(ratioAt(event.clientX));
      }}
    >
      {heat.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-full mb-0.5 flex h-1.5 items-end gap-px">
          {heat.map((intensity, index) => (
            <div
              className="flex-1 rounded-full bg-white/50"
              key={index}
              style={{ height: `${Math.max(10, intensity * 100)}%`, opacity: intensity > 0 ? 1 : 0.25 }}
            />
          ))}
        </div>
      )}
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/25">
        <div
          className="absolute inset-y-0 rounded-full bg-white/35"
          style={{ width: `${bufferedRatio * 100}%` }}
        />
        <div
          className="absolute inset-y-0 rounded-full bg-white"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
      <div
        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover/seek:opacity-100 data-dragging:opacity-100"
        data-dragging={dragging ? "" : undefined}
        style={{ left: `${progress * 100}%` }}
      />
      {hoverRatio !== null && duration > 0 && (
        <div
          className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-full bg-popover px-2 py-0.5 text-popover-foreground text-xs tabular-nums shadow-md"
          style={{ left: `${hoverRatio * 100}%` }}
        >
          {formatDuration(hoverRatio * duration)}
        </div>
      )}
    </div>
  );
}

function VolumeControl({
  volume,
  muted,
  onChange,
  onToggleMute,
}: {
  volume: number;
  muted: boolean;
  onChange: (volume: number) => void;
  onToggleMute: () => void;
}): React.ReactElement {
  const { ref, dragging, dragHandlers } = useDragRatio(onChange);
  const effective = muted ? 0 : volume;
  const VolumeIcon = effective === 0 ? VolumeOffIcon : effective < 0.5 ? VolumeDownIcon : VolumeUpIcon;

  return (
    <div className="group/vol flex items-center">
      <ControlButton label={muted ? "取消静音" : "静音"} onClick={onToggleMute}>
        <VolumeIcon />
      </ControlButton>
      <div
        aria-label="音量"
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={Math.round(effective * 100)}
        className={cn(
          "hidden w-0 cursor-pointer overflow-hidden px-0 opacity-0 transition-[width,opacity,padding] duration-200 @[520px]:block group-focus-within/vol:w-16 group-focus-within/vol:px-1.5 group-focus-within/vol:opacity-100 group-hover/vol:w-16 group-hover/vol:px-1.5 group-hover/vol:opacity-100 @[640px]:group-focus-within/vol:w-20 @[640px]:group-focus-within/vol:px-2 @[640px]:group-hover/vol:w-20 @[640px]:group-hover/vol:px-2",
          dragging && "w-16 px-1.5 opacity-100 @[640px]:w-20 @[640px]:px-2",
        )}
        ref={ref}
        role="slider"
        tabIndex={-1}
        {...dragHandlers}
      >
        <div className="relative h-1.5 rounded-full bg-white/25">
          <div className="absolute inset-y-0 rounded-full bg-white" style={{ width: `${effective * 100}%` }} />
        </div>
      </div>
    </div>
  );
}

function SettingsRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <span className="w-14 shrink-0 text-muted-foreground text-sm">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function DanmakuSettingsContent({
  settings,
  onChange,
}: {
  settings: DanmakuSettings;
  onChange: (patch: Partial<DanmakuSettings>) => void;
}): React.ReactElement {
  const [keywordText, setKeywordText] = useState(() => settings.blockKeywords.join(", "));

  return (
    <div className="flex flex-col gap-4">
      <SettingsRow label="不透明度">
        <Slider
          aria-label="弹幕不透明度"
          max={1}
          min={0.1}
          onValueChange={(value) => onChange({ opacity: value as number })}
          size="sm"
          step={0.05}
          value={settings.opacity}
        />
      </SettingsRow>
      <SettingsRow label="字号">
        <Slider
          aria-label="弹幕字号"
          max={40}
          min={16}
          onValueChange={(value) => onChange({ fontSize: value as number })}
          size="sm"
          step={1}
          value={settings.fontSize}
        />
      </SettingsRow>
      <SettingsRow label="显示范围">
        <ConnectedButtonGroup
          aria-label="弹幕显示范围"
          onValueChange={(value) => onChange({ area: Number(value) as DanmakuSettings["area"] })}
          size="sm"
          value={String(settings.area)}
        >
          {DANMAKU_AREAS.map((area) => (
            <ConnectedButtonGroupItem key={area} value={String(area)}>
              {area * 100}%
            </ConnectedButtonGroupItem>
          ))}
        </ConnectedButtonGroup>
      </SettingsRow>
      <SettingsRow label="速度">
        <Slider
          aria-label="弹幕速度"
          max={2}
          min={0.5}
          onValueChange={(value) => onChange({ speed: value as number })}
          size="sm"
          step={0.25}
          value={settings.speed}
        />
      </SettingsRow>
      <div className="flex flex-col gap-2">
        <span className="text-muted-foreground text-sm">屏蔽关键词</span>
        <Input
          onChange={(event) => {
            setKeywordText(event.target.value);
            onChange({ blockKeywords: splitKeywords(event.target.value) });
          }}
          placeholder="用逗号或空格分隔"
          size="sm"
          value={keywordText}
        />
      </div>
    </div>
  );
}

function DanmakuSettingsPopover({
  settings,
  onChange,
  onOpenChange,
}: {
  settings: DanmakuSettings;
  onChange: (patch: Partial<DanmakuSettings>) => void;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={<Button aria-label="弹幕设置" className={CONTROL_BUTTON_CLASS} size="icon-sm" variant="ghost" />}
      >
        <SettingsIcon />
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80" side="top">
        <div className="flex flex-col gap-4">
          <p className="font-medium">弹幕设置</p>
          <DanmakuSettingsContent onChange={onChange} settings={settings} />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function CompactControlsPopover({
  webFullscreen,
  onToggleWebFullscreen,
  theaterMode,
  onToggleTheater,
  pipSupported,
  onTogglePip,
  vibration,
  onToggleVibration,
  playbackRate,
  onRateChange,
  cdn,
  danmakuSettings,
  onDanmakuSettingsChange,
  onOpenChange,
}: Pick<
  PlayerControlsProps,
  | "webFullscreen"
  | "onToggleWebFullscreen"
  | "theaterMode"
  | "onToggleTheater"
  | "pipSupported"
  | "onTogglePip"
  | "vibration"
  | "onToggleVibration"
  | "playbackRate"
  | "onRateChange"
  | "cdn"
  | "danmakuSettings"
  | "onDanmakuSettingsChange"
> & { onOpenChange: (open: boolean) => void }): React.ReactElement {
  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            aria-label="更多播放控制"
            className={cn(CONTROL_BUTTON_CLASS, "@[520px]:hidden")}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <MoreHorizIcon />
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-[min(20rem,calc(100vw-2rem))]" side="top">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            <Button
              onClick={onToggleWebFullscreen}
              size="xs"
              variant={webFullscreen ? "default" : "secondary"}
            >
              {webFullscreen ? <WebFullscreenExitIcon /> : <WebFullscreenIcon />}
              {webFullscreen ? "退出网页全屏" : "网页全屏"}
            </Button>
            {onToggleTheater && (
              <Button
                className="hidden lg:inline-flex"
                onClick={onToggleTheater}
                size="xs"
                variant={theaterMode ? "default" : "secondary"}
              >
                <TheaterIcon />
                {theaterMode ? "退出剧场模式" : "剧场模式"}
              </Button>
            )}
            {pipSupported && (
              <Button onClick={onTogglePip} size="xs" variant="secondary">
                <PictureInPictureIcon />
                画中画
              </Button>
            )}
            {vibration && (
              <Button
                onClick={onToggleVibration}
                size="xs"
                variant={vibration.enabled ? "default" : "secondary"}
              >
                <VibrationIcon />
                {vibrationLabel(vibration.status, vibration.enabled)}
              </Button>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <p className="font-medium text-sm">播放速度</p>
            <div className="flex flex-wrap gap-1.5">
              {PLAYBACK_RATES.map((option) => (
                <Button
                  key={option}
                  onClick={() => onRateChange(option)}
                  size="xs"
                  variant={option === playbackRate ? "default" : "secondary"}
                >
                  {option}x
                </Button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <p className="font-medium text-sm">切换线路</p>
            <div className="flex flex-wrap gap-1.5">
              <Button
                onClick={() => cdn.onChange("auto")}
                size="xs"
                variant={cdn.value === "auto" ? "default" : "secondary"}
              >
                {cdn.value === "auto" && cdn.active ? `自动 (${cdn.active.shortLabel})` : "自动"}
              </Button>
              {CDN_NODES.map((node) => (
                <Button
                  key={node.id}
                  onClick={() => cdn.onChange(node.id)}
                  size="xs"
                  variant={cdn.value === node.id ? "default" : "secondary"}
                >
                  {node.shortLabel}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
            <p className="font-medium text-sm">弹幕设置</p>
            <DanmakuSettingsContent onChange={onDanmakuSettingsChange} settings={danmakuSettings} />
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

function PlaybackRateMenu({
  rate,
  onChange,
  onOpenChange,
}: {
  rate: number;
  onChange: (rate: number) => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Menu onOpenChange={onOpenChange}>
      <MenuTrigger
        render={<Button aria-label="播放速度" className={CONTROL_BUTTON_CLASS} size="icon-sm" variant="ghost" />}
      >
        <SpeedIcon />
      </MenuTrigger>
      <MenuPopup align="end" side="top">
        <MenuGroup>
          <MenuGroupLabel>播放速度</MenuGroupLabel>
          <MenuRadioGroup onValueChange={(value) => onChange(Number(value))} value={String(rate)}>
            {PLAYBACK_RATES.map((option) => (
              <MenuRadioItem key={option} value={String(option)}>
                {option}x
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

function CdnMenu({ cdn, onOpenChange }: { cdn: PlayerControlsProps["cdn"]; onOpenChange: (open: boolean) => void }) {
  return (
    <Menu onOpenChange={onOpenChange}>
      <MenuTrigger
        render={
          <Button
            aria-label={`切换线路，当前 ${cdn.active?.shortLabel ?? "自动"}`}
            className={CONTROL_BUTTON_CLASS}
            size="sm"
            variant="ghost"
          />
        }
      >
        <span className="text-xs tabular-nums">{cdn.active?.shortLabel ?? "线路"}</span>
      </MenuTrigger>
      <MenuPopup align="end" side="top">
        <MenuGroup>
          <MenuGroupLabel>线路</MenuGroupLabel>
          <MenuRadioGroup onValueChange={cdn.onChange} value={cdn.value}>
            <MenuRadioItem value="auto">自动</MenuRadioItem>
            {CDN_NODES.map((node) => (
              <MenuRadioItem key={node.id} value={node.id}>
                {node.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

function vibrationLabel(status: VibrationStatus, enabled: boolean) {
  if (status.rumbleGamepadCount > 0 && !status.gamepadArmed) return "按手柄键激活震动";
  if (status.gamepadArmed) return enabled ? "手柄震动开" : "手柄震动关";
  return enabled ? "震动开" : "震动关";
}

export function PlayerControls({
  currentTime,
  duration,
  buffered,
  playing,
  volume,
  muted,
  playbackRate,
  danmakuEnabled,
  danmakuSettings,
  onDanmakuSettingsChange,
  vibration,
  cdn,
  theaterMode,
  webFullscreen,
  fullscreen,
  pipSupported,
  loading,
  error,
  onTogglePlay,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onRateChange,
  onToggleDanmaku,
  onToggleVibration,
  onTogglePip,
  onToggleTheater,
  onToggleWebFullscreen,
  onToggleFullscreen,
  onRetry,
  onNextCdn,
}: PlayerControlsProps): React.ReactElement {
  const [idle, setIdle] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number>(0);

  const poke = () => {
    window.clearTimeout(hideTimer.current);
    setIdle(false);
    if (playing) {
      hideTimer.current = window.setTimeout(() => setIdle(true), HIDE_DELAY_MS);
    }
  };

  useEffect(() => {
    poke();
    return () => window.clearTimeout(hideTimer.current);
  }, [playing]);

  useEffect(() => {
    const parent = rootRef.current?.parentElement;
    if (!parent) return;
    const onMouseLeave = () => {
      setHovering(false);
      if (playing) {
        window.clearTimeout(hideTimer.current);
        setIdle(true);
      }
    };
    parent.addEventListener("mousemove", poke);
    parent.addEventListener("mouseleave", onMouseLeave);
    return () => {
      parent.removeEventListener("mousemove", poke);
      parent.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [playing]);

  const show = !playing || loading || !!error || hovering || overlayOpen || !idle;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex @container flex-col justify-end" ref={rootRef}>
      {loading && !error && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <Spinner className="size-12" variant="contained" />
        </div>
      )}
      {!playing && !loading && !error && (
        <button
          aria-label="播放"
          className="pointer-events-auto absolute top-1/2 left-1/2 grid size-20 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-transform hover:scale-105 active:scale-95"
          onClick={onTogglePlay}
          type="button"
        >
          <PlayIcon className="size-12" />
        </button>
      )}
      {error && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-4">
          <div className="pointer-events-auto w-full max-w-lg rounded-[20px] bg-card shadow-lg">
            <Alert variant="error">
              <ErrorIcon />
              <AlertTitle>无法播放这个视频</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
              <AlertAction>
                <Button onClick={onRetry} size="sm" variant="secondary">
                  重试
                </Button>
                <Button onClick={onNextCdn} size="sm" variant="secondary">
                  切换线路
                </Button>
              </AlertAction>
            </Alert>
          </div>
        </div>
      )}

      <div
        className={cn(
          "relative px-2.5 pt-8 pb-2 transition-opacity duration-200 @[520px]:px-3 @[520px]:pt-10 @[520px]:pb-3 @[640px]:px-4",
          show ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0",
        )}
      >
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
        <SeekBar buffered={buffered} currentTime={currentTime} duration={duration} heat={vibration?.heat ?? []} onSeek={onSeek} />

        <div
          className="mt-1.5 flex min-w-0 items-center gap-0.5 @[520px]:mt-2 @[640px]:gap-1"
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
        >
          <ControlButton label={playing ? "暂停" : "播放"} onClick={onTogglePlay}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </ControlButton>
          <VolumeControl muted={muted} onChange={onVolumeChange} onToggleMute={onToggleMute} volume={volume} />
          <span className="ms-1 shrink-0 whitespace-nowrap text-[11px] text-white tabular-nums @[520px]:ms-1.5 @[520px]:text-xs @[640px]:ms-2">
            {formatDuration(currentTime)} / {formatDuration(duration)}
          </span>
          <div className="ms-auto flex shrink-0 items-center gap-0.5 @[640px]:gap-1">
            <ControlButton
              active={danmakuEnabled}
              label={danmakuEnabled ? "关闭弹幕" : "开启弹幕"}
              onClick={onToggleDanmaku}
            >
              {danmakuEnabled ? <SubtitlesIcon /> : <SubtitlesOffIcon />}
            </ControlButton>
            <div className="hidden @[520px]:contents">
              <DanmakuSettingsPopover
                onChange={onDanmakuSettingsChange}
                onOpenChange={setOverlayOpen}
                settings={danmakuSettings}
              />
              {vibration && (
                <ControlButton
                  active={vibration.enabled}
                  label={vibrationLabel(vibration.status, vibration.enabled)}
                  onClick={onToggleVibration}
                >
                  <VibrationIcon />
                </ControlButton>
              )}
              <PlaybackRateMenu onChange={onRateChange} onOpenChange={setOverlayOpen} rate={playbackRate} />
              <CdnMenu cdn={cdn} onOpenChange={setOverlayOpen} />
              {pipSupported && (
                <ControlButton label="画中画" onClick={onTogglePip}>
                  <PictureInPictureIcon />
                </ControlButton>
              )}
              {onToggleTheater && (
                <ControlButton
                  active={theaterMode}
                  className="hidden lg:inline-flex"
                  label={theaterMode ? "退出剧场模式" : "剧场模式"}
                  onClick={onToggleTheater}
                >
                  <TheaterIcon />
                </ControlButton>
              )}
              <ControlButton
                active={webFullscreen}
                label={webFullscreen ? "退出网页全屏 (W)" : "网页全屏 (W)"}
                onClick={onToggleWebFullscreen}
              >
                {webFullscreen ? <WebFullscreenExitIcon /> : <WebFullscreenIcon />}
              </ControlButton>
            </div>
            <CompactControlsPopover
              cdn={cdn}
              danmakuSettings={danmakuSettings}
              onDanmakuSettingsChange={onDanmakuSettingsChange}
              onOpenChange={setOverlayOpen}
              onRateChange={onRateChange}
              onTogglePip={onTogglePip}
              onToggleTheater={onToggleTheater}
              onToggleVibration={onToggleVibration}
              onToggleWebFullscreen={onToggleWebFullscreen}
              pipSupported={pipSupported}
              playbackRate={playbackRate}
              theaterMode={theaterMode}
              vibration={vibration}
              webFullscreen={webFullscreen}
            />
            <ControlButton label={fullscreen ? "退出全屏" : "全屏"} onClick={onToggleFullscreen}>
              {fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}
            </ControlButton>
          </div>
        </div>
      </div>
    </div>
  );
}
