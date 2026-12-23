/**
 * The desk-ticket path (specs/20261221-service-desk-portal; plan § "the desk-ticket path", P5, P9): how a ticket a guest or an
 * application opens reaches activities-api. The portal calls it, and so does the webhook (specs/20261221-service-desk-webhook).
 *
 * projects-api decides WHO (session or key, entry, desk active, project state): the caller has decided it before calling in
 * here. activities-api enforces WHAT on `/system/v1/desk-tickets/*`, reached as `system:projects-api` (scope
 * `desk-tickets.write`) with a 10 s deadline per send.
 *
 *   - `PUT` is sent once more, same id and body, when no complete answer arrived: it creates or replays (R-N2). An answer,
 *     whatever its status, is never retried.
 *   - `desk_unconfigured` states that nothing was written; `tickets_unavailable` that the write may have happened, so a
 *     refused token after a lost send is the second, never the first.
 *   - A refusal the plan names passes on with its code and at most `field`, `allowed`, `max`, `maxBytes`: never
 *     activities-api's own words.
 *   - Nothing here logs or repeats a title, a description, a guest id, a token or an answer's body: a log line holds the
 *     ticket id, an HTTP status or an error's name.
 */

import { z } from "@hono/zod-openapi";
import { db } from "../lib/db";
import { env } from "../lib/env";
import { ProblemError } from "../lib/problem";
import { ServiceTokenError, serviceTokens, type ServiceTokenProvider } from "../lib/serviceToken";
import { withoutGuestData } from "../lib/withoutGuestData";

export const DESK_TICKET_TIMEOUT_MS = 10_000;

// ─── Shapes (plan § activities-api, § portal API) ────────────────────────────

export interface FileDecl {
  /** UUID v4, chosen by the caller. */
  readonly fileId: string;
  readonly kind: "image" | "attachment";
  readonly name: string;
  readonly type: string;
  readonly size: number;
}

/** A TipTap document (the portal), or the webhook's plain text. */
export type TicketDescription = { readonly type: "doc"; readonly content?: readonly unknown[] } | { readonly text: string };

export interface NewDeskTicket {
  /** The portal's and the webhook's own (UUID v4, already checked), so a retry finds the same ticket; picked when absent. */
  readonly ticketId?: string;
  readonly ownerGuestId: string;
  readonly title: string;
  readonly description?: TicketDescription;
  readonly files?: readonly FileDecl[];
}

/** What is read of the desk's row, which the caller has just read. */
export interface TicketDesk {
  readonly projectId: string;
  /** Sent as it is stored, also when that person has left the project (AC-5.4, P9). */
  readonly defaultAssigneeId: string;
}

// Not strict: a member activities-api adds is dropped here, so nothing outside these shapes reaches a guest (AC-4.4).
const SysFileSchema = z.object({
  id: z.string(),
  kind: z.enum(["image", "attachment"]),
  name: z.string(),
  type: z.string(),
  size: z.number(),
  uploadedAt: z.string(),
  uploadedByGuest: z.boolean(),
});
const SysTicketSchema = z.object({
  id: z.string(),
  title: z.string(),
  state: z.enum(["open", "in_progress", "done"]),
  createdAt: z.string(),
  ownerGuestId: z.string(),
  description: z.record(z.string(), z.unknown()).nullable(),
  files: z.array(SysFileSchema),
});
const UploadSchema = z.object({
  fileId: z.string(),
  url: z.string(),
  fields: z.record(z.string(), z.string()),
  expiresAt: z.string(),
});
const CreatedSchema = z.object({ ticket: SysTicketSchema, uploads: z.array(UploadSchema) });

export type SysFile = z.infer<typeof SysFileSchema>;
export type SysTicket = z.infer<typeof SysTicketSchema>;
export type Upload = z.infer<typeof UploadSchema>;

export interface OpenedDeskTicket {
  readonly ticket: SysTicket;
  readonly uploads: Upload[];
  /** False for a replay: the ticket was there already, the retry of this very call included. */
  readonly created: boolean;
}

// ─── Settings ────────────────────────────────────────────────────────────────

interface Settings {
  readonly baseUrl: string | undefined;
  readonly tokens: ServiceTokenProvider | null;
  readonly timeoutMs: number;
}

const fromEnv = (): Settings => ({
  baseUrl: env.ACTIVITIES_INTERNAL_URL,
  tokens: serviceTokens,
  timeoutMs: DESK_TICKET_TIMEOUT_MS,
});

let settings = fromEnv();

/** Tests only: other settings on top of the environment's, or `null` to go back to it. */
export function setDeskTicketSettingsForTests(over: Partial<Settings> | null): void {
  settings = { ...fromEnv(), ...over };
}

// ─── Refusals ────────────────────────────────────────────────────────────────

const unconfigured = (): ProblemError =>
  new ProblemError({ status: 503, code: "desk_unconfigured", detail: "The service desk is not configured for tickets" });

