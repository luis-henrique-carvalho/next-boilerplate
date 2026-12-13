import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  deriveAppIdentifiers,
  parseCliArgs,
  renameApp,
} from "../../../scripts/rename-app.mjs";

const tempDirs: string[] = [];

function createTempRepoFixture(): string {
  const dir = fs.mkdtempSync(path.join(process.cwd(), ".rename-app-test-"));
  tempDirs.push(dir);

  const files: Record<string, string> = {
    "src/lib/shared/app-config.ts": `export const DEFAULT_APP_NAME = "Next-Boilerplate";\n\nconst DEFAULT_APP_SLUG = "next-boilerplate";\n`,
    "package.json": `${JSON.stringify({ name: "next-boilerplate", version: "0.1.0" }, null, 2)}\n`,
    ".env.example": [
      "DATABASE_URL=postgresql://postgres:postgres@localhost:5436/next_boilerplate",
      "TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5437/next_boilerplate_test",
      "RESEND_FROM_EMAIL=Next-Boilerplate <onboarding@resend.dev>",
      "S3_BUCKET=next-boilerplate",
      "OTEL_SERVICE_NAME=next-boilerplate",
      "",
    ].join("\n"),
    ".env": [
      "NEXT_PUBLIC_APP_NAME=Next-Boilerplate",
      "DATABASE_URL=postgresql://postgres:postgres@localhost:5436/next_boilerplate",
      "TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5437/next_boilerplate_test",
      "RESEND_FROM_EMAIL=Next-Boilerplate <onboarding@resend.dev>",
      "S3_BUCKET=next-boilerplate",
      "OTEL_SERVICE_NAME=next-boilerplate",
      "",
    ].join("\n"),
    "docker-compose.yml": [
      "name: next-boilerplate",
      "services:",
      "  postgres:",
      "    container_name: next-boilerplate-postgres",
      "    environment:",
      "      POSTGRES_DB: ${POSTGRES_DB:-next_boilerplate}",
      "    volumes:",
      "      - next_boilerplate_pgdata:/var/lib/postgresql/data",
      "    healthcheck:",
      '      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-postgres} -d ${POSTGRES_DB:-next_boilerplate}"]',
      "  s3:",
      "    container_name: next-boilerplate-s3",
      "    environment:",
      "      S3_BUCKET: ${S3_BUCKET:-next-boilerplate}",
      "    entrypoint:",
      "      - sh",
      "      - -c",
      '      - mkdir -p "/data/s3/${S3_BUCKET:-next-boilerplate}" && exec /usr/local/bin/docker-entrypoint.sh',
      "    volumes:",
      "      - next_boilerplate_s3:/data/s3",
      "  inngest:",
      "    container_name: next-boilerplate-inngest",
      "  otel-lgtm:",
      "    container_name: next-boilerplate-otel-lgtm",
      "    volumes:",
      "      - next_boilerplate_otel_lgtm:/data",
      "      - ./docker/observability/grafana/provisioning/next-boilerplate.yaml:/otel-lgtm/grafana/conf/provisioning/dashboards/next-boilerplate.yaml:ro",
      "      - ./docker/observability/grafana/dashboards:/otel-lgtm/grafana/dashboards/next-boilerplate:ro",
      "volumes:",
      "  next_boilerplate_pgdata:",
      "    name: next_boilerplate_pgdata",
      "  next_boilerplate_s3:",
      "    name: next_boilerplate_s3",
      "  next_boilerplate_otel_lgtm:",
      "    name: next_boilerplate_otel_lgtm",
      "",
    ].join("\n"),
    "docker-compose.test.yml": [
      "name: next-boilerplate-test",
      "services:",
      "  postgres-test:",
      "    container_name: next-boilerplate-postgres-test",
      "    environment:",
      "      POSTGRES_DB: ${POSTGRES_TEST_DB:-next_boilerplate_test}",
      "    healthcheck:",
      '      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_TEST_USER:-postgres} -d ${POSTGRES_TEST_DB:-next_boilerplate_test}"]',
      "",
    ].join("\n"),
    "docker/observability/grafana/provisioning/next-boilerplate.yaml": [
      "apiVersion: 1",
      "providers:",
      '  - name: "Next-Boilerplate"',
      "    orgId: 1",
      '    folder: "Next-Boilerplate"',
      "    options:",
      "      path: /otel-lgtm/grafana/dashboards/next-boilerplate",
      "",
    ].join("\n"),
    "docker/observability/grafana/dashboards/next-boilerplate-overview.json": `${JSON.stringify(
      {
        panels: [
          {
            targets: [
              {
                expr: 'sum(rate(traces_spanmetrics_calls_total{service_name="next-boilerplate"}[$__rate_interval]))',
              },
              {
                query: '{ resource.service.name = "next-boilerplate" }',
              },
            ],
          },
        ],
        tags: ["next-boilerplate", "opentelemetry", "tempo"],
        title: "Next-Boilerplate Overview",
        uid: "next-boilerplate-overview",
      },
      null,
      2,
    )}\n`,
    ".github/workflows/ci.yml": [
      "    services:",
      "      postgres:",
      "        env:",
      "          POSTGRES_DB: next_boilerplate_test",
      "    env:",
      "      DATABASE_URL: postgresql://postgres:postgres@localhost:5437/next_boilerplate_test",
      "      TEST_DATABASE_URL: postgresql://postgres:postgres@localhost:5437/next_boilerplate_test",
      "",
    ].join("\n"),
    "playwright.config.ts":
      'const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5437/next_boilerplate_test";\n',
    "src/test-utils/test-postgres-lifecycle.ts":
      'const DEFAULT_TEST_DATABASE_URL = "postgresql://postgres:postgres@localhost:5437/next_boilerplate_test";\n',
    "README.md": [
      "# Next-Boilerplate",
      "Dev database (`next_boilerplate`)",
      "Auto-creates bucket `next-boilerplate`",
      "`RESEND_FROM_EMAIL` (`Next-Boilerplate <onboarding@resend.dev>`)",
      "DATABASE_URL=postgresql://postgres:postgres@localhost:5436/next_boilerplate",
      "TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5437/next_boilerplate_test",
      "OTEL_SERVICE_NAME=next-boilerplate",
      "pre-provisioned **Next-Boilerplate Overview** dashboard under the `Next-Boilerplate` folder",
      "",
    ].join("\n"),
    "GLOSSARY.md": "# Next-Boilerplate Domain Glossary\n",
  };

  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, "utf8");
  }

  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("rename-app CLI helpers", () => {
  it("parses display name and --dry-run flag", () => {
    expect(parseCliArgs(["My Awesome App"])).toEqual({
      displayName: "My Awesome App",
      dryRun: false,
      help: false,
    });

    expect(parseCliArgs(["My Awesome App", "--dry-run"])).toEqual({
      displayName: "My Awesome App",
      dryRun: true,
      help: false,
    });
  });

  it("rejects blank or symbol-only app names", () => {
    expect(() => parseCliArgs([])).toThrow();
    expect(() => parseCliArgs(["   "])).toThrow();
    expect(() => parseCliArgs(["!!!"])).toThrow();
  });

  it("derives kebab-case slug and snake_case dbName", () => {
    expect(deriveAppIdentifiers("My Awesome App")).toEqual({
      displayName: "My Awesome App",
      slug: "my-awesome-app",
      dbName: "my_awesome_app",
    });

    expect(deriveAppIdentifiers("  Café & Co.! ")).toEqual({
      displayName: "Café & Co.!",
      slug: "cafe-co",
      dbName: "cafe_co",
    });
  });
});

