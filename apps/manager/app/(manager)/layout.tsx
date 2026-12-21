import type { ReactNode } from "react";
import { ManagerAuthenticated } from "@/components/manager-authenticated";

export default function ManagerLayout({ children }: { children: ReactNode }) {
  return <ManagerAuthenticated>{children}</ManagerAuthenticated>;
}
