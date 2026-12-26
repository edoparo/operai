import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { FAKE_ACCOUNTS, startFakeInstagram } from "../../test-support/fakeInstagram";
import { Secret } from "../lib/secret";
import { createInstagramClient, type IgMedia, type InstagramClient } from "./client";
import { METRICS_BY_PRODUCT_TYPE, metricsFor } from "./constants";
import { IgError, type IgErrorKind } from "./errors";
import { measureMedia } from "./measure";
import { fakeEndpoints } from "./request";

const fake = startFakeInstagram();
afterAll(() => fake.stop());
beforeEach(() => fake.reset());

const token = new Secret(FAKE_ACCOUNTS.welldsagl.longToken);
const real = () => createInstagramClient({ endpoints: fakeEndpoints(fake.url) });

const media = (id: string, productType: string, extra: Partial<IgMedia> = {}): IgMedia => ({
  id,
  mediaType: "VIDEO",
  productType,
  caption: null,
  permalink: null,
  thumbnailUrl: null,
  mediaUrl: null,
  publishedAt: new Date(),
  likeCount: null,
  commentsCount: null,
  ...extra,
});
const R1 = media("r1", "REELS");
const C1 = media("c1", "FEED", { mediaType: "CAROUSEL_ALBUM", likeCount: 40, commentsCount: 3 });
const S1 = media("s1", "STORY", { mediaType: "IMAGE" });
const none: ReadonlySet<string> = new Set();

