/**
 * offerRules — the offer's client-side limits that crm-api also enforces, so a form never submits what the server will
 * refuse. Pure: no React, no I/O; the server stays the authority. (The 018 offer form and its live totals were removed on
 * 2026-12-17, the classic template editor and its section and cost-line rules on 2026-12-18.)
 */
export const LIMITS = {
  /** An offer's validity in days (the wizard's validity entry). */
  validity: { min: 1, max: 365 },
} as const
