import { CALLCENTER_SITE_URL, brandLinks } from "@callcenter/shared";

/** The marketing site's origin for canonical URLs, sitemaps, and feeds. */
export function marketingSiteUrl(): string {
  return (brandLinks().siteUrl ?? "https://callcenter.srv1912542.hstgr.cloud").replace(/\/$/, "");
}

/**
 * Only the production site may be indexed. A staging or self-hosted build
 * serves the same pages under its own origin and keeps them out of search.
 */
export function isIndexableMarketingSite(): boolean {
  return marketingSiteUrl() === CALLCENTER_SITE_URL;
}
