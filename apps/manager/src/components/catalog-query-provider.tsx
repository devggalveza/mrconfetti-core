import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { createCatalogQueryClient } from "@/lib/catalog-queries";

export function CatalogQueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createCatalogQueryClient);

  useEffect(
    () => () => {
      void queryClient.cancelQueries();
      queryClient.clear();
    },
    [queryClient],
  );

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
