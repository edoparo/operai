/**
 * The portal's gate (specs/20261221-service-desk-portal T8; plan § API contracts, "Gate order"). Every portal route past the
 * sign-in takes `requireGuest`; every `{deskId}` route takes `requireDesk` after it. Both read the database on every request, so
 * a sign-out, a removal, a deactivation or an erasure holds from the next one.
 */

import { createMiddleware } from "hono/factory";
import { db } from "../../lib/db";
import { ProblemError } from "../../lib/problem";
import { withoutGuestData } from "../../lib/withoutGuestData";
import { guestDeskRows, type PortalDesk } from "./desks";
import { portalNow } from "./runtime";
import { sessionToken, tokenHash } from "./session";

export interface Guest {
  readonly id: string;
  readonly email: string;
}

const signInRequired = () => new ProblemError({ status: 401, code: "sign_in_required", detail: "Sign in to continue" });

/** Steps 1 and 2: a live session of a guest that is not erased. */
export const requireGuest = createMiddleware<{ Variables: { guest: Guest } }>(async (c, next) => {
  const token = sessionToken(c);
  if (!token) throw signInRequired();
  const session = await withoutGuestData(() =>
    db.guestSession.findUnique({
      where: { tokenHash: tokenHash(token) },
      select: { expiresAt: true, guest: { select: { id: true, email: true, erasedAt: true } } },
    }),
  );
  if (!session || session.expiresAt <= portalNow()) throw signInRequired();
  const { id, email, erasedAt } = session.guest;
  if (erasedAt !== null || email === null) throw signInRequired();
  c.set("guest", { id, email });
  await next();
});

/**
 * Step 6, the part projects-api knows: a closed or cancelled project takes no write (AC-5.10). The answer names neither: a
 * guest is not told which (base P10). An inactive desk is already a 404 by `requireDesk`.
 */
export const requireOpenProject = createMiddleware<{ Variables: { desk: PortalDesk } }>(async (c, next) => {
  if (!c.get("desk").acceptsTickets) {
    throw new ProblemError({ status: 409, code: "project_not_open", detail: "The project takes no changes" });
  }
  await next();
});

/** Step 4: the desk is one of the guest's. Somebody else's, a deactivated one and an unknown id are one answer. */
export const requireDesk = createMiddleware<{ Variables: { guest: Guest; desk: PortalDesk; projectId: string } }>(async (c, next) => {
  const deskId = c.req.param("deskId");
  const row = (await guestDeskRows(c.get("guest").id)).find(({ desk }) => desk.id === deskId);
  if (!row) throw new ProblemError({ status: 404, code: "desk_not_found", detail: "Desk not found" });
  c.set("desk", row.desk);
  c.set("projectId", row.projectId);
  await next();
});
