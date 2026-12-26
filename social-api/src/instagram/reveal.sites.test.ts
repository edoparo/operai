import { describe, expect, it } from "bun:test";
import { Glob } from "bun";

const withoutComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/**
 * `Secret.reveal()` has exactly two call sites in the service's own code (ADR 20261222-a-third-party-credential-…): the credential cipher and
 * the Instagram client's request builder. A new caller is a decision to review, not a convenience, so it fails here until this list is
 * changed on purpose.
 */
describe("Secret.reveal() call sites", () => {
  it("are the cipher and the Instagram request builder, and nothing else", async () => {
    const root = new URL("../", import.meta.url).pathname;
    const sites = new Set<string>();
    for await (const path of new Glob("**/*.ts").scan({ cwd: root })) {
      if (path.endsWith(".test.ts") || path.startsWith("lib/generated/")) continue;
      const source = await Bun.file(`${root}${path}`).text();
      // A comment that mentions `reveal()` is not a call.
      if (/\.reveal\(/.test(withoutComments(source))) sites.add(path);
    }
    expect([...sites].sort()).toEqual(["crypto/credentialCipher.ts", "instagram/request.ts"]);
  });

  it("is called in request.ts through one local helper", async () => {
    const source = await Bun.file(new URL("./request.ts", import.meta.url).pathname).text();
    expect(withoutComments(source).match(/\.reveal\(/g)).toHaveLength(1);
  });
});
