import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from "next-intl/plugin";
import { parseObservabilityProvider } from "./src/lib/observability/observability-provider";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["pino", "@opentelemetry/api", "@vercel/otel"],
  experimental: {
    globalNotFound: true,
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
};

const intlConfig = withNextIntl(nextConfig);
const provider = parseObservabilityProvider(process.env.OBSERVABILITY_PROVIDER);

export default provider === "sentry"
  ? withSentryConfig(intlConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      silent: !process.env.CI,
    })
  : intlConfig;
