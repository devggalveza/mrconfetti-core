"use client";

import { useParams } from "next/navigation";
import { CustomerDetail } from "@/components/customer-detail";

export default function CustomerDetailPage() {
  const params = useParams<{ customerId: string }>();
  const customerId = Array.isArray(params.customerId)
    ? (params.customerId[0] ?? "")
    : (params.customerId ?? "");
  return <CustomerDetail customerId={customerId} />;
}
