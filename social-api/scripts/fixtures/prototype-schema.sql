-- The prototype's database as its migration 1 made it (read-only source of truth: the prototype's src/db.ts, MIGRATIONS[0]).
-- Used only by import-prototype.test.ts to build the throwaway fixture database `postforge_proto_test`. Never run against a real
-- database, and never edited to match the importer: the importer is written against THIS shape.
create table kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table ig_media (
  id text primary key,
  media_type text not null,            -- IMAGE | VIDEO | CAROUSEL_ALBUM
  media_product_type text not null,    -- FEED | REELS | STORY
  caption text,
  permalink text,
  thumbnail_url text,
  published_at timestamptz not null,
  first_seen_at timestamptz not null default now(),
  last_synced_at timestamptz
);
create index ig_media_published_idx on ig_media (published_at desc);

create table ig_media_snapshot (
  id bigserial primary key,
  media_id text not null references ig_media(id) on delete cascade,
  taken_at timestamptz not null default now(),
  metrics jsonb not null
);
create index ig_media_snapshot_media_idx on ig_media_snapshot (media_id, taken_at desc);

create table ig_account_snapshot (
  id bigserial primary key,
  taken_at timestamptz not null default now(),
  username text,
  followers_count integer,
  follows_count integer,
  media_count integer
);

create table sync_run (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  media_seen integer default 0,
  stories_seen integer default 0,
  snapshots integer default 0,
  error text
);
