/**
 * Object storage for thumbnails (specs/20261222-postforge plan § Thumbnails; ADR 20261222-social-api-copies-a-third-party-cdn-thumbnail-…;
 * ADR 20260716-eu-object-storage-refund-attachments posture). The shape of activities-api's `src/lib/storage.ts`, reduced to the three
 * operations social-api has a use for: `putObject`, `mintPresignedGet`, `deleteObject`.
 *
 * social-api never proxies a stored file and never reads one back: bytes go IN once, by the sync run, under a key the server fixed, and
 * go OUT only by a 15-minute presigned GET whose response type is pinned to the type the copy verified (never the type the object
 * claims) and whose disposition is `inline`. The bucket is private; there is no other read path. A stored object is never decoded.
 *
 * `storage` is `null` when `SOCIAL_S3_*` is not configured: a run then copies no thumbnail and the thumbnail route answers 503
 * `storage_unconfigured`; everything else works. Callers ask `storageOrNull()` at the moment they need it, so a test can replace it
 * with `setStorageForTests`.
 */

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./env";
import { needsPathStyleAddressing } from "./s3Residency";

/** Seconds a presigned GET stays valid: a page of images loads lazily over minutes (AC-6.5). */
export const THUMBNAIL_URL_SECONDS = 15 * 60;

/** The key of a stored thumbnail: fixed by the server from the media's own id and a fresh uuid, never from anything Instagram sent. */
export const thumbnailKeyOf = (mediaId: string, uuid: string): string => `thumbnails/${mediaId}/${uuid}`;

export interface PresignedGet {
  readonly url: string;
  readonly expiresAt: Date;
}

export interface Storage {
  /** Stores `body` under `objectKey` with `contentType` (one of the four raster types the copy verified). */
  putObject(objectKey: string, body: Uint8Array, contentType: string): Promise<void>;
  /** `ResponseContentType` and `inline` are pinned in the signed URL, never taken from the object; valid `THUMBNAIL_URL_SECONDS`. */
  mintPresignedGet(objectKey: string, contentType: string): Promise<PresignedGet>;
  /** Succeeds when the object is already gone (S3 DELETE is idempotent). */
  deleteObject(objectKey: string): Promise<void>;
}

export function createStorage(deps: { client: S3Client; bucket: string; now?: () => Date }): Storage {
  const { client, bucket } = deps;
  const now = deps.now ?? (() => new Date());
  return {
    async putObject(objectKey, body, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: objectKey, Body: body, ContentType: contentType, ContentLength: body.byteLength }));
    },

    async mintPresignedGet(objectKey, contentType) {
      const issuedAt = now();
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({ Bucket: bucket, Key: objectKey, ResponseContentType: contentType, ResponseContentDisposition: "inline" }),
        { expiresIn: THUMBNAIL_URL_SECONDS, signingDate: issuedAt },
      );
      return { url, expiresAt: new Date(issuedAt.getTime() + THUMBNAIL_URL_SECONDS * 1000) };
    },

    async deleteObject(objectKey) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    },
  };
}

function wired(): Storage | null {
  if (!env.SOCIAL_S3_ENDPOINT || !env.SOCIAL_S3_BUCKET) return null;
  return createStorage({
    bucket: env.SOCIAL_S3_BUCKET,
    client: new S3Client({
      region: env.SOCIAL_S3_REGION!,
      endpoint: env.SOCIAL_S3_ENDPOINT,
      forcePathStyle: needsPathStyleAddressing(env.SOCIAL_S3_ENDPOINT),
      credentials: { accessKeyId: env.SOCIAL_S3_ACCESS_KEY_ID!, secretAccessKey: env.SOCIAL_S3_SECRET_ACCESS_KEY! },
    }),
  });
}

let current: Storage | null = wired();

/** The configured storage, or `null`: thumbnails are then skipped by a run and answered 503 by the route. */
export function storageOrNull(): Storage | null {
  return current;
}

/** Tests only: swap in a fake (or `null` to simulate an unconfigured service). Returns a function that puts the previous one back. */
export function setStorageForTests(storage: Storage | null): () => void {
  const previous = current;
  current = storage;
  return () => {
    current = previous;
  };
}
