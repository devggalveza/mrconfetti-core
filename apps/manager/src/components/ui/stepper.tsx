import { Check, ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { cn } from "@/lib/utils";

export type StepperStep = {
  title: string;
  description?: string;
};

function formatStep(value: number) {
  return String(value).padStart(2, "0");
}

export function Stepper({
  step,
  steps,
  descriptionId,
  className,
}: {
  step: number;
  steps: readonly StepperStep[];
  descriptionId?: string;
  className?: string;
}) {
  const totalSteps = steps.length;
  const current = Math.min(Math.max(step, 1), totalSteps);
  const currentStep = steps[current - 1];
  const count = `${formatStep(current)}/${formatStep(totalSteps)}`;

  if (currentStep === undefined) {
    return null;
  }

  return (
    <div
      data-slot="stepper"
      role="progressbar"
      aria-label={currentStep.title}
      aria-valuemin={1}
      aria-valuemax={totalSteps}
      aria-valuenow={current}
      aria-valuetext={`Paso ${count}`}
      aria-describedby={descriptionId}
      className={cn(
        "flex h-[50px] min-w-0 items-center border-b border-border bg-background px-3 text-card-foreground sm:px-4",
        className,
      )}
    >
      <ol className="flex min-w-0 items-center overflow-hidden">
        {steps.map((item, index) => {
          const number = index + 1;
          const state =
            number < current ? "complete" : number === current ? "current" : "upcoming";
          return (
            <Fragment key={item.title}>
              {index > 0 ? (
                <li
                  role="presentation"
                  aria-hidden="true"
                  data-slot="stepper-separator"
                  className="hidden shrink-0 items-center text-muted-foreground sm:flex"
                >
                  <ChevronRight className="size-3.5" />
                </li>
              ) : null}
              <li
                data-slot="stepper-step"
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
                className={cn(
                  "min-w-0 shrink-0 items-center",
                  state === "current" ? "flex max-w-full" : "hidden sm:flex",
                  index > 0 ? "sm:pl-[11px]" : null,
                  index < steps.length - 1 ? "sm:pr-[11px]" : null,
                )}
              >
                {state === "current" ? (
                  <span
                    data-slot="stepper-pill"
                    className="flex h-8 min-w-0 items-center gap-[9px] rounded-full border border-border bg-background pr-[13px] pl-1 text-foreground shadow-xs"
                  >
                    <span
                      data-slot="stepper-circle"
                      aria-hidden="true"
                      className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-primary text-[11px] leading-none font-semibold text-primary-foreground"
                    >
                      {number}
                    </span>
                    <span className="truncate text-[13px] font-semibold">{item.title}</span>
                  </span>
                ) : state === "complete" ? (
                  <span className="flex min-w-0 items-center gap-[9px]">
                    <span
                      data-slot="stepper-circle"
                      aria-hidden="true"
                      className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-success-solid text-white"
                    >
                      <Check className="size-[13px]" strokeWidth={3} />
                    </span>
                    <span className="truncate text-[13px] text-muted-foreground">{item.title}</span>
                  </span>
                ) : (
                  <span className="truncate text-[13px] text-muted-foreground">{item.title}</span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
