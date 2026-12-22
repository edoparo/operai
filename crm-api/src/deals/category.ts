/**
 * What a deal sells (2026-12-22, owner): `consulting` (the default), `training` or `licence`. Only a consulting deal is
 * estimated: training and licence deals have no estimate gate (stage moves, offers) and cannot request an estimate.
 */
export const DEAL_CATEGORIES = ["consulting", "training", "licence"] as const;
export type DealCategory = (typeof DEAL_CATEGORIES)[number];

export const needsEstimate = (category: DealCategory): boolean => category === "consulting";
