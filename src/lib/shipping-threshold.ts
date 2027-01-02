import { rounded } from "./format";

type Group = {
  freeShippingThreshold?: number | null;
  products?: { variantId?: string }[];
};
export type ShippingInfo = { cvsPickupGroup?: Group[]; nonCvsPickupGroup?: Group[] };

export function thresholdLabel(
  info: ShippingInfo | null | undefined,
  delivery: { LogisticsType?: string; fee?: number; feeDeduction?: number },
  items: { productVariantId?: string }[],
) {
  if (!delivery.fee || delivery.fee <= 0 || delivery.feeDeduction !== delivery.fee) return;
  const groups = delivery.LogisticsType === "CVS" ? info?.cvsPickupGroup
    : delivery.LogisticsType === "home_delivery" ? info?.nonCvsPickupGroup : undefined;
  if (!Array.isArray(groups)) return;
  const variants = new Set(items.map(item => item.productVariantId).filter(Boolean));
  const threshold = groups.find(group => Array.isArray(group?.products) &&
    group.products.some(p => p?.variantId && variants.has(p.variantId)))?.freeShippingThreshold;
  if (threshold && Number.isSafeInteger(threshold) && threshold > 0)
    return "運費減免(滿 NT$ " + rounded(threshold) + " 免運)";
}
