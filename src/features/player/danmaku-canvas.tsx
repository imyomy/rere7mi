"use client";

import { useEffect, useMemo, useRef } from "react";
import type React from "react";
import { findDanmakuStartIndex, type DanmakuItem } from "@/features/player/danmaku-parser";

export interface DanmakuCanvasProps {
  video: HTMLVideoElement | null;
  items: readonly DanmakuItem[];
  enabled: boolean;
  opacity: number;
  fontSize: number;
  /** 显示区域占画面高度的比例，0.25 ~ 1。 */
  area: number;
  /** 速度倍率，1 为基准。 */
  speed: number;
  blockKeywords: readonly string[];
}

interface ActiveDanmaku {
  item: DanmakuItem;
  font: string;
  /** 文字宽度，含描边余量。 */
  width: number;
  /** 进入画面时的视频时间（秒）。 */
  bornAt: number;
  lane: number;
}

interface Settings {
  enabled: boolean;
  opacity: number;
  fontSize: number;
  area: number;
  speed: number;
}

/** 弹幕 XML 中的基准字号，`fontSize` 偏好与之对应。 */
const BASE_FONT_SIZE = 25;
const LANE_LINE_HEIGHT = 1.3;
/** 固定弹幕停留时长（秒）。 */
const HOLD_SECONDS = 4;
/** 基准倍率下，弹幕从右缘进入到完全离开画面所需的秒数。 */
const TRAVEL_SECONDS = 9;
/** 时间跳变超过这个秒数视为 seek，直接按新时间重建画面。 */
const SEEK_THRESHOLD_SECONDS = 1.5;

function filterItems(items: readonly DanmakuItem[], keywords: readonly string[]): readonly DanmakuItem[] {
  const normalized = keywords.map((keyword) => keyword.trim().toLowerCase()).filter(Boolean);
  if (normalized.length === 0) return items;
  return items.filter((item) => {
    const text = item.text.toLowerCase();
    return !normalized.some((keyword) => text.includes(keyword));
  });
}

