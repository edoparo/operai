-- CreateTable
CREATE TABLE "brand" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "archivedAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social_account" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "platformAccountId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "disconnectCode" TEXT,
    "lastErrorCode" TEXT,
    "lastErrorAt" TIMESTAMPTZ(3),
    "nextSyncAt" TIMESTAMPTZ(3) NOT NULL,
    "leaseUntil" TIMESTAMPTZ(3),
    "leaseRunId" TEXT,
    "connectedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "social_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social_credential" (
    "accountId" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL,
    "iv" BYTEA NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "generation" INTEGER NOT NULL,
    "obtainedAt" TIMESTAMPTZ(3) NOT NULL,
    "refreshedAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "social_credential_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "connect_attempt" (
    "stateHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "brandId" TEXT,
    "accountId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "connect_attempt_pkey" PRIMARY KEY ("stateHash")
);

-- CreateTable
CREATE TABLE "media" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "platformMediaId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "productType" TEXT NOT NULL,
    "caption" TEXT,
    "permalink" TEXT,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL,
    "firstSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "lastMeasuredAt" TIMESTAMPTZ(3),
    "storyEndedAt" TIMESTAMPTZ(3),
    "thumbnailKey" TEXT,
    "thumbnailType" TEXT,
    "thumbnailBytes" INTEGER,
    "thumbnailStoredAt" TIMESTAMPTZ(3),
    "thumbnailLastError" TEXT,
    "thumbnailLastAttemptAt" TIMESTAMPTZ(3),
    "importedFrom" TEXT,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_run" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "requestedBy" TEXT,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "endedAt" TIMESTAMPTZ(3),
    "outcome" TEXT,
    "mediaSeen" INTEGER,
    "storiesSeen" INTEGER,
    "snapshotsWritten" INTEGER,
    "mediaSkipped" INTEGER,
    "thumbnailsStored" INTEGER,
    "warningCode" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "importSourceId" TEXT,

    CONSTRAINT "sync_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_snapshot" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "metrics" JSONB NOT NULL,
    "runId" TEXT,
    "importSourceId" TEXT,

    CONSTRAINT "media_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_snapshot" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "takenAt" TIMESTAMPTZ(3) NOT NULL,
    "username" TEXT,
    "followersCount" INTEGER,
    "followsCount" INTEGER,
    "mediaCount" INTEGER,
    "runId" TEXT,
    "importSourceId" TEXT,

    CONSTRAINT "account_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refused_metric" (
    "accountId" TEXT NOT NULL,
    "productType" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "refusedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refused_metric_pkey" PRIMARY KEY ("accountId","productType","metric")
);

-- CreateIndex
CREATE UNIQUE INDEX "social_account_platform_platformAccountId_key" ON "social_account"("platform", "platformAccountId");

