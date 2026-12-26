import { describe, expect, it, spyOn } from "bun:test";
import { Secret } from "../lib/secret";
import { createInstagramClient } from "./client";
import { CALL_TIMEOUT_MS, GRAPH_API_VERSION, MAX_ANSWER_BYTES } from "./constants";
import { IgError } from "./errors";
import { fakeEndpoints, instagramEndpoints, LIVE_ENDPOINTS } from "./request";

const TOKEN = "IGAAsentinelTOKEN0123456789abcdefghij";
const SECRET = "app-secret-sentinel-0123456789";
const token = new Secret(TOKEN);

interface Seen {
  readonly url: string;
  readonly init: RequestInit;
}
/** An injected fetch that records what it was given and answers with `respond`. */
function recordingFetch(respond: (seen: Seen) => Response | Promise<Response>): { fetch: typeof fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  const impl = async (input: URL | Request | string, init: RequestInit = {}): Promise<Response> => {
    const entry = { url: String(input), init };
    seen.push(entry);
    return respond(entry);
  };
  return { fetch: impl as unknown as typeof fetch, seen };
}
const ok = (body: unknown = { user_id: "1", username: "u" }) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

const live = (fetchImpl: typeof fetch, extra: Partial<Parameters<typeof createInstagramClient>[0]> = {}) =>
  createInstagramClient({ endpoints: LIVE_ENDPOINTS, fetch: fetchImpl, app: { appId: "123", appSecret: new Secret(SECRET), redirectUri: "https://operai.test/social/connect/instagram" }, ...extra });

describe("constant hosts and version", () => {
  it("pins Graph API v27.0 and the three hosts in code", () => {
    expect(GRAPH_API_VERSION).toBe("v27.0");
    expect(LIVE_ENDPOINTS).toEqual({ graph: "https://graph.instagram.com", api: "https://api.instagram.com", www: "https://www.instagram.com" });
  });

  it("sends every call to a constant https origin: graph for reads, upgrade and refresh, api for the exchange", async () => {
    const { fetch: f, seen } = recordingFetch(({ url }) =>
      url.includes("/oauth/access_token") ? ok({ data: [{ access_token: "x", user_id: 1, permissions: "a" }] }) : url.includes("access_token?") || url.includes("refresh_access_token") ? ok({ access_token: "y", expires_in: 5184000 }) : ok({ data: [] }),
    );
    const client = live(f);
    await client.exchangeCode(new Secret("the-code"));
    await client.upgradeToken(new Secret("short"));
    await client.refreshToken(token);
    await client.listStories(token);
    await client.listMedia(token, new Date());
    await client.insights(token, "17900000000000001", ["views"]);
    const origins = seen.map((s) => new URL(s.url).origin);
    expect(new Set(origins)).toEqual(new Set(["https://graph.instagram.com", "https://api.instagram.com"]));
    expect(new URL(seen[0]!.url).origin).toBe("https://api.instagram.com");
    // Versioned reads; the two token routes are documented unversioned.
    expect(seen.filter((s) => new URL(s.url).pathname.startsWith(`/${GRAPH_API_VERSION}/`))).toHaveLength(3);
    expect(new URL(seen[1]!.url).pathname).toBe("/access_token");
    expect(new URL(seen[2]!.url).pathname).toBe("/refresh_access_token");
  });

  it("builds the fake's endpoints from a bare loopback origin only", () => {
    expect(fakeEndpoints("http://127.0.0.1:4999")).toEqual({ graph: "http://127.0.0.1:4999", api: "http://127.0.0.1:4999", www: "http://127.0.0.1:4999" });
    for (const bad of ["https://graph.instagram.com", "http://evil.example", "http://127.0.0.1:4999/path", "http://user@127.0.0.1:4999", "not a url", "ftp://127.0.0.1"]) {
      expect(() => fakeEndpoints(bad)).toThrow(TypeError);
    }
    expect(instagramEndpoints("live", null)).toBe(LIVE_ENDPOINTS);
    expect(() => instagramEndpoints("fake", null)).toThrow(TypeError);
  });

  it("refuses a URL whose origin is not one of its three, without sending", async () => {
    // A future caller that builds a URL from an answer must be stopped here: `send` is not exported, so reach it through paging.
    const { fetch: f, seen } = recordingFetch(() => ok({ data: [{ id: "m1", timestamp: new Date().toISOString() }], paging: { next: "https://graph.instagram.com.evil.example/v27.0/me/media" } }));
    await expect(live(f).listMedia(token, new Date())).rejects.toMatchObject({ kind: "instagram_unavailable" });
    expect(seen).toHaveLength(1);
  });
});

