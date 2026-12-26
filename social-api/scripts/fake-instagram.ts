/**
 * `bun run fake:instagram` (specs/20261222-postforge T5): the fake Instagram of test-support/fakeInstagram.ts as a standalone server,
 * for the dev stack (`SOCIAL_INSTAGRAM_MODE=fake`, `SOCIAL_FAKE_INSTAGRAM_URL=http://127.0.0.1:4999`) and the e2e. 127.0.0.1 only.
 *
 * `FAKE_INSTAGRAM_PORT` overrides the port (4999 by default; 0 = any free port). The first line it prints is the origin it serves.
 */

import { startFakeInstagram } from "../test-support/fakeInstagram";

const raw = process.env["FAKE_INSTAGRAM_PORT"];
const port = raw === undefined || raw === "" ? 4999 : Number(raw);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error("FAKE_INSTAGRAM_PORT must be an integer from 0 to 65535");
  process.exit(1);
}

const fake = startFakeInstagram({ port });
console.log(`fake instagram on ${fake.url}`);

const stop = () => {
  fake.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
