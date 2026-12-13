import "server-only";
import { logger } from "@/lib/observability/logger.server";
import { withSpan } from "@/lib/observability/tracer.server";

export interface BeforeUserDeleteUser {
  id: string;
  email: string;
  name: string;
}

export type BeforeUserDeleteHook = (
  user: BeforeUserDeleteUser,
  request?: Request,
) => Promise<void>;

const registeredCleanupHooks = new Map<string, BeforeUserDeleteHook>();

/**
 * Registers a named pre-delete cleanup hook (e.g., "stripe-billing", "s3-storage")
 * that runs before Better Auth deletes a User record. Returns an unregister callback.
 */
export function registerBeforeUserDeleteHook(
  name: string,
  hook: BeforeUserDeleteHook,
): () => void {
  registeredCleanupHooks.set(name, hook);
  return () => {
    registeredCleanupHooks.delete(name);
  };
}

/**
 * Clears all registered pre-delete cleanup hooks (intended for isolated test suites).
 */
export function clearBeforeUserDeleteHooks(): void {
  registeredCleanupHooks.clear();
}

/**
 * Executes all registered pre-delete cleanup hooks sequentially before deleting a User.
 * If any hook rejects, deletion is aborted so external resources are never orphaned.
 */
export async function runBeforeUserDeleteCleanup(
  user: BeforeUserDeleteUser,
  request?: Request,
): Promise<void> {
  await withSpan(
    "auth.before_user_delete",
    {
      userId: user.id,
      "auth.cleanup_hook_count": registeredCleanupHooks.size,
    },
    async (span) => {
      for (const [name, hook] of registeredCleanupHooks) {
        logger.info(
          { source: "auth", userId: user.id, hook: name },
          "Running pre-delete cleanup hook",
        );
        try {
          await hook(user, request);
          logger.info(
            { source: "auth", userId: user.id, hook: name },
            "Completed pre-delete cleanup hook",
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Unknown cleanup error";
          span.setAttribute("auth.failed_hook", name);
          logger.error(
            { err: error, source: "auth", userId: user.id, hook: name },
            "Pre-delete cleanup hook failed",
          );
          throw new Error(
            `Pre-delete cleanup "${name}" failed for user ${user.id}: ${message}`,
            { cause: error },
          );
        }
      }
    },
  );
}
