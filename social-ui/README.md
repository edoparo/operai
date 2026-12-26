# social-ui

Postforge — the suite's social accounts and Instagram metrics tool (specs/20261222-postforge). A Module Federation **remote**
(`@module-federation/vite`), mounted by the shell at the gated `/social/*` route (wired by the shell task T18); it owns no auth guard
and no chrome. Exposes `./App` and `./version`. Calls social-api through `shell/session` (`getSocialApiBaseUrl()`, no `VITE_*` of its own).

- Dev port **5188** (`pnpm dev` needs the shell's dev server for `shell/session` and `shell/tokens.css`); the e2e serves a built preview on **5189**.
- `@operai/ui` is a Module Federation singleton provided by the shell (`import: false`), linked as `link:../operai-ui` only so the plugin can read
  its exports; tsconfig `paths` and the vitest alias give types and tests the source (ADR 20261114-operai-ui-shared-singleton-provided-by-the-shell).
- Strings: `src/strings.ts` (`en` + `it: typeof en`); no inline copy, no `toLocale*` / `Intl.` (tests scan `src/`).
- Page states: `src/components/LoadState.tsx` binds `strings.common` and the `social-*` test ids to the library's `Loading`, `LoadFailure`,
  `PermissionDenied` and `Saved`.

```bash
pnpm install
pnpm lint
pnpm build   # tsc -b + vite build
pnpm test
```