describe("what every call enforces", () => {
  it("sends redirect: 'error', no retry, the token as a Bearer header and a JSON accept", async () => {
    const { fetch: f, seen } = recordingFetch(() => ok());
    await live(f).account(token);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.init.redirect).toBe("error");
    expect(seen[0]!.init.method).toBe("GET");
    const headers = new Headers(seen[0]!.init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(headers.get("accept")).toBe("application/json");
    expect(seen[0]!.url).not.toContain(TOKEN);
  });

  it("allows 10 s per call: the timeout signal is built with CALL_TIMEOUT_MS", async () => {
    expect(CALL_TIMEOUT_MS).toBe(10_000);
    const spy = spyOn(AbortSignal, "timeout");
    try {
      const { fetch: f } = recordingFetch(() => ok());
      await live(f).account(token);
      expect(spy).toHaveBeenCalledWith(10_000);
    } finally {
      spy.mockRestore();
    }
  });

  it("stops at the run's deadline as well: an aborted run signal ends the call as unavailable", async () => {
    const controller = new AbortController();
    const { fetch: f } = recordingFetch(({ init }) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error(`aborted while fetching https://graph.instagram.com/?access_token=${TOKEN}`)))));
    const pending = live(f, { signal: controller.signal }).account(token);
    setTimeout(() => controller.abort(), 20);
    await expect(pending).rejects.toMatchObject({ kind: "instagram_unavailable" });
  });

  it("ends a call that outlives its own timeout as unavailable", async () => {
    const { fetch: f } = recordingFetch(({ init }) => new Promise<Response>((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("x")))));
    await expect(live(f, { timeoutMs: 30 }).account(token)).rejects.toMatchObject({ kind: "instagram_unavailable" });
  });

  it("reads an answer of exactly 1 MiB and refuses one byte more", async () => {
    expect(MAX_ANSWER_BYTES).toBe(1024 * 1024);
    const padded = (total: number) => {
      const head = '{"user_id":"1","username":"u","pad":"';
      const tail = '"}';
      return head + "a".repeat(total - head.length - tail.length) + tail;
    };
    const at = recordingFetch(() => new Response(padded(MAX_ANSWER_BYTES)));
    expect((await live(at.fetch).account(token)).username).toBe("u");
    const over = recordingFetch(() => new Response(padded(MAX_ANSWER_BYTES + 1)));
    await expect(live(over.fetch).account(token)).rejects.toMatchObject({ kind: "instagram_unavailable" });
  });

  it("refuses an answer that declares more than the cap without reading it", async () => {
    let read = false;
    const declared = {
      status: 200,
      headers: new Headers({ "content-length": String(MAX_ANSWER_BYTES + 1) }),
      body: {
        getReader: () => {
          read = true;
          throw new Error("must not be read");
        },
        cancel: async () => undefined,
      },
    } as unknown as Response;
    const { fetch: f } = recordingFetch(() => declared);
    await expect(live(f).account(token)).rejects.toMatchObject({ kind: "instagram_unavailable" });
    expect(read).toBe(false);
  });

  it("reads a body that is not JSON, or not an object, as unavailable", async () => {
    for (const body of ["<html>", "[]", "null", '"text"', ""]) {
      const { fetch: f } = recordingFetch(() => new Response(body, { status: 200 }));
      await expect(live(f).account(token)).rejects.toMatchObject({ kind: "instagram_unavailable" });
    }
  });
});

