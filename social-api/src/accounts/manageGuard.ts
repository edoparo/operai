import { createMiddleware } from "hono/factory";
import { requireAccountManage, type SocialVariables } from "../authz/socialAuthz";

/**
 * The **M** of the plan's API table as a route middleware: `createRoute({ middleware: [manageGuard] })` runs BEFORE the route's
 * validators, so a caller without `account:manage` is refused 403 `account_manage_required` before the body is parsed, the `If-Match`
 * read or any record looked up (AC-8.6): a refusal learns nothing and changes nothing.
 */
export const manageGuard = createMiddleware<{ Variables: SocialVariables }>(async (c, next) => {
  requireAccountManage(c);
  await next();
});
