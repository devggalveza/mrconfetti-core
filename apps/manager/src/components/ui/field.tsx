import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export const FIELD_INPUT_CLASS =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none transition-shadow placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-60 aria-invalid:border-destructive motion-reduce:transition-none";

export const FIELD_LABEL_CLASS = "block text-[0.8125rem] leading-5 font-medium text-foreground";

export const FIELD_GRID_CLASS = "grid gap-x-4 gap-y-5 sm:grid-cols-2";

export function FormSectionHeader({
  title,
  description,
  titleId,
  actions,
}: {
  title: string;
  description: string;
  titleId?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h2 id={titleId} className="text-base font-semibold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {actions}
    </div>
  );
}

export function SwitchField({
  id,
  label,
  description,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type" | "id"> & {
  id: string;
  label: string;
  description: string;
}) {
  const descriptionId = `${id}-description`;
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <input
        id={id}
        type="checkbox"
        aria-describedby={descriptionId}
        className="relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-input outline-none transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-4 before:rounded-full before:bg-white before:transition-transform checked:bg-primary checked:before:translate-x-4 focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:before:transition-none"
        {...props}
      />
      <div className="min-w-0">
        <label htmlFor={id} className={FIELD_LABEL_CLASS}>
          {label}
        </label>
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      </div>
    </div>
  );
}

export function FormActionBar({ message, children }: { message: string; children: ReactNode }) {
  return (
    <div
      data-slot="form-action-bar"
      className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card py-2.5 pr-2.5 pl-4 text-card-foreground shadow-md"
    >
      <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground before:size-1.5 before:shrink-0 before:rounded-full before:bg-primary">
        {message}
      </p>
      <div className="ml-auto flex flex-wrap justify-end gap-2">{children}</div>
    </div>
  );
}