export function DanmakuCanvas({
  video,
  items,
  enabled,
  opacity,
  fontSize,
  area,
  speed,
  blockKeywords,
}: DanmakuCanvasProps): React.ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settingsRef = useRef<Settings>({ enabled, opacity, fontSize, area, speed });
  const visibleItems = useMemo(() => filterItems(items, blockKeywords), [items, blockKeywords]);

  useEffect(() => {
    settingsRef.current = { enabled, opacity, fontSize, area, speed };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !video) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let viewWidth = 0;
    let viewHeight = 0;
    let fontFamily = "sans-serif";
    let wasEnabled = false;
    let needsReset = true;
    let lastTime = -1;
    let needsRedraw = true;
    let cursor = 0;
    let frame = 0;
    let active: ActiveDanmaku[] = [];
    let scrollLanes: (ActiveDanmaku | null)[] = [];
    let topLanes: (ActiveDanmaku | null)[] = [];
    let bottomLanes: (ActiveDanmaku | null)[] = [];

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      viewWidth = rect.width;
      viewHeight = rect.height;
      canvas.width = Math.round(viewWidth * dpr);
      canvas.height = Math.round(viewHeight * dpr);
      fontFamily = getComputedStyle(canvas).fontFamily || "sans-serif";
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.lineJoin = "round";
      context.textBaseline = "middle";
      needsReset = true;
    };

    const clearActive = () => {
      active = [];
      scrollLanes = [];
      topLanes = [];
      bottomLanes = [];
    };

    const velocityOf = (settings: Settings) =>
      (viewWidth + 400) / (TRAVEL_SECONDS / settings.speed);

    const scrollX = (entry: ActiveDanmaku, time: number, settings: Settings) =>
      viewWidth - velocityOf(settings) * (time - entry.bornAt);

    const spawn = (item: DanmakuItem, time: number, settings: Settings, laneCount: number) => {
      const size = settings.fontSize * (item.fontSize / BASE_FONT_SIZE);
      const font = `bold ${size}px ${fontFamily}`;
      context.font = font;
      const entry: ActiveDanmaku = {
        item,
        font,
        width: context.measureText(item.text).width + size * 0.2,
        bornAt: time,
        lane: -1,
      };
      // 轨道只有在上一条弹幕完全让出位置后才可复用，保证不会叠字。
      const scrollLaneFree = (tail: ActiveDanmaku | null) =>
        !tail || scrollX(tail, time, settings) + tail.width < viewWidth;
      const fixedLaneFree = (tail: ActiveDanmaku | null) =>
        !tail || time - tail.bornAt >= HOLD_SECONDS;
      const lanes =
        item.mode === "scroll" ? scrollLanes : item.mode === "top" ? topLanes : bottomLanes;
      const free = item.mode === "scroll" ? scrollLaneFree : fixedLaneFree;
      for (let lane = 0; lane < laneCount; lane++) {
        if (free(lanes[lane] ?? null)) {
          entry.lane = lane;
          break;
        }
      }
      // 所有轨道都占满时直接丢弃，避免堆叠成无法阅读的色块。
      if (entry.lane === -1) return;
      lanes[entry.lane] = entry;
      active.push(entry);
    };

    const draw = (time: number, settings: Settings) => {
      context.clearRect(0, 0, viewWidth, viewHeight);
      if (active.length === 0) return;
      const laneHeight = settings.fontSize * LANE_LINE_HEIGHT;
      context.globalAlpha = settings.opacity;
      for (const entry of active) {
        const { item } = entry;
        let x: number;
        let y: number;
        if (item.mode === "scroll") {
          x = scrollX(entry, time, settings);
          y = entry.lane * laneHeight + laneHeight / 2;
        } else {
          x = (viewWidth - entry.width) / 2;
          y =
            item.mode === "top"
              ? entry.lane * laneHeight + laneHeight / 2
              : viewHeight - (entry.lane + 1) * laneHeight + laneHeight / 2;
        }
        context.font = entry.font;
        context.lineWidth = Math.max(2, settings.fontSize * 0.12);
        context.strokeStyle = "rgba(0, 0, 0, 0.75)";
        context.strokeText(item.text, x, y);
        context.fillStyle = item.color;
        context.fillText(item.text, x, y);
      }
    };

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const settings = settingsRef.current;
      if (!settings.enabled || viewWidth === 0) {
        if (wasEnabled) {
          context.clearRect(0, 0, viewWidth, viewHeight);
          clearActive();
          wasEnabled = false;
          needsReset = true;
        }
        return;
      }
      wasEnabled = true;

      const time = video.currentTime;
      // 后退或大幅前进都视为 seek：清空轨道并按新时间重新定位游标。
      if (needsReset || time < lastTime || time - lastTime > SEEK_THRESHOLD_SECONDS) {
        clearActive();
        cursor = findDanmakuStartIndex(visibleItems, time);
        needsReset = false;
        needsRedraw = true;
      }
      lastTime = time;

      if (!video.paused) {
        const laneCount = Math.max(
          1,
          Math.floor((viewHeight * settings.area) / (settings.fontSize * LANE_LINE_HEIGHT)),
        );
        while (cursor < visibleItems.length && visibleItems[cursor].time <= time) {
          spawn(visibleItems[cursor], time, settings, laneCount);
          cursor++;
        }
        active = active.filter(
          (entry) =>
            entry.item.mode === "scroll"
              ? scrollX(entry, time, settings) + entry.width > 0
              : time - entry.bornAt < HOLD_SECONDS,
        );
        needsRedraw = true;
      }

      if (needsRedraw) {
        draw(time, settings);
        needsRedraw = false;
      }
    };

    const onSeeked = () => {
      needsReset = true;
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    video.addEventListener("seeked", onSeeked);
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      video.removeEventListener("seeked", onSeeked);
    };
  }, [video, visibleItems]);

  return <canvas aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" ref={canvasRef} />;
}