describe("no IgError carries a fetch or Bun message (AC-3.2)", () => {
  const hostile = (message: string, extra: Record<string, unknown> = {}) => {
    const error = new Error(message, { cause: new Error(message) });
    Object.assign(error, { url: `https://graph.instagram.com/v27.0/me?access_token=${TOKEN}`, ...extra });
    return error;
  };

  async function caught(fetchImpl: typeof fetch): Promise<IgError> {
    try {
      await live(fetchImpl).account(token);
    } catch (error) {
      expect(error).toBeInstanceOf(IgError);
      return error as IgError;
    }
    throw new Error("expected a failure");
  }

  const everything = (error: IgError): string => [error.message, String(error), error.stack ?? "", JSON.stringify(error), JSON.stringify(Object.getOwnPropertyNames(error).map((k) => String((error as unknown as Record<string, unknown>)[k]))), String(error.cause ?? "")].join("\n");

  it("a fetch that throws a message holding the URL and the token", async () => {
    const error = await caught((async () => {
      throw hostile(`connect ECONNREFUSED https://graph.instagram.com/v27.0/me?access_token=${TOKEN} Authorization: Bearer ${TOKEN}`);
    }) as unknown as typeof fetch);
    expect(error.kind).toBe("instagram_unavailable");
    expect(everything(error)).not.toContain(TOKEN);
    expect(everything(error)).not.toContain("ECONNREFUSED");
    expect(error.cause).toBeUndefined();
  });

  it("a refused redirect (what `redirect: 'error'` throws)", async () => {
    const error = await caught((async () => {
      throw hostile(`Fetch failed: redirect to https://evil.example/?access_token=${TOKEN}`);
    }) as unknown as typeof fetch);
    expect(error.kind).toBe("instagram_unavailable");
    expect(everything(error)).not.toContain(TOKEN);
  });

  it("a 400 whose message echoes the URL, the token and a Bearer header: kept only redacted, as `detail`", async () => {
    const { fetch: f } = recordingFetch(({ url }) => new Response(JSON.stringify({ error: { message: `Invalid request GET ${url}?access_token=${TOKEN} Authorization: Bearer ${TOKEN} client_secret=${SECRET}`, code: 100 } }), { status: 400 }));
    const error = await caught(f);
    expect(error.kind).toBe("invalid_parameter");
    expect(error.detail).toBeDefined();
    expect(everything(error)).not.toContain(TOKEN);
    expect(error.detail).toContain("[redacted]");
    expect(error.detail!.length).toBeLessThanOrEqual(300);
  });

  it("a 400 echoing the token that the request carried in the QUERY (fallback placement) and the app secret of an upgrade", async () => {
    const echo = (url: string) => new Response(JSON.stringify({ error: { message: `bad: ${url}`, code: 100 } }), { status: 400 });
    const { fetch: f } = recordingFetch(({ url }) => echo(url));
    const query = createInstagramClient({ endpoints: LIVE_ENDPOINTS, fetch: f, tokenPlacement: "query" });
    const viaQuery = await query.account(token).catch((e: IgError) => e);
    expect(viaQuery).toBeInstanceOf(IgError);
    expect(everything(viaQuery as IgError)).not.toContain(TOKEN);
    expect((viaQuery as IgError).detail).toContain("[redacted]");
    const viaUpgrade = await live(f).upgradeToken(new Secret("SHORTsentinelTOKEN0123456789")).catch((e: IgError) => e);
    expect(viaUpgrade).toBeInstanceOf(IgError);
    expect(everything(viaUpgrade as IgError)).not.toContain(SECRET);
    expect(everything(viaUpgrade as IgError)).not.toContain("SHORTsentinelTOKEN");
    expect((viaUpgrade as IgError).detail).toContain("[redacted]");
  });

  it("the exchange's error shape (`error_message`) is carried redacted, with the authorization code removed", async () => {
    const { fetch: f } = recordingFetch(() => new Response(JSON.stringify({ error_type: "OAuthException", code: 400, error_message: "Invalid code the-real-code for redirect" }), { status: 400 }));
    const error = await live(f).exchangeCode(new Secret("the-real-code")).catch((e: IgError) => e);
    expect(error).toBeInstanceOf(IgError);
    expect((error as IgError).kind).toBe("client_error");
    expect((error as IgError).detail).toBe("Invalid code [redacted] for redirect");
  });

  it("logs nothing, on success or failure", async () => {
    const logs = [spyOn(console, "log"), spyOn(console, "error"), spyOn(console, "warn"), spyOn(console, "info")];
    try {
      await live(recordingFetch(() => ok()).fetch).account(token);
      await live((async () => {
        throw hostile(`x ${TOKEN}`);
      }) as unknown as typeof fetch)
        .account(token)
        .catch(() => undefined);
      for (const spy of logs) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of logs) spy.mockRestore();
    }
  });
});
