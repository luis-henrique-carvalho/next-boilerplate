import {
  handleRouterTransitionStart,
  initClientObservability,
} from "@/lib/observability/client-reporter";

initClientObservability();

/**
 * Next.js 16 App Router navigation transition hook for client observability.
 */
export function onRouterTransitionStart(
  url: string,
  navigationType: "push" | "replace" | "traverse",
): void {
  handleRouterTransitionStart(url, navigationType);
}
