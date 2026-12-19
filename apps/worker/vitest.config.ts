import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@callcenter/agent-core": `${root}/packages/agent-core/src/index.ts`,
      "@callcenter/contracts": `${root}/packages/contracts/src/index.ts`,
      "@callcenter/db": `${root}/packages/db/src/index.ts`,
      "@callcenter/domain": `${root}/packages/domain/src/index.ts`,
      "@callcenter/jobs": `${root}/packages/jobs/src/index.ts`,
      "@callcenter/providers/ai/embeddingProvider": `${root}/packages/providers/src/ai/embeddingProvider.ts`,
      "@callcenter/providers/ai/knowledgeReranker": `${root}/packages/providers/src/ai/knowledgeReranker.ts`,
      "@callcenter/providers/crawling/firecrawl": `${root}/packages/providers/src/crawling/firecrawl.ts`,
      "@callcenter/providers/crawling/pageChanges": `${root}/packages/providers/src/crawling/pageChanges.ts`,
      "@callcenter/providers/crawling/pageMarkdown": `${root}/packages/providers/src/crawling/pageMarkdown.ts`,
      "@callcenter/providers/crawling/pageSelection": `${root}/packages/providers/src/crawling/pageSelection.ts`,
      "@callcenter/providers/crawling/publicFetch": `${root}/packages/providers/src/crawling/publicFetch.ts`,
      "@callcenter/providers/crawling/urlSafety": `${root}/packages/providers/src/crawling/urlSafety.ts`,
      "@callcenter/providers/crypto/secretBox": `${root}/packages/providers/src/crypto/secretBox.ts`,
      "@callcenter/providers/crypto/signedPayload": `${root}/packages/providers/src/crypto/signedPayload.ts`,
      "@callcenter/providers/customHostnames/customHostnames": `${root}/packages/providers/src/customHostnames/customHostnames.ts`,
      "@callcenter/providers/customHostnames/fakeCustomHostnames": `${root}/packages/providers/src/customHostnames/fakeCustomHostnames.ts`,
      "@callcenter/providers/email/smtp": `${root}/packages/providers/src/email/smtp.ts`,
      "@callcenter/providers/calcom/calendar": `${root}/packages/providers/src/calcom/calendar.ts`,
      "@callcenter/providers/calendly/calendar": `${root}/packages/providers/src/calendly/calendar.ts`,
      "@callcenter/providers/calendar": `${root}/packages/providers/src/calendar.ts`,
      "@callcenter/providers/google/calendar": `${root}/packages/providers/src/google/calendar.ts`,
      "@callcenter/providers/instagram/instagram": `${root}/packages/providers/src/instagram/instagram.ts`,
      "@callcenter/providers/polar/polarBilling": `${root}/packages/providers/src/polar/polarBilling.ts`,
      "@callcenter/providers/stripe/fakeStripeConnect": `${root}/packages/providers/src/stripe/fakeStripeConnect.ts`,
      "@callcenter/providers/stripe/stripeConnect": `${root}/packages/providers/src/stripe/stripeConnect.ts`,
      "@callcenter/providers/storage/provider": `${root}/packages/providers/src/storage/provider.ts`,
      "@callcenter/providers/telephony": `${root}/packages/providers/src/telephony`,
      "@callcenter/providers/telnyx": `${root}/packages/providers/src/telnyx`,
      "@callcenter/providers/twilio": `${root}/packages/providers/src/twilio`,
      "@callcenter/providers/twilio/twilioProvider": `${root}/packages/providers/src/twilio/twilioProvider.ts`,
      "@callcenter/providers": `${root}/packages/providers/src/index.ts`,
      "@callcenter/shared": `${root}/packages/shared/src/index.ts`,
      "@callcenter/telemetry/node": `${root}/packages/telemetry/src/node.ts`,
      "@callcenter/telemetry": `${root}/packages/telemetry/src/index.ts`,
    },
  },
  test: {
    environment: "node",
    exclude: ["**/node_modules/**", "**/dist/**"],
  },
});
