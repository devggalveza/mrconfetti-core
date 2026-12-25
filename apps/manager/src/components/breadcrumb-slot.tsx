import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

type BreadcrumbSlot = { element: HTMLElement | null };

const BreadcrumbSlotContext = createContext<BreadcrumbSlot | null>(null);

export const BreadcrumbSlotProvider = BreadcrumbSlotContext.Provider;

export function BreadcrumbPlacement({ children }: { children: ReactNode }) {
  const slot = useContext(BreadcrumbSlotContext);
  if (slot === null) {
    return children;
  }
  return slot.element === null ? null : createPortal(children, slot.element);
}
