/**
 * The Instagram authorize URL (specs/20261222-postforge plan § Connect an Instagram account, step 1; AC-2.1): built on the server, from
 * constants and configuration only. `redirect_uri` is `INSTAGRAM_REDIRECT_URI` and never a value from the client (no open redirect);
 * `scope` is exactly the two permissions of Postforge and nothing else; `force_reauth` makes the person pick the Instagram account on
 * purpose (it reduces, and does not replace, the account check at the return, AC-2.4).
 */

export const INSTAGRAM_SCOPES = ["instagram_business_basic", "instagram_business_manage_insights"] as const;

export interface AuthorizeUrlInit {
  /** `InstagramEndpoints.www`: `https://www.instagram.com`, or the fake's origin in fake mode. */
  readonly www: string;
  readonly appId: string;
  readonly redirectUri: string;
  readonly state: string;
}

export function authorizeUrl(init: AuthorizeUrlInit): string {
  const url = new URL(`${init.www}/oauth/authorize`);
  url.searchParams.set("client_id", init.appId);
  url.searchParams.set("redirect_uri", init.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", INSTAGRAM_SCOPES.join(","));
  url.searchParams.set("state", init.state);
  url.searchParams.set("force_reauth", "true");
  return url.toString();
}
