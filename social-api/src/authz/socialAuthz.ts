/**
 * The live authorization of every social-api route (specs/20261222-postforge T3; AC-8.4–8.10, ADR 20260716-refund-api-authorization-enforcing-resource-server).
 *
 * `socialAuthz` asks `auth GET /authz/resolve`, as the caller, on EVERY request and remembers nothing (AC-8.9): not a grant, not a
 * refusal, not an epoch. The traffic is a handful of people and `/authz/resolve` has no limiter, so a cache would buy nothing and
 * would let a revoked grant outlive its revocation. Then:
 *
 *   - `auth` cannot answer (timeout, non-2xx, unreadable body, a redirect)  -> 503 `authz_unavailable`, never an allow;
 *   - no `social:access`                                                    -> 403 `forbidden`, BEFORE any record is looked up, so
 *                                                                              a person without it learns nothing about which ids
 *                                                                              exist (AC-8.10); `content:manage` or `account:manage`
 *                                                                              alone give nothing (AC-8.8);
 *   - `social:access`                                                       -> the request goes on, with the three grants in context.
 *
 * It sits below the session guard (`jwtMiddleware`) and is mounted on `*`, so a path nothing serves is refused the same way as one
 * that exists. The one call per request is also the only one: handlers and `requireAccountManage` read the grants this middleware put
 * in context and never ask `auth` again. `content:manage` is read by no route in this spec (AC-8.7): holding it answers exactly
 * as `social:access` alone does.
 *
 * All three permissions are global (the `social` catalog declares no conditions), so a matching `(resource, action)` pair IS the grant
 * and there is no per-brand or per-account filter anywhere (AC-8.11).
 */

import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { JwtVariables } from "../auth/jwt.middleware";
import { ProblemError, problem } from "../lib/problem";
import { fetchResolvedPermissions, type ResolvedPermission } from "./resolveClient";

export const SOCIAL_ACCESS = { resource: "social", action: "access" } as const;
export const CONTENT_MANAGE = { resource: "content", action: "manage" } as const;
export const ACCOUNT_MANAGE = { resource: "account", action: "manage" } as const;

/** What the caller holds of the `social` catalog, as of this request. */
export interface SocialGrants {
  readonly access: boolean;
  readonly contentManage: boolean;
  readonly accountManage: boolean;
}

export type SocialVariables = JwtVariables & { grants: SocialGrants };

const holds = (permissions: readonly ResolvedPermission[], wanted: { readonly resource: string; readonly action: string }): boolean =>
  permissions.some((p) => p.resource === wanted.resource && p.action === wanted.action);

export const socialAuthz = createMiddleware<{ Variables: SocialVariables }>(async (c, next) => {
  let permissions: readonly ResolvedPermission[];
  try {
    // `jwtMiddleware` already refused a request with no Bearer, so the header is there.
    permissions = await fetchResolvedPermissions(c.req.header("Authorization")!);
  } catch (err) {
    // Fail CLOSED: an outage is neither a grant nor a refusal. The error's NAME only: a fetch error's message can name auth's host.
    console.error("[authz] auth GET /authz/resolve failed — refusing the request (fail-closed):", err instanceof Error ? err.name : typeof err);
    return problem({ status: 503, code: "authz_unavailable", detail: "The authorization service is unavailable" }, c.req.path);
  }

  const grants: SocialGrants = {
    access: holds(permissions, SOCIAL_ACCESS),
    contentManage: holds(permissions, CONTENT_MANAGE),
    accountManage: holds(permissions, ACCOUNT_MANAGE),
  };
  if (!grants.access) {
    return problem({ status: 403, code: "forbidden", detail: "Using Postforge needs the social:access permission" }, c.req.path);
  }
  c.set("grants", grants);
  return next();
});

/**
 * Called first by every write that changes an account, a brand or a connection (the **M** routes of the plan's API table): 403
 * `account_manage_required` otherwise, before the body is read or any record looked up. Reads the grants of THIS request; it asks nobody.
 */
export function requireAccountManage(c: Context<{ Variables: SocialVariables }>): void {
  if (!c.get("grants").accountManage) {
    throw new ProblemError({ status: 403, code: "account_manage_required", detail: "This needs the account:manage permission" });
  }
}
