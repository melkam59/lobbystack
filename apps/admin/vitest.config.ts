import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../", import.meta.url));
const src = fileURLToPath(new URL("./src", import.meta.url));

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      "@callcenter/shared/product-capabilities": `${root}/packages/shared/src/product-capabilities.ts`,
      "@callcenter/shared/plan-cards": `${root}/packages/shared/src/planCards.ts`,
      "@callcenter/shared/plan-comparison": `${root}/packages/shared/src/planComparison.ts`,
      "@callcenter/shared/locales": `${root}/packages/shared/src/locales.ts`,
      "@callcenter/shared": `${root}/packages/shared/src/index.ts`,
      "@callcenter/contracts": `${root}/packages/contracts/src/index.ts`,
      "@callcenter/db": `${root}/packages/db/src/index.ts`,
      "@callcenter/domain": `${root}/packages/domain/src/index.ts`,
      "@callcenter/jobs": `${root}/packages/jobs/src/index.ts`,
      "@callcenter/agent-core": `${root}/packages/agent-core/src`,
      "@callcenter/providers/calendar": `${root}/packages/providers/src/calendar.ts`,
      "@callcenter/providers/storage/local": `${root}/packages/providers/src/storage/local.ts`,
      "@callcenter/providers/crawling/urlSafety": `${root}/packages/providers/src/crawling/urlSafety.ts`,
      "@callcenter/providers/crypto/secretBox": `${root}/packages/providers/src/crypto/secretBox.ts`,
      "@callcenter/providers/crypto/signedPayload": `${root}/packages/providers/src/crypto/signedPayload.ts`,
      "@callcenter/providers/storage/provider": `${root}/packages/providers/src/storage/provider.ts`,
      "@callcenter/providers/storage/range": `${root}/packages/providers/src/storage/range.ts`,
      "@callcenter/providers/stripe/stripeConnect": `${root}/packages/providers/src/stripe/stripeConnect.ts`,
      "@callcenter/providers/stripe/fakeStripeConnect": `${root}/packages/providers/src/stripe/fakeStripeConnect.ts`,
      "@callcenter/providers/telephony": `${root}/packages/providers/src/telephony`,
      "@callcenter/providers/telnyx": `${root}/packages/providers/src/telnyx`,
      "@callcenter/providers/twilio": `${root}/packages/providers/src/twilio`,
      "@callcenter/providers/twilio/webhookSecurity": `${root}/packages/providers/src/twilio/webhookSecurity.ts`,
      "@callcenter/telemetry/node": `${root}/packages/telemetry/src/node.ts`,
      "@callcenter/telemetry/browser": `${root}/packages/telemetry/src/browser.ts`,
      "@callcenter/telemetry/testing": `${root}/packages/telemetry/src/testing.ts`,
      "@callcenter/telemetry": `${root}/packages/telemetry/src/index.ts`,
      "@": src,
    },
  },
  test: {
    environment: "node",
    exclude: ["**/node_modules/**", "**/.git/**", "**/.next/**"],
    setupFiles: ["./vitest.setup.ts"],
    // A deployment that set every outside link. Unset ones show no link at all.
    env: {
      NEXT_PUBLIC_LANDING_SITE_URL: "https://callcenter.srv1912542.hstgr.cloud",
      NEXT_PUBLIC_TERMS_URL: "https://callcenter.srv1912542.hstgr.cloud/terms/",
      NEXT_PUBLIC_PRIVACY_URL: "https://callcenter.srv1912542.hstgr.cloud/privacy/",
      NEXT_PUBLIC_DOCS_SITE_URL: "https://docs.callcenter.srv1912542.hstgr.cloud",
      NEXT_PUBLIC_CONTACT_EMAIL: "hello@callcenter.srv1912542.hstgr.cloud",
    },
    // Component suites drive user-event and route navigation; the 5s default is
    // flaky when all workspaces run concurrently under `pnpm -r test`.
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});
