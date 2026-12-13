import { execFileSync } from "node:child_process";

const DEFAULT_TEST_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5437/next_boilerplate_test";
const TEST_COMPOSE_FILE = "docker-compose.test.yml";

export function getTestDatabaseUrl() {
  return process.env.TEST_DATABASE_URL || DEFAULT_TEST_DATABASE_URL;
}

function shouldManageDocker() {
  return process.env.SKIP_TEST_DOCKER !== "1";
}

export function startTestPostgres() {
  const databaseUrl = getTestDatabaseUrl();

  if (shouldManageDocker()) {
    execFileSync(
      "docker",
      ["compose", "-f", TEST_COMPOSE_FILE, "up", "-d", "--wait"],
      { stdio: "pipe" },
    );
  }

  execFileSync("pnpm", ["exec", "drizzle-kit", "push", "--force"], {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
    },
    stdio: "pipe",
  });
}

export function stopTestPostgres() {
  if (!shouldManageDocker()) {
    return;
  }

  execFileSync(
    "docker",
    ["compose", "-f", TEST_COMPOSE_FILE, "down", "-v", "--remove-orphans"],
    { stdio: "pipe" },
  );
}
