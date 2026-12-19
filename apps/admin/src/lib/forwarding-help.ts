import { CALLCENTER_DOCS_URL, brandLinks } from "@callcenter/shared";

// Digital Construct Call Center's docs have French and Spanish pages; Serbian readers, and every
// reader of a deployment's own docs, get the path as it is.
export function forwardingHelpUrl(language: string): string | null {
  const { docsUrl } = brandLinks();
  if (!docsUrl) return null;
  const localized = docsUrl === CALLCENTER_DOCS_URL && (language === "fr" || language === "es");
  return `${docsUrl}${localized ? `/${language}` : ""}/getting-started/forward-calls`;
}
