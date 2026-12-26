/**
 * The bucket client (specs/20261222-postforge T10; AC-6.5; ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-…): what a
 * presigned link says (15 minutes, the verified type pinned, inline), offline; and, when the local MinIO of compose is up, the same
 * against a real bucket: the link serves the object with the PINNED type, an expired one is refused, a deleted object is gone. Objects use a
 * key prefix of their own (`thumbnails/test-<uuid>/`) and are deleted in `finally`.
 */
import { S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it } from "bun:test";
import { createStorage, thumbnailKeyOf, THUMBNAIL_URL_SECONDS } from "./storage";

const ENDPOINT = "http://localhost:9000";
const BUCKET = process.env["SOCIAL_TEST_S3_BUCKET"] ?? "social";
const client = new S3Client({ region: "us-east-1", endpoint: ENDPOINT, forcePathStyle: true, credentials: { accessKeyId: "minioadmin", secretAccessKey: "minioadmin" } });

describe("a thumbnail's key and link, offline", () => {
  it("keeps the key under thumbnails/<mediaId>/<uuid>", () => {
    expect(thumbnailKeyOf("media-1", "u-1")).toBe("thumbnails/media-1/u-1");
  });

  it("is signed for 15 minutes from the instant it is issued, with the type pinned and inline disposition", async () => {
    const issued = new Date("2026-12-23T10:00:00.000Z");
    const storage = createStorage({ client, bucket: BUCKET, now: () => issued });
    const { url, expiresAt } = await storage.mintPresignedGet("thumbnails/m/u", "image/png");
    const parsed = new URL(url);
    expect(THUMBNAIL_URL_SECONDS).toBe(900);
    expect(parsed.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(parsed.searchParams.get("X-Amz-Date")).toBe("20261223T100000Z");
    expect(parsed.searchParams.get("response-content-type")).toBe("image/png");
    expect(parsed.searchParams.get("response-content-disposition")).toBe("inline");
    expect(parsed.searchParams.has("X-Amz-Signature")).toBe(true);
    expect(parsed.pathname).toBe(`/${BUCKET}/thumbnails/m/u`);
    expect(expiresAt.toISOString()).toBe("2026-12-23T10:15:00.000Z");
  });
});

async function minioIsUp(): Promise<boolean> {
  try {
    return (await fetch(`${ENDPOINT}/minio/health/live`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}
const up = await minioIsUp();

describe.skipIf(!up)("against the local MinIO (compose `minio`, bucket `social`)", () => {
  const prefix = `thumbnails/test-${crypto.randomUUID()}`;
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  it("stores an object and serves it by a link with the pinned type, then refuses an expired link and a deleted object", async () => {
    const storage = createStorage({ client, bucket: BUCKET });
    const key = `${prefix}/a`;
    try {
      // Stored as a JPEG; the link pins PNG: what the browser is told is the link's type, never the object's own.
      await storage.putObject(key, PNG, "image/jpeg");
      const { url } = await storage.mintPresignedGet(key, "image/png");
      const served = await fetch(url);
      expect(served.status).toBe(200);
      expect(served.headers.get("content-type")).toBe("image/png");
      expect(served.headers.get("content-disposition")).toBe("inline");
      expect(Array.from(new Uint8Array(await served.arrayBuffer()))).toEqual(Array.from(PNG));

      // A link issued 16 minutes ago has lived out its 15.
      const stale = await createStorage({ client, bucket: BUCKET, now: () => new Date(Date.now() - 16 * 60_000) }).mintPresignedGet(key, "image/png");
      expect((await fetch(stale.url)).status).toBe(403);
      // A link of this key does not open another key.
      const tampered = new URL(url);
      tampered.pathname = `/${BUCKET}/${prefix}/b`;
      expect((await fetch(tampered)).status).toBe(403);
      // And a link with the type changed is not the signed one.
      const retyped = new URL(url);
      retyped.searchParams.set("response-content-type", "text/html");
      expect((await fetch(retyped)).status).toBe(403);
    } finally {
      await storage.deleteObject(key);
    }
    expect((await fetch((await storage.mintPresignedGet(key, "image/png")).url)).status).toBe(404);
  });

  it("deletes an object that is not there without failing (S3 delete is idempotent)", async () => {
    await createStorage({ client, bucket: BUCKET }).deleteObject(`${prefix}/never-existed`);
  });
});
