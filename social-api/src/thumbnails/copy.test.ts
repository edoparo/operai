/**
 * The copy of one thumbnail (specs/20261222-postforge T10; AC-6.2; ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-…): the host
 * allowlist (no request for a host outside it, label boundary, userinfo and port tricks), redirects refused, the type and its signature,
 * the 10 MiB cap measured on the stream. `fetch` is injected, so nothing here reaches a network except the two tests that start a local
 * server to prove what the real `fetch` does with `redirect: "error"` and a body larger than it declared.
 */
import { afterAll, describe, expect, it } from "bun:test";
import { allowedThumbnailUrl, CDN_HOST_SUFFIXES, fetchThumbnail, MAX_THUMBNAIL_BYTES, signatureOf, thumbnailSourceOf } from "./copy";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const GIF = new TextEncoder().encode("GIF89a\u0001\u0000\u0001\u0000");
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x1a, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const GOOD = "https://scontent-mxp1-1.cdninstagram.com/v/t51/r1.jpg?sig=abc";

/** A `fetch` that records every URL it is asked for and answers `make()`. */
function fakeFetch(make: () => Response) {
  const asked: Array<{ url: string; redirect: string | undefined; hasSignal: boolean }> = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(input), redirect: init?.redirect, hasSignal: init?.signal !== undefined });
    return make();
  }) as typeof fetch;
  return { impl, asked };
}
const image = (bytes: Uint8Array, type: string, headers: Record<string, string> = {}) => () => new Response(bytes, { status: 200, headers: { "content-type": type, ...headers } });

describe("the host allowlist (AC-6.2): a host outside it is refused before any request", () => {
  const ALLOWED = [
    "https://scontent.cdninstagram.com/v/a.jpg",
    "https://scontent-mxp1-1.cdninstagram.com/v/a.jpg",
    "https://a.b.cdninstagram.com/a.jpg",
    "https://cdninstagram.com/a.jpg",
    "https://external-mxp2-1.xx.fbcdn.net/a.jpg",
    "https://SCONTENT.CDNINSTAGRAM.COM/a.jpg",
    "https://scontent.cdninstagram.com:443/a.jpg", // the default port, written out
  ];
  const REFUSED: Array<[string, string]> = [
    ["a look-alike suffix", "https://evilcdninstagram.com/a.jpg"],
    ["a look-alike suffix of fbcdn", "https://notfbcdn.net/a.jpg"],
    ["the allowed host as a subdomain of another", "https://cdninstagram.com.evil.test/a.jpg"],
    ["the allowed host in the path", "https://evil.test/scontent.cdninstagram.com/a.jpg"],
    ["the allowed host in the query", "https://evil.test/a.jpg?u=scontent.cdninstagram.com"],
    ["the allowed host as userinfo", "https://scontent.cdninstagram.com@evil.test/a.jpg"],
    ["userinfo on an allowed host", "https://user:pw@scontent.cdninstagram.com/a.jpg"],
    ["a user name only", "https://user@scontent.cdninstagram.com/a.jpg"],
    ["a password only", ["https://", ":", "pw", "@scontent.cdninstagram.com/a.jpg"].join("")],
    ["a generic other host", "https://example.com/a.jpg"],
    ["Facebook's site", "https://www.facebook.com/a.jpg"],
    ["an Instagram subdomain that is not the CDN", "https://scontent.instagram.com/a.jpg"],
    ["a non-default port", "https://scontent.cdninstagram.com:8443/a.jpg"],
    ["port 80 on https", "https://scontent.cdninstagram.com:80/a.jpg"],
    ["plain http", "http://scontent.cdninstagram.com/a.jpg"],
    ["a trailing dot", "https://scontent.cdninstagram.com./a.jpg"],
    ["a backslash that makes the allowed host a path", "https://evil.test\\@scontent.cdninstagram.com/a.jpg"],
    ["an IP address", "https://157.240.1.1/a.jpg"],
    ["an IPv6 literal", "https://[::1]/a.jpg"],
    ["localhost", "https://localhost/a.jpg"],
    ["another scheme", "ftp://scontent.cdninstagram.com/a.jpg"],
    ["a data URL", "data:image/png;base64,AAAA"],
    ["a file URL", "file:///etc/passwd"],
    ["the Instagram site itself", "https://www.instagram.com/p/a/media"],
    ["Meta's Graph host", "https://graph.instagram.com/v27.0/me"],
    ["not a URL", "not a url"],
    ["an empty string", ""],
  ];

  it("accepts the Instagram and Facebook CDN hosts and nothing else in live mode", () => {
    for (const url of ALLOWED) expect([url, allowedThumbnailUrl(url, null)?.hostname ?? null]).not.toEqual([url, null]);
    for (const [what, url] of REFUSED) expect([what, allowedThumbnailUrl(url, null)]).toEqual([what, null]);
  });

  it("the allowlist is a constant of exactly two hosts (never configuration, never a third one)", () => {
    expect([...CDN_HOST_SUFFIXES]).toEqual(["cdninstagram.com", "fbcdn.net"]);
  });

  it("hands the PARSED address to fetch, never the string it was given (what is requested is what was checked)", async () => {
    for (const [raw, href] of [
      ["https://SCONTENT.cdninstagram.com:443/a b.jpg", "https://scontent.cdninstagram.com/a%20b.jpg"],
      ["https://allowed.fbcdn.net\\@evil.test/a.jpg", "https://allowed.fbcdn.net/@evil.test/a.jpg"],
    ] as const) {
      const { impl, asked } = fakeFetch(image(JPEG, "image/jpeg"));
      expect(await fetchThumbnail(raw, { fakeOrigin: null, fetch: impl })).toMatchObject({ ok: true });
      expect([raw, asked.map((a) => a.url)]).toEqual([raw, [href]]);
    }
  });

  it("fetches the PARSED address, so what is requested is what was checked", () => {
    expect(allowedThumbnailUrl("https://SCONTENT.cdninstagram.com:443/a b.jpg", null)?.href).toBe("https://scontent.cdninstagram.com/a%20b.jpg");
  });

  it("makes no request at all for a refused host (the injected fetch is never called)", async () => {
    for (const [what, url] of REFUSED) {
      const { impl, asked } = fakeFetch(image(JPEG, "image/jpeg"));
      expect([what, await fetchThumbnail(url, { fakeOrigin: null, fetch: impl })]).toEqual([what, { ok: false, code: "host_not_allowed" }]);
      expect([what, asked.length]).toEqual([what, 0]);
    }
  });

  it("in fake mode accepts exactly the fake's origin, and not the real CDN hosts", () => {
    const origin = "http://127.0.0.1:4999";
    expect(allowedThumbnailUrl(`${origin}/cdn/r1.jpg`, origin)).not.toBeNull();
    for (const url of [GOOD, "http://127.0.0.1:4998/cdn/r1.jpg", "http://127.0.0.1/cdn/r1.jpg", "https://127.0.0.1:4999/cdn/r1.jpg", "http://localhost:4999/cdn/r1.jpg", "http://u@127.0.0.1:4999/cdn/r1.jpg", "http://127.0.0.1:4999.evil.test/a.jpg"]) {
      expect([url, allowedThumbnailUrl(url, origin)]).toEqual([url, null]);
    }
  });
});

