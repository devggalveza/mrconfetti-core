import { Plus, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type TagInputValue = {
  id: string;
  value: string;
};

export function TagInput({
  inputId,
  inputLabel,
  values,
  placeholder = "Agregar valor",
  disabled = false,
  onAdd,
  onRemove,
  removeLabel,
}: {
  inputId?: string;
  inputLabel: string;
  values: readonly TagInputValue[];
  placeholder?: string;
  disabled?: boolean;
  onAdd: (value: string) => boolean;
  onRemove: (id: string) => void;
  removeLabel: (value: string) => string;
}) {
  const [input, setInput] = useState("");

  function addValue() {
    const trimmed = input.trim();
    if (trimmed.length === 0) {
      return;
    }
    if (onAdd(trimmed)) {
      setInput("");
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addValue();
      return;
    }
    if (event.key === "Backspace" && input.length === 0 && values.length > 0) {
      const last = values[values.length - 1];
      if (last !== undefined) {
        onRemove(last.id);
      }
    }
  }

  return (
    <div
      className={cn(
        "flex min-h-10 w-full min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5 text-sm transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 motion-reduce:transition-none",
        disabled && "opacity-60",
      )}
    >
      {values.map((entry) => (
        <span
          key={entry.id}
          className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground"
        >
          <span className="truncate">{entry.value}</span>
          <button
            type="button"
            aria-label={removeLabel(entry.value)}
            title={removeLabel(entry.value)}
            disabled={disabled}
            onClick={() => onRemove(entry.id)}
            className="grid size-4 shrink-0 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      <span className="flex min-w-[7rem] flex-1 items-center gap-1">
        <Plus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          id={inputId}
          type="text"
          autoComplete="off"
          aria-label={inputLabel}
          value={input}
          placeholder={placeholder}
          disabled={disabled}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          className="h-6 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
        />
      </span>
    </div>
  );
}
