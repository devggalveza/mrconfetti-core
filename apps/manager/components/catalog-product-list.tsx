"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { buttonVariants } from "@/components/ui/button";
import {
  listCatalogProducts,
  type CatalogProductListResponse,
} from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "error" }
  | { phase: "ready"; products: CatalogProductListResponse };

export function CatalogProductList() {
  const router = useRouter();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef(-1);

  useEffect(() => {
    if (startedRef.current === attempt) {
      return;
    }
    startedRef.current = attempt;
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    void listCatalogProducts(API_BASE).then((result) => {
      if (result.ok) {
        setState({ phase: "ready", products: result.data });
        return;
      }
      if (result.failure.kind === "unauthenticated") {
        router.replace("/login");
        return;
      }
      if (result.failure.kind === "forbidden") {
        setState({ phase: "denied" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [attempt, router]);

  function handleRetry() {
    setState({ phase: "loading" });
    setAttempt((value) => value + 1);
  }

  return (
    <section aria-labelledby="catalog-title" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="catalog-title" className="text-2xl font-semibold tracking-tight">
          Catálogo
        </h1>
        {canManage ? (
          <Link href="/catalogo/nuevo" className={buttonVariants({ size: "sm" })}>
            Nuevo producto
          </Link>
        ) : null}
      </div>

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando catálogo…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar el catálogo." />
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el catálogo. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && state.products.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Todavía no hay productos en el catálogo.
        </p>
      ) : null}

      {state.phase === "ready" && state.products.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          {state.products.map((product) => {
            const presentationCount = product.variants.reduce(
              (total, variant) => total + variant.presentations.length,
              0,
            );
            return (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-4"
              >
                <div className="min-w-0">
                  <Link
                    href={`/catalogo/${product.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {product.name}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {product.variants.length} variantes · {presentationCount} presentaciones
                  </p>
                </div>
                {canManage ? (
                  <Link
                    href={`/catalogo/${product.id}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Editar
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
