/**
 * The Postforge (social accounts and Instagram metrics) declared permission
 * catalog (specs/20261222-postforge — AC-8.1, AC-8.2; ledger D12).
 *
 * Mirrors `catalogs/letterheads.ts`'s shape: a plain constant describing the
 * (resource, action, supportedConditions) surface `social-api` enforces
 * server-side. `../seed.ts`'s `seedSocialCatalog` registers it via
 * `upsertAppCatalog` (one full-replace upsert per `appId`).
 *
 * Three resources, every one global (no supported condition: a social account
 * belongs to no legal entity, so there is nothing to scope by):
 *   - the app-access resource (`social`) — `access`. Gates the tool and is the
 *     whole read capability. `social` is registered ONLY here, never also through
 *     `SUITE_APPS` (a second full-replace registration would prune it), and is in
 *     `ALL_APP_IDS` so `admin` gets its `access` rule.
 *   - `content` — `manage`: create and change what is published. Declared now so
 *     the seed is complete; the first consumer is the follow-up spec (AC-8.1).
 *   - `account` — `manage`: connect, reconnect, disconnect and re-assign the
 *     social accounts and manage brands. Held by `admin` only.
 *
 * The resolver, the shell's permission hints and `DIRECTORY_GATE_PERMISSIONS`
 * match grants by `(resource, action)` without the app id, so `social`,
 * `content` and `account` must stay unique across catalogs
 * (`uniqueResourceKeys.test.ts`). None of the three is in
 * `DIRECTORY_GATE_PERMISSIONS` or `HOLDERS_GATE_PERMISSIONS`: the user
 * directory's audience does not widen.
 *
 * Declaration only: the role grants are `seedSocialGrants`, a separate step.
 */

import type { AppCatalogInput } from "../catalog";

/** The Postforge tool's app id across the Operai suite catalog/role system. */
export const SOCIAL_APP_ID = "social";

export const SOCIAL_CATALOG: AppCatalogInput = {
  appId: SOCIAL_APP_ID,
  resources: [
    {
      key: SOCIAL_APP_ID,
      label: "Postforge",
      actions: [{ key: "access", label: "Access", supportedConditions: [] }],
    },
    {
      key: "content",
      label: "Content",
      actions: [{ key: "manage", label: "Manage content", supportedConditions: [] }],
    },
    {
      key: "account",
      label: "Social accounts",
      actions: [{ key: "manage", label: "Manage brands and social accounts", supportedConditions: [] }],
    },
  ],
};
