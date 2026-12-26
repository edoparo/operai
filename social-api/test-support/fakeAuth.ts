/**
 * A scriptable fake `auth` for social-api tests (specs/20261222-postforge T3): ONE `Bun.serve` on port 0 that plays
 * `GET /authz/resolve` over real HTTP, through the same client code as production (`src/authz/resolveClient.ts`).
 *
 *   const auth = startFakeAuth();  afterAll(() => auth.stop());  beforeEach(() => auth.reset());
 *
 * `startFakeAuth()` points `env.AUTH_BASE_URL` at it (the preload set a dead placeholder, so a test that forgot to start it is
 * refused, never answered by the developer's stack) and `stop()` puts the placeholder back.
 *
 * What a test scripts: the pairs each person (a JWT `sub`) holds (`holds`), a failure (`fail`: a status, a body that breaks the
 * contract, a redirect, a delay, `times` to fail only the next N calls). `calls` records EVERY request that reached the server, in
 * arrival order, with the `Authorization` it received and the `sub` read from it (claims are decoded, signatures are not checked: the
 * fake does not verify tokens), so "the fake recorded no call" means no request left social-api.
 */

import { env } from "../src/lib/env";

export type Pair = `${string}:${string}`;

/** The three permissions of the `social` catalog, as `(resource:action)` pairs. */
export const SOCIAL_ACCESS: Pair = "social:access";
export const CONTENT_MANAGE: Pair = "content:manage";
export const ACCOUNT_MANAGE: Pair = "account:manage";

export type Failure =
  | { readonly kind: "status"; readonly status: number }
  | { readonly kind: "body"; readonly body: unknown }
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "redirect"; readonly to: string }
  | { readonly kind: "delay"; readonly ms: number };

export interface RecordedCall {
  readonly authorization: string | null;
  readonly sub: string | null;
  readonly at: number;
}

export interface FakeAuth {
  /** The origin `env.AUTH_BASE_URL` points at while it runs. */
  readonly url: string;
  readonly calls: RecordedCall[];
  /** What `sub` holds, replacing whatever it held (an empty list holds nothing). */
  holds(sub: string, pairs: readonly Pair[]): void;
  /** Fails the next `times` calls (default: every call until `reset`). */
  fail(failure: Failure, times?: number): void;
  /** Forgets the grants, the failure and the calls. */
  reset(): void;
  stop(): void;
}

const subOf = (authorization: string | null): string | null => {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  const payload = token?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { sub?: unknown };
    return typeof claims.sub === "string" ? claims.sub : null;
  } catch {
    return null;
  }
};

export function startFakeAuth(): FakeAuth {
  const previous = env.AUTH_BASE_URL;
  const grants = new Map<string, readonly Pair[]>();
  const calls: RecordedCall[] = [];
  let failure: { failure: Failure; remaining: number } | null = null;

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method !== "GET" || url.pathname !== "/authz/resolve") return new Response("not found", { status: 404 });
      const authorization = req.headers.get("authorization");
      const sub = subOf(authorization);
      calls.push({ authorization, sub, at: Date.now() });

      if (failure && failure.remaining > 0) {
        const { failure: f } = failure;
        failure.remaining -= 1;
        if (failure.remaining === 0) failure = null;
        switch (f.kind) {
          case "status":
            return new Response("{}", { status: f.status, headers: { "content-type": "application/json" } });
          case "body":
            return Response.json(f.body);
          case "text":
            return new Response(f.text, { status: 200, headers: { "content-type": "application/json" } });
          case "redirect":
            return new Response(null, { status: 302, headers: { location: f.to } });
          case "delay":
            await Bun.sleep(f.ms);
            break;
        }
      }
      const pairs = (sub !== null ? grants.get(sub) : undefined) ?? [];
      return Response.json({
        sub,
        epoch: 0,
        permissions: pairs.map((pair) => {
          const [resource, action] = pair.split(":") as [string, string];
          return { resource, action, conditions: null };
        }),
        entity: null,
        jobTitle: null,
      });
    },
  });

  env.AUTH_BASE_URL = `http://127.0.0.1:${server.port}`;

  return {
    url: env.AUTH_BASE_URL,
    calls,
    holds: (sub, pairs) => void grants.set(sub, pairs),
    fail: (f, times = Number.POSITIVE_INFINITY) => {
      failure = { failure: f, remaining: times };
    },
    reset: () => {
      grants.clear();
      calls.length = 0;
      failure = null;
    },
    stop: () => {
      env.AUTH_BASE_URL = previous;
      void server.stop(true);
    },
  };
}
