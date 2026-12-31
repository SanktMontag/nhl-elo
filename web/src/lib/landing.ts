// The address each social profile links to, so the visit count shows which one sent people: Cloudflare Web Analytics
// lists visits by path, and taps from phone apps usually arrive with no referrer. Each one is the home page.
export const LANDING_PATHS = ["/x", "/ig", "/bsky", "/threads", "/reddit"];

/** "/" for a profile's landing address, any other path unchanged. Like the router, ignores letter case and a trailing slash. */
export const homePath = (pathname: string) => (LANDING_PATHS.includes(pathname.toLowerCase().replace(/\/+$/, "")) ? "/" : pathname);
