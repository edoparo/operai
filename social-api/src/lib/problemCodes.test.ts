import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { PROBLEM_CODES } from "./problemCodes";

/** Every non-test source file under src/ that can raise a Problem (env.ts's `code: "custom"` is a zod issue, not a Problem). */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "generated" ? [] : sources(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) && name !== "env.ts" ? [path] : [];
  });
}

describe("problemCodes (AC-8.10, AC-10.2)", () => {
  const listed = new Set<string>(PROBLEM_CODES);

  it("lists every code a source file raises: no `code: \"…\"` outside the list", () => {
    const unlisted: string[] = [];
    for (const file of sources(join(import.meta.dir, ".."))) {
      if (file.endsWith("problemCodes.ts")) continue;
      for (const match of readFileSync(file, "utf8").matchAll(/\bcode:\s*"([a-z0-9_]+)"/g)) {
        if (!listed.has(match[1]!)) unlisted.push(`${file}: ${match[1]}`);
      }
    }
    expect(unlisted).toEqual([]);
  });

  it("finds codes at all (the scan itself works)", () => {
    const found = new Set<string>();
    for (const file of sources(join(import.meta.dir, ".."))) {
      for (const match of readFileSync(file, "utf8").matchAll(/\bcode:\s*"([a-z0-9_]+)"/g)) found.add(match[1]!);
    }
    for (const code of ["forbidden", "authz_unavailable", "account_manage_required", "payload_too_large", "unauthorized"]) expect(found.has(code)).toBe(true);
  });

  it("has no duplicate and only snake_case words", () => {
    expect(new Set(PROBLEM_CODES).size).toBe(PROBLEM_CODES.length);
    for (const code of PROBLEM_CODES) expect(code).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });
});
