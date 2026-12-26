/**
 * Structural checks of the `social` catalog constant (specs/20261222-postforge —
 * AC-8.1; plan § Shape). The registration path and the role grants are covered by
 * `../seed.test.ts`.
 */

import { describe, expect, test } from "bun:test";
import { DIRECTORY_GATE_PERMISSIONS } from "../directory.routes";
import { HOLDERS_GATE_PERMISSIONS } from "../holders.routes";
import { SOCIAL_APP_ID, SOCIAL_CATALOG } from "./social";

const pairsOf = () => SOCIAL_CATALOG.resources.flatMap((r) => r.actions.map((a) => `${r.key}:${a.key}`));

describe("SOCIAL_CATALOG (specs/20261222-postforge)", () => {
  test("declares appId `social`", () => {
    expect(SOCIAL_APP_ID).toBe("social");
    expect(SOCIAL_CATALOG.appId).toBe("social");
  });

  test("declares exactly `social:access`, `content:manage` and `account:manage` (AC-8.1)", () => {
    expect(pairsOf().sort()).toEqual(["account:manage", "content:manage", "social:access"]);
  });

  test("each of the three is global: no supported condition at all (AC-8.1)", () => {
    for (const resource of SOCIAL_CATALOG.resources) {
      for (const action of resource.actions) {
        expect(action.supportedConditions).toEqual([]);
      }
    }
  });

  test("none of them opens the user directory or the holders listing: their audience does not widen (ADR 20261104-user-directory-gate-meetings-access)", () => {
    const social = new Set(pairsOf());
    for (const gate of [DIRECTORY_GATE_PERMISSIONS, HOLDERS_GATE_PERMISSIONS]) {
      expect(gate.filter((g) => social.has(`${g.resource}:${g.action}`))).toEqual([]);
    }
  });
});