describe("a good thumbnail", () => {
  it("is fetched with redirects refused and the run's deadline, and returns the bytes with the verified type", async () => {
    const { impl, asked } = fakeFetch(image(JPEG, "image/jpeg"));
    const result = await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl, signal: new AbortController().signal });
    expect(result).toEqual({ ok: true, bytes: JPEG, contentType: "image/jpeg" });
    expect(asked).toEqual([{ url: GOOD, redirect: "error", hasSignal: true }]);
  });

  it("accepts each of the four types by its own signature, and a Content-Type with parameters and capitals", async () => {
    for (const [bytes, type] of [[JPEG, "image/jpeg"], [PNG, "image/png"], [GIF, "image/gif"], [WEBP, "image/webp"]] as const) {
      const { impl } = fakeFetch(image(bytes, type));
      expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })).toMatchObject({ ok: true, contentType: type });
    }
    const { impl } = fakeFetch(image(JPEG, "Image/JPEG; charset=binary"));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })).toMatchObject({ ok: true, contentType: "image/jpeg" });
  });
});

describe("the type: SVG and a type or signature mismatch store nothing (AC-6.2)", () => {
  const cases: Array<[string, () => Response]> = [
    ["SVG announced as SVG", image(SVG, "image/svg+xml")],
    ["SVG announced as a JPEG", image(SVG, "image/jpeg")],
    ["HTML announced as a PNG", image(new TextEncoder().encode("<html><script>alert(1)</script>"), "image/png")],
    ["a PNG announced as a JPEG", image(PNG, "image/jpeg")],
    ["a JPEG announced as a WebP", image(JPEG, "image/webp")],
    ["a RIFF that is not WebP (WAVE) announced as WebP", image(new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]), "image/webp")],
    ["a GIF header without its version", image(new TextEncoder().encode("GIF90a.."), "image/gif")],
    ["an empty body announced as a JPEG", image(new Uint8Array(0), "image/jpeg")],
    ["a JPEG announced as text", image(JPEG, "text/html")],
    ["a JPEG announced as application/octet-stream", image(JPEG, "application/octet-stream")],
    ["a JPEG with no Content-Type", () => new Response(JPEG, { status: 200 })],
    ["a JPEG announced as a prefix type (image/jpegx)", image(JPEG, "image/jpegx")],
  ];
  for (const [what, make] of cases) {
    it(`${what}: type_not_allowed`, async () => {
      const { impl } = fakeFetch(make);
      expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })).toEqual({ ok: false, code: "type_not_allowed" });
    });
  }

  it("refuses a wrong announced type before it downloads the body", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({ pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(1024)); } });
    const { impl } = fakeFetch(() => new Response(body, { status: 200, headers: { "content-type": "image/svg+xml" } }));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })).toEqual({ ok: false, code: "type_not_allowed" });
    expect(pulled).toBeLessThan(3);
  });

  it("refuses a signature that is only a prefix of the real one, by the signature and through a fetch", async () => {
    const nearMisses: Array<[string, Uint8Array, string]> = [
      ["a JPEG marker without its third byte", new Uint8Array([0xff, 0xd8, 0x00, 0xe0, 0, 0x10]), "image/jpeg"],
      ["the first four bytes of a PNG signature", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]), "image/png"],
      ["GIF89 with the wrong tail byte", new TextEncoder().encode("GIF89b\u0001\u0000"), "image/gif"],
      ["GIF87 with the wrong tail byte", new TextEncoder().encode("GIF87b\u0001\u0000"), "image/gif"],
    ];
    for (const [what, bytes, type] of nearMisses) {
      expect([what, signatureOf(bytes)]).toEqual([what, null]);
      const { impl } = fakeFetch(image(bytes, type));
      expect([what, await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })]).toEqual([what, { ok: false, code: "type_not_allowed" }]);
    }
  });

  it("recognises signatures by their first bytes alone", () => {
    expect([signatureOf(JPEG), signatureOf(PNG), signatureOf(GIF), signatureOf(WEBP), signatureOf(SVG), signatureOf(new Uint8Array(0))]).toEqual(["image/jpeg", "image/png", "image/gif", "image/webp", null, null]);
  });
});

