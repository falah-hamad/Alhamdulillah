import type { AppModule, Product, SystemSettings } from "../types";
import { LEGACY_ENABLED_MODULES } from "./businessSetup";

export const OPERATION_TITLES = {
  "wholesale-prices": "أسعار الجملة",
  "stock-locations": "مواقع الرفوف والخانات",
  "stock-replenishment": "الأصناف التي تحتاج توريد",
} as const;
export type OperationalRoute = keyof typeof OPERATION_TITLES;
export type SalePriceMode = "retail" | "wholesale";
export type ProductOperationPatch = Partial<Pick<Product, "location" | "minStock" | "reorderTarget" | "wholesalePrice">>;

export function operationalRoutes(settings: SystemSettings): OperationalRoute[] {
  const setup = settings.businessSetup;
  const enabled: readonly AppModule[] = setup?.enabledModules ?? LEGACY_ENABLED_MODULES;
  const needs = setup?.operationalNeeds ?? [];
  const out: OperationalRoute[] = [];
  if (enabled.includes("sales") && setup?.salesModes.includes("wholesale")) out.push("wholesale-prices");
  if (enabled.includes("inventory") && needs.includes("binLocations")) out.push("stock-locations");
  if (enabled.includes("inventory") && needs.includes("replenishment")) out.push("stock-replenishment");
  return out;
}

export function canCreateCreditSale(settings: SystemSettings): boolean {
  const setup = settings.businessSetup;
  // A saved legacy profile did not make this choice enforceable.
  return !setup?.adaptiveOperations || setup.operationalNeeds.includes("installments");
}

export function availablePriceModes(settings: SystemSettings): SalePriceMode[] {
  if (!operationalRoutes(settings).includes("wholesale-prices")) return ["retail"];
  return settings.businessSetup?.salesModes.includes("retail") ? ["retail", "wholesale"] : ["wholesale"];
}

export function priceForSale(product: Pick<Product, "salePrice" | "wholesalePrice">, mode: SalePriceMode): number | null {
  const price = mode === "wholesale" ? product.wholesalePrice : product.salePrice;
  return typeof price === "number" && Number.isFinite(price) && price >= 0 ? price : null;
}

/** Existing threshold policy: 5 when unspecified; a zero threshold only flags unavailable stock. */
export function replenishment(product: Pick<Product, "quantity" | "minStock" | "reorderTarget">) {
  const quantity = Number(product.quantity);
  if (!Number.isFinite(quantity)) return null;
  const minimum = Math.max(0, Number(product.minStock ?? 5) || 0);
  if (quantity > minimum) return null;
  const target = typeof product.reorderTarget === "number" && Number.isFinite(product.reorderTarget) && product.reorderTarget > minimum
    ? product.reorderTarget : null;
  return { quantity, minimum, target, suggested: target === null ? null : Number((target - quantity).toFixed(6)) };
}
