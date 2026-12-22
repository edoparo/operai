/**
 * The generation core of an offer (specs/20261102-crm-offer-document; specs/20261115-crm-offer-wizard T27): the rules the
 * wizard's generate route (`src/offer-drafts/`) reads. The classic dialog that also used them was removed on 2026-12-18.
 *
 *   the deal       the deal in the caller's scope, the ready estimate (or the admin's override), the issuer from the registry
 *   attachments    the chosen deal PDFs, bounded from the database before any byte is read
 *   numbering      018's gap-free `number` and `NNNN/YYYY[rN]` reference, taken under the deal's advisory lock
 *   storage        the PDF is put in the CRM's bucket, and removed again when the row does not land (compensation)
 *   the service    with the switch on (`LETTERHEAD_SERVICE_ENABLED`) the pages are the layout service's, drawn inside the same
 *                  transaction (`renderOfferThroughService`, specs/20261116-letterhead-service T29); off, nothing here differs
 *
 * No route lives here and nothing answers HTTP; it throws the problems the routes map.
 */

import { needsEstimate, type DealCategory } from "../deals/category";
import type { dealScope } from "../auth/guards";
import { assertInScope } from "../deals/deals.routes";
import { PDFDocument } from "pdf-lib";
import { boundPdfIsolated } from "../entity-profiles/isolatedPdfCheck";
import type { MiddlewareHandler } from "hono";
import { db } from "../lib/db";
import { env } from "../lib/env";
import type { Prisma } from "../lib/generated/prisma/client";
import { LAYOUT_SERVICE_UNAVAILABLE, LETTERHEAD_TIMEOUT_MS, LegalEntityVersionMismatch, letterhead } from "../lib/letterheadClient";
import {
  LEGAL_ENTITIES_RETRY_AFTER_SECONDS,
  LEGAL_ENTITIES_UNAVAILABLE,
  legalEntities,
  type LegalEntityDetails,
} from "../lib/legalEntities";
import { ProblemError, notFound, unprocessable } from "../lib/problem";
import { MAX_OFFER_ATTACHMENT_BYTES, type Storage } from "../lib/storage";
import type { LetterheadContent, LetterheadProfile } from "./blocks";
import { overflowOf } from "./contentSchema";
import type { WizardAnswers } from "./engine/answers";
import type { ResolvedOffer } from "./engine/resolve";
import type { ContractSnapshot, OfferAttachmentRef, OfferCostLine, OfferLanguage } from "./contract";
import { renderContractPdf } from "./contractPdf";
import type { OfferSnapshot } from "./pdf";
import type { Scope } from "./scope";

export type OfferRow = Awaited<ReturnType<typeof db.dealOffer.findMany>>[number];
export type OfferTx = Prisma.TransactionClient;
export type StoredSnapshot = ContractSnapshot | OfferSnapshot;
export const isContract = (snapshot: StoredSnapshot): snapshot is ContractSnapshot => "kind" in snapshot && snapshot.kind === "contract";

/** Where an offer came from: an 018 summary (no `kind`), a contract made with a legacy template, or a wizard offer (AC-7.3). */
export function offerOrigin(snapshot: StoredSnapshot): "summary" | "sections" | "wizard" {
  if (!isContract(snapshot)) return "summary";
  return snapshot.wizard === undefined ? "sections" : "wizard";
}

type Entity = "welld_ch" | "welld_it";

export const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** Four digits, a slash and the year: `0017/2026`; `r1`, `r2`… for the later versions of a deal. */
export const offerReferenceOf = (no: number, year: number, revision: number) =>
  `${String(no).padStart(4, "0")}/${year}${revision > 0 ? `r${revision}` : ""}`;

/** OF-2026-K3X9QZ-3: the specs/20261101-crm-sales-flow reference. Stable and unique per deal; kept for the old offers. */
export const offerReference = (dealId: string, number: number, issued: Date) =>
  `OF-${issued.getUTCFullYear()}-${dealId.slice(-6).toUpperCase()}-${number}`;


/** The deal with its company and estimate link; 404 when it does not exist, 403 `out_of_scope` outside the caller's entities. */
export async function loadDealInScope(dealId: string, scope: ReturnType<typeof dealScope>) {
  const deal = await db.deal.findUnique({ where: { id: dealId }, include: { company: true, estimate: true } });
  if (!deal) throw notFound("Deal not found");
  assertInScope(scope, deal.entity);
  return { deal, company: deal.company };
}

