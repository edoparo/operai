/**
 * Who a guest is allowed to be, read from the database each time (specs/20261221-service-desk-portal T8; plan "Gate order"
 * steps 3 and 4): a current list entry on an ACTIVE desk, of a guest that is not erased.
 */

import { z } from "@hono/zod-openapi";
import { db } from "../../lib/db";
import { withoutGuestData } from "../../lib/withoutGuestData";

export const PortalDeskSchema = z
  .object({ id: z.string(), name: z.string(), acceptsTickets: z.boolean() })
  .openapi("PortalDesk");

export type PortalDesk = z.infer<typeof PortalDeskSchema>;

const CURRENT = { removedAt: null, desk: { active: true } } as const;

/** The guest of a normalised address, if that guest may sign in now. */
export async function eligibleGuest(email: string): Promise<{ id: string } | null> {
  const guest = await withoutGuestData(() =>
    db.deskGuest.findFirst({
      where: { email },
      select: { id: true, erasedAt: true, entries: { where: CURRENT, take: 1, select: { deskId: true } } },
    }),
  );
  return guest && guest.erasedAt === null && guest.entries.length > 0 ? { id: guest.id } : null;
}

/** The guest's desks, by project name. A closed or cancelled project's desk is read but takes no new ticket (R-G2). */
export async function guestDesks(guestId: string): Promise<PortalDesk[]> {
  const entries = await withoutGuestData(() =>
    db.serviceDeskEntry.findMany({
      where: { guestId, ...CURRENT },
      select: { desk: { select: { id: true, active: true, project: { select: { name: true, state: true } } } } },
    }),
  );
  return entries
    .map(({ desk }) => ({
      id: desk.id,
      name: desk.project.name,
      acceptsTickets: desk.active && desk.project.state !== "closed" && desk.project.state !== "cancelled",
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
