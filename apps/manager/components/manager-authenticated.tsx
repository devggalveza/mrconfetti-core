"use client";

import type { ReactNode } from "react";
import { ManagerAccessGuard } from "@/components/manager-access-guard";
import { ManagerShell } from "@/components/manager-shell";

export function ManagerAuthenticated({ children }: { children: ReactNode }) {
  return (
    <ManagerAccessGuard>
      <ManagerShell>{children}</ManagerShell>
    </ManagerAccessGuard>
  );
}
