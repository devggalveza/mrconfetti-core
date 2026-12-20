import { LogoutButton } from "@/components/logout-button";
import { ManagerAccessGuard } from "@/components/manager-access-guard";

export default function Home() {
  return (
    <ManagerAccessGuard>
      <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
        <section className="flex flex-col items-center gap-6 text-center">
          <h1 className="text-2xl font-semibold">MrConfetti Manager</h1>
          <LogoutButton />
        </section>
      </main>
    </ManagerAccessGuard>
  );
}
