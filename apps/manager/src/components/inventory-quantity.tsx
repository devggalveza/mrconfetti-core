import { quantityUnit } from "@/lib/inventory-quantity";
import type { InventoryStockResponse } from "@/lib/inventory-api";

export function InventoryAvailableQuantity({
  stock,
  valueClassName,
}: {
  stock: InventoryStockResponse;
  valueClassName: string;
}) {
  const { unit, detail } = quantityUnit(stock.available, stock);
  return (
    <>
      <span className="whitespace-nowrap">
        <span className={valueClassName}>{stock.available}</span> {unit}
      </span>
      {detail ? (
        <>
          {" "}
          <span className="block text-xs font-normal text-muted-foreground">{detail}</span>
        </>
      ) : null}
    </>
  );
}