const unavailable = (): ProblemError =>
  new ProblemError({ status: 503, code: "tickets_unavailable", detail: "The tickets are unavailable; try again" });

const storageUnavailable = (): ProblemError =>
  new ProblemError({ status: 503, code: "storage_unavailable", detail: "Files cannot be saved now" });

/** The 4xx codes of activities-api the plan names (§ portal API, "Errors that come from activities-api"). */
const PASSED_ON: ReadonlySet<string> = new Set([
  "validation_failed",
  "owner_only",
  "not_uploader",
  "ticket_not_found",
  "file_not_found",
  "id_taken",
  "ticket_not_open",
  "image_in_use",
  "too_many_files",
  "upload_missing",
  "upload_expired",
  "already_stored",
  "file_type_not_allowed",
  "file_too_large",
  "image_not_found",
]);

/** The only members of a refusal that are passed on, each in its own shape. */
const EXTRAS: Readonly<Record<string, z.ZodTypeAny>> = {
  field: z.string(),
  allowed: z.array(z.string()),
  max: z.number(),
  maxBytes: z.number(),
};

function passedOn(status: number, code: string, body: Record<string, unknown>): ProblemError {
  const extras: Record<string, unknown> = {};
  for (const [name, shape] of Object.entries(EXTRAS)) {
    const parsed = shape.safeParse(body[name]);
    if (parsed.success) extras[name] = parsed.data;
  }
  return new ProblemError({ status, code, detail: "The ticket could not be saved", extras });
}

// ─── The call ────────────────────────────────────────────────────────────────

interface Answer {
  readonly status: number;
  readonly text: string;
}

const errorName = (error: unknown): string => (error instanceof Error ? error.name : "unknown error");

const jsonOf = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** One send. It rejects only when no complete answer arrived: the deadline passed or the connection broke. */
async function sendOnce(url: string, token: string, payload: string): Promise<Answer> {
  const res = await fetch(url, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: payload,
    signal: AbortSignal.timeout(settings.timeoutMs),
    // The request carries the service credential: a redirect would replay it to another host.
    redirect: "manual",
  });
  return { status: res.status, text: await res.text() };
}

/** Creates the ticket, or replays its creation (R-G4): the same id and content answers the ticket with `created: false`. */
export async function openDeskTicket(desk: TicketDesk, input: NewDeskTicket): Promise<OpenedDeskTicket> {
  const { baseUrl, tokens } = settings;
  if (!baseUrl || !tokens) throw unconfigured();

  const id = input.ticketId ?? crypto.randomUUID();
  const project = await withoutGuestData(() => db.project.findUnique({ where: { id: desk.projectId }, select: { name: true } }));
  // A desk holds a RESTRICT key on its project.
  if (!project) throw new Error("the desk's project is gone");

  const url = `${baseUrl}/system/v1/desk-tickets/${encodeURIComponent(id)}`;
  // Serialized once: the second send is byte for byte the first.
  const payload = JSON.stringify({
    projectId: desk.projectId,
    projectLabel: project.name,
    title: input.title,
    description: input.description,
    ownerGuestId: input.ownerGuestId,
    assigneeUserId: desk.defaultAssigneeId,
    files: input.files?.map(({ fileId, kind, name, type, size }) => ({ fileId, kind, name, type, size })),
  });

  let token: string;
  try {
    token = await tokens.getToken();
  } catch (error) {
    // A `ServiceTokenError` names an HTTP status only; anything else is logged by its name, its message may carry a header.
    const reason = error instanceof ServiceTokenError ? error.message : errorName(error);
    console.error(`[desk] no service token for ticket=${id}: ${reason}`);
    throw unavailable();
  }

  let answer: Answer;
  let lost = false;
  try {
    answer = await sendOnce(url, token, payload);
  } catch (error) {
    lost = true;
    console.warn(`[desk] no answer from activities-api for ticket=${id} (${errorName(error)}), sending once more`);
    try {
      answer = await sendOnce(url, token, payload);
    } catch (again) {
      console.error(`[desk] no answer from activities-api for ticket=${id} (${errorName(again)})`);
      throw unavailable();
    }
  }

  const { status } = answer;
  const body = jsonOf(answer.text);

  if (status === 200 || status === 201) {
    const parsed = CreatedSchema.safeParse(body);
    if (parsed.success) return { ...parsed.data, created: status === 201 };
  } else if (status === 401) {
    // The token's scope is not granted (yet): forgotten, so the next request mints one that may hold it.
    tokens.invalidate(token);
    console.error(`[desk] activities-api refused the service token for ticket=${id}`);
    throw lost ? unavailable() : unconfigured();
  } else {
    const refusal = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    const { code } = refusal;
    if (status === 503 && (code === "storage_unconfigured" || code === "storage_unavailable")) throw storageUnavailable();
    if (status >= 400 && status < 500 && typeof code === "string" && PASSED_ON.has(code)) throw passedOn(status, code, refusal);
  }
  console.error(`[desk] activities-api answered HTTP ${status} for ticket=${id}`);
  throw unavailable();
}
