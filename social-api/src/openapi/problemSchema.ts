import { z } from "@hono/zod-openapi";

/** RFC 7807 problem with a stable `code` (AC-8.10): the one shape of every refusal, for the OpenAPI document. */
export const ProblemSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    detail: z.string(),
    instance: z.string(),
    code: z.string().openapi({ description: "Stable machine-readable code; the UI shows its own sentence for it." }),
  })
  .catchall(z.unknown())
  .openapi("Problem");

/** `responses` entries for the refusals a route can answer: status -> what it means (English, for operators). */
export const problemResponses = (refusals: Readonly<Record<number, string>>) =>
  Object.fromEntries(
    Object.entries(refusals).map(([status, description]) => [status, { content: { "application/json": { schema: ProblemSchema } }, description }]),
  );
