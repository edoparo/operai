/**
 * The cursor of `GET /v1/media`: the position after the last item of a page, `(publishedAt, id)`, as opaque base64url. Strict on the way
 * in: whatever is not exactly what `encodeCursor` makes is refused (400 `invalid_cursor`), so a hand-made cursor reaches no query.
 */

export interface MediaCursor {
  readonly publishedAt: Date;
  readonly id: string;
}

export const encodeCursor = (cursor: MediaCursor): string => Buffer.from(JSON.stringify([cursor.publishedAt.toISOString(), cursor.id])).toString("base64url");

export function decodeCursor(text: string): MediaCursor | null {
  if (!/^[A-Za-z0-9_-]{1,400}$/.test(text)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) return null;
  const [instant, id] = parsed as [unknown, unknown];
  if (typeof instant !== "string" || typeof id !== "string" || id.length === 0 || id.length > 64 || id.includes("\u0000")) return null;
  const publishedAt = new Date(instant);
  if (Number.isNaN(publishedAt.getTime()) || publishedAt.toISOString() !== instant) return null;
  const cursor = { publishedAt, id };
  return encodeCursor(cursor) === text ? cursor : null;
}
