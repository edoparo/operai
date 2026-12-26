// Test-only resolution stub for the `social/App` federated module (specs/20261222-postforge).
// Same rationale as accountingApp.tsx: vitest runs without the @module-federation/vite
// plugin, so the bare specifier is aliased here (vitest.config.ts) purely so Vite's
// import analysis can resolve it before a test's `vi.mock('social/App', factory)`
// takes over. Never rendered.
export default function SocialAppResolutionStub() {
  return null
}
