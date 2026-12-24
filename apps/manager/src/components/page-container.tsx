import type { ReactNode } from "react";

export function PageContainer({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="page-container"
      className="mx-auto w-full max-w-7xl px-4 py-6 *:w-full sm:px-6"
    >
      {children}
    </div>
  );
}
