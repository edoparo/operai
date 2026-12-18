/**
 * Offer documents (specs/20261101-crm-sales-flow US-4; specs/20261102-crm-offer-document plan.md § API).
 *
 *   GET    /deals/{id}/offers                      versions, deleted ones included (the gap is visible)
 *   GET    /deals/{id}/offers/{offerId}/download   60 s presigned GET
 *   POST   /deals/{id}/offers/{offerId}/sent       mark it sent: frozen, the deal moves to "Offer sent"
 *   DELETE /deals/{id}/offers/{offerId}            author or admin; the number is never reused
 *
 * Offers are MADE by the offer wizard only (`src/offer-drafts/`, specs/20261115-crm-offer-wizard). The classic way
 * (the 018 dialog: `GET …/offers/draft`, `POST …/offers`, `GET …/offers/{offerId}/form`, `PUT …/offers/{offerId}`)
 * was removed on 2026-12-18; offers it made stay listable, downloadable, markable as sent and deletable, because each
 * one's PDF is stored and nothing here renders it again.
 *
 * Every route is financial (`deal:financials`, ADR 20261101-crm-financial-visibility-permission): an offer prints the
 * price. Marking sent also needs `deal:manage` over the deal's entity. The PDF lives in the CRM's EU bucket, and the
 * snapshot stored with the row keeps the figures a client received.
 *
 * The reference is `NNNN/YYYY` (D-5): the next number of the deal's entity in
 * the year of the deal's first offer, then `r1`, `r2`… for each later version of
 * the same deal. Specs/018 offers (`OF-…`, no `kind` in their snapshot) keep
 * listing and downloading as they were.
 */

import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { DEAL_FINANCIALS, DEAL_MANAGE, authorized, dealScope, managesAllDeals, requireCapability } from "../auth/guards";
import type { AuthzVariables } from "../auth/authz.middleware";
import { db } from "../lib/db";
import { IdParams, commonErrors, etag, type HeaderSource, idText } from "../lib/http";
import { loadPeople } from "../lib/people";
import { forbidden, notFound, validationHook } from "../lib/problem";
import { requireStorage } from "../lib/storage";
import { assertInScope } from "../deals/deals.routes";
import { isContract, offerOrigin, type OfferRow, type StoredSnapshot } from "./generation";
import { offerFileName } from "./fileName";
import { OfferSchema } from "./offerSchemas";

const json = (schema: z.ZodTypeAny) => ({ content: { "application/json": { schema } } });
const financial = [...authorized, requireCapability(DEAL_FINANCIALS)];
const managing = [...authorized, requireCapability(DEAL_FINANCIALS), requireCapability(DEAL_MANAGE)];

const OfferParams = z.object({ id: idText(), offerId: idText() });

export async function toViews(c: HeaderSource, rows: readonly OfferRow[]) {
  const { person } = await loadPeople(c, rows.flatMap((row) => [row.createdBy, ...(row.sentBy ? [row.sentBy] : [])]));
  return rows.map((row) => {
    const snapshot = row.snapshot as unknown as StoredSnapshot;
    const common = {
      id: row.id,
      number: row.number,
      reference: snapshot.reference,
      language: row.language,
      priceCents: Number(row.priceCents),
      currency: row.currency,
      validityDays: row.validityDays,
      validUntil: snapshot.validUntil,
      sizeBytes: row.sizeBytes,
      createdBy: person(row.createdBy),
      createdAt: row.createdAt.toISOString(),
      deleted: row.deletedAt !== null,
      sent: row.sentAt ? { at: row.sentAt.toISOString(), by: person(row.sentBy ?? row.createdBy) } : null,
      version: row.version,
      origin: offerOrigin(snapshot),
      letterheadVersion: row.letterheadVersion,
    };
    return isContract(snapshot)
      ? {
          ...common,
          yearlyCents: snapshot.costs.yearlyCents,
          aiAssisted: snapshot.aiAssisted,
          manDaysTenths: snapshot.annex?.manDaysTenths ?? 0,
          templateName: snapshot.template.name,
        }
      : {
          ...common,
          yearlyCents: 0,
          aiAssisted: snapshot.scope.aiAssisted,
          manDaysTenths: snapshot.scope.manDaysTenths,
          templateName: null,
        };
  });
}

const listRoute = createRoute({
  method: "get",
  path: "/deals/{id}/offers",
  tags: ["Offers"],
  summary: "Offer versions of a deal (deal:financials)",
  middleware: financial,
  request: { params: IdParams },
  responses: { 200: { description: "Offers, newest first", ...json(z.object({ items: z.array(OfferSchema) })) }, 404: { description: "Not found" }, ...commonErrors },
});