describe("the size cap: 10 MiB, measured on the stream (AC-6.2)", () => {
  const withSignature = (size: number) => {
    const bytes = new Uint8Array(size);
    bytes.set(JPEG);
    return bytes;
  };

  it("accepts exactly 10 MiB and refuses 10 MiB + 1, by Content-Length or without one", async () => {
    const exact = withSignature(MAX_THUMBNAIL_BYTES);
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: fakeFetch(image(exact, "image/jpeg")).impl })).toMatchObject({ ok: true });
    const over = withSignature(MAX_THUMBNAIL_BYTES + 1);
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: fakeFetch(image(over, "image/jpeg", { "content-length": String(over.byteLength) })).impl })).toEqual({ ok: false, code: "too_large" });
    // No Content-Length (chunked): only the stream can tell.
    const chunked = () => new Response(new ReadableStream<Uint8Array>({ start(c) { c.enqueue(over.subarray(0, 4_000_000)); c.enqueue(over.subarray(4_000_000, 8_000_000)); c.enqueue(over.subarray(8_000_000)); c.close(); } }), { status: 200, headers: { "content-type": "image/jpeg" } });
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: fakeFetch(chunked).impl })).toEqual({ ok: false, code: "too_large" });
  });

  it("refuses a Content-Length over the cap before it reads a byte of the body", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({ pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(1024)); } });
    const { impl } = fakeFetch(() => new Response(body, { status: 200, headers: { "content-type": "image/jpeg", "content-length": String(MAX_THUMBNAIL_BYTES + 1) } }));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })).toEqual({ ok: false, code: "too_large" });
    expect(pulled).toBeLessThan(3); // the stream's own read-ahead, not a download
  });

  it("does not believe a small Content-Length: a body that outgrows it is cut at the cap, never read whole", async () => {
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({ pull(controller) { pulled += 1; controller.enqueue(new Uint8Array(1_000_000)); } });
    const { impl } = fakeFetch(() => new Response(endless, { status: 200, headers: { "content-type": "image/jpeg", "content-length": "100" } }));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })).toEqual({ ok: false, code: "too_large" });
    expect(pulled).toBeLessThanOrEqual(12); // stopped at 10 MiB of 1 MB chunks, not at the end of an endless stream
  });

  it("honours a lower cap passed in", async () => {
    const { impl } = fakeFetch(image(withSignature(2000), "image/jpeg"));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl, maxBytes: 1000 })).toEqual({ ok: false, code: "too_large" });
  });
});

