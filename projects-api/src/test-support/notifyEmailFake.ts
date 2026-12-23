/**
 * A fake notify-api `POST /system/emails` (specs/20261221-service-desk-portal), written from
 * `notify-api/src/system/emails.schemas.ts`: the desk templates' strict `data`, the guest address shape, the idempotency key.
 * A body notify-api would refuse is a 400 here. Reached through test-support/world.ts's fetch stub.
 */

import { z } from "zod";

const ATOM = "[a-z0-9!#$%&'*+/=?^_{|}~-]+";
const To = z
  .string()
  .max(254)
  .regex(new RegExp(`^(?=[^@]{1,64}@)${ATOM}(\\.${ATOM})*@[a-z0-9-]+(\\.[a-z0-9-]+)+$`, "i"));
const IdempotencyKey = z.string().min(1).max(200).regex(/^[A-Za-z0-9._:-]+$/);

const Request = z.strictObject({
  to: To,
  template: z.literal("desk_sign_in_code"),
  data: z.strictObject({ code: z.string().regex(/^\d{8}$/), validMinutes: z.literal(10) }),
  idempotencyKey: IdempotencyKey.optional(),
});

export type SentEmail = z.infer<typeof Request>;

export const notifyEmails = {
  /** Every body accepted, in order. */
  sent: [] as SentEmail[],
  /** Every call, accepted or not. */
  calls: 0,
  authorizations: [] as string[],
  /** The `status` of the answer. */
  status: "sent" as "sent" | "failed" | "skipped",
  /** A status other than 200 answers with a Problem and records nothing. */
  httpStatus: 200,
  /** Throw, as a broken connection does. */
  down: false,
  /** Keeps every answer pending until it settles. */
  hold: null as Promise<void> | null,
};

export async function fakeNotifyEmails(init: RequestInit | undefined, serviceJwt: string): Promise<Response> {
  notifyEmails.calls++;
  const authorization = new Headers(init?.headers).get("Authorization") ?? "";
  notifyEmails.authorizations.push(authorization);
  if (notifyEmails.hold) await notifyEmails.hold;
  if (notifyEmails.down) throw new TypeError("connection refused");
  if (authorization !== `Bearer ${serviceJwt}`) return Response.json({ status: 401 }, { status: 401 });
  if (notifyEmails.httpStatus !== 200) return Response.json({ status: notifyEmails.httpStatus }, { status: notifyEmails.httpStatus });
  const parsed = Request.safeParse(JSON.parse(String(init?.body)));
  if (!parsed.success) return Response.json({ status: 400 }, { status: 400 });
  notifyEmails.sent.push(parsed.data);
  return Response.json({ deliveryId: `delivery-${notifyEmails.sent.length}`, status: notifyEmails.status });
}

export function resetNotifyEmailFake(): void {
  Object.assign(notifyEmails, { sent: [], calls: 0, authorizations: [], status: "sent", httpStatus: 200, down: false, hold: null });
}
