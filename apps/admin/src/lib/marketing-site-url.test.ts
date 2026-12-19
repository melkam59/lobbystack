import { afterEach, describe, expect, it, vi } from "vitest";

import { CALLCENTER_SITE_URL } from "@callcenter/shared";

import { affiliateTermsHref, localizeMarketingHref, privacyHref, termsHref } from "./marketing-site-url";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("points at the translated marketing pages on the deployment's own site", () => {
  vi.stubEnv("NEXT_PUBLIC_LANDING_SITE_URL", CALLCENTER_SITE_URL);
  expect(localizeMarketingHref("en", "/terms")).toBe("https://callcenter.srv1912542.hstgr.cloud/terms/");
  expect(localizeMarketingHref("fr", "/terms")).toBe("https://callcenter.srv1912542.hstgr.cloud/fr/terms/");
  expect(localizeMarketingHref("en", "/privacy")).toBe("https://callcenter.srv1912542.hstgr.cloud/privacy/");
  expect(localizeMarketingHref("fr", "/privacy")).toBe("https://callcenter.srv1912542.hstgr.cloud/fr/privacy/");
});

it("leaves external and untranslated targets alone when the locale is English", () => {
  vi.stubEnv("NEXT_PUBLIC_LANDING_SITE_URL", CALLCENTER_SITE_URL);
  expect(localizeMarketingHref("en", "mailto:support@callcenter.srv1912542.hstgr.cloud")).toBe("mailto:support@callcenter.srv1912542.hstgr.cloud");
  expect(localizeMarketingHref("en", "#pricing")).toBe("#pricing");
  expect(localizeMarketingHref("en", "/status")).toBe("https://callcenter.srv1912542.hstgr.cloud/status/");
});

describe("a deployment's own site", () => {
  it("keeps each path on the deployment's domain, in every language", () => {
    vi.stubEnv("NEXT_PUBLIC_LANDING_SITE_URL", "https://acme.example/");
    expect(localizeMarketingHref("en", "/")).toBe("https://acme.example/");
    expect(localizeMarketingHref("fr", "/")).toBe("https://acme.example/");
  });

  it("keeps the path of a site served under one", () => {
    vi.stubEnv("NEXT_PUBLIC_LANDING_SITE_URL", "https://example.com/receptionist/");
    expect(localizeMarketingHref("fr", "/")).toBe("https://example.com/receptionist/");
  });

  it("opens the deployment's own terms and privacy pages", () => {
    vi.stubEnv("NEXT_PUBLIC_LANDING_SITE_URL", "https://acme.example");
    vi.stubEnv("NEXT_PUBLIC_TERMS_URL", "https://acme.example/legal/terms");
    vi.stubEnv("NEXT_PUBLIC_PRIVACY_URL", "https://acme.example/legal/privacy");
    for (const locale of ["en", "fr", "es", "sr"] as const) {
      expect(termsHref(locale)).toBe("https://acme.example/legal/terms");
      expect(privacyHref(locale)).toBe("https://acme.example/legal/privacy");
      expect(affiliateTermsHref(locale)).toBe("https://acme.example/legal/terms");
    }
  });

  it("shows no terms or privacy link until the deployment sets one, even when it has a site", () => {
    vi.stubEnv("NEXT_PUBLIC_LANDING_SITE_URL", "https://acme.example");
    vi.stubEnv("NEXT_PUBLIC_TERMS_URL", "");
    vi.stubEnv("NEXT_PUBLIC_PRIVACY_URL", "");
    expect([termsHref("en"), privacyHref("fr"), affiliateTermsHref("es")]).toEqual([null, null, null]);
  });
});