/**
 * The ready estimate link, or null when an admin let the deal go without one or the deal is never estimated (training,
 * licence, SLA: 2026-12-22); 409 `estimate_not_ready` otherwise.
 */
export function estimateLinkOf<T extends { estimateId: string; state: string; overrideAt: Date | null }>(deal: {
  estimate: T | null;
  category: DealCategory;
}): T | null {
  if (!needsEstimate(deal.category)) return null;
  const link = deal.estimate?.estimateId && deal.estimate.state === "ready" ? deal.estimate : null;
  if (!link && !deal.estimate?.overrideAt) {
    throw new ProblemError({
      status: 409,
      code: "estimate_not_ready",
      detail: "An offer is generated from a ready technical estimate, or once an admin let the deal go without one",
    });
  }
  return link;
}

/**
 * The CRM's own row of the entity (offer terms, place of issue, the classic letterhead), or null when it does not exist yet.
 * A missing row is not a refusal any more (E4): the place of issue is "Lugano", there are no standard terms and no classic
 * letterhead (a plain page). Only the two classic letterhead upload routes still answer `entity_profile_missing`.
 */
export async function loadProfile(entity: Entity) {
  return db.entityProfile.findUnique({ where: { entity } });
}

// ─── The issuer: the registry's values (specs/20261117-legal-entities T26; AC-5.5, AC-6.2, AC-6.3, AC-7.3) ──────────────

export const LEGAL_ENTITY_INCOMPLETE = "legal_entity_incomplete";

/**
 * The entity's legal details from the registry, under its cache rule (503 `legal_entities_unavailable` when they cannot be
 * read within it). With `requireComplete`, details the registry judges incomplete (`complete: false`, a blank legal name too)
 * are 409 `legal_entity_incomplete` naming `entity` and `missing[]`; details that are complete but hold a value today's rules
 * refuse (`invalid`, "Needs correction") are used as they are (E13). Read BEFORE the offer's transaction opens, so a refusal
 * consumes no number.
 */
export async function loadIssuer(entity: Entity, options: { readonly requireComplete: boolean }): Promise<LegalEntityDetails> {
  const details = await legalEntities.get(entity);
  if (options.requireComplete) requireCompleteIssuer(details);
  return details;
}

/** 409 `legal_entity_incomplete` unless the registry says the entity is complete (and has a legal name to print). */
export function requireCompleteIssuer(details: LegalEntityDetails): void {
  const blankName = details.legalName.trim() === "";
  if (details.complete && !blankName) return;
  const missing = details.missing.length > 0 ? [...details.missing] : blankName ? ["legalName"] : [];
  throw new ProblemError({
    status: 409,
    code: LEGAL_ENTITY_INCOMPLETE,
    detail: "The issuer's legal details are incomplete: complete them in the legal entities settings before making an offer",
    extras: { entity: details.entity, missing },
  });
}

/**
 * Adds `Retry-After: 5` to a 503 `legal_entities_unavailable` the handler threw: `ProblemError` carries no headers, so each
 * route that can answer it has this in its middleware.
 */
export const legalEntitiesRetryAfter: MiddlewareHandler = async (c, next) => {
  await next();
  const error = c.error;
  if (error instanceof ProblemError && error.code === LEGAL_ENTITIES_UNAVAILABLE) {
    c.res.headers.set("Retry-After", String(LEGAL_ENTITIES_RETRY_AFTER_SECONDS));
  }
};

/** What an offer prints of the issuer, in the offer's language: the legal name, `address[language]`, the VAT number and the IBAN as printed. */
export interface IssuerPrint {
  readonly legalName: string;
  readonly addressLines: readonly string[];
  readonly vatNumber: string | null;
  readonly iban: string | null;
}

/**
 * `IssuerPrint` and the version of the registry's details it was read from. The snapshot's `issuer` is the print (its shape
 * is the one old snapshots have, AC-6.4); the version goes beside it as `legalEntityVersion`, additive (plan § Data model).
 */
export interface IssuerValues extends IssuerPrint {
  readonly legalEntityVersion: number;
}

export function issuerValuesOf(details: LegalEntityDetails, language: OfferLanguage): IssuerValues {
  return {
    legalName: details.legalName,
    addressLines: details.address[language],
    vatNumber: details.vatNumber === "" ? null : details.vatNumber,
    iban: details.ibanPrint === "" ? null : details.ibanPrint,
    legalEntityVersion: details.version,
  };
}

