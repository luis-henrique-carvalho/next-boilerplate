import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb } from "@/test-utils/postgres-db";

vi.mock("server-only", () => ({}));

const mockExecute = vi.fn();
const mockCheckStorageHealth = vi.fn();

vi.mock("@/db", () => ({
  db: {
    execute: (...args: unknown[]) => mockExecute(...args),
  },
}));

vi.mock("@/lib/storage/s3-storage.server", () => ({
  checkStorageHealth: (...args: unknown[]) => mockCheckStorageHealth(...args),
}));

import { logger } from "@/lib/observability/logger.server";
import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckStorageHealth.mockResolvedValue({ configured: false, ok: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 200 when PostgreSQL is reachable", async () => {
    const dbCtx = createTestDb();
    try {
      mockExecute.mockImplementation((query) =>
        dbCtx.db.execute(query as Parameters<typeof dbCtx.db.execute>[0]),
      );

      const response = await GET();
      expect(response.status).toBe(200);
      expect(response.headers.get("x-request-id")).toBeTruthy();
      expect(await response.json()).toEqual({
        status: "ok",
        checks: { database: "ok" },
      });
    } finally {
      await dbCtx.cleanup();
    }
  });

  it("returns 503 and logs structured error without leaking connection strings when database check fails", async () => {
    const errorSpy = vi.spyOn(logger, "error");
    mockExecute.mockRejectedValue(
      new Error(
        "connect failed for postgresql://postgres:supersecret@db.internal:5432/next_boilerplate",
      ),
    );

    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(await response.json()).toEqual({
      status: "error",
      checks: { database: "error" },
    });

    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        check: "database",
        errorName: "Error",
      }),
      expect.any(String),
    );
    const serializedLog = JSON.stringify(errorSpy.mock.calls);
    expect(serializedLog).not.toContain("supersecret");
    expect(serializedLog).not.toContain("postgresql://");
  });

  it("includes storage status when S3 is configured, logs structured warning, and returns 503 if storage is down", async () => {
    const warnSpy = vi.spyOn(logger, "warn");
    mockExecute.mockResolvedValue([]);
    mockCheckStorageHealth.mockResolvedValue({ configured: true, ok: false });

    const response = await GET(
      new Request("http://localhost:3000/api/health", {
        headers: { "x-request-id": "req-health-1" },
      }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("x-request-id")).toBe("req-health-1");
    expect(await response.json()).toEqual({
      status: "error",
      checks: { database: "ok", storage: "error" },
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        check: "storage",
        configured: true,
      }),
      expect.any(String),
    );
  });
});
