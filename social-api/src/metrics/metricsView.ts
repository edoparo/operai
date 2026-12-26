/**
 * The read model of the Metrics page (specs/20261222-postforge plan § Metrics page figures): every figure is computed here, over one
 * read of the account's media and snapshots, at ONE `asOf`, and returned by `GET /v1/accounts/{id}/metrics`. Pure functions where the
 * rule is (`kpis`, `rates`, `viewsChange`, `diagnosis`, `notes`); this module reads and assembles.
 */

import { loadAccountView, type AccountView } from "../accounts/accountView";
import { db } from "../lib/db";
import { storageOrNull, type Storage } from "../lib/storage";
import { thumbnailLink, type ThumbnailLink } from "../thumbnails/thumbnailLink";
import { numericMetrics } from "./counts";
import { judgePeriod, type Diagnosis, type MediaFact } from "./diagnosis";
import { followersKpi, kpiFrom, savesSharesSum, viewsSum, type FollowersKpi, type Sum } from "./kpis";
import { captionFirstLine, rowNotes, safePermalink, typeGroupOf, type RowNotes, type TypeGroup } from "./notes";
import { periodFrom, type PeriodDays } from "./period";
import { rowRates, type RowRates } from "./rates";
import { viewsChange, VIEWS_CHANGE_BASELINE_HOURS, type ViewsChange } from "./viewsChange";

export interface RawMediaRow {
  readonly id: string;
  readonly mediaType: string;
  readonly productType: string;
  readonly caption: string | null;
  readonly permalink: string | null;
  readonly publishedAt: Date;
  readonly storyEndedAt: Date | null;
  readonly thumbnailKey: string | null;
  readonly thumbnailType: string | null;
  readonly latestAt: Date | null;
  readonly latestMetrics: unknown;
  readonly baseAt: Date | null;
  readonly baseMetrics: unknown;
}

export interface MetricsRowView {
  readonly id: string;
  readonly mediaType: string;
  readonly productType: string;
  readonly typeGroup: TypeGroup;
  readonly publishedAt: string;
  readonly caption: string | null;
  readonly captionFirstLine: string | null;
  readonly permalink: string | null;
  readonly thumbnail: ThumbnailLink | null;
  readonly latest: { readonly takenAt: string; readonly metrics: Record<string, number> } | null;
  readonly viewsChange: ViewsChange | null;
  readonly rates: RowRates;
  readonly diagnosis: Diagnosis;
  readonly notes: RowNotes;
}

export interface MetricsViewData {
  readonly asOf: string;
  readonly periodDays: PeriodDays;
  readonly periodFrom: string;
  readonly account: AccountView;
  readonly kpis: { readonly followers: FollowersKpi; readonly views7d: Sum; readonly savesShares7d: Sum };
  readonly media: MetricsRowView[];
}

/**
 * The account's media published after `after`, newest first, each with its latest snapshot and the latest snapshot taken at least 20
 * hours before that one (two lateral lookups on `media_snapshot(mediaId, takenAt desc)`): one statement, so a read of thousands of media
 * with their snapshot history never loads a snapshot it does not use.
 */
export async function loadMediaRows(accountId: string, after: Date): Promise<RawMediaRow[]> {
  return db.$queryRaw<RawMediaRow[]>`
    SELECT m.id, m."mediaType", m."productType", m.caption, m.permalink, m."publishedAt", m."storyEndedAt", m."thumbnailKey", m."thumbnailType",
           l."takenAt" AS "latestAt", l.metrics AS "latestMetrics", b."takenAt" AS "baseAt", b.metrics AS "baseMetrics"
    FROM media m
    LEFT JOIN LATERAL (
      SELECT s."takenAt", s.metrics FROM media_snapshot s WHERE s."mediaId" = m.id ORDER BY s."takenAt" DESC, s.id DESC LIMIT 1
    ) l ON true
    LEFT JOIN LATERAL (
      SELECT s."takenAt", s.metrics FROM media_snapshot s
      WHERE s."mediaId" = m.id AND l."takenAt" IS NOT NULL AND s."takenAt" <= l."takenAt" - (${VIEWS_CHANGE_BASELINE_HOURS} * interval '1 hour')
      ORDER BY s."takenAt" DESC, s.id DESC LIMIT 1
    ) b ON true
    WHERE m."accountId" = ${accountId} AND m."publishedAt" > ${after}
    ORDER BY m."publishedAt" DESC, m.id DESC`;
}

