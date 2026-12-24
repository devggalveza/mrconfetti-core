import { Outlet, createFileRoute } from "@tanstack/react-router";
import { ManagerAuthenticated } from "@/components/manager-authenticated";

export const Route = createFileRoute("/_manager")({
  component: ManagerLayout,
});

function ManagerLayout() {
  return (
    <ManagerAuthenticated>
      <Outlet />
    </ManagerAuthenticated>
  );
}
