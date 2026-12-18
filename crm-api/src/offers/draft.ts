/**
 * The client block of an offer, read by the wizard's context (`src/offer-drafts/context.ts`). The classic dialog's
 * prefill (`buildDraft`, specs/20261102-crm-offer-document AC-3.1) that also lived here was removed with the classic
 * offer routes on 2026-12-18; the wizard's own prefill is `engine/answers.ts`.
 */

import type { OfferLanguage } from "./contract";
import { countryName } from "./countries";

/** The company's address as the client block reads it. */
export interface ClientAddress {
  readonly name: string;
  readonly legalName: string | null;
  readonly street: string | null;
  readonly postalCode: string | null;
  readonly city: string | null;
  readonly country: string | null;
}

/** The client block (AC-1.2): legal name, street, "postal city", country in the offer's language. */
export function clientLinesOf(company: ClientAddress, language: OfferLanguage): string[] {
  const postalCity = [company.postalCode, company.city]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return [
    company.legalName?.trim() || company.name,
    company.street?.trim() ?? "",
    postalCity,
    company.country ? countryName(company.country, language) : "",
  ].filter((line) => line !== "");
}
