"use client";

import { Field as FieldPrimitive } from "@base-ui/react/field";
import { mergeProps } from "@base-ui/react/merge-props";
import type * as React from "react";
import { cn } from "@/lib/utils";

export type TextareaProps = React.ComponentPropsWithoutRef<"textarea"> &
  React.RefAttributes<HTMLTextAreaElement> & {
    size?: "sm" | "default" | "lg" | number;
    unstyled?: boolean;
  };

export function Textarea({
  className,
  size = "default",
  unstyled = false,
  ref,
  defaultValue,
  disabled,
  id,
  name,
  value,
  ...props
}: TextareaProps): React.ReactElement {
  return (
    <span
      className={
        cn(
          !unstyled &&
            cn(
              "relative inline-grid w-full rounded-[14px] border border-transparent bg-secondary text-foreground text-sm transition-[border-color,background-color,box-shadow] duration-200 hover:bg-[color-mix(in_srgb,var(--secondary),var(--foreground)_5%)] has-[:read-only]:hover:bg-secondary has-focus-visible:border-primary has-focus-visible:bg-card has-focus-visible:ring-2 has-focus-visible:ring-primary/20 has-aria-invalid:border-destructive has-aria-invalid:has-focus-visible:border-destructive has-aria-invalid:has-focus-visible:ring-destructive/20 has-aria-invalid:ring-2 has-aria-invalid:ring-destructive/20 has-disabled:pointer-events-none has-disabled:opacity-50",
              size === "sm" && "rounded-[12px]",
              size === "lg" && "rounded-[16px]",
            ),
          className,
        ) || undefined
      }
      data-size={size}
      data-slot="textarea-control"
    >
      <FieldPrimitive.Control
        defaultValue={defaultValue}
        disabled={disabled}
        id={id}
        name={name}
        ref={ref}
        render={(defaultProps: React.ComponentProps<"textarea">) => (
          <textarea
            className={cn(
              "field-sizing-content min-h-20 w-full rounded-[inherit] bg-transparent px-3.5 py-2.5 text-foreground leading-5.5 outline-none placeholder:text-muted-foreground",
              size === "sm" && "min-h-16 px-2.5 py-2 leading-5",
              size === "lg" && "min-h-24 px-4 py-3 leading-6",
            )}
            data-slot="textarea"
            {...mergeProps(defaultProps, props)}
          />
        )}
        value={value}
      />
    </span>
  );
}

export { FieldPrimitive };
