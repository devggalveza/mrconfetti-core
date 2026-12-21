"use client";

import { useParams } from "next/navigation";
import { InventoryPresentationDetail } from "@/components/inventory-presentation-detail";

export default function InventoryPresentationPage() {
  const params = useParams<{ presentationId: string }>();
  const presentationId = Array.isArray(params.presentationId)
    ? (params.presentationId[0] ?? "")
    : (params.presentationId ?? "");
  return <InventoryPresentationDetail presentationId={presentationId} />;
}