export const factOf = (raw: RawMediaRow): MediaFact => ({
  id: raw.id,
  productType: raw.productType,
  publishedAt: raw.publishedAt,
  storyEndedAt: raw.storyEndedAt,
  latest: raw.latestAt === null ? null : { takenAt: raw.latestAt, metrics: numericMetrics(raw.latestMetrics) },
});

/** Rows without thumbnails: the pure assembly, at `asOf`, of the media published in the period. */
export function buildRows(raws: readonly RawMediaRow[], asOf: Date, periodDays: number): Array<Omit<MetricsRowView, "thumbnail">> {
  const facts = raws.map(factOf);
  const diagnoses = judgePeriod(facts, asOf, periodDays);
  return raws.map((raw, index) => {
    const fact = facts[index]!;
    const baseline = raw.baseAt === null ? null : { takenAt: raw.baseAt, metrics: numericMetrics(raw.baseMetrics) };
    return {
      id: raw.id,
      mediaType: raw.mediaType,
      productType: raw.productType,
      typeGroup: typeGroupOf(raw.productType),
      publishedAt: raw.publishedAt.toISOString(),
      caption: raw.caption,
      captionFirstLine: captionFirstLine(raw.caption),
      permalink: safePermalink(raw.permalink),
      latest: fact.latest === null ? null : { takenAt: fact.latest.takenAt.toISOString(), metrics: fact.latest.metrics },
      viewsChange: viewsChange(fact.latest, baseline),
      rates: rowRates(fact.latest?.metrics ?? null),
      // Every raw row is inside the period, so each has a diagnosis.
      diagnosis: diagnoses.get(raw.id)!,
      notes: rowNotes(fact, raw.mediaType, asOf),
    };
  });
}

/** Presigned links for the rows that have a stored copy; no bucket, or a failed signing, is the placeholder, never a failed page. */
export async function thumbnailsFor(storage: Storage | null, raws: readonly Pick<RawMediaRow, "thumbnailKey" | "thumbnailType">[]): Promise<Array<ThumbnailLink | null>> {
  if (storage === null) return raws.map(() => null);
  let failed = false;
  const links = await Promise.all(
    raws.map(async (raw) => {
      try {
        return await thumbnailLink(storage, raw);
      } catch {
        failed = true;
        return null;
      }
    }),
  );
  if (failed) console.warn("[metrics] a thumbnail link could not be made; the row shows its placeholder");
  return links;
}

/** The newest snapshot with a follower count, and the newest such snapshot taken at or before `asOf − 7 days`. */
async function loadFollowers(accountId: string, asOf: Date): Promise<FollowersKpi> {
  const where = { accountId, followersCount: { not: null } } as const;
  const select = { id: true, takenAt: true, followersCount: true } as const;
  const orderBy = [{ takenAt: "desc" }, { id: "desc" }] as const;
  const [latest, baseline] = await Promise.all([
    db.accountSnapshot.findFirst({ where, select, orderBy: [...orderBy] }),
    db.accountSnapshot.findFirst({ where: { ...where, takenAt: { lte: kpiFrom(asOf) } }, select, orderBy: [...orderBy] }),
  ]);
  const own = (row: typeof latest) => (row === null || row.followersCount === null ? null : { id: row.id, takenAt: row.takenAt, followersCount: row.followersCount });
  return followersKpi(own(latest), own(baseline));
}

/** `null` when there is no such account. One `asOf` for every window of the answer. */
export async function loadMetrics(accountId: string, periodDays: PeriodDays, asOf: Date): Promise<MetricsViewData | null> {
  const account = await loadAccountView(accountId);
  if (account === null) return null;
  const from = periodFrom(asOf, periodDays);

  const [raws, week, followers] = await Promise.all([loadMediaRows(accountId, from), loadMediaRows(accountId, kpiFrom(asOf)), loadFollowers(accountId, asOf)]);
  const rows = buildRows(raws, asOf, periodDays);
  const links = await thumbnailsFor(storageOrNull(), raws);

  const sevenDay = week.map((raw) => ({ latestMetrics: raw.latestAt === null ? null : numericMetrics(raw.latestMetrics) }));
  return {
    asOf: asOf.toISOString(),
    periodDays,
    periodFrom: from.toISOString(),
    account,
    kpis: { followers, views7d: viewsSum(sevenDay), savesShares7d: savesSharesSum(sevenDay) },
    media: rows.map((row, index) => ({ ...row, thumbnail: links[index] ?? null })),
  };
}
