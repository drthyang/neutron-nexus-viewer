// Where Open in NEBULA3D opens, and which origins its replies may come from.
//
// The viewer and NEBULA3D are deployed side by side on one site. That site
// moved from https://drthyang.github.io to https://drthyang.com, and GitHub
// now redirects the old address to the new one. A viewer that opened the old
// address got a tab on the new origin: it then dropped that tab's replies
// (they came from an origin it did not open) and never sent the volume, and
// NEBULA3D waited for it. So the viewer opens NEBULA3D on its own site, and
// takes a reply from the tab it opened on either of the site's two origins.
//
// Kept in its own module, apart from app.js, so it can be tested, and so a
// freshly deployed app.js never imports a name a cached older module lacks.

/** The site's origins, the current one first (the old one redirects to it). */
export const SITE_ORIGINS = ['https://drthyang.com', 'https://drthyang.github.io'];

/**
 * The NEBULA3D page Open in NEBULA3D opens, for a viewer at `here` (its
 * location.href) with the query string `search`: `?nebula3d=` when given (a
 * local dev server, resolved against `here`); else `/nebula3d/` on this
 * viewer's own origin when that is one of the site's, so the two tabs share an
 * origin and need no redirect; else on the site's current origin.
 */
export function nebula3dUrl(search, here) {
  const asked = new URLSearchParams(search).get('nebula3d');
  if (asked) return new URL(asked, here).href;
  const { origin } = new URL(here);
  return new URL('/nebula3d/', SITE_ORIGINS.includes(origin) ? origin : SITE_ORIGINS[0]).href;
}

/**
 * Whether a message from the NEBULA3D tab, posted from origin `from`, may be
 * taken by a hand-off that opened the tab at origin `opened`: the same origin,
 * or both of them the site's (the tab was redirected from one to the other).
 */
export function acceptsReplyFrom(from, opened) {
  return from === opened || (SITE_ORIGINS.includes(from) && SITE_ORIGINS.includes(opened));
}
