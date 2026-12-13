import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("loads the Next.js production configuration with observability disabled", () => {
  expect(() =>
    execFileSync(
      process.execPath,
      [
        "-e",
        'require("next/dist/server/config").default("phase-production-build", process.cwd()).catch((error) => { console.error(error); process.exitCode = 1; })',
      ],
      {
        env: { ...process.env, OBSERVABILITY_PROVIDER: "none" },
        stdio: "inherit",
      },
    ),
  ).not.toThrow();
});
