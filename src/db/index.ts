import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import { createDrizzleLogger } from "./logger.server";

const databaseUrl = process.env.DATABASE_URL || "postgresql://placeholder-url";

const client = postgres(databaseUrl, { prepare: false });
export const db = drizzle({
  client,
  schema,
  logger: createDrizzleLogger(),
});
export * from "@/db/schema";