/** The snapshot's `issuer`: the print only, in the shape every snapshot has had. */
const issuerPrintOf = ({ legalName, addressLines, vatNumber, iban }: IssuerPrint): IssuerPrint => ({
  legalName,
  addressLines: [...addressLines],
  vatNumber,
  iban,
});

/**
 * What the layout service's content needs of the issuer: the version of the registry's details it is built from (the pin the
 * service checks), and, for a template with no deal, the legal name and address its body prints. The service prints the frame
 * (header, footer) from the registry itself: no value of the issuer is sent to it. `placeOfIssue` is the CRM's own where the row
 * has one.
 */
export function letterheadProfileOf(details: LegalEntityDetails, language: OfferLanguage, placeOfIssue: string | null = null): LetterheadProfile {
  const issuer = issuerValuesOf(details, language);
  return { legalName: issuer.legalName, addressLines: [...issuer.addressLines], placeOfIssue, legalEntityVersion: issuer.legalEntityVersion };
}

/**
 * Runs `run`, which reads the registry, builds the document and the snapshot beside it, and calls the layout service, with the
 * pin of plan decision 8 (AC-6.2): when the service answers 409 `legal_entity_version_mismatch` (it prints a version other than
 * the one `run` built from; its own copy was refreshed once already), the registry's cache is dropped and `run` is called ONCE
 * more, so it reads the details again and rebuilds everything from them. One PDF never mixes two versions of the details, and
 * the snapshot the offer stores is made from the same details as the pages.
 *
 * `run` must be restartable: nothing it did before the service answered may outlive it (the transaction of an offer is rolled
 * back by the throw, so no number is consumed and nothing is stored). A second mismatch is the client's own 503
 * `layout_service_unavailable`; every other failure, a refusal of the rebuilt document included, goes out as it is.
 */
export async function withIssuerPin<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof LegalEntityVersionMismatch)) throw error;
    console.warn(`[offers] legal_entity_version_mismatch (the service holds version ${error.currentVersion ?? "unknown"}): registry cache dropped, retrying once`);
    legalEntities.invalidate();
    // letterhead-api refreshes its registry copy at most once per second per process and answers a mismatching pin inside that
    // second with the 409 at once: the retry waits past the window, or a legitimate save would turn into a 503 (T72).
    await issuerPinRetry.sleep(issuerPinRetry.waitMs);
    return run();
  }
}

/**
 * How long `withIssuerPin` waits before its single retry: past the one-second window in which letterhead-api coalesces forced
 * registry refreshes (T64), with margin. The wait is a fixed, bounded constant. `sleep` is the seam tests replace so that nothing
 * really waits and no fake timer is needed.
 */
export const issuerPinRetry: { waitMs: number; sleep: (ms: number) => Promise<void> } = {
  waitMs: 1100,
  sleep: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
};

const isUnreadable = (error: unknown): error is Error & { fileName?: string } =>
  error instanceof Error && (error.name === "AttachmentUnreadableError" || error.constructor.name === "AttachmentUnreadableError");

const attachmentUnreadable = (fileName: string) =>
  unprocessable(
    `The attachment "${fileName}" cannot be read as a PDF`,
    { field: "attachmentIds", fileName },
    "attachment_unreadable",
  );

/**
 * The chosen deal PDFs, validated and read (ADR 20261102-crm-api-reads-attachment-bytes-for-offer-annexes): this deal's, stored, not
 * deleted, PDF, in the requested order. Their total size is checked from the
 * database BEFORE the first byte is downloaded.
 */
