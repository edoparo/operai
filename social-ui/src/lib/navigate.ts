/**
 * navigate — the one top-level navigation of social-ui: to Instagram's authorization page (design F3). A function of its own so a
 * test can see where the browser would be sent: `window.location.assign` cannot be observed under jsdom. It is a top-level
 * navigation, never a form post (the shell's CSP is `form-action 'self'`, plan § Connect an Instagram account, step 2).
 */
export function navigateTo(url: string): void {
  window.location.assign(url)
}