describe("the answer: anything that is not a 200 with a body is fetch_failed", () => {
  it("is fetch_failed when the body is shorter than the Content-Length the answer declared (cut short), and only then", async () => {
    const cut = fakeFetch(image(JPEG, "image/jpeg", { "content-length": String(JPEG.byteLength + 100) }));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: cut.impl })).toEqual({ ok: false, code: "fetch_failed" });
    const whole = fakeFetch(image(JPEG, "image/jpeg", { "content-length": String(JPEG.byteLength) }));
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: whole.impl })).toMatchObject({ ok: true });
  });

  it("maps a network error, a non-200 and a missing body to fetch_failed", async () => {
    const throwing = (async () => { throw new TypeError("connection refused"); }) as unknown as typeof fetch;
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: throwing })).toEqual({ ok: false, code: "fetch_failed" });
    for (const status of [204, 206, 403, 404, 410, 500]) {
      const { impl } = fakeFetch(() => new Response(status === 204 ? null : JPEG, { status, headers: { "content-type": "image/jpeg" } }));
      expect([status, await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: impl })]).toEqual([status, { ok: false, code: "fetch_failed" }]);
    }
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: fakeFetch(() => new Response(null, { status: 200, headers: { "content-type": "image/jpeg" } })).impl })).toEqual({ ok: false, code: "fetch_failed" });
  });

  it("is fetch_failed when the run's deadline has already passed or the timeout fires, and the caller can tell by the signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const hang = ((_: unknown, init?: RequestInit) =>
      new Promise((_, reject) => {
        const stop = () => reject(new DOMException("aborted", "AbortError"));
        if (init?.signal?.aborted) stop();
        init?.signal?.addEventListener("abort", stop);
      })) as unknown as typeof fetch;
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: hang, signal: controller.signal })).toEqual({ ok: false, code: "fetch_failed" });
    expect(await fetchThumbnail(GOOD, { fakeOrigin: null, fetch: hang, timeoutMs: 30 })).toEqual({ ok: false, code: "fetch_failed" });
  });
});

describe("against the real fetch, on a local server", () => {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/redirect") return Response.redirect(`${url.origin}/target`, 302);
      if (url.pathname === "/target") {
        hits.target += 1;
        return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
      }
      if (url.pathname === "/gzip") return new Response(Bun.gzipSync(withPadding(JPEG)), { headers: { "content-type": "image/jpeg", "content-encoding": "gzip" } });
      if (url.pathname === "/ok") return new Response(JPEG, { headers: { "content-type": "image/jpeg" } });
      return new Response("nope", { status: 404 });
    },
  });
  const hits = { target: 0 };
  const withPadding = (bytes: Uint8Array) => { const out = new Uint8Array(4096); out.set(bytes); return out; };
  const origin = `http://127.0.0.1:${server.port}`;
  it("refuses a redirect and never requests its target (`redirect: \"error\"`)", async () => {
    expect(await fetchThumbnail(`${origin}/redirect`, { fakeOrigin: origin })).toEqual({ ok: false, code: "fetch_failed" });
    expect(hits.target).toBe(0);
    expect(await fetchThumbnail(`${origin}/ok`, { fakeOrigin: origin })).toMatchObject({ ok: true });
  });
  it("reads a compressed answer by its decoded size (the cap is on what we would store)", async () => {
    const result = await fetchThumbnail(`${origin}/gzip`, { fakeOrigin: origin });
    expect(result).toMatchObject({ ok: true, contentType: "image/jpeg" });
    expect(await fetchThumbnail(`${origin}/gzip`, { fakeOrigin: origin, maxBytes: 100 })).toEqual({ ok: false, code: "too_large" });
  });
  afterAll(() => void server.stop(true));
});

describe("the source of a media (plan § Thumbnails)", () => {
  const media = (mediaType: string, thumbnailUrl: string | null, mediaUrl: string | null) => ({ mediaType, thumbnailUrl, mediaUrl });
  it("is thumbnail_url first, else media_url for an image or a carousel, never a video's media_url", () => {
    expect(thumbnailSourceOf(media("VIDEO", "https://t", "https://m"))).toBe("https://t");
    expect(thumbnailSourceOf(media("IMAGE", null, "https://m"))).toBe("https://m");
    expect(thumbnailSourceOf(media("CAROUSEL_ALBUM", null, "https://m"))).toBe("https://m");
    expect(thumbnailSourceOf(media("VIDEO", null, "https://m"))).toBeNull(); // a copyright-protected video has no thumbnail_url, and its media_url is the video
    expect(thumbnailSourceOf(media("IMAGE", null, null))).toBeNull();
    expect(thumbnailSourceOf(media("IMAGE", "", ""))).toBeNull();
  });
});
