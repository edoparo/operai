/**
 * `Secret` (specs/20261222-postforge plan § The credential, ADR 20261222-a-third-party-credential-a-service-must-refresh-is-stored-
 * encrypted-at-rest-…): a string that refuses to print itself. Every token, authorization code, app secret and key is one from the
 * moment it is read, so a log line, a thrown message, a JSON body or a debugger view can only ever show `[redacted]`.
 *
 * The value sits in a `#private` field: it is not an own property, so a spread, `Object.keys`, `structuredClone` or an object dump
 * cannot reach it. `reveal()` is the one way out, and it is called in exactly two places: the credential cipher (src/crypto) and the
 * Instagram client's request builder (T5). A new caller of `reveal()` is a decision to review, not a convenience.
 */

import { timingSafeEqual } from "node:crypto";

export const REDACTED = "[redacted]";

export class Secret {
  readonly #value: string;

  constructor(value: string) {
    // An empty value could never be found by `redactText` (it would match everywhere or nowhere): refuse it where it is born.
    if (value.length === 0) throw new TypeError("a Secret cannot be empty");
    this.#value = value;
  }

  /** The plaintext. Two call sites only (see the header). */
  reveal(): string {
    return this.#value;
  }

  /**
   * Removes every value of `secrets` (raw and URL-encoded, longest first, so a secret that contains another is not left half-visible)
   * from `text`. It lives here, with the private field, so `redactText` needs no `reveal()` and the call sites stay two.
   */
  static scrub(text: string, secrets: readonly Secret[]): string {
    const values = new Set<string>();
    for (const secret of secrets) {
      values.add(secret.#value);
      values.add(encodeURIComponent(secret.#value));
    }
    let out = text;
    for (const value of [...values].sort((a, b) => b.length - a.length)) out = out.split(value).join(REDACTED);
    return out;
  }

  /** Constant-time comparison of two secrets' values; never of a secret with a bare string. */
  equals(other: Secret): boolean {
    const a = Buffer.from(this.#value, "utf8");
    const b = Buffer.from(other.#value, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [Symbol.toPrimitive](): string {
    return REDACTED;
  }

  // `util.inspect` / `console.log` (Node and Bun share this symbol; `Bun.inspect.custom` is the same one) …
  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return REDACTED;
  }

  // … and Bun's own, named explicitly so a Bun that ever separates the two still redacts.
  [Symbol.for("Bun.inspect.custom")](): string {
    return REDACTED;
  }
}
