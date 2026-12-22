/**
 * What a deal sells (2026-12-22, owner): `consulting` (the default), `training`, `licence`, `fixed_price` or `sla`.
 * Only a consulting or fixed-price deal is estimated: training, licence and SLA deals have no estimate gate (stage
 * moves, offers) and cannot request an estimate.
 */
export const DEAL_CATEGORIES = ["consulting", "training", "licence", "fixed_price", "sla"] as const;
export type DealCategory = (typeof DEAL_CATEGORIES)[number];

export const needsEstimate = (category: DealCategory): boolean => category === "consulting" || category === "fixed_price";
