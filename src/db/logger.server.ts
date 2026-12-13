import "server-only";
import type { Logger as DrizzleLogger } from "drizzle-orm/logger";
import type { Logger as PinoLogger } from "pino";
import { logger } from "@/lib/observability/logger.server";
import { getObservabilityConfig } from "@/lib/observability/observability.config";

/**
 * Creates a Drizzle query logger that emits SQL strings only when debug/trace logging is active,
 * omitting parameter values so credentials and PII never reach telemetry logs.
 */
export function createDrizzleLogger(
  targetLogger: Pick<PinoLogger, "debug"> = logger,
): DrizzleLogger {
  return {
    logQuery(query: string, params: unknown[]) {
      const { logLevel } = getObservabilityConfig();
      if (logLevel !== "debug" && logLevel !== "trace") {
        return;
      }

      targetLogger.debug(
        {
          source: "db",
          sql: query,
          paramCount: params.length,
        },
        "Database query executed",
      );
    },
  };
}