describe("renameApp", () => {
  it("supports --dry-run without mutating any files on disk", () => {
    const rootDir = createTempRepoFixture();

    const result = renameApp({
      displayName: "My Awesome App",
      rootDir,
      dryRun: true,
    });

    expect(result.dryRun).toBe(true);
    expect(result.dbNameChanged).toBe(true);
    expect(result.changedFiles).toContain("package.json");
    expect(result.changedFiles).toContain("src/lib/shared/app-config.ts");
    expect(result.renamedFiles).toEqual([
      {
        from: "docker/observability/grafana/provisioning/next-boilerplate.yaml",
        to: "docker/observability/grafana/provisioning/my-awesome-app.yaml",
      },
      {
        from: "docker/observability/grafana/dashboards/next-boilerplate-overview.json",
        to: "docker/observability/grafana/dashboards/my-awesome-app-overview.json",
      },
    ]);

    expect(
      fs.readFileSync(path.join(rootDir, "package.json"), "utf8"),
    ).toContain('"name": "next-boilerplate"');
    expect(
      fs.existsSync(
        path.join(
          rootDir,
          "docker/observability/grafana/provisioning/next-boilerplate.yaml",
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          rootDir,
          "docker/observability/grafana/provisioning/my-awesome-app.yaml",
        ),
      ),
    ).toBe(false);
  });

  it("updates all target files and renames Grafana provisioning & dashboard files", () => {
    const rootDir = createTempRepoFixture();

    const result = renameApp({
      displayName: "My Awesome App",
      rootDir,
      dryRun: false,
    });

    expect(result.dbNameChanged).toBe(true);
    expect(
      fs.readFileSync(
        path.join(rootDir, "src/lib/shared/app-config.ts"),
        "utf8",
      ),
    ).toContain('DEFAULT_APP_NAME = "My Awesome App"');
    expect(
      fs.readFileSync(
        path.join(rootDir, "src/lib/shared/app-config.ts"),
        "utf8",
      ),
    ).toContain('DEFAULT_APP_SLUG = "my-awesome-app"');

    const pkg = JSON.parse(
      fs.readFileSync(path.join(rootDir, "package.json"), "utf8"),
    ) as { name: string };
    expect(pkg.name).toBe("my-awesome-app");

    const envExample = fs.readFileSync(
      path.join(rootDir, ".env.example"),
      "utf8",
    );
    expect(envExample).toContain("localhost:5436/my_awesome_app");
    expect(envExample).toContain("localhost:5437/my_awesome_app_test");
    expect(envExample).toContain(
      "RESEND_FROM_EMAIL=My Awesome App <onboarding@resend.dev>",
    );
    expect(envExample).toContain("S3_BUCKET=my-awesome-app");
    expect(envExample).toContain("OTEL_SERVICE_NAME=my-awesome-app");

    const envLocal = fs.readFileSync(path.join(rootDir, ".env"), "utf8");
    expect(envLocal).toContain('NEXT_PUBLIC_APP_NAME="My Awesome App"');
    expect(envLocal).toContain("localhost:5436/my_awesome_app");

    const compose = fs.readFileSync(
      path.join(rootDir, "docker-compose.yml"),
      "utf8",
    );
    expect(compose).toContain("name: my-awesome-app");
    expect(compose).toContain("container_name: my-awesome-app-postgres");
    expect(compose).toContain("POSTGRES_DB: ${POSTGRES_DB:-my_awesome_app}");
    expect(compose).toContain("S3_BUCKET: ${S3_BUCKET:-my-awesome-app}");
    expect(compose).toContain("my_awesome_app_pgdata:");
    expect(compose).toContain(
      "./docker/observability/grafana/provisioning/my-awesome-app.yaml:/otel-lgtm/grafana/conf/provisioning/dashboards/my-awesome-app.yaml:ro",
    );
    expect(compose).toContain(
      "./docker/observability/grafana/dashboards:/otel-lgtm/grafana/dashboards/my-awesome-app:ro",
    );

    const composeTest = fs.readFileSync(
      path.join(rootDir, "docker-compose.test.yml"),
      "utf8",
    );
    expect(composeTest).toContain("name: my-awesome-app-test");
    expect(composeTest).toContain(
      "container_name: my-awesome-app-postgres-test",
    );
    expect(composeTest).toContain(
      "POSTGRES_DB: ${POSTGRES_TEST_DB:-my_awesome_app_test}",
    );

    expect(
      fs.existsSync(
        path.join(
          rootDir,
          "docker/observability/grafana/provisioning/my-awesome-app.yaml",
        ),
      ),
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(
          rootDir,
          "docker/observability/grafana/provisioning/next-boilerplate.yaml",
        ),
      ),
    ).toBe(false);

    const grafanaYaml = fs.readFileSync(
      path.join(
        rootDir,
        "docker/observability/grafana/provisioning/my-awesome-app.yaml",
      ),
      "utf8",
    );
    expect(grafanaYaml).toContain('name: "My Awesome App"');
    expect(grafanaYaml).toContain('folder: "My Awesome App"');
    expect(grafanaYaml).toContain(
      "path: /otel-lgtm/grafana/dashboards/my-awesome-app",
    );

    const dashboardRaw = fs.readFileSync(
      path.join(
        rootDir,
        "docker/observability/grafana/dashboards/my-awesome-app-overview.json",
      ),
      "utf8",
    );
    const dashboard = JSON.parse(dashboardRaw) as {
      title: string;
      uid: string;
      tags: string[];
      panels: Array<{ targets: Array<{ expr?: string; query?: string }> }>;
    };
    expect(dashboard.title).toBe("My Awesome App Overview");
    expect(dashboard.uid).toBe("my-awesome-app-overview");
    expect(dashboard.tags).toContain("my-awesome-app");
    expect(dashboard.panels[0]?.targets[0]?.expr).toContain(
      'service_name="my-awesome-app"',
    );
    expect(dashboard.panels[0]?.targets[1]?.query).toContain(
      'resource.service.name = "my-awesome-app"',
    );

    const ci = fs.readFileSync(
      path.join(rootDir, ".github/workflows/ci.yml"),
      "utf8",
    );
    expect(ci).toContain("POSTGRES_DB: my_awesome_app_test");
    expect(ci).toContain("localhost:5437/my_awesome_app_test");

    expect(
      fs.readFileSync(path.join(rootDir, "playwright.config.ts"), "utf8"),
    ).toContain("localhost:5437/my_awesome_app_test");
    expect(
      fs.readFileSync(
        path.join(rootDir, "src/test-utils/test-postgres-lifecycle.ts"),
        "utf8",
      ),
    ).toContain("localhost:5437/my_awesome_app_test");

    const readme = fs.readFileSync(path.join(rootDir, "README.md"), "utf8");
    expect(readme).toContain("# My Awesome App");
    expect(readme).toContain("Dev database (`my_awesome_app`)");
    expect(readme).toContain("bucket `my-awesome-app`");
    expect(readme).toContain("**My Awesome App Overview**");

    expect(
      fs.readFileSync(path.join(rootDir, "GLOSSARY.md"), "utf8"),
    ).toContain("# My Awesome App Domain Glossary");
  });

  it("runs the command in dry-run mode without changing files", () => {
    const rootDir = createTempRepoFixture();
    const before = fs.readFileSync(path.join(rootDir, "package.json"), "utf8");
    execFileSync(
      process.execPath,
      [path.resolve("scripts/rename-app.mjs"), "Demo App", "--dry-run"],
      { cwd: rootDir, stdio: "inherit" },
    );
    expect(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")).toBe(
      before,
    );
    expect(
      fs.existsSync(
        path.join(
          rootDir,
          "docker/observability/grafana/provisioning/demo-app.yaml",
        ),
      ),
    ).toBe(false);
  });

  it("renames again after a name containing quotes", () => {
    const rootDir = createTempRepoFixture();
    renameApp({ displayName: `Bob's "App"`, rootDir });
    renameApp({ displayName: "Final Brand", rootDir });
    expect(
      fs.readFileSync(
        path.join(rootDir, "src/lib/shared/app-config.ts"),
        "utf8",
      ),
    ).toContain('DEFAULT_APP_NAME = "Final Brand"');
  });

  it("handles consecutive renames including single-word to multi-word transitions", () => {
    const rootDir = createTempRepoFixture();

    renameApp({ displayName: "Demo", rootDir, dryRun: false });
    const second = renameApp({
      displayName: "Final Brand",
      rootDir,
      dryRun: false,
    });

    expect(second.dbNameChanged).toBe(true);
    expect(
      fs.readFileSync(path.join(rootDir, ".env.example"), "utf8"),
    ).toContain("localhost:5436/final_brand");
    expect(
      fs.readFileSync(path.join(rootDir, "docker-compose.yml"), "utf8"),
    ).toContain("final_brand_pgdata:");
    expect(fs.readFileSync(path.join(rootDir, "README.md"), "utf8")).toContain(
      "# Final Brand",
    );
    expect(
      fs.existsSync(
        path.join(
          rootDir,
          "docker/observability/grafana/dashboards/final-brand-overview.json",
        ),
      ),
    ).toBe(true);
  });
});
