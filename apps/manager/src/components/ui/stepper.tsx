import { cn } from "@/lib/utils";

function formatStep(value: number) {
  return String(value).padStart(2, "0");
}

export function Stepper({
  step,
  totalSteps,
  title,
  description,
  titleId,
  inset = false,
  className,
}: {
  step: number;
  totalSteps: number;
  title: string;
  description: string;
  titleId?: string;
  inset?: boolean;
  className?: string;
}) {
  const current = Math.min(Math.max(step, 1), totalSteps);
  const headingId = titleId ?? `stepper-${current}-title`;
  const descriptionId = `${headingId}-description`;
  const count = `${formatStep(current)}/${formatStep(totalSteps)}`;
  const percent = totalSteps > 0 ? Math.round((current / totalSteps) * 100) : 0;

  return (
    <section
      aria-label={`Paso ${count}`}
      className={cn(
        "space-y-3 text-card-foreground",
        inset ? null : "rounded-xl border bg-card p-4",
        className,
      )}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4">
        <div className="min-w-0 space-y-1">
          <h2 id={headingId} className="font-semibold text-foreground">
            {title}
          </h2>
          <p id={descriptionId} className="text-sm text-muted-foreground">
            {description}
          </p>
        </div>
        <span
          aria-hidden="true"
          className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground"
        >
          {count}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={totalSteps}
        aria-valuenow={current}
        aria-valuetext={`Paso ${count}`}
        aria-labelledby={headingId}
        aria-describedby={descriptionId}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
    </section>
  );
}
