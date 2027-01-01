"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import CloseIcon from "~icons/material-symbols/close-rounded";
import SearchIcon from "~icons/material-symbols/search-rounded";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConnectedButtonGroup, ConnectedButtonGroupItem } from "@/components/ui/button-group";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { findDanmakuStartIndex, type DanmakuItem, type SuperChatItem } from "@/features/player/danmaku-parser";
import { formatCount, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface DanmakuPanelProps {
  items: readonly DanmakuItem[];
  superChats: readonly SuperChatItem[];
  currentTime: number;
  loading: boolean;
  error: string | null;
  onSeek: (timeSec: number) => void;
}

type Tab = "all" | "sc";
type Row = DanmakuItem | SuperChatItem;

/** 固定行高，虚拟滚动只依赖它推算可见区间。 */
const ROW_HEIGHT = 36;
const OVERSCAN_ROWS = 6;

function matchesQuery(row: Row, query: string) {
  return row.text.toLowerCase().includes(query);
}

export function DanmakuPanel({
  items,
  superChats,
  currentTime,
  loading,
  error,
  onSeek,
}: DanmakuPanelProps): React.ReactElement {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const programmaticScrollRef = useRef(false);

  const source = tab === "all" ? items : superChats;
  const list = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? source.filter((row) => matchesQuery(row, normalized)) : source;
  }, [source, query]);

  // 最近一条已经出现的弹幕就是“正在经过”的那一条。
  const currentIndex = findDanmakuStartIndex(list, currentTime) - 1;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportHeight(element.clientHeight));
    observer.observe(element);
    setViewportHeight(element.clientHeight);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!follow || currentIndex < 0 || !element) return;
    const maxScroll = Math.max(0, element.scrollHeight - element.clientHeight);
    const target = Math.min(maxScroll, Math.max(0, (currentIndex + 0.5) * ROW_HEIGHT - element.clientHeight / 2));
    if (Math.abs(element.scrollTop - target) < 1) return;
    programmaticScrollRef.current = true;
    element.scrollTop = target;
  }, [currentIndex, follow]);

  const firstRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
  const lastRow = Math.min(list.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN_ROWS);
  const visibleRows = list.slice(firstRow, lastRow);

  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(event.currentTarget.scrollTop);
    if (programmaticScrollRef.current) {
      programmaticScrollRef.current = false;
      return;
    }
    // 用户手动滚动时不再抢夺滚动位置。
    setFollow(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <ConnectedButtonGroup
          aria-label="弹幕类型"
          onValueChange={(value) => setTab(value as Tab)}
          size="sm"
          value={tab}
        >
          <ConnectedButtonGroupItem value="all">全部弹幕</ConnectedButtonGroupItem>
          <ConnectedButtonGroupItem value="sc">醒目留言 SC</ConnectedButtonGroupItem>
        </ConnectedButtonGroup>
        <Badge className="tabular-nums" variant="secondary">
          {formatCount(source.length)}
        </Badge>
      </div>
      <div className="flex items-center gap-3 px-4 py-3">
        <InputGroup variant="pill">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="搜索弹幕"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索弹幕"
            size="sm"
            type="search"
            value={query}
          />
          {query && (
            <InputGroupAddon align="inline-end">
              <Button aria-label="清除搜索" onClick={() => setQuery("")} size="icon-xs" variant="ghost">
                <CloseIcon />
              </Button>
            </InputGroupAddon>
          )}
        </InputGroup>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm">
          自动跟随
          <Switch aria-label="自动跟随播放进度" checked={follow} onCheckedChange={setFollow} />
        </label>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 [scrollbar-gutter:stable]"
        onScroll={onScroll}
        ref={scrollRef}
      >
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-10 text-muted-foreground text-sm">
            <Spinner variant="contained" />
            弹幕加载中…
          </div>
        ) : error ? (
          <p className="px-2 py-10 text-center text-destructive-foreground text-sm">{error}</p>
        ) : list.length === 0 ? (
          <p className="px-2 py-10 text-center text-muted-foreground text-sm">
            {query ? "没有匹配的弹幕" : "暂无弹幕"}
          </p>
        ) : (
          <div className="relative" style={{ height: list.length * ROW_HEIGHT }}>
            {visibleRows.map((row, offset) => {
              const index = firstRow + offset;
              const isSuperChat = "price" in row;
              return (
                <button
                  className={cn(
                    "absolute inset-x-0 flex items-center gap-2 rounded-[10px] px-2 text-start text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                    index === currentIndex && "bg-selected/60",
                  )}
                  key={row.id}
                  onClick={() => onSeek(row.time)}
                  style={{ height: ROW_HEIGHT, top: index * ROW_HEIGHT }}
                  title={row.text}
                  type="button"
                >
                  <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
                    {formatDuration(row.time)}
                  </span>
                  {isSuperChat && (
                    <Badge className="shrink-0" size="sm" variant="warning">
                      ¥{row.price}
                    </Badge>
                  )}
                  {isSuperChat && (
                    <span className="shrink-0 font-medium text-warning-foreground">{row.user}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate">{row.text}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
