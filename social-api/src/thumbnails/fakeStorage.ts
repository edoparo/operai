/**
 * Test double for `Storage` (specs/20261222-postforge T10): an in-memory bucket that records what was put and deleted, and can be made
 * to refuse a write. It lives beside the code it stands in for, and nothing in the service imports it.
 */

import { THUMBNAIL_URL_SECONDS, type PresignedGet, type Storage } from "../lib/storage";

export interface FakeStorage extends Storage {
  readonly objects: Map<string, { readonly body: Uint8Array; readonly contentType: string }>;
  readonly puts: string[];
  readonly deletes: string[];
  readonly mints: Array<{ readonly key: string; readonly contentType: string }>;
  /** Refuses the next `times` writes (default: every one until cleared with `0`). */
  failPuts(times?: number): void;
  /** Runs before every write: a test that must act between the fetch and the record (a disconnect) does it here. */
  beforePut: (() => Promise<void> | void) | null;
}

export function createFakeStorage(now: () => Date = () => new Date()): FakeStorage {
  const objects: FakeStorage["objects"] = new Map();
  const puts: string[] = [];
  const deletes: string[] = [];
  const mints: FakeStorage["mints"] = [];
  let failing = 0;
  const storage: FakeStorage = {
    objects,
    puts,
    deletes,
    mints,
    beforePut: null,
    failPuts(times = Number.POSITIVE_INFINITY) {
      failing = times;
    },
    async putObject(key, body, contentType) {
      if (storage.beforePut) await storage.beforePut();
      if (failing > 0) {
        failing -= 1;
        throw new Error("fake storage refuses the write");
      }
      puts.push(key);
      objects.set(key, { body: new Uint8Array(body), contentType });
    },
    async mintPresignedGet(key, contentType): Promise<PresignedGet> {
      mints.push({ key, contentType });
      const issued = now();
      return { url: `https://bucket.fake.test/${key}?response-content-type=${encodeURIComponent(contentType)}&expires=${THUMBNAIL_URL_SECONDS}`, expiresAt: new Date(issued.getTime() + THUMBNAIL_URL_SECONDS * 1000) };
    },
    async deleteObject(key) {
      deletes.push(key);
      objects.delete(key);
    },
  };
  return storage;
}
