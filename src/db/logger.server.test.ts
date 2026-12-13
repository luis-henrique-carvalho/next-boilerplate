import { Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createServerLogger } from "@/lib/observability/logger.server";
import { createDrizzleLogger } from "./logger.server";

function createMemoryStream(): {
  stream: Writable;
  entries: () => Array<Record<string, unknown>>;
} {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  return {
    stream,
    entries: () =>
      chunks
        .join("")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe("db/logger.server (createDrizzleLogger)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not log queries when LOG_LEVEL is unset, silent, or info", () => {
    const { stream, entries } = createMemoryStream();
    const testLogger = createServerLogger({
      level: "trace",
      destination: stream,
    });
    const drizzleLogger = createDrizzleLogger(testLogger);

    drizzleLogger.logQuery("SELECT 1", []);

    vi.stubEnv("LOG_LEVEL", "info");
    drizzleLogger.logQuery("SELECT * FROM users WHERE id = $1", ["usr_1"]);

    vi.stubEnv("LOG_LEVEL", "warn");
    drizzleLogger.logQuery("DELETE FROM sessions", []);

    expect(entries()).toHaveLength(0);
  });

  it("logs SQL query string and paramCount when LOG_LEVEL is debug or trace without logging parameter values", () => {
    const { stream, entries } = createMemoryStream();
    const testLogger = createServerLogger({
      level: "trace",
      destination: stream,
    });
    const drizzleLogger = createDrizzleLogger(testLogger);

    vi.stubEnv("LOG_LEVEL", "debug");
    drizzleLogger.logQuery(
      'SELECT "id", "email" FROM "user" WHERE "email" = $1',
      ["super-secret-email@example.com"],
    );

    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LOG_LEVEL", "trace");
    drizzleLogger.logQuery('INSERT INTO "session" VALUES ($1, $2)', [
      "tok_secret_value",
      "usr_123",
    ]);

    const logged = entries();
    expect(logged).toHaveLength(2);
    expect(logged[0]).toMatchObject({
      level: "debug",
      source: "db",
      sql: 'SELECT "id", "email" FROM "user" WHERE "email" = $1',
      paramCount: 1,
      msg: "Database query executed",
    });
    expect(logged[1]).toMatchObject({
      level: "debug",
      source: "db",
      sql: 'INSERT INTO "session" VALUES ($1, $2)',
      paramCount: 2,
      msg: "Database query executed",
    });

    const serialized = JSON.stringify(logged);
    expect(serialized).not.toContain("super-secret-email@example.com");
    expect(serialized).not.toContain("tok_secret_value");
    expect(serialized).not.toContain("usr_123");
  });
});
