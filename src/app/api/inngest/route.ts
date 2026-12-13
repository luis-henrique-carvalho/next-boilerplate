import { serve } from "inngest/next";
import { inngest } from "@/lib/inngest/client";
import {
  dailySyncScheduledJob,
  processTaskBackgroundJob,
  runAiInferenceJob,
  sendWelcomeEmailJob,
} from "@/lib/inngest/functions";
import { withObservability } from "@/lib/observability/api-route.server";

const inngestHandlers = serve({
  client: inngest,
  functions: [
    sendWelcomeEmailJob,
    processTaskBackgroundJob,
    dailySyncScheduledJob,
    runAiInferenceJob,
  ],
});

const inngestRouteOptions = {
  route: "/api/inngest",
  source: "inngest",
} as const;

// Create an API route that serves Inngest functions with request observability
export const GET = withObservability(inngestHandlers.GET, inngestRouteOptions);
export const POST = withObservability(
  inngestHandlers.POST,
  inngestRouteOptions,
);
export const PUT = withObservability(inngestHandlers.PUT, inngestRouteOptions);