describe("metric sets per product type (checked against the Instagram Media Insights reference)", () => {
  it("are the prototype's sets", () => {
    expect(METRICS_BY_PRODUCT_TYPE.REELS).toEqual(["views", "reach", "likes", "comments", "saved", "shares", "total_interactions", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"]);
    expect(METRICS_BY_PRODUCT_TYPE.FEED).toEqual(["views", "reach", "likes", "comments", "saved", "shares", "total_interactions"]);
    expect(METRICS_BY_PRODUCT_TYPE.STORY).toEqual(["views", "reach", "replies", "shares", "total_interactions", "navigation", "follows", "profile_visits"]);
  });

  it("never ask for plays, impressions or viewers, or for children", () => {
    for (const metrics of Object.values(METRICS_BY_PRODUCT_TYPE)) for (const metric of ["plays", "impressions", "viewers"]) expect(metrics as readonly string[]).not.toContain(metric);
  });

  it("measure an unknown product type with FEED's set, and any case of a known one", () => {
    expect(metricsFor("AD")).toEqual(METRICS_BY_PRODUCT_TYPE.FEED);
    expect(metricsFor("")).toEqual(METRICS_BY_PRODUCT_TYPE.FEED);
    expect(metricsFor("reels")).toEqual(METRICS_BY_PRODUCT_TYPE.REELS);
    expect(metricsFor("story")).toEqual(METRICS_BY_PRODUCT_TYPE.STORY);
  });

  it("are what a measurement asks the platform for, in one request, per type", async () => {
    await measureMedia(real(), token, R1, none);
    await measureMedia(real(), token, C1, none);
    await measureMedia(real(), token, media("c1", "AD"), none);
    const asked = fake.callsTo("insights").map((c) => c.metrics);
    expect(asked[0]).toEqual([...METRICS_BY_PRODUCT_TYPE.REELS]);
    expect(asked[1]).toEqual([...METRICS_BY_PRODUCT_TYPE.FEED]);
    expect(asked[2]).toEqual([...METRICS_BY_PRODUCT_TYPE.FEED]);
  });
});

describe("a reel", () => {
  it("is measured in one request with every metric, values as numbers", async () => {
    const result = await measureMedia(real(), token, R1, none);
    expect(result.outcome).toBe("measured");
    if (result.outcome !== "measured") return;
    expect(Object.keys(result.values).sort()).toEqual([...METRICS_BY_PRODUCT_TYPE.REELS].sort());
    expect(result.values["ig_reels_avg_watch_time"]).toBe(8201);
    expect(result.newlyRefused).toEqual([]);
    expect(result.droppedValues).toBe(0);
    expect(fake.callsTo("insights")).toHaveLength(1);
  });

  it("gets no likes or comments from its counters when the insights lack them (the fallback is for FEED)", async () => {
    fake.setMedia([{ id: "r1", mediaType: "VIDEO", productType: "REELS", publishedAt: new Date(), omitMetrics: ["likes", "comments"] }]);
    const result = await measureMedia(real(), token, media("r1", "REELS", { likeCount: 9, commentsCount: 9 }), none);
    expect(result.outcome === "measured" && result.values["likes"]).toBeFalsy();
    expect(result.outcome === "measured" && "likes" in result.values).toBe(false);
  });
});

describe("a carousel (AC-4.4, AC-5.5)", () => {
  it("is one row of the album's own figures: no likes/comments insight, its counters recorded under those names, no children call", async () => {
    const result = await measureMedia(real(), token, C1, none);
    expect(result.outcome === "measured" && result.values).toMatchObject({ likes: 40, comments: 3 });
    expect(fake.callsTo("insights")).toHaveLength(1);
    expect(fake.callsTo("children")).toHaveLength(0);
    expect(fake.calls.map((c) => c.path).join(" ")).not.toContain("children");
  });

  it("records no likes when the media has no counter, never 0", async () => {
    const result = await measureMedia(real(), token, media("c1", "FEED", { likeCount: null, commentsCount: null }), none);
    expect(result.outcome === "measured" && "likes" in result.values).toBe(false);
    expect(result.outcome === "measured" && "comments" in result.values).toBe(false);
  });

  it("prefers the insight when the answer has one", async () => {
    fake.setMedia([{ id: "c1", mediaType: "CAROUSEL_ALBUM", productType: "FEED", publishedAt: new Date() }]);
    const result = await measureMedia(real(), token, C1, none);
    expect(result.outcome === "measured" && result.values["likes"]).not.toBe(40);
  });

  it("keeps the counters even when likes was remembered as refused (the metric is not asked, the counter is true)", async () => {
    const result = await measureMedia(real(), token, C1, new Set(["likes", "comments"]));
    expect(result.outcome === "measured" && result.values).toMatchObject({ likes: 40, comments: 3 });
    expect(fake.callsTo("insights")[0]?.metrics).not.toContain("likes");
  });
});

describe("a story: navigation flattening and the refused metric (AC-5.1)", () => {
  it("remembers profile_visits when code 100 names it, from a second request without it", async () => {
    const result = await measureMedia(real(), token, S1, none);
    expect(result.outcome).toBe("measured");
    if (result.outcome !== "measured") return;
    expect(result.newlyRefused).toEqual(["profile_visits"]);
    expect("profile_visits" in result.values).toBe(false);
    const asked = fake.callsTo("insights").map((c) => c.metrics);
    expect(asked).toHaveLength(2);
    expect(asked[0]).toContain("profile_visits");
    expect(asked[1]).not.toContain("profile_visits");
    expect(asked[1]).toHaveLength(METRICS_BY_PRODUCT_TYPE.STORY.length - 1);
  });

  it("flattens the object-valued navigation into navigation_<part> and the sum", async () => {
    const result = await measureMedia(real(), token, S1, none);
    expect(result.outcome === "measured" && result.values).toMatchObject({ navigation: 8, navigation_tap_forward: 5, navigation_tap_back: 1, navigation_swipe_forward: 2 });
  });

  it("does not ask again for a metric that is remembered: one request, without it", async () => {
    const result = await measureMedia(real(), token, S1, new Set(["profile_visits"]));
    expect(result.outcome === "measured" && result.newlyRefused).toEqual([]);
    const asked = fake.callsTo("insights").map((c) => c.metrics);
    expect(asked).toHaveLength(1);
    expect(asked[0]).not.toContain("profile_visits");
  });

  it("measures a media with every metric remembered without any request", async () => {
    const result = await measureMedia(real(), token, S1, new Set(METRICS_BY_PRODUCT_TYPE.STORY));
    expect(result).toEqual({ outcome: "measured", values: {}, newlyRefused: [], droppedValues: 0 });
    expect(fake.callsTo("insights")).toHaveLength(0);
  });

  it("skips a story with fewer than 5 viewers (code 10) after one request and remembers nothing", async () => {
    fake.setFailure("insights:s1", "code10");
    expect(await measureMedia(real(), token, S1, none)).toEqual({ outcome: "skipped", reason: "not_enough_viewers" });
    expect(fake.callsTo("insights")).toHaveLength(1);
  });
});

describe("a 4xx that names no metric", () => {
  it("is answered by asking each metric alone; nothing is remembered when every one is answered", async () => {
    fake.setFailure("insights", "code100-multi");
    const result = await measureMedia(real(), token, R1, none);
    expect(result.outcome).toBe("measured");
    if (result.outcome !== "measured") return;
    expect(result.newlyRefused).toEqual([]);
    expect(Object.keys(result.values)).toHaveLength(METRICS_BY_PRODUCT_TYPE.REELS.length);
    const asked = fake.callsTo("insights").map((c) => c.metrics);
    expect(asked[0]).toHaveLength(9);
    expect(asked.slice(1).every((m) => m?.length === 1)).toBe(true);
    expect(asked).toHaveLength(10);
  });

  it("skips the media and remembers nothing when every single-metric request fails too", async () => {
    fake.setFailure("insights:r1", "code100");
    expect(await measureMedia(real(), token, R1, none)).toEqual({ outcome: "skipped", reason: "unmeasurable" });
    expect(fake.callsTo("insights")).toHaveLength(1 + METRICS_BY_PRODUCT_TYPE.REELS.length);
  });

  it("skips a deleted media (code 100 subcode 33 on everything) without remembering a metric", async () => {
    expect(await measureMedia(real(), token, media("gone", "REELS"), none)).toEqual({ outcome: "skipped", reason: "unmeasurable" });
  });

  it("remembers a metric refused ALONE with code 100 when the others answer", async () => {
    fake.setRefusal({ metric: "saved", productType: "REELS", style: "silent" });
    const result = await measureMedia(real(), token, R1, none);
    expect(result.outcome).toBe("measured");
    if (result.outcome !== "measured") return;
    expect(result.newlyRefused).toEqual(["saved"]);
    expect("saved" in result.values).toBe(false);
    expect(Object.keys(result.values)).toHaveLength(8);
  });

  it("probes a 400 without a code the same way, and remembers nothing for it", async () => {
    // Not a code-100 refusal: another client error for one metric; the rest answer.
    const stub: InstagramClient = {
      ...real(),
      async insights(_t, mediaId, metrics) {
        if (metrics.length > 1) throw new IgError({ kind: "client_error", status: 400, detail: "bad request" });
        if (metrics[0] === "reach") throw new IgError({ kind: "client_error", status: 400, detail: "no" });
        return { data: [{ name: metrics[0], values: [{ value: 1 }] }] };
      },
    };
    const result = await measureMedia(stub, token, R1, none);
    expect(result.outcome === "measured" && result.newlyRefused).toEqual([]);
    expect(result.outcome === "measured" && "reach" in result.values).toBe(false);
  });

  it("does not take the echo of its own request for a verdict (a message naming every metric asked)", async () => {
    fake.setFailure("insights:r1", "echo400");
    // The echo names every metric, so none is remembered; every single request echoes too, so the media is skipped.
    expect(await measureMedia(real(), token, R1, none)).toEqual({ outcome: "skipped", reason: "unmeasurable" });
  });

  it("does not take a message that LISTS the valid metrics for a verdict either", async () => {
    // `lists-valid` names the valid set: here the story's valid metrics, a superset of what is asked, so all are named: the probes decide.
    fake.setRefusal({ metric: "profile_visits", productType: "STORY", style: "lists-valid" });
    const result = await measureMedia(real(), token, S1, none);
    expect(result.outcome === "measured" && result.newlyRefused).toEqual(["profile_visits"]);
  });
});

describe("what ends a run is not swallowed", () => {
  const stubClient = (kind: IgErrorKind): InstagramClient => ({
    ...real(),
    async insights() {
      throw new IgError({ kind });
    },
  });
  for (const kind of ["token_invalid", "rate_limited", "instagram_unavailable"] as const) {
    it(`propagates ${kind}`, async () => {
      await expect(measureMedia(stubClient(kind), token, R1, none)).rejects.toMatchObject({ kind });
    });
  }

  it("propagates a failure halfway through the single-metric probes", async () => {
    let n = 0;
    const stub: InstagramClient = {
      ...real(),
      async insights(_t, _id, metrics) {
        n += 1;
        if (metrics.length > 1) throw new IgError({ kind: "invalid_parameter", status: 400, code: 100, detail: "(#100) bad" });
        if (n === 4) throw new IgError({ kind: "rate_limited", status: 400, code: 4 });
        return { data: [{ name: metrics[0], values: [{ value: 1 }] }] };
      },
    };
    await expect(measureMedia(stub, token, R1, none)).rejects.toMatchObject({ kind: "rate_limited" });
  });

  it("rethrows anything that is not an IgError (a bug is not a skipped media)", async () => {
    const stub: InstagramClient = {
      ...real(),
      async insights() {
        throw new RangeError("boom");
      },
    };
    await expect(measureMedia(stub, token, R1, none)).rejects.toThrow(RangeError);
  });
});

describe("the narrowing by name is a hint, not a verdict", () => {
  /** A stub whose multi-metric request fails with `message`, and whose narrowed and single requests answer by `rule`. */
  const stub = (message: string, rule: (metrics: readonly string[]) => IgError | null): { client: InstagramClient; asked: string[][] } => {
    const asked: string[][] = [];
    const client: InstagramClient = {
      ...real(),
      async insights(_t, _id, metrics) {
        asked.push([...metrics]);
        if (asked.length === 1) throw new IgError({ kind: "invalid_parameter", status: 400, code: 100, detail: message });
        const error = rule(metrics);
        if (error) throw error;
        return { data: metrics.map((name) => ({ name, values: [{ value: 7 }] })) };
      },
    };
    return { client, asked };
  };
  const bad = new IgError({ kind: "invalid_parameter", status: 400, code: 100, detail: "(#100) bad" });

  it("remembers the named metrics when the request without them answers (two requests)", async () => {
    const { client, asked } = stub("(#100) The following metrics are not available: [saved, shares].", () => null);
    const result = await measureMedia(client, token, R1, none);
    expect(result.outcome === "measured" && result.newlyRefused).toEqual(["saved", "shares"]);
    expect(asked).toHaveLength(2);
    expect(asked[1]).not.toContain("saved");
    expect(asked[1]).not.toContain("shares");
  });

  it("falls back to asking each alone when the narrowed request fails again (the message listed VALID metrics)", async () => {
    // The message lists `views` and `reach`, which are valid; the truly refused one is `saved`. The narrowed request still holds it and fails.
    const { client, asked } = stub("metric[0] must be one of the following values: views, reach", (metrics) => (metrics.includes("saved") ? bad : null));
    const result = await measureMedia(client, token, R1, none);
    expect(result.outcome === "measured" && result.newlyRefused).toEqual(["saved"]);
    expect(result.outcome === "measured" && "views" in result.values).toBe(true);
    expect(result.outcome === "measured" && "reach" in result.values).toBe(true);
    expect(asked.length).toBe(1 + 1 + 9);
  });

  it("matches whole metric names only: `views` is not found in `ig_reels_video_view_total_time` nor `likes` in `likes_total`", async () => {
    const { client } = stub("(#100) ig_reels_video_view_total_time and likes_total are bad", () => null);
    const result = await measureMedia(client, token, R1, none);
    // `ig_reels_video_view_total_time` is the only whole-word match.
    expect(result.outcome === "measured" && result.newlyRefused).toEqual(["ig_reels_video_view_total_time"]);
  });

  it("does not use naming when only one metric was asked (one request, then skipped, nothing remembered)", async () => {
    const { client, asked } = stub("(#100) views is bad", () => null);
    const result = await measureMedia(client, token, R1, new Set(METRICS_BY_PRODUCT_TYPE.REELS.filter((m) => m !== "views")));
    expect(result).toEqual({ outcome: "skipped", reason: "unmeasurable" });
    expect(asked).toEqual([["views"]]);
  });

  it("skips on code 10 met while narrowing, and while probing", async () => {
    const ten = new IgError({ kind: "not_enough_viewers", status: 400, code: 10 });
    expect(await measureMedia(stub("(#100) saved is bad", () => ten).client, token, S1, none)).toEqual({ outcome: "skipped", reason: "not_enough_viewers" });
    expect(await measureMedia(stub("(#100) nothing named", () => ten).client, token, S1, none)).toEqual({ outcome: "skipped", reason: "not_enough_viewers" });
  });
});

describe("values", () => {
  const answering = (data: unknown[]): InstagramClient => ({ ...real(), async insights() { return { data }; } });

  it("reads total_value.value before values[0].value", async () => {
    const result = await measureMedia(answering([{ name: "views", total_value: { value: 5 }, values: [{ value: 9 }] }, { name: "reach", values: [{ value: 3 }] }]), token, C1, none);
    expect(result.outcome === "measured" && result.values).toMatchObject({ views: 5, reach: 3 });
  });

  it("drops a value that is not a finite number ≥ 0 and counts it, keeps 0", async () => {
    const result = await measureMedia(
      answering([
        { name: "views", values: [{ value: -1 }] },
        { name: "reach", values: [{ value: "12" }] },
        { name: "saved", values: [{ value: null }] },
        { name: "shares", values: [{ value: 0 }] },
        { name: "comments", values: [{ value: true }] },
        { name: "likes", values: [{ value: Number.MAX_VALUE * 2 }] },
      ]),
      token,
      C1,
      none,
    );
    expect(result.outcome === "measured" && result.values["shares"]).toBe(0);
    expect(result.outcome === "measured" && result.droppedValues).toBe(5 - 1);
    expect(result.outcome === "measured" && "views" in result.values).toBe(false);
  });

  it("ignores a metric nobody asked for, and a malformed item", async () => {
    const result = await measureMedia(answering([{ name: "impressions", values: [{ value: 5 }] }, null, 7, { values: [] }, { name: "views", values: [] }]), token, C1, none);
    expect(result.outcome === "measured" && Object.keys(result.values).sort()).toEqual(["comments", "likes"]);
  });

  it("flattens an object value by lower-cased part, dropping a part that is not a number or has a bad name", async () => {
    const result = await measureMedia(answering([{ name: "navigation", total_value: { value: { TAP_FORWARD: 4, "bad name": 2, tap_back: -1, swipe: "x", exit: 1 } } }]), token, S1, none);
    expect(result.outcome === "measured" && result.values).toEqual({ navigation_tap_forward: 4, navigation_exit: 1, navigation: 5 });
    expect(result.outcome === "measured" && result.droppedValues).toBe(3);
  });

  it("records no navigation at all for an object with no usable part", async () => {
    const result = await measureMedia(answering([{ name: "navigation", total_value: { value: { a: "x" } } }]), token, S1, none);
    expect(result.outcome === "measured" && result.values).toEqual({});
  });

  it("answers no values for an empty data set, never zeros", async () => {
    expect(await measureMedia(answering([]), token, R1, none)).toEqual({ outcome: "measured", values: {}, newlyRefused: [], droppedValues: 0 });
  });
});
