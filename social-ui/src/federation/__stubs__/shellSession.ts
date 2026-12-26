// Test-only resolution stub for the `shell/session` federated module
// (specs/20261222-postforge). vitest.config.ts aliases the specifier here so Vite's import
// analysis can resolve it; every test that relies on shell/session overrides
// these exports with vi.mock. In production the specifier resolves through
// @module-federation/vite (vite.config.ts `remotes`).
export const useSession = () => ({ data: null })
export const apiFetch = async (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init)
export const getSocialApiBaseUrl = () => ''
