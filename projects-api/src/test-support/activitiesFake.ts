/**
 * A fake activities-api `/system/v1/desk-tickets/*` (specs/20261221-service-desk-portal plan § activities-api), for the
 * service JWT only. Only `PUT {id}` for now: it creates (201, one `task_assigned`), replays the same content (200, nothing
 * written, nobody told) and answers one 409 `id_taken` for anything else under an id in use.
 *
 * `script` holds what happens to the next requests, one step each: a scripted answer, or an answer that never arrives
 * (`hang` until the caller's deadline, `broken` at once, `cut` after the status line, in the middle of the body), with or
 * without the write having happened.
 */

export type ActivitiesStep =
  | { readonly reply: { readonly status: number; readonly body?: unknown; readonly raw?: string } }
  | { readonly lost: "hang" | "broken" | "cut"; readonly written: boolean };

export interface ActivitiesRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: string;
  readonly contentType: string;
  readonly redirect: string | undefined;
  readonly rawBody: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: any;
}

export const activities = {
  requests: [] as ActivitiesRequest[],
  script: [] as ActivitiesStep[],
  /** By ticket id: the content the replay rule compares, and the ticket as answered. */
  tickets: new Map<string, { content: string; ticket: Record<string, unknown> }>(),
  /** The `task_assigned` notifications, one per creation. */
  assigned: [] as { ticketId: string; assigneeUserId: string }[],
};

export function resetActivitiesFake(): void {
  activities.requests = [];
  activities.script = [];
  activities.tickets = new Map();
  activities.assigned = [];
}

const uploadFor = (fileId: string) => ({
  fileId,
  url: "http://bucket.test/activities",
  fields: { key: `tasks/${fileId}` },
  expiresAt: "2026-12-23T10:01:00.000Z",
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function put(id: string, body: any): Response {
  // Neither the assignee nor the project's label is part of what a replay compares (plan § activities-api, `PUT`).
  const { assigneeUserId, projectLabel: _label, ...compared } = body;
  const content = JSON.stringify(compared);
  const uploads = (body.files ?? []).map((file: { fileId: string }) => uploadFor(file.fileId));
  const existing = activities.tickets.get(id);
  if (existing) {
    if (existing.content !== content) return Response.json({ status: 409, code: "id_taken" }, { status: 409 });
    return Response.json({ ticket: existing.ticket, uploads }, { status: 200 });
  }
  const ticket = {
    id,
    title: body.title,
    state: "open",
    createdAt: "2026-12-23T10:00:00.000Z",
    ownerGuestId: body.ownerGuestId,
    description: body.description && "text" in body.description ? { type: "doc", content: [] } : (body.description ?? null),
    files: [],
  };
  activities.tickets.set(id, { content, ticket });
  activities.assigned.push({ ticketId: id, assigneeUserId });
  return Response.json({ ticket, uploads }, { status: 201 });
}

export async function fakeActivities(url: URL, init: RequestInit | undefined, serviceJwt: string): Promise<Response> {
  const headers = new Headers(init?.headers);
  const rawBody = typeof init?.body === "string" ? init.body : "";
  const request: ActivitiesRequest = {
    method: init?.method ?? "GET",
    path: url.pathname,
    authorization: headers.get("Authorization") ?? "",
    contentType: headers.get("Content-Type") ?? "",
    redirect: init?.redirect,
    rawBody,
    body: rawBody ? JSON.parse(rawBody) : undefined,
  };
  activities.requests.push(request);

  const id = /^\/system\/v1\/desk-tickets\/([^/]+)$/.exec(url.pathname)?.[1];
  const serve = (): Response => {
    if (request.authorization !== `Bearer ${serviceJwt}`) return Response.json({ status: 401 }, { status: 401 });
    if (request.method === "PUT" && id !== undefined) return put(decodeURIComponent(id), request.body);
    return Response.json({ status: 404 }, { status: 404 });
  };

  const step = activities.script.shift();
  if (!step) return serve();
  if ("reply" in step) {
    const { status, body, raw } = step.reply;
    return raw !== undefined ? new Response(raw, { status }) : Response.json(body ?? { status }, { status });
  }
  if (step.written) serve();
  if (step.lost === "cut") {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"ticket":'));
        controller.error(new TypeError("The socket connection was closed unexpectedly"));
      },
    });
    return new Response(body, { status: 201 });
  }
  if (step.lost === "broken") throw new TypeError("The socket connection was closed unexpectedly");
  return new Promise<Response>((_resolve, reject) => {
    const signal = init?.signal;
    if (!signal) return reject(new Error("the fake activities-api was called without a deadline"));
    signal.addEventListener("abort", () => reject(signal.reason));
  });
}