const downloadRoute = createRoute({
  method: "get",
  path: "/deals/{id}/offers/{offerId}/download",
  tags: ["Offers"],
  summary: "A short-lived download link for an offer PDF",
  middleware: financial,
  request: { params: OfferParams },
  responses: { 200: { description: "Presigned URL", ...json(z.object({ url: z.string() })) }, 404: { description: "Not found" }, ...commonErrors },
});

const sentRoute = createRoute({
  method: "post",
  path: "/deals/{id}/offers/{offerId}/sent",
  tags: ["Offers"],
  summary: "Mark an offer sent: it is frozen, and the deal moves to \"Offer sent\" (specs/20261102-crm-offer-document US-7)",
  middleware: managing,
  request: { params: OfferParams },
  responses: { 200: { description: "The offer", ...json(OfferSchema) }, 404: { description: "Not found" }, ...commonErrors },
});

const deleteRoute = createRoute({
  method: "delete",
  path: "/deals/{id}/offers/{offerId}",
  tags: ["Offers"],
  summary: "Delete an offer version (author or admin); its number stays used",
  middleware: financial,
  request: { params: OfferParams },
  responses: { 204: { description: "Deleted" }, 404: { description: "Not found" }, ...commonErrors },
});

export const offersRouter = new OpenAPIHono<{ Variables: AuthzVariables }>({
  defaultHook: validationHook,
});

offersRouter.openapi(listRoute, async (c) => {
  const { id } = c.req.valid("param");
  if (!(await db.deal.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Deal not found");
  const rows = await db.dealOffer.findMany({ where: { dealId: id }, orderBy: { number: "desc" } });
  return c.json({ items: await toViews(c, rows) }, 200);
});

offersRouter.openapi(sentRoute, async (c) => {
  const { id, offerId } = c.req.valid("param");
  const userId = c.get("userId");
  const offer = await db.dealOffer.findUnique({ where: { id: offerId } });
  if (!offer || offer.dealId !== id || offer.deletedAt) throw notFound("Offer not found");
  const deal = await db.deal.findUnique({ where: { id }, select: { entity: true, stage: true } });
  if (!deal) throw notFound("Deal not found");
  assertInScope(dealScope(c), deal.entity);
  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    // Idempotent: a second "sent" keeps the first moment and person.
    if (!offer.sentAt) {
      await tx.dealOffer.update({
        where: { id: offerId },
        data: { sentAt: now, sentBy: userId, version: { increment: 1 } },
      });
    }
    // AC-7.3: the deal moves to "Offer sent" when it was before it.
    if (SENDABLE_STAGES.includes(deal.stage)) {
      await tx.deal.update({
        where: { id },
        data: { stage: "negotiation", closedAt: null, lostReason: null, version: { increment: 1 }, updatedBy: userId },
      });
    }
    return tx.dealOffer.findUniqueOrThrow({ where: { id: offerId } });
  });
  const [view] = await toViews(c, [updated]);
  c.header("ETag", etag(updated.version));
  return c.json(view!, 200);
});

/** The stages from which marking an offer sent moves the deal to `negotiation` ("Offer sent"). */
const SENDABLE_STAGES: readonly string[] = ["lead", "qualified", "proposal"];

offersRouter.openapi(downloadRoute, async (c) => {
  const { id, offerId } = c.req.valid("param");
  const offer = await db.dealOffer.findUnique({
    where: { id: offerId },
    include: { deal: { select: { entity: true, title: true, fileCode: true, company: { select: { name: true } } } } },
  });
  if (!offer || offer.dealId !== id || offer.deletedAt) throw notFound("Offer not found");
  const snapshot = offer.snapshot as unknown as StoredSnapshot;
  const url = await requireStorage().mintPresignedGet(offer.objectKey, {
    contentType: "application/pdf",
    fileName: offerFileName({
      entity: offer.deal.entity,
      companyName: offer.deal.company.name,
      dealTitle: offer.deal.title,
      dealFileCode: offer.deal.fileCode,
      reference: snapshot.reference,
    }),
  });
  return c.json({ url }, 200);
});

offersRouter.openapi(deleteRoute, async (c) => {
  const { id, offerId } = c.req.valid("param");
  const userId = c.get("userId");
  const offer = await db.dealOffer.findUnique({ where: { id: offerId } });
  if (!offer || offer.dealId !== id || offer.deletedAt) throw notFound("Offer not found");
  if (offer.createdBy !== userId && !managesAllDeals(c)) {
    throw forbidden("Only the author or an admin deletes an offer", "author_only");
  }
  await db.dealOffer.update({ where: { id: offerId }, data: { deletedAt: new Date(), deletedBy: userId } });
  try {
    await requireStorage().deleteObject(offer.objectKey);
  } catch (error) {
    // The row is what the CRM shows; an object left behind is unreachable without it.
    console.error("[offers] could not delete the PDF object:", offer.objectKey, error instanceof Error ? error.message : error);
  }
  return c.body(null, 204);
});