-- CreateIndex
CREATE INDEX "media_account_published" ON "media"("accountId", "publishedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "media_accountId_platformMediaId_key" ON "media"("accountId", "platformMediaId");

-- CreateIndex
CREATE UNIQUE INDEX "sync_run_importSourceId_key" ON "sync_run"("importSourceId");

-- CreateIndex
CREATE INDEX "sync_run_account_started" ON "sync_run"("accountId", "startedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "media_snapshot_importSourceId_key" ON "media_snapshot"("importSourceId");

-- CreateIndex
CREATE INDEX "media_snapshot_media_taken" ON "media_snapshot"("mediaId", "takenAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "account_snapshot_importSourceId_key" ON "account_snapshot"("importSourceId");

-- CreateIndex
CREATE INDEX "account_snapshot_account_taken" ON "account_snapshot"("accountId", "takenAt" DESC);

-- AddForeignKey
ALTER TABLE "social_account" ADD CONSTRAINT "social_account_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_credential" ADD CONSTRAINT "social_credential_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "social_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "connect_attempt" ADD CONSTRAINT "connect_attempt_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "connect_attempt" ADD CONSTRAINT "connect_attempt_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "social_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media" ADD CONSTRAINT "media_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "social_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_run" ADD CONSTRAINT "sync_run_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "social_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_snapshot" ADD CONSTRAINT "media_snapshot_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_snapshot" ADD CONSTRAINT "media_snapshot_runId_fkey" FOREIGN KEY ("runId") REFERENCES "sync_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_snapshot" ADD CONSTRAINT "account_snapshot_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "social_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_snapshot" ADD CONSTRAINT "account_snapshot_runId_fkey" FOREIGN KEY ("runId") REFERENCES "sync_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refused_metric" ADD CONSTRAINT "refused_metric_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "social_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ═══ Raw SQL: what Prisma cannot express (specs/20261222-postforge plan.md § Data model) ══════════════════════════════════════════
-- Proved by src/db.constraints.test.ts and src/lib/db.immutability.test.ts. A migration any database has applied is never edited.

-- ─── brand: a label for whose voice an account speaks (AC-1.1) ───────────────────────────────────────────────────────────────────
ALTER TABLE "brand" ADD CONSTRAINT "brand_name_shape" CHECK ("name" = btrim("name") AND char_length("name") BETWEEN 1 AND 80);
-- Set by the app (the case-insensitive key); the CHECK keeps it honest.
ALTER TABLE "brand" ADD CONSTRAINT "brand_namekey_shape" CHECK ("nameKey" = lower("name"));
-- AC-1.1: arbitrates two concurrent creates; an archived brand's name can be reused.
CREATE UNIQUE INDEX "brand_name_live" ON "brand" ("nameKey") WHERE "archivedAt" IS NULL;

-- ─── social_account: platform is a value, not a shape (AC-1.4) ───────────────────────────────────────────────────────────────────
ALTER TABLE "social_account" ADD CONSTRAINT "social_account_platform" CHECK ("platform" IN ('instagram'));
ALTER TABLE "social_account" ADD CONSTRAINT "social_account_disconnect_code" CHECK ("disconnectCode" IN ('token_invalid', 'disconnected_by_user'));
-- The lease is a pair: both set (a run holds it) or both null (R-B2).
ALTER TABLE "social_account" ADD CONSTRAINT "social_account_lease_pair" CHECK (("leaseUntil" IS NULL) = ("leaseRunId" IS NULL));

-- ─── social_credential: the stored secret, apart from the account (AC-3.4) ───────────────────────────────────────────────────────
ALTER TABLE "social_credential" ADD CONSTRAINT "social_credential_key_version" CHECK ("keyVersion" > 0);
ALTER TABLE "social_credential" ADD CONSTRAINT "social_credential_iv_length" CHECK (octet_length("iv") = 12);

-- ─── connect_attempt: one started connect, single use, bound to the person who started it (AC-2.7) ───────────────────────────────
ALTER TABLE "connect_attempt" ADD CONSTRAINT "connect_attempt_platform" CHECK ("platform" IN ('instagram'));
ALTER TABLE "connect_attempt" ADD CONSTRAINT "connect_attempt_purpose" CHECK ("purpose" IN ('connect', 'reconnect'));
ALTER TABLE "connect_attempt" ADD CONSTRAINT "connect_attempt_connect_shape" CHECK (("purpose" = 'connect') = ("brandId" IS NOT NULL AND "accountId" IS NULL));
ALTER TABLE "connect_attempt" ADD CONSTRAINT "connect_attempt_reconnect_shape" CHECK (("purpose" = 'reconnect') = ("accountId" IS NOT NULL AND "brandId" IS NULL));

-- ─── media: a published item as the platform reports it ──────────────────────────────────────────────────────────────────────────
-- The platform's own words (IMAGE, VIDEO, CAROUSEL_ALBUM / FEED, REELS, STORY), never a closed list of ours.
ALTER TABLE "media" ADD CONSTRAINT "media_type_words" CHECK ("mediaType" ~ '^[A-Z_]{1,32}$' AND "productType" ~ '^[A-Z_]{1,32}$');
-- A permalink is rendered as a link: only an instagram.com address may ever be stored (stored XSS through a `javascript:` permalink).
ALTER TABLE "media" ADD CONSTRAINT "media_permalink_host" CHECK ("permalink" IS NULL OR "permalink" LIKE 'https://www.instagram.com/%');
ALTER TABLE "media" ADD CONSTRAINT "media_thumbnail_pair" CHECK (("thumbnailKey" IS NULL) = ("thumbnailType" IS NULL));
ALTER TABLE "media" ADD CONSTRAINT "media_thumbnail_type" CHECK ("thumbnailType" IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp'));

-- ─── sync_run ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE "sync_run" ADD CONSTRAINT "sync_run_trigger" CHECK ("trigger" IN ('scheduled', 'manual', 'import'));
-- 'running' and 'interrupted' are derived on read from the account's live lease (R-B2), never written.
ALTER TABLE "sync_run" ADD CONSTRAINT "sync_run_outcome" CHECK ("outcome" IN ('ok', 'failed'));
ALTER TABLE "sync_run" ADD CONSTRAINT "sync_run_open_or_ended" CHECK (("endedAt" IS NULL) = ("outcome" IS NULL));
ALTER TABLE "sync_run" ADD CONSTRAINT "sync_run_error_message_length" CHECK (char_length("errorMessage") <= 300);

-- ─── media_snapshot / account_snapshot: append-only, enforced in the database (AC-4.3) ─────────────────────────────────────────────
-- { "<platform metric name>": number }; the 64-key bound and the names are validated in code.
ALTER TABLE "media_snapshot" ADD CONSTRAINT "media_snapshot_metrics_object" CHECK (jsonb_typeof("metrics") = 'object');

-- A measurement is never changed or removed: every row of both tables is unmodifiable and undeletable, in addition to the absence of
-- any route that would try (the refund_audit_entry / letterhead_version pattern; never add an UPDATE or DELETE path). TRUNCATE is not
-- blocked, so tests clean with TRUNCATE ... CASCADE; no foreign key is ON DELETE SET NULL, which would be an UPDATE the trigger aborts.
CREATE FUNCTION media_snapshot_immutable() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'media_snapshot rows are append-only and cannot be updated or deleted (id=%)', OLD.id
    USING ERRCODE = 'raise_exception';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER media_snapshot_no_update
BEFORE UPDATE ON "media_snapshot"
FOR EACH ROW EXECUTE FUNCTION media_snapshot_immutable();

CREATE TRIGGER media_snapshot_no_delete
BEFORE DELETE ON "media_snapshot"
FOR EACH ROW EXECUTE FUNCTION media_snapshot_immutable();

CREATE FUNCTION account_snapshot_immutable() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'account_snapshot rows are append-only and cannot be updated or deleted (id=%)', OLD.id
    USING ERRCODE = 'raise_exception';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER account_snapshot_no_update
BEFORE UPDATE ON "account_snapshot"
FOR EACH ROW EXECUTE FUNCTION account_snapshot_immutable();

CREATE TRIGGER account_snapshot_no_delete
BEFORE DELETE ON "account_snapshot"
FOR EACH ROW EXECUTE FUNCTION account_snapshot_immutable();
