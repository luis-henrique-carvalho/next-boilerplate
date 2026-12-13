import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/auth.server";
import { withObservability } from "@/lib/observability/api-route.server";

const authHandler = toNextJsHandler(auth);

export const GET = withObservability(authHandler.GET, {
  route: "/api/auth/[...better-auth]",
  source: "auth",
});

export const POST = withObservability(authHandler.POST, {
  route: "/api/auth/[...better-auth]",
  source: "auth",
});
