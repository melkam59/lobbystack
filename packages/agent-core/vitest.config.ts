import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  // Test against workspace sources: built packages nest their output under
  // dist/<package>/src, which their package.json entry points don't match.
  resolve: {
    alias: {
      "@callcenter/contracts": `${root}/packages/contracts/src/index.ts`,
      "@callcenter/db": `${root}/packages/db/src/index.ts`,
      "@callcenter/providers/ai": `${root}/packages/providers/src/ai`,
      "@callcenter/providers/storage": `${root}/packages/providers/src/storage`,
      "@callcenter/providers/email": `${root}/packages/providers/src/email`,
      "@callcenter/providers/telephony": `${root}/packages/providers/src/telephony`,
      "@callcenter/providers/telnyx": `${root}/packages/providers/src/telnyx`,
      "@callcenter/providers/twilio": `${root}/packages/providers/src/twilio`,
      "@callcenter/providers/calendar": `${root}/packages/providers/src/calendar.ts`,
      "@callcenter/domain": `${root}/packages/domain/src/index.ts`,
      "@callcenter/providers/crawling/firecrawl": `${root}/packages/providers/src/crawling/firecrawl.ts`,
      "@callcenter/providers/crawling/pageMarkdown": `${root}/packages/providers/src/crawling/pageMarkdown.ts`,
      "@callcenter/providers/crawling/urlSafety": `${root}/packages/providers/src/crawling/urlSafety.ts`,
      "@callcenter/providers/crypto/secretBox": `${root}/packages/providers/src/crypto/secretBox.ts`,
      "@callcenter/providers/crypto/signedPayload": `${root}/packages/providers/src/crypto/signedPayload.ts`,
      "@callcenter/providers/customHostnames/customHostnames": `${root}/packages/providers/src/customHostnames/customHostnames.ts`,
      "@callcenter/providers/customHostnames/fakeCustomHostnames": `${root}/packages/providers/src/customHostnames/fakeCustomHostnames.ts`,
      "@callcenter/providers/stripe/fakeStripeConnect": `${root}/packages/providers/src/stripe/fakeStripeConnect.ts`,
      "@callcenter/shared": `${root}/packages/shared/src/index.ts`,
      "@callcenter/telemetry/node": `${root}/packages/telemetry/src/node.ts`,
      "@callcenter/telemetry": `${root}/packages/telemetry/src/index.ts`,
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});
