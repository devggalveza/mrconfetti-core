import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export function AccessError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
      <section
        role="alert"
        className="w-full max-w-md rounded-2xl border bg-card p-6 text-center text-card-foreground shadow-sm sm:p-8"
      >
        <PageHeader
          align="center"
          title="No pudimos cargar la página"
          description="Intentá nuevamente en unos instantes."
          breadcrumb={[{ label: "Error" }]}
        />
        <p className="mt-4 text-base leading-7">{message}</p>
        <Button type="button" variant="outline" size="lg" className="mt-4 min-h-11" onClick={onRetry}>
          Reintentar
        </Button>
      </section>
    </main>
  );
}
