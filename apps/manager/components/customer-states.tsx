"use client";

import Link from "next/link";
import { CATALOG_UNCERTAIN_MESSAGE } from "@/components/catalog-states";

export function CustomerUncertainResult({
  href,
  linkLabel,
}: {
  href: string;
  linkLabel: string;
}) {
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      <p>{CATALOG_UNCERTAIN_MESSAGE}</p>
      <Link href={href} className="font-medium underline underline-offset-4">
        {linkLabel}
      </Link>
    </div>
  );
}
