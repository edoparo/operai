/**
 * The error answers every social-api route shares (specs/20261222-postforge T3; plan § API contracts: every refusal is a Problem with a
 * stable `code`, AC-8.10). Next to the `problem` copy, not in it: `problem.ts` is a byte-identical member of the suite's `problem`
 * group and its own `validationHook` answers 422, while this API's contract is 400 `invalid_request` for any schema violation (a body
 * with an unknown key, a bad query, a bad path parameter, malformed JSON); its 422s are the named rules a route raises itself.
 */
import type { Context } from "hono";
import { env } from "./env";
import { NUL_DATABASE_DETAIL, isNulDatabaseError, logNulRefusal } from "./nul";
import { handleProblemError, problem } from "./problem";
import type { ProblemCode } from "./problemCodes";

/**
 * The stable code of a refusal the framework raises itself (an unknown path, a body over the cap, a malformed one): every Problem this
 * API answers carries one (AC-8.10, AC-10.2), so social-ui never switches on prose.
 */
export const codeForStatus = (status: number): ProblemCode => {
  switch (status) {
    case 400:
      return "invalid_request";
    case 401:
      return "unauthorized";
    case 404:
      return "not_found";
    case 413:
      return "payload_too_large";
    case 500:
      return "internal_error";
    default:
      return "request_refused";
  }
};

interface ZodIssueLike {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

/**
 * `new OpenAPIHono({ defaultHook: invalidRequestHook })`. A failed schema parse is a 400
 * `invalid_request` whose top-level `field` names the first offending member (a dotted path for
 * nested ones; empty for a whole-object problem such as an unknown key, which the message names)
 * and whose `errors` lists them all. Messages are zod's own and name keys and types, never a stored
 * value.
 */
export const invalidRequestHook = (
  result: { success: true } | { success: false; error: { issues: readonly ZodIssueLike[] } },
  c: Context,
): Response | undefined => {
  if (result.success) return undefined;
  const errors = result.error.issues.map((issue) => ({ field: issue.path.map(String).join("."), message: issue.message }));
  return problem(
    {
      status: 400,
      code: "invalid_request",
      detail: errors[0] ? `${errors[0].field || "body"}: ${errors[0].message}` : "Invalid request",
      extras: { field: errors[0]?.field ?? "", errors },
    },
    c.req.path,
  );
};

/**
 * `app.onError`. A `ProblemError` is a deliberate, typed answer (403 `forbidden`, 503
 * `authz_unavailable`, …), not a fault. Anything else that carries a 4xx `status` is Hono's own
 * refusal of a request (malformed JSON): a Problem with its message, and `invalid_request` for a
 * 400. Everything else is a fault: a generic 500, and the log line carries the error's NAME and
 * CODE only. A database, driver or fetch error's message and stack can carry the statement and its parameters, or a URL with a
 * token in it (AC-3.2): nothing but the name and the code is ever logged.
 */
export const handleError = (err: Error, c: Context): Response => {
  const typed = handleProblemError(err, c.req.path);
  if (typed) return typed;

  const status = (err as { status?: unknown }).status;
  if (typeof status === "number" && Number.isInteger(status) && status >= 400 && status < 500) {
    return problem({ status, detail: err.message, code: codeForStatus(status) }, c.req.path);
  }

  // Safety net for a NUL that no schema refused: the request was wrong, not the server (QE D2). Names no value.
  if (isNulDatabaseError(err)) {
    logNulRefusal(err); // the code only (A09): a server-built bad value must not be blamed on the client with no trace
    return problem({ status: 400, code: "invalid_request", detail: NUL_DATABASE_DETAIL }, c.req.path);
  }

  const code = (err as { code?: unknown }).code;
  console.error("[uncaught]", { name: err.name, ...(typeof code === "string" ? { code } : {}) });

  return problem(
    {
      status: 500,
      code: "internal_error",
      detail: env.NODE_ENV === "development" ? err.message : "An unexpected error occurred",
    },
    c.req.path,
  );
};

/** `app.notFound`: Problem JSON; names the method and the path, never a query or a body. */
export const handleNotFound = (c: Context): Response =>
  problem({ status: 404, code: "not_found", detail: `${c.req.method} ${c.req.path} does not exist` }, c.req.path);
