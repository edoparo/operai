/**
 * Emails to desk guests (specs/20261221-service-desk-portal T8): notify-api's `POST /system/emails` as `system:projects-api`
 * (scope `emails.send`). The one personal value is the recipient; the one secret is the code. Neither is ever logged, and the
 * idempotency key names the code's row, never the address.
 *
 * Nothing here throws. The caller does not wait: the guest's answer must not depend on whether a mail went out, or how long it
 * took. Unconfigured, and under `NODE_ENV=test` unless a test injects a sender, every send is `skipped`.
 */

import { env } from "./env";
import { serviceTokens, type ServiceTokenProvider } from "./serviceToken";

const REQUEST_TIMEOUT_MS = 5_000;

export type EmailOutcome = "sent" | "failed" | "skipped";

export interface SignInCodeEmail {
  readonly to: string;
  readonly code: string;
  readonly codeId: string;
  readonly validMinutes: number;
}

export interface EmailSender {
  /** Never throws, never rejects. */
  sendSignInCode(email: SignInCodeEmail): Promise<EmailOutcome>;
}

export interface EmailSenderOptions {
  readonly baseUrl: string;
  readonly tokens: ServiceTokenProvider;
  readonly timeoutMs?: number;
}

export function createEmailSender(options: EmailSenderOptions): EmailSender {
  const post = (token: string, body: unknown): Promise<Response> =>
    globalThis.fetch(`${options.baseUrl}/system/emails`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
      // The request carries the service credential and a sign-in code: a redirect would replay both to another host.
      redirect: "error",
    });

  return {
    async sendSignInCode({ to, code, codeId, validMinutes }) {
      try {
        const body = { template: "desk_sign_in_code", to, data: { code, validMinutes }, idempotencyKey: `desk-code:${codeId}` };
        let token = await options.tokens.getToken();
        let res = await post(token, body);
        if (res.status === 401) {
          await res.body?.cancel().catch(() => {});
          options.tokens.invalidate(token);
          token = await options.tokens.getToken();
          res = await post(token, body);
        }
        if (!res.ok) {
          await res.body?.cancel().catch(() => {});
          return "failed";
        }
        const { status } = (await res.json()) as { status?: unknown };
        return status === "sent" || status === "skipped" ? status : "failed";
      } catch {
        // The error is dropped whole: a runtime's message may carry the request.
        return "failed";
      }
    },
  };
}

// ─── The wired instance ──────────────────────────────────────────────────────

/** `undefined`: ask the environment; otherwise what a test injected. */
let injected: EmailSender | null | undefined;

export function setEmailSenderForTests(sender: EmailSender | null): void {
  injected = sender;
}

export function resetEmailSenderForTests(): void {
  injected = undefined;
}

const fromEnv = (): EmailSender | null =>
  env.NODE_ENV === "test" || !env.NOTIFY_INTERNAL_URL || !serviceTokens
    ? null
    : createEmailSender({ baseUrl: env.NOTIFY_INTERNAL_URL, tokens: serviceTokens });

const pending = new Set<Promise<void>>();

/** Sends in the background; a mail that did not go out is one log line with its status. */
export function sendSignInCodeInBackground(email: SignInCodeEmail): void {
  const sender = injected !== undefined ? injected : fromEnv();
  const work: Promise<void> = (sender ? sender.sendSignInCode(email) : Promise.resolve("skipped" as const))
    .then((status) => {
      if (status !== "sent") console.warn(`desk.sign_in_not_sent status=${status}`);
    })
    .catch(() => console.warn("desk.sign_in_not_sent status=failed"))
    .finally(() => void pending.delete(work));
  pending.add(work);
}

/** Tests: resolves once every background send has ended. */
export async function settleDeskEmails(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}
