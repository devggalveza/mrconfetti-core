import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { FIELD_LABEL_CLASS } from "@/components/ui/field";

export type SearchOption = { id: string; label: string };
type Item = SearchOption & { createName?: string };
type SearchSelectProps = {
  id: string;
  label: string;
  placeholder: string;
  options: SearchOption[];
  disabled?: boolean;
  create?: { label: string; pending: boolean; run: (name: string) => void };
} & (
  | { multiple?: false; value: SearchOption | null; onChange: (id: string | null) => void }
  | { multiple: true; value: SearchOption[]; removeLabel: string; onChange: (ids: string[]) => void }
);

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function matches(item: Item, input: string) {
  const text = normalize(item.label);
  return !!item.createName || normalize(input).split(/\s+/).every((word) => text.includes(word));
}

export function SearchSelect(props: SearchSelectProps) {
  const { id, label, placeholder, options, create, disabled } = props;
  const anchor = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const name = query.trim();
  const items: Item[] = [...options];
  if (
    create && !disabled && !create.pending && name &&
    !options.some((item) => normalize(item.label) === normalize(name))
  ) {
    items.push({ id: "", label: `${create.label} «${name}»`, createName: name });
  }

  const input = (
    <Combobox.Input
      id={id}
      placeholder={placeholder}
      className="h-8 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
        if (event.key === "Escape" && event.currentTarget.getAttribute("aria-expanded") !== "true") {
          event.preventBaseUIHandler();
        }
      }}
    />
  );
  const content = (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className={FIELD_LABEL_CLASS}>{label}</label>
      <div
        ref={anchor}
        className="flex min-h-10 items-center gap-2 rounded-lg border border-input bg-card px-3 py-0.5 text-sm text-foreground focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-disabled:opacity-60"
      >
        {props.multiple ? (
          <Combobox.Chips className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {props.value.map((item) => (
              <Combobox.Chip key={item.id} className="flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                <span className="truncate">{item.label}</span>
                <Combobox.ChipRemove aria-label={`${props.removeLabel} ${item.label}`} className="rounded-sm hover:text-primary">
                  <X className="size-4" aria-hidden />
                </Combobox.ChipRemove>
              </Combobox.Chip>
            ))}
            {input}
          </Combobox.Chips>
        ) : input}
        {create?.pending && <span role="status" className="text-xs text-muted-foreground">Creando…</span>}
        <Combobox.Trigger aria-label={`Mostrar opciones de ${label}`} className="grid size-7 shrink-0 place-items-center text-muted-foreground">
          <ChevronDown className="size-4" aria-hidden />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner anchor={anchor} sideOffset={4} className="z-50 w-[var(--anchor-width)]">
          <Combobox.Popup className="rounded-lg border bg-card p-1 text-sm text-card-foreground shadow-sm">
            <Combobox.Empty className="px-3 py-2 text-muted-foreground empty:hidden">Sin resultados</Combobox.Empty>
            <Combobox.List className="max-h-[min(16rem,var(--available-height))] overflow-y-auto overscroll-contain">
              {(item: Item) => (
                <Combobox.Item key={item.createName ? "create" : `option-${item.id}`} value={item} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 py-2 data-highlighted:bg-muted">
                  {item.createName && <Plus className="size-4 shrink-0" aria-hidden />}
                  <span className="min-w-0 flex-1 wrap-anywhere">{item.label}</span>
                  <Combobox.ItemIndicator><Check className="size-4 text-primary" aria-hidden /></Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </div>
  );
  const common = {
    items,
    disabled,
    filter: matches,
    isItemEqualToValue: (a: Item, b: Item) => a.id === b.id && a.createName === b.createName,
    itemToStringLabel: (item: Item) => item.label,
    itemToStringValue: (item: Item) => item.id,
    onInputValueChange: setQuery,
    children: content,
  };
  if (props.multiple) {
    return (
      <Combobox.Root<Item, true>
        {...common}
        multiple
        value={props.value}
        inputValue={query}
        onValueChange={(next) => {
          setQuery("");
          const added = next.find((item) => item.createName);
          if (added?.createName) create?.run(added.createName);
          else props.onChange(next.map((item) => item.id));
        }}
      />
    );
  }
  return (
    <Combobox.Root<Item>
      {...common}
      value={props.value}
      onValueChange={(next) => {
        if (next?.createName) create?.run(next.createName);
        else props.onChange(next?.id || null);
      }}
    />
  );
}
