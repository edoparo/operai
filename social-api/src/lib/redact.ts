/**
 * `redactText` (specs/20261222-postforge plan § The credential, AC-3.2, AC-3.3): the one gate foreign text passes before it is stored
 * or logged. Instagram's own `error.message` may echo the request URL, and that URL may carry the token, the authorization code or
 * the app secret; this removes them, in this order:
 *
 *   1. every KNOWN secret value (raw and URL-encoded), longest first, so a secret that contains another is not left half-visible;
 *   2. the parameters a value we were not told about may ride in (`access_token=`, `client_secret=`, `code=`, and their JSON form);
 *   3. a `Bearer …` credential;
 *   4. only then the cap of 300 characters, so a cut can never fall inside a value that was still readable.
 *
 * Pure: no I/O, and it returns text that is safe to store, never the original.
 */

import { REDACTED, Secret } from "./secret";

export const MAX_REDACTED_LENGTH = 300;

/** `name=value` up to the next `&`, whitespace, quote or fragment. `\b` keeps `error_code=` (an underscore is a word character) out. */
const QUERY_PARAMETER = /\b(access_token|client_secret|code)=[^&\s"'#]*/gi;
/** `"name" : "value"` as an upstream JSON error echoes it. */
const JSON_PARAMETER = /"(access_token|client_secret|code)"\s*:\s*"[^"]*"/gi;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;

export function redactText(text: string, secrets: readonly Secret[]): string {
  let out = Secret.scrub(text, secrets);

  out = out
    .replace(QUERY_PARAMETER, (_match, name: string) => `${name}=${REDACTED}`)
    .replace(JSON_PARAMETER, (_match, name: string) => `"${name}":"${REDACTED}"`)
    .replace(BEARER, `Bearer ${REDACTED}`);

  if (out.length > MAX_REDACTED_LENGTH) {
    let end = MAX_REDACTED_LENGTH;
    // Do not leave half of a surrogate pair at the cut.
    const last = out.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    out = out.slice(0, end);
  }
  return out;
}
