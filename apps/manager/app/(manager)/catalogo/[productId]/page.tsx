"use client";

import { useParams } from "next/navigation";
import { CatalogProductDetail } from "@/components/catalog-product-detail";

export default function CatalogProductPage() {
  const params = useParams<{ productId: string }>();
  const productId = Array.isArray(params.productId)
    ? (params.productId[0] ?? "")
    : (params.productId ?? "");
  return <CatalogProductDetail productId={productId} />;
}
