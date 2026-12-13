import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { withObservability } from "@/lib/observability/api-route.server";
import { logger } from "@/lib/observability/logger.server";
import { checkStorageHealth } from "@/lib/storage/s3-storage.server";

export const dynamic = "force-dynamic";

export type HealthCheckStatus = "ok" | "error";

export interface HealthResponseBody {
  status: HealthCheckStatus;
  checks: {
    database: HealthCheckStatus;
    storage?: HealthCheckStatus;
  };
}

function sanitizeDatabaseErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  return raw.replace(/postgres(?:ql)?:\/\/\S+/gi, "[REDACTED]");
}

async function handleGet(_request?: Request) {
  let databaseOk = false;
  try {
    await db.execute(sql`SELECT 1`);
    databaseOk = true;
  } catch (error) {
    databaseOk = false;
    logger.error(
      {
        check: "database",
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: sanitizeDatabaseErrorMessage(error),
      },
      "Health check failed: database unreachable",
    );
  }

  const storageHealth = await checkStorageHealth();
  const storageOk = !storageHealth.configured || storageHealth.ok;
  if (storageHealth.configured && !storageHealth.ok) {
    logger.warn(
      { check: "storage", configured: true },
      "Health check degraded: storage unreachable",
    );
  }

  const allHealthy = databaseOk && storageOk;
  const checks: HealthResponseBody["checks"] = {
    database: databaseOk ? "ok" : "error",
  };
  if (storageHealth.configured) {
    checks.storage = storageHealth.ok ? "ok" : "error";
  }

  return NextResponse.json<HealthResponseBody>(
    {
      status: allHealthy ? "ok" : "error",
      checks,
    },
    { status: allHealthy ? 200 : 503 },
  );
}

/**
 * Lightweight readiness endpoint verifying live PostgreSQL connectivity
 * and optional S3-compatible object storage health when configured.
 * GET /api/health
 */
export const GET = withObservability(handleGet, {
  route: "/api/health",
  source: "health",
});
