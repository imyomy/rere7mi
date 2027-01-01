"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import * as React from "react";
import { cn } from "@/lib/utils";

export type SliderSize = "sm" | "default" | "lg";

const CONTROL_SIZE_CLASSES: Record<SliderSize, string> = {
  sm: "data-[orientation=horizontal]:h-6 data-[orientation=vertical]:w-6",
  default: "data-[orientation=horizontal]:h-7 data-[orientation=vertical]:w-7",
  lg: "data-[orientation=horizontal]:h-9 data-[orientation=vertical]:w-9",
};

const TRACK_SIZE_CLASSES: Record<SliderSize, string> = {
  sm: "data-[orientation=horizontal]:h-1.5 data-[orientation=vertical]:w-1.5",
  default: "data-[orientation=horizontal]:h-2 data-[orientation=vertical]:w-2",
  lg: "data-[orientation=horizontal]:h-3 data-[orientation=vertical]:w-3",
};

const THUMB_SIZE_CLASSES: Record<SliderSize, string> = {
  sm: "data-[orientation=horizontal]:h-5 data-[orientation=horizontal]:w-2.5 data-[orientation=vertical]:h-2.5 data-[orientation=vertical]:w-5",
  default:
    "data-[orientation=horizontal]:h-6 data-[orientation=horizontal]:w-3 data-[orientation=vertical]:h-3 data-[orientation=vertical]:w-6",
  lg: "data-[orientation=horizontal]:h-8 data-[orientation=horizontal]:w-3.5 data-[orientation=vertical]:h-3.5 data-[orientation=vertical]:w-8",
};

export interface SliderProps
  extends SliderPrimitive.Root.Props,
    Pick<SliderPrimitive.Thumb.Props, "getAriaLabel"> {
  size?: SliderSize;
}

export function Slider({
  className,
  "aria-label": ariaLabel,
  orientation = "horizontal",
  getAriaLabel,
  children,
  defaultValue,
  value,
  min = 0,
  max = 100,
  size = "default",
  ...props
}: SliderProps): React.ReactElement {
  const _values = React.useMemo(() => {
    if (value !== undefined) {
      return Array.isArray(value) ? value : [value];
    }
    if (defaultValue !== undefined) {
      return Array.isArray(defaultValue) ? defaultValue : [defaultValue];
    }
    return [min];
  }, [value, defaultValue, min]);

  return (
    <SliderPrimitive.Root
      className={cn(
        orientation === "vertical" ? "flex h-44 flex-col items-center" : "w-full",
        className,
      )}
      orientation={orientation}
      aria-label={ariaLabel}
      data-size={size}
      data-slot="slider"
      defaultValue={defaultValue}
      max={max}
      min={min}
      thumbAlignment="edge"
      value={value}
      {...props}
    >
      {children}
      <SliderPrimitive.Control
        className={cn(
          "flex min-h-0 min-w-0 cursor-pointer touch-none select-none items-center data-disabled:pointer-events-none data-[orientation=vertical]:h-full data-[orientation=horizontal]:w-full data-[orientation=vertical]:flex-col data-disabled:cursor-not-allowed data-disabled:opacity-50",
          CONTROL_SIZE_CLASSES[size],
        )}
        data-slot="slider-control"
      >
        <SliderPrimitive.Track
          className={cn(
            "relative grow select-none rounded-full bg-primary/18 data-[orientation=vertical]:h-full data-[orientation=horizontal]:w-full",
            TRACK_SIZE_CLASSES[size],
          )}
          data-slot="slider-track"
        >
          <SliderPrimitive.Indicator
            className="select-none rounded-full bg-primary"
            data-slot="slider-indicator"
          />
          {Array.from({ length: _values.length }, (_, index) => (
            <SliderPrimitive.Thumb
              className={cn(
                "block shrink-0 cursor-grab select-none rounded-full border-2 border-background bg-primary outline-none transition-[scale,box-shadow,background-color] duration-250 ease-spring motion-reduce:transition-colors hover:ring-4 hover:ring-primary/14 has-focus-visible:ring-4 has-focus-visible:ring-primary/24 data-dragging:cursor-grabbing data-dragging:ring-6 data-dragging:ring-primary/16 motion-safe:data-[orientation=horizontal]:data-dragging:scale-x-85 motion-safe:data-[orientation=horizontal]:data-dragging:scale-y-115 motion-safe:data-[orientation=vertical]:data-dragging:scale-x-115 motion-safe:data-[orientation=vertical]:data-dragging:scale-y-85",
                THUMB_SIZE_CLASSES[size],
              )}
              data-slot="slider-thumb"
              aria-label={ariaLabel}
              getAriaLabel={getAriaLabel}
              index={index}
              key={String(index)}
            />
          ))}
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export function SliderValue({
  className,
  ...props
}: SliderPrimitive.Value.Props): React.ReactElement {
  return (
    <SliderPrimitive.Value
      className={cn(
        "flex justify-end font-medium text-muted-foreground text-xs tabular-nums",
        className,
      )}
      data-slot="slider-value"
      {...props}
    />
  );
}

export { SliderPrimitive };
