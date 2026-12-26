/**
 * Accounts (specs/20261222-postforge T6; AC-1.2, AC-1.3, AC-1.5, AC-2.10, AC-2.15, AC-3.7, AC-8.6, AC-8.11): list, read, change the brand and
 * disconnect. No route here creates an account (only a completed connection does, T7) and none deletes one. Reads need `social:access`
 * and show every account to every holder; the two writes need `account:manage` (the `manageGuard`, before the body is read) and are
 * compare-and-set on the account's `version`, named by `If-Match`.
 */

import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { SocialVariables } from "../authz/socialAuthz";
import { db } from "../lib/db";
import { ProblemError } from "../lib/problem";
import { problemResponses } from "../openapi/problemSchema";
import { AccountViewSchema, loadAccountView, loadAccountViews } from "./accountView";
import { requireIfMatch, versionConflict } from "./ifMatch";
import { manageGuard } from "./manageGuard";

const NO_NUL = "Must not contain a NUL character";
const IdSchema = z.string().min(1).max(64).refine((value) => !value.includes("\u0000"), NO_NUL);
const IdParams = z.object({ id: IdSchema });
const IfMatchHeader = z.object({
  "if-match": z.string().optional().openapi({ description: 'The version you edited, quoted: `"3"`. Required (428 `precondition_required`).' }),
});

const accountNotFound = () => new ProblemError({ status: 404, code: "account_not_found", detail: "Account not found" });

const listRoute = createRoute({
  method: "get",
  path: "/v1/accounts",
  tags: ["Accounts"],
  summary: "List accounts",
  description:
    "Every account of every brand, to every `social:access` holder (there is no per-brand visibility). By brand name ignoring case, then username, then id (R-D19). " +
    "Each carries its brand, platform, username, token state (never the token), last run and sync state.",
  responses: { 200: { content: { "application/json": { schema: z.object({ accounts: z.array(AccountViewSchema) }) } }, description: "The accounts" } },
});

const getRoute = createRoute({
  method: "get",
  path: "/v1/accounts/{id}",
  tags: ["Accounts"],
  summary: "Read one account",
  request: { params: IdParams },
  responses: {
    200: { content: { "application/json": { schema: AccountViewSchema } }, description: "The account" },
    ...problemResponses({ 404: "account_not_found" }),
  },
});

const patchRoute = createRoute({
  method: "patch",
  path: "/v1/accounts/{id}",
  tags: ["Accounts"],
  summary: "Change an account's brand",
  description:
    "Needs `account:manage` and `If-Match`. Everything stored for the account follows the new brand and nothing else changes. " +
    "The target must be an existing, non-archived brand.",
  middleware: [manageGuard],
  request: {
    params: IdParams,
    headers: IfMatchHeader,
    body: { content: { "application/json": { schema: z.object({ brandId: IdSchema }).strict() } }, required: true },
  },
  responses: {
    200: { content: { "application/json": { schema: AccountViewSchema } }, description: "The account, on its new brand" },
    ...problemResponses({
      400: "invalid_request",
      403: "account_manage_required",
      404: "account_not_found",
      409: "version_conflict, with currentVersion",
      422: "brand_not_found, or brand_archived",
      428: "precondition_required",
    }),
  },
});

const disconnectRoute = createRoute({
  method: "post",
  path: "/v1/accounts/{id}/disconnect",
  tags: ["Accounts"],
  summary: "Disconnect an account",
  description:
    "Needs `account:manage` and `If-Match`. Deletes the stored credential, marks the account disconnected by the user and clears its lease, so the answer " +
    "shows no run in progress. The account, its history and its metrics stay. Instagram offers no revoke endpoint: the token stays valid at Meta until it " +
    "expires unless the account owner removes the app in Instagram's settings.",
  middleware: [manageGuard],
  request: { params: IdParams, headers: IfMatchHeader },
  responses: {
    200: { content: { "application/json": { schema: AccountViewSchema } }, description: "The account, disconnected" },
    ...problemResponses({ 403: "account_manage_required", 404: "account_not_found", 409: "version_conflict, with currentVersion", 428: "precondition_required" }),
  },
});

export const accountsRouter = new OpenAPIHono<{ Variables: SocialVariables }>();

accountsRouter.openapi(listRoute, async (c) => c.json({ accounts: await loadAccountViews() }, 200));

accountsRouter.openapi(getRoute, async (c) => {
  const view = await loadAccountView(c.req.valid("param").id);
  if (!view) throw accountNotFound();
  return c.json(view, 200);
});

accountsRouter.openapi(patchRoute, async (c) => {
  const { id } = c.req.valid("param");
  const { brandId } = c.req.valid("json");
  const expected = requireIfMatch(c);

  await db.$transaction(async (tx) => {
    const current = await tx.socialAccount.findUnique({ where: { id }, select: { version: true, brandId: true } });
    if (!current) throw accountNotFound();
    if (current.version !== expected) throw versionConflict(current.version);

    // The target brand is locked while it is checked (`FOR SHARE`): an archive of it either committed first, and is seen here, or waits
    // for this transaction, so no account ends up on a brand archived between the check and the write (AC-1.5).
    const target = await tx.$queryRaw<Array<{ archivedAt: Date | null }>>`SELECT "archivedAt" FROM brand WHERE id = ${brandId} FOR SHARE`;
    if (target.length === 0) throw new ProblemError({ status: 422, code: "brand_not_found", detail: "Brand not found" });
    if (target[0]!.archivedAt !== null) throw new ProblemError({ status: 422, code: "brand_archived", detail: "An archived brand cannot take an account" });
    // The brand it already has: nothing to change, so the version stays and no other administrator's `If-Match` goes stale.
    if (current.brandId === brandId) return;

    const swapped = await tx.socialAccount.updateMany({ where: { id, version: expected }, data: { brandId, version: { increment: 1 } } });
    if (swapped.count === 0) throw await lostRace(tx, id);
  });
  return c.json((await loadAccountView(id))!, 200);
});

accountsRouter.openapi(disconnectRoute, async (c) => {
  const { id } = c.req.valid("param");
  const expected = requireIfMatch(c);

  await db.$transaction(async (tx) => {
    const current = await tx.socialAccount.findUnique({ where: { id }, select: { version: true } });
    if (!current) throw accountNotFound();
    if (current.version !== expected) throw versionConflict(current.version);

    // One statement: the code, the lease cleared and the version bumped. It takes the account's row lock, so it waits for a run's data
    // write already under way (the fence's `FOR SHARE`) and every later data write of that run finds no lease (R-B2).
    const swapped = await tx.socialAccount.updateMany({
      where: { id, version: expected },
      data: { disconnectCode: "disconnected_by_user", leaseRunId: null, leaseUntil: null, version: { increment: 1 } },
    });
    if (swapped.count === 0) throw await lostRace(tx, id);
    // A dead secret is still a secret: the row exists exactly while a token is held.
    await tx.socialCredential.deleteMany({ where: { accountId: id } });
  });
  return c.json((await loadAccountView(id))!, 200);
});

/** A compare-and-set that matched no row: the version moved (409 with the new one) or the account is gone (404). */
async function lostRace(tx: Pick<typeof db, "socialAccount">, id: string): Promise<ProblemError> {
  const now = await tx.socialAccount.findUnique({ where: { id }, select: { version: true } });
  return now ? versionConflict(now.version) : accountNotFound();
}
