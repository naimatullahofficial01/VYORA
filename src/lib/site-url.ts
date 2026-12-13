import { headers } from "next/headers";

const FALLBACK_SITE_URL = "http://localhost:4000";

/**
 * Resolves the public base URL. Prefers the request headers, falls back to an
 * explicit override, and finally to localhost so helpers like the sitemap and
 * robots files can also be invoked outside a Next request scope (e.g. in
 * verification scripts).
 */
export async function getSiteUrl() {
  try {
    const headerList = await headers();
    const host =
      headerList.get("x-forwarded-host") ?? headerList.get("host");
    if (host) {
      const proto =
        headerList.get("x-forwarded-proto") ??
        (host.startsWith("localhost") ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    // No request scope; fall through to the configured default.
  }
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? FALLBACK_SITE_URL;
}

/**
 * Derives the public base URL from an incoming request instead of ambient
 * headers. Route handlers that can be invoked directly (feeds, exports) use
 * this so they work outside a Next request scope.
 */
export function siteUrlFromRequest(request: Request) {
  const url = new URL(request.url);
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