export async function loadAttachments(
  storage: Storage,
  dealId: string,
  ids: readonly string[],
): Promise<{ refs: OfferAttachmentRef[]; bytes: Uint8Array[] }> {
  if (ids.length === 0) return { refs: [], bytes: [] };
  const rows = await db.dealAttachment.findMany({
    where: { id: { in: [...ids] }, dealId, status: "stored", deletedAt: null },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ordered = ids.map((attachmentId) => byId.get(attachmentId));
  if (ordered.some((row) => row === undefined)) {
    throw unprocessable("An attachment is not one of this deal's files", { field: "attachmentIds" }, "attachment_invalid");
  }
  const chosen = ordered as NonNullable<(typeof ordered)[number]>[];
  const notPdf = chosen.find((row) => row.contentType !== "application/pdf");
  if (notPdf) {
    throw unprocessable(
      `Only PDF files can be appended to an offer: "${notPdf.fileName}"`,
      { field: "attachmentIds", fileName: notPdf.fileName },
      "attachment_not_pdf",
    );
  }
  const total = chosen.reduce((sum, row) => sum + row.sizeBytes, 0);
  if (total > MAX_OFFER_ATTACHMENT_BYTES) {
    throw unprocessable(
      "The attachments of an offer are at most 20 MiB together",
      { field: "attachmentIds", maxBytes: MAX_OFFER_ATTACHMENT_BYTES, totalBytes: total },
      "attachments_too_large",
    );
  }
  const bytes: Uint8Array[] = [];
  for (const row of chosen) {
    try {
      bytes.push(await storage.getObject(row.objectKey, row.sizeBytes));
    } catch (error) {
      console.error("[offers] could not read an attachment:", row.objectKey, error instanceof Error ? error.message : error);
      throw attachmentUnreadable(row.fileName);
    }
  }
  return { refs: chosen.map((row) => ({ id: row.id, fileName: row.fileName, sizeBytes: row.sizeBytes })), bytes };
}


/** What a wizard offer's snapshot is made of (T31): the resolved offer WITH its reference, and what only the server knows. */
export interface WizardSnapshotInput {
  readonly template: { readonly id: string; readonly name: string };
  /** The template version the answers match (the draft's): enough, with the answers, to reopen the wizard (AC-6.6). */
  readonly templateVersion: number;
  readonly answers: WizardAnswers;
  /** `resolveOffer(…, { reference })`: every text is final, no pending reference. */
  readonly resolved: ResolvedOffer;
  readonly reference: string;
  /**
   * The words of the title before the reference that the template sets for the offer's language, as stored on the template when
   * the offer is generated; absent or null: the language's default. Copied into the snapshot, never re-read from the template.
   */
  readonly documentTitle?: string | null;
  readonly currency: "CHF" | "EUR";
  /**
   * The issuer's values as the offer prints them (`issuerValuesOf` of the registry's details, in the offer's language), with
   * the version they were read from. A caller with no registry behind it (a sample render) may leave the version out: the
   * snapshot then has none.
   */
  readonly profile: IssuerPrint & { readonly legalEntityVersion?: number };
  /** The effort detail, or null when the offer has none (the template's, or no estimate). */
  readonly annex: Scope | null;
  readonly attachments: readonly OfferAttachmentRef[];
  readonly preparedBy: string | null;
}

/**
 * The 018 contract snapshot of a wizard offer (plan § Data model): what was printed, plus `wizard` (the answers and the
 * template version they match — never the template text, DD-20), the text annexes, the printed cost rows and column
 * labels, and which sections were edited by hand. `issuedOn` is the PRINTED date (DD-16): validity counts from it.
 * Throws on what a complete offer cannot lack (the caller refused an incomplete draft before getting here).
 */
export function wizardSnapshotOf(input: WizardSnapshotInput): ContractSnapshot {
  const { resolved, answers } = input;
  const issuedOn = resolved.client.date;
  const { oneOffCents, yearlyCents } = resolved.costs.result;
  if (issuedOn === null) throw new Error("wizardSnapshotOf: the offer has no printed date");
  if (oneOffCents === null || yearlyCents === null) throw new Error("wizardSnapshotOf: a cost line has no amount");

  const lines: OfferCostLine[] = [];
  resolved.costs.rows.forEach((row, index) => {
    if (row.type !== "line") return;
    const figure = resolved.costs.result.rows[index];
    if (figure?.type !== "line" || figure.totalCents === null || row.quantity === null) {
      throw new Error("wizardSnapshotOf: a cost line has no amount");
    }
    lines.push({
      description: row.description,
      kind: row.kind,
      unitCents: row.unitCents,
      percentBp: row.percentBp,
      quantity: row.quantity,
      totalCents: figure.totalCents,
    });
  });

  return {
    kind: "contract",
    template: { id: input.template.id, name: input.template.name },
    language: resolved.language,
    reference: input.reference,
    issuedOn,
    validUntil: isoDate(new Date(Date.parse(`${issuedOn}T00:00:00Z`) + resolved.validityDays * 86_400_000)),
    validityDays: resolved.validityDays,
    place: resolved.client.place,
    issuer: issuerPrintOf(input.profile),
    ...(input.profile.legalEntityVersion !== undefined ? { legalEntityVersion: input.profile.legalEntityVersion } : {}),
    salutation: resolved.salutation,
    clientLines: resolved.client.lines,
    contacts: resolved.client.contacts,
    contactIds: answers.client.contactIds,
    opening: resolved.opening,
    sections: resolved.sections.map((section) => ({
      heading: section.heading,
      body: section.body,
      costs: section.costs,
      handEdited: section.handEdited,
    })),
    costs: {
      currency: input.currency,
      columns: resolved.costs.columns,
      showTotal: resolved.costs.showTotals,
      lines,
      oneOffCents,
      yearlyCents,
      rows: resolved.costs.rows,
      labels: resolved.costs.labels,
    },
    acceptanceLabel: resolved.acceptanceLabel,
    annex: input.annex,
    attachments: input.attachments,
    aiAssisted: resolved.aiAssisted,
    preparedBy: input.preparedBy,
    // Only a template that sets its own words leaves a trace: every other snapshot is what it was before the setting existed.
    ...(input.documentTitle ? { documentTitle: input.documentTitle } : {}),
    wizard: { templateVersion: input.templateVersion, answers },
    textAnnexes: resolved.annexes.map((annex) => ({
      designation: annex.designation,
      title: annex.title,
      subtitle: annex.subtitle,
      intro: annex.intro,
      sections: annex.sections.map((section) => ({ heading: section.heading, body: section.body })),
    })),
  };
}

/** The PDF crm-api draws itself (switch off): the snapshot on the classic letterhead (or a plain page), then the chosen deal PDFs. */
export async function renderOffer(
  snapshot: ContractSnapshot,
  inputs: { readonly letterhead: Uint8Array | null; readonly attachmentBytes: readonly Uint8Array[] },
): Promise<Uint8Array> {
  try {
    return await renderContractPdf(snapshot, { letterhead: inputs.letterhead, attachments: inputs.attachmentBytes });
  } catch (error) {
    if (isUnreadable(error)) throw attachmentUnreadable(error.fileName ?? "");
    throw error;
  }
}

/** What a renderer made: the PDF and the version of the entity's letterhead the service drew it with (null: crm-api drew it). */
export interface RenderedOffer {
  readonly pdf: Uint8Array;
  readonly letterheadVersion: number | null;
}

/** A renderer may answer just the bytes (crm-api's own, as always) or the bytes with the letterhead version (the service's). */
export type Rendered = Uint8Array | RenderedOffer;
export const renderedOf = (rendered: Rendered): RenderedOffer => (rendered instanceof Uint8Array ? { pdf: rendered, letterheadVersion: null } : rendered);

const serviceUnavailable = () =>
  new ProblemError({ status: 503, code: LAYOUT_SERVICE_UNAVAILABLE, detail: "The layout service is unavailable; try again shortly" });

/**
 * The offer's PDF through the layout service (switch on; AC-10.1, AC-10.2, AC-10.6, AC-10.10): the service draws every
 * page, the letterhead, the header, the footer, the margins and "N / M", and crm-api draws none of it. The deal PDFs the
 * person chose follow the rendered pages, unchanged and unnumbered (as `renderContractPdf` appends them: the count is the
 * rendered pages only).
 *
 * It is called INSIDE the offer's transaction, before anything is stored: whatever it throws (a service that is down,
 * answers an error, is busy or times out: 503 `layout_service_unavailable`; no active letterhead: 409
 * `letterhead_not_configured`; a profile value too long for the header or footer: 409 `letterhead_overflow`; an unreadable
 * deal PDF: 422 `attachment_unreadable`) rolls the transaction back, so no number is consumed, no row lands, no object is put
 * and the draft stays (AC-10.6).
 *
 * The deal PDFs are checked BEFORE the call, so a bad attachment does not cost the person a render. With none, the service's
 * bytes are the offer's PDF as they came; with some, they are loaded without touching the service's metadata
 * (`updateMetadata: false`) and the attached pages are copied after the last one.
 */
export async function renderOfferThroughService(
  content: LetterheadContent,
  attachments: { readonly fileNames: readonly string[]; readonly bytes: readonly Uint8Array[] },
): Promise<RenderedOffer> {
  // The same bound and load as `renderContractPdf`, because a deal PDF is a person's file (security M-7).
  const appended: PDFDocument[] = [];
  for (const [index, bytes] of attachments.bytes.entries()) {
    const fileName = attachments.fileNames[index] ?? `attachment ${index + 1}`;
    const bound = await boundPdfIsolated(bytes);
    if (!bound.ok) {
      console.warn(`[offers] attachment refused by the bound reason=${bound.reason}`);
      throw attachmentUnreadable(fileName);
    }
    try {
      const source = await PDFDocument.load(bytes);
      // `load` only checks the header, trailer and catalog: a missing or malformed page tree throws on its first read. Read it
      // here, as an unreadable file (422), not in `copyPages` below, where it would read as the service's own bytes (503).
      source.getPageIndices();
      appended.push(source);
    } catch {
      throw attachmentUnreadable(fileName);
    }
  }

  let rendered;
  try {
    rendered = await letterhead.pdf(content);
  } catch (error) {
    throw overflowOf(error, content.entity) ?? error;
  }
  if (appended.length === 0) return { pdf: rendered.bytes, letterheadVersion: rendered.letterheadVersion };

  try {
    const doc = await PDFDocument.load(rendered.bytes, { updateMetadata: false });
    for (const source of appended) {
      for (const page of await doc.copyPages(source, source.getPageIndices())) doc.addPage(page);
    }
    return { pdf: await doc.save({ useObjectStreams: false }), letterheadVersion: rendered.letterheadVersion };
  } catch (error) {
    // The service's own bytes cannot be read back: its fault, not the person's, and not an offer to store.
    console.error("[offers] could not append the deal PDFs to the service's PDF:", error instanceof Error ? error.name : "unknown error");
    throw serviceUnavailable();
  }
}

/** The deal's newest offer that is not deleted, or null. */
export const latestOffer = (tx: Pick<typeof db, "dealOffer">, dealId: string) =>
  tx.dealOffer.findFirst({ where: { dealId, deletedAt: null }, orderBy: { number: "desc" } });

/**
 * US-7: a new revision only once the previous one went out; until then it is edited. An
 * offer from before offer documents cannot be edited, so it never blocks the next one.
 */
export const blocksRevision = <T extends { sentAt: Date | null; snapshot: unknown }>(offer: T | null): offer is T =>
  offer !== null && offer.sentAt === null && isContract(offer.snapshot as StoredSnapshot);

export const notSent = (offer: { id: string; snapshot: unknown }) =>
  new ProblemError({
    status: 409,
    code: "offer_not_sent",
    detail: `Offer ${(offer.snapshot as StoredSnapshot).reference} has not been sent: edit it instead of making a new revision`,
    extras: { offerId: offer.id },
  });


/** One generator or editor at a time per deal, so versions are gap-free and never collide. */
export const lockDeal = (tx: OfferTx, dealId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`crm-offer:${dealId}`}))`;

/** The budget of the transaction when crm-api renders itself: the render and the upload. */
export const OFFER_TRANSACTION_TIMEOUT_MS = 30_000;
/**
 * With the layout service the render is a call that may take as long as the client's own bound (`LETTERHEAD_TIMEOUT_MS`), so the
 * transaction outlives it by the budget of what follows (the append, the upload, the row, the draft): the call can never be the
 * reason a transaction was already gone. Derived from the client's bound, so the two cannot drift apart.
 */
export const SERVICE_OFFER_TRANSACTION_TIMEOUT_MS = LETTERHEAD_TIMEOUT_MS + 15_000;

/** The transaction's budget: 30 s, or 50 s with the switch on (read at the call unless given). */
export const offerTransactionTimeoutMs = (viaService: boolean = env.LETTERHEAD_SERVICE_ENABLED): number =>
  viaService ? SERVICE_OFFER_TRANSACTION_TIMEOUT_MS : OFFER_TRANSACTION_TIMEOUT_MS;

/**
 * Runs `work` in the transaction every offer write takes: the deal's lock first, then a budget for the render and upload
 * (`offerTransactionTimeoutMs`). The 30 s of the switch off are what they always were.
 */
export const inOfferTransaction = <T>(dealId: string, work: (tx: OfferTx) => Promise<T>): Promise<T> =>
  db.$transaction(
    async (tx) => {
      await lockDeal(tx, dealId);
      return work(tx);
    },
    { timeout: offerTransactionTimeoutMs() },
  );

/**
 * The next number of the deal's offers and its reference (D-5): a deal keeps its number and year; each later version
 * adds a revision. Only an offer still on the deal, or one the client received (sent), holds the number: when every
 * earlier one was deleted unsent, the deal takes a new number (the old one stays a gap, AC-4.2), so the entity's
 * numbering setting applies (AC-8.1). Call it under `lockDeal`.
 */
export async function nextOfferNumbering(tx: OfferTx, dealId: string, entity: "welld_ch" | "welld_it", issued: Date) {
  const last = await tx.dealOffer.aggregate({ where: { dealId }, _max: { number: true } });
  const number = (last._max.number ?? 0) + 1;
  const sequenced = await tx.dealOffer.findMany({
    where: { dealId, sequenceNo: { not: null } },
    orderBy: { number: "asc" },
    select: { sequenceYear: true, sequenceNo: true, deletedAt: true, sentAt: true },
  });
  const holder = sequenced.find((offer) => offer.deletedAt === null || offer.sentAt !== null);
  let sequenceYear: number;
  let sequenceNo: number;
  let revision = 0;
  if (holder) {
    sequenceYear = holder.sequenceYear!;
    sequenceNo = holder.sequenceNo!;
    revision = sequenced.filter((offer) => offer.sequenceYear === sequenceYear && offer.sequenceNo === sequenceNo).length;
  } else {
    sequenceYear = issued.getUTCFullYear();
    const [taken] = await tx.$queryRaw<{ last: number }[]>`
          INSERT INTO "offer_sequence" ("entity", "year", "last")
          VALUES (${entity}::"Entity", ${sequenceYear}, 1)
          ON CONFLICT ("entity", "year") DO UPDATE SET "last" = "offer_sequence"."last" + 1
          RETURNING "last"`;
    sequenceNo = taken!.last;
  }
  return { number, sequenceYear, sequenceNo, reference: offerReferenceOf(sequenceNo, sequenceYear, revision) };
}

export interface NewOfferVersion {
  readonly dealId: string;
  readonly entity: "welld_ch" | "welld_it";
  readonly currency: "CHF" | "EUR";
  readonly storage: Storage;
  readonly issued: Date;
  readonly userId: string;
  readonly language: OfferLanguage;
  /** The stored price: one-off lines minus discounts (D-6). */
  readonly priceCents: number;
  readonly validityDays: number;
  /** The snapshot, given the reference this version takes. */
  readonly snapshotFor: (reference: string) => ContractSnapshot;
  /** Renders it; the caller maps what its renderer throws. A renderer that is the layout service's says which letterhead version (AC-10.2). */
  readonly render: (snapshot: ContractSnapshot) => Promise<Rendered>;
}

/**
 * Takes the next number, renders the PDF, puts it in the bucket and inserts the row — all in the caller's
 * transaction, which holds `lockDeal`. Compensation: when the row does not land, the object is deleted again
 * ("do not leave an unreachable object behind"); a caller that fails AFTER this returns (a later statement of its
 * own transaction) deletes `row.objectKey` itself.
 */
export async function createOfferVersion(tx: OfferTx, input: NewOfferVersion): Promise<OfferRow> {
  const { number, sequenceYear, sequenceNo, reference } = await nextOfferNumbering(tx, input.dealId, input.entity, input.issued);
  const snapshot = input.snapshotFor(reference);
  const { pdf, letterheadVersion } = renderedOf(await input.render(snapshot));
  const offerId = crypto.randomUUID();
  const objectKey = `offers/${input.dealId}/${offerId}.pdf`;
  await input.storage.putObject(objectKey, pdf, "application/pdf");
  try {
    return await tx.dealOffer.create({
      data: {
        id: offerId,
        dealId: input.dealId,
        number,
        language: input.language,
        priceCents: BigInt(input.priceCents),
        currency: input.currency,
        validityDays: input.validityDays,
        terms: null,
        sequenceYear,
        sequenceNo,
        snapshot: snapshot as unknown as object,
        objectKey,
        sizeBytes: pdf.byteLength,
        letterheadVersion,
        createdBy: input.userId,
        createdAt: input.issued,
      },
    });
  } catch (error) {
    // The row did not land: do not leave an unreachable object behind.
    await input.storage.deleteObject(objectKey).catch(() => undefined);
    throw error;
  }
}
