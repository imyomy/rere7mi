"use client";

import { useMediaQuery } from "@/hooks/use-media-query";
import * as m from "motion/react-m";
import { useEffect, useState } from "react";
import type React from "react";
import { SPRING_FAST, SPRING_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";

const POINTS = 96;
const MORPH_INTERVAL_MS = 650;

/** 按等角极坐标采样，保证任意两种实心几何形之间可直接插值变形而不扭曲。 */
function samplePath(radiusAt: (angle: number) => number): string {
  const radii = Array.from({ length: POINTS }, (_, index) =>
    radiusAt((index / POINTS) * Math.PI * 2),
  );
  return formatRadii(radii);
}

function formatRadii(radii: readonly number[]): string {
  const points = radii.map((r, index) => {
    const angle = (index / POINTS) * Math.PI * 2;
    return `${(12 + r * Math.sin(angle)).toFixed(2)} ${(12 - r * Math.cos(angle)).toFixed(2)}`;
  });
  return `M${points.join("L")}Z`;
}

/** 构造圆角正多边形：先取精确极径，再做循环均值平滑以磨圆尖角。 */
function roundedPolygonPath(sides: number, radius: number, passes = 4): string {
  const seg = (Math.PI * 2) / sides;
  let radii = Array.from({ length: POINTS }, (_, index) => {
    const a = (index / POINTS) * Math.PI * 2;
    const u = (((a + seg / 2) % seg) + seg) % seg - seg / 2;
    return (radius * Math.cos(Math.PI / sides)) / Math.cos(u);
  });
  for (let p = 0; p < passes; p++) {
    radii = radii.map((_, i) => {
      const prev = radii[(i - 1 + POINTS) % POINTS];
      const curr = radii[i];
      const next = radii[(i + 1) % POINTS];
      return prev * 0.25 + curr * 0.5 + next * 0.25;
    });
  }
  return formatRadii(radii);
}

/** 胶囊体（跑道形）精确极径，二分求解射线到圆角线段的距离。 */
function pillRadius(u: number, half: number, cap: number): number {
  const absX = Math.abs(Math.sin(u));
  const absY = Math.abs(Math.cos(u));
  let lo = 0;
  let hi = half + cap;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const px = Math.max(0, mid * absX - half);
    const py = mid * absY;
    if (px * px + py * py <= cap * cap) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * 参考 Material 3 Expressive LoadingIndicator 的 7 种实心几何形态序列：
 * SoftBurst → Cookie9Sided → Pentagon → Pill → Sunny → Cookie4Sided → Oval。
 */
const EXPRESSIVE_PATHS: readonly string[] = [
  samplePath(
    (a) => 10.0 * (1 - 0.24 * Math.pow((1 - Math.cos(10 * a)) / 2, 1.15)),
  ),
  samplePath((a) => 9.5 * (1 - 0.14 * ((1 - Math.cos(9 * a)) / 2))),
  roundedPolygonPath(5, 9.8, 5),
  samplePath((a) => pillRadius(a + (35 * Math.PI) / 180, 3.8, 5.7)),
  samplePath((a) => 9.8 * (1 - 0.19 * ((1 - Math.cos(8 * a)) / 2))),
  samplePath((a) => 9.7 * (1 - 0.26 * ((1 - Math.cos(4 * a)) / 2))),
  samplePath((a) => {
    const u = a - (25 * Math.PI) / 180;
    const rx = 9.7;
    const ry = 6.9;
    return (rx * ry) / Math.hypot(ry * Math.sin(u), rx * Math.cos(u));
  }),
];

function ExpressiveGlyph({
  className,
  ...props
}: React.ComponentProps<"svg">): React.ReactElement {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => {
      setStep((prev) => prev + 1);
    }, MORPH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  const shapeIndex = step % EXPRESSIVE_PATHS.length;

  return (
    <svg
      className={cn(
        "size-6 shrink-0 animate-spinner-orbit motion-reduce:animate-none",
        className,
      )}
      fill="none"
      viewBox="0 0 24 24"
      {...props}
    >
      {reducedMotion ? (
        <path d={EXPRESSIVE_PATHS[shapeIndex]} fill="currentColor" />
      ) : (
        <m.g
          animate={{ rotate: step * 90 }}
          initial={false}
          style={{ transformBox: "view-box" }}
          transition={SPRING_TURN}
        >
          <m.path
            animate={{ d: EXPRESSIVE_PATHS[shapeIndex] }}
            fill="currentColor"
            initial={false}
            transition={SPRING_FAST}
          />
        </m.g>
      )}
    </svg>
  );
}

export type SpinnerVariant = "default" | "expressive" | "contained";

export type SpinnerProps =
  | (React.ComponentProps<"svg"> & {
      /** default 为双层呼吸弧环，expressive 为参考 M3E LoadingIndicator 的实心几何变形指示器。 */
      variant?: "default" | "expressive";
    })
  | (React.ComponentProps<"span"> & {
      /** contained 为带圆形容器底色的 M3E LoadingIndicator。 */
      variant: "contained";
    });

export function Spinner(props: SpinnerProps): React.ReactElement {
  if (props.variant === "contained") {
    const {
      className,
      variant: _variant,
      "aria-label": ariaLabel = "加载中",
      ...spanProps
    } = props;

    return (
      <span
        aria-label={ariaLabel}
        className={cn(
          "inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-selected text-selected-foreground",
          className,
        )}
        data-slot="spinner"
        data-variant="contained"
        role="status"
        {...spanProps}
      >
        <ExpressiveGlyph aria-hidden="true" className="size-[62%]" />
      </span>
    );
  }

  const {
    className,
    variant = "default",
    "aria-label": ariaLabel = "加载中",
    ...svgProps
  } = props;

  if (variant === "expressive") {
    return (
      <ExpressiveGlyph
        aria-label={ariaLabel}
        className={cn("text-primary", className)}
        data-slot="spinner"
        data-variant="expressive"
        role="status"
        {...svgProps}
      />
    );
  }

  return (
    <svg
      aria-label={ariaLabel}
      className={cn(
        "size-4 shrink-0 animate-spinner-rotate motion-reduce:animate-none",
        className,
      )}
      data-slot="spinner"
      data-variant="default"
      fill="none"
      role="status"
      viewBox="0 0 24 24"
      {...svgProps}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="2.75"
      />
      <circle
        className="animate-spinner-dash motion-reduce:animate-none"
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeDasharray="34 58"
        strokeLinecap="round"
        strokeWidth="2.75"
      />
    </svg>
  );
}
