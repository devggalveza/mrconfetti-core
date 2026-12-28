import { Images, Layers, Package, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type CatalogProductTab = "general" | "variants" | "images" | "presentations";

const TABS = [
  { value: "general", label: "General", icon: SlidersHorizontal },
  { value: "variants", label: "Variantes", icon: Layers },
  { value: "images", label: "Imágenes", icon: Images },
  { value: "presentations", label: "Presentaciones", icon: Package },
] as const;

export function CatalogProductTabs({
  value,
  onValueChange,
  banner,
  general,
  variants,
  images,
  presentations,
}: {
  value: CatalogProductTab;
  onValueChange: (tab: CatalogProductTab) => void;
  banner?: ReactNode;
  general: ReactNode;
  variants: ReactNode;
  images: ReactNode;
  presentations: ReactNode;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") {
          onValueChange(next as CatalogProductTab);
        }
      }}
    >
      <TabsList
        aria-label="Secciones del producto"
        activateOnFocus
        className="-mx-4 -mt-6 w-auto! gap-0 overflow-x-auto border-b border-border bg-background px-2 sm:-mx-6 sm:px-4"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <TabsTrigger key={tab.value} value={tab.value} className="px-2.5 sm:px-3">
              <Icon aria-hidden="true" className="size-4" />
              {tab.label}
            </TabsTrigger>
          );
        })}
      </TabsList>
      {banner === undefined ? null : (
        <div className="mx-auto w-full max-w-4xl space-y-3 pt-6">{banner}</div>
      )}
      <TabsContent value="general">{general}</TabsContent>
      <TabsContent value="variants">{variants}</TabsContent>
      <TabsContent value="images">{images}</TabsContent>
      <TabsContent value="presentations">{presentations}</TabsContent>
    </Tabs>
  );
}
