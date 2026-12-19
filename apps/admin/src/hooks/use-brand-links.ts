"use client";

import { brandLinks } from "@callcenter/shared";

import { useBranding } from "@/components/branding-provider";
import type { SupportedLocale } from "@/lib/locale";
import { privacyHref, termsHref } from "@/lib/marketing-site-url";

export type BrandPageLinks = { terms: string | null; privacy: string | null; support: string | null };

/**
 * The terms, privacy and support links a page shows: the partner's own on a
 * partner's pages, with any it left out set to null so the page leaves them
 * out too, and the host's from the build everywhere else, where one that
 * isn't set is null as well.
 */
export function useBrandLinks(locale: SupportedLocale): BrandPageLinks {
  const { partner } = useBranding();
  if (partner) return partner.links;
  const { contactEmail } = brandLinks();
  return { terms: termsHref(locale), privacy: privacyHref(locale), support: contactEmail ? `mailto:${contactEmail}` : null };
}
