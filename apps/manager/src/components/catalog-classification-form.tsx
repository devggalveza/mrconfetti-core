import type { ReactNode } from "react";
import type { BreadcrumbEntry, BreadcrumbTarget } from "@/components/breadcrumb";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export function classificationFormBreadcrumb(
  section: "categories" | "tags",
  current: string,
): BreadcrumbEntry[] {
  const target: BreadcrumbTarget =
    section === "categories" ? "/catalogo/categorias" : "/catalogo/etiquetas";
  return [
    { label: "Inicio", to: "/", hideOnMobile: true },
    { label: "Catálogo", to: "/catalogo", hideOnMobile: true },
    { label: section === "categories" ? "Categorías" : "Etiquetas", to: target },
    { label: current },
  ];
}

export function ClassificationFormLayout({
  title,
  titleId,
  description,
  breadcrumb,
  children,
}: {
  title: string;
  titleId: string;
  description: string;
  breadcrumb: BreadcrumbEntry[];
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={titleId}
      className="mx-auto w-full max-w-[810px] space-y-8 pt-6 sm:pt-8"
    >
      <PageHeader
        title={title}
        titleId={titleId}
        description={description}
        breadcrumb={breadcrumb}
      />
      {children}
    </section>
  );
}

export function ClassificationFormLoading({ message }: { message: string }) {
  return (
    <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
      {message}
    </p>
  );
}

export function ClassificationFormMissing({ message }: { message: string }) {
  return (
    <p
      role="status"
      className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
    >
      {message}
    </p>
  );
}

export function ClassificationReadOnlyNotice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
    >
      {children}
    </p>
  );
}

export function ClassificationFormActions({
  message,
  submitLabel,
  pendingLabel,
  submitting,
  editable,
  onBack,
}: {
  message: string;
  submitLabel: string;
  pendingLabel: string;
  submitting: boolean;
  editable: boolean;
  onBack: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">{message}</p>
      <div className="flex flex-wrap justify-end gap-2 sm:shrink-0">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={submitting}
          onClick={onBack}
        >
          Atrás
        </Button>
        {editable ? (
          <Button type="submit" className="min-h-11" disabled={submitting}>
            {submitting ? pendingLabel : submitLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
