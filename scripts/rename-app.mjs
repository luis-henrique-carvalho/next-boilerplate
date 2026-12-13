import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_APP_NAME = "Next-Boilerplate";

/**
 * Converts a display app name into a URL-, package-, and service-safe kebab-case slug.
 * @param {string} name
 * @returns {string}
 */
export function toAppSlug(name) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Converts a display app name into a PostgreSQL-safe snake_case identifier.
 * @param {string} name
 * @returns {string}
 */
export function toDbName(name) {
  return toAppSlug(name).replace(/-/g, "_");
}

/**
 * Derives display name, kebab-case slug, and snake_case DB identifier from a display name.
 * @param {string} rawName
 * @returns {{ displayName: string; slug: string; dbName: string }}
 */
export function deriveAppIdentifiers(rawName) {
  const displayName = rawName.trim();
  const slug = toAppSlug(displayName);
  if (!displayName || !slug || /[\r\n]/.test(displayName)) {
    throw new Error(
      "App name must contain at least one alphanumeric character.",
    );
  }
  return {
    displayName,
    slug,
    dbName: slug.replace(/-/g, "_"),
  };
}

/**
 * Parses CLI arguments for `scripts/rename-app.mjs`.
 * @param {string[]} argv
 * @returns {{ displayName: string; dryRun: boolean; help: boolean }}
 */
export function parseCliArgs(argv) {
  const help = argv.includes("--help") || argv.includes("-h");
  const dryRun = argv.includes("--dry-run");
  const positional = argv.filter((arg) => !arg.startsWith("-"));
  if (help) {
    return { displayName: "", dryRun, help: true };
  }
  const rawName = positional.join(" ").trim();
  if (!rawName || !toAppSlug(rawName)) {
    throw new Error(
      'Missing or invalid <New App Name>. Usage: pnpm app:rename "<New App Name>" [--dry-run]',
    );
  }
  return { displayName: rawName, dryRun, help: false };
}

/**
 * @param {string} rootDir
 * @returns {{ displayName: string; slug: string; dbName: string }}
 */
function readCurrentBranding(rootDir) {
  const appConfigPath = path.join(rootDir, "src/lib/shared/app-config.ts");
  if (!fs.existsSync(appConfigPath)) {
    return deriveAppIdentifiers(DEFAULT_APP_NAME);
  }
  const content = fs.readFileSync(appConfigPath, "utf8");
  const match = content.match(/DEFAULT_APP_NAME\s*=\s*("(?:\\.|[^"\\])*")/);
  const currentName = match ? JSON.parse(match[1]).trim() : DEFAULT_APP_NAME;
  return deriveAppIdentifiers(currentName);
}

/**
 * @param {string} content
 * @param {{ displayName: string; slug: string }} next
 * @returns {string}
 */
function transformAppConfig(content, next) {
  return content
    .replace(
      /(export const DEFAULT_APP_NAME\s*=\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/,
      (_match, prefix) => `${prefix}${JSON.stringify(next.displayName)}`,
    )
    .replace(
      /(const DEFAULT_APP_SLUG\s*=\s*)(["'])[^"']*\2/,
      `$1${JSON.stringify(next.slug)}`,
    );
}

/**
 * @param {string} content
 * @param {{ slug: string }} next
 * @returns {string}
 */
function transformPackageJson(content, next) {
  const parsed = JSON.parse(content);
  if (parsed.name === next.slug) {
    return content;
  }
  parsed.name = next.slug;
  return `${JSON.stringify(parsed, null, 2)}\n`;
}

/**
 * @param {string} content
 * @param {{ displayName: string; slug: string; dbName: string }} next
 * @returns {string}
 */
function transformEnvFile(content, next) {
  return content
    .replace(/^(DATABASE_URL=.*\/)[^/\s#?"']+/m, `$1${next.dbName}`)
    .replace(/^(TEST_DATABASE_URL=.*\/)[^/\s#?"']+/m, `$1${next.dbName}_test`)
    .replace(
      /^(RESEND_FROM_EMAIL=)([^<\n]*)(<[^>]+>)/m,
      (_match, prefix, _oldName, address) =>
        `${prefix}${next.displayName} ${address}`,
    )
    .replace(/^(S3_BUCKET=).*$/m, `$1${next.slug}`)
    .replace(/^(OTEL_SERVICE_NAME=).*$/m, `$1${next.slug}`)
    .replace(
      /^(NEXT_PUBLIC_APP_NAME=).*$/m,
      (_match, prefix) => `${prefix}${JSON.stringify(next.displayName)}`,
    );
}

/**
 * @param {string} content
 * @param {{ slug: string; dbName: string }} next
 * @returns {string}
 */
function transformDockerCompose(content, next) {
  return content
    .replace(/^name:\s*\S+/m, `name: ${next.slug}`)
    .replace(
      /^(\s*container_name:\s*)[^\s]+?(-(postgres|s3|inngest|otel-lgtm))\s*$/gm,
      `$1${next.slug}$2`,
    )
    .replace(/(\$\{POSTGRES_DB:-)[^}]+(\})/g, `$1${next.dbName}$2`)
    .replace(/(\$\{S3_BUCKET:-)[^}]+(\})/g, `$1${next.slug}$2`)
    .replace(
      /(\.\/docker\/observability\/grafana\/provisioning\/)[^/:\s]+(\.yaml:\/otel-lgtm\/grafana\/conf\/provisioning\/dashboards\/)[^/:\s]+(\.yaml:ro)/g,
      `$1${next.slug}$2${next.slug}$3`,
    )
    .replace(
      /(\.\/docker\/observability\/grafana\/dashboards:\/otel-lgtm\/grafana\/dashboards\/)[^:\s]+(:ro)/g,
      `$1${next.slug}$2`,
    )
    .replace(
      /^(\s*-\s*)[a-z0-9_]+(_(pgdata|s3|otel_lgtm):)/gm,
      `$1${next.dbName}$2`,
    )
    .replace(
      /^(\s*)[a-z0-9_]+(_(pgdata|s3|otel_lgtm):)/gm,
      `$1${next.dbName}$2`,
    )
    .replace(
      /^(\s*name:\s*)[a-z0-9_]+(_(pgdata|s3|otel_lgtm))\s*$/gm,
      `$1${next.dbName}$2`,
    );
}

/**
 * @param {string} content
 * @param {{ slug: string; dbName: string }} next
 * @returns {string}
 */
function transformDockerComposeTest(content, next) {
  return content
    .replace(/^name:\s*\S+/m, `name: ${next.slug}-test`)
    .replace(
      /^(\s*container_name:\s*)[^\s]+?-postgres-test\s*$/gm,
      `$1${next.slug}-postgres-test`,
    )
    .replace(/(\$\{POSTGRES_TEST_DB:-)[^}]+(\})/g, `$1${next.dbName}_test$2`);
}

/**
 * @param {string} content
 * @param {{ displayName: string; slug: string }} next
 * @returns {string}
 */
function transformGrafanaYaml(content, next) {
  return content
    .replace(
      /^(\s*-\s*name:\s*)(["']?)[^\n]+\2\s*$/m,
      (_match, prefix) => `${prefix}${JSON.stringify(next.displayName)}`,
    )
    .replace(
      /^(\s*folder:\s*)(["']?)[^\n]+\2\s*$/m,
      (_match, prefix) => `${prefix}${JSON.stringify(next.displayName)}`,
    )
    .replace(
      /^(\s*path:\s*\/otel-lgtm\/grafana\/dashboards\/)\S+/m,
      `$1${next.slug}`,
    );
}

/**
 * @param {string} content
 * @param {{ displayName: string; slug: string }} next
 * @returns {string}
 */
function transformGrafanaDashboard(content, next) {
  const parsed = JSON.parse(content);
  const serialized = JSON.stringify(parsed)
    .replace(/service_name=\\"[^"\\]+\\"/g, `service_name=\\"${next.slug}\\"`)
    .replace(
      /resource\.service\.name = \\"[^"\\]+\\"/g,
      `resource.service.name = \\"${next.slug}\\"`,
    );
  const updated = JSON.parse(serialized);
  updated.title = `${next.displayName} Overview`;
  updated.uid = `${next.slug}-overview`;
  if (Array.isArray(updated.tags)) {
    updated.tags = [
      next.slug,
      ...updated.tags.filter((tag, index) => index > 0 && tag !== next.slug),
    ];
  }
  return `${JSON.stringify(updated, null, 2)}\n`;
}

/**
 * @param {string} content
 * @param {{ dbName: string }} next
 * @returns {string}
 */
function transformTestDbReference(content, next) {
  return content
    .replace(/^( *POSTGRES_DB:\s*)\S+/gm, `$1${next.dbName}_test`)
    .replace(
      /(postgresql:\/\/[^/\s"'`]+?\/)[a-z0-9_]+_test/g,
      `$1${next.dbName}_test`,
    );
}

/**
 * @param {string} content
 * @param {{ displayName: string; slug: string; dbName: string }} current
 * @param {{ displayName: string; slug: string; dbName: string }} next
 * @returns {string}
 */
function transformMarkdownDoc(content, current, next) {
  let updated = content
    .replace(
      /(postgresql:\/\/[^/\s`'")#?]+\/)([a-z0-9_]+?)(_test)?(?=[\s`'")#?]|$)/g,
      (_match, prefix, _db, testSuffix) =>
        `${prefix}${next.dbName}${testSuffix ?? ""}`,
    )
    .replace(
      /Dev database \(`?[a-z0-9_]+`?\)/g,
      `Dev database (\`${next.dbName}\`)`,
    )
    .replace(
      /(`?)([^`\n<]+?) <onboarding@resend\.dev>(`?)/g,
      (_match, before, _oldName, after) =>
        `${before}${next.displayName} <onboarding@resend.dev>${after}`,
    );

  if (current.dbName !== current.slug) {
    updated = updated.replaceAll(current.dbName, next.dbName);
  }
  updated = updated
    .replaceAll(current.slug, next.slug)
    .replaceAll(current.displayName, next.displayName);

  return updated;
}

/**
 * @param {string} rootDir
 * @param {string} dirRelPath
 * @param {string} preferredName
 * @param {string} suffix
 * @returns {string | null}
 */
function findMatchingFile(rootDir, dirRelPath, preferredName, suffix) {
  const dirAbs = path.join(rootDir, dirRelPath);
  if (!fs.existsSync(dirAbs)) {
    return null;
  }
  const preferredRel = path.posix.join(dirRelPath, preferredName);
  if (fs.existsSync(path.join(rootDir, preferredRel))) {
    return preferredRel;
  }
  const match = fs.readdirSync(dirAbs).find((entry) => entry.endsWith(suffix));
  return match ? path.posix.join(dirRelPath, match) : null;
}

/**
 * @param {string} rootDir
 * @param {string} relPath
 * @param {(content: string) => string} transformFn
 * @param {boolean} dryRun
 * @param {string[]} changedFiles
 */
function applyTransform(rootDir, relPath, transformFn, dryRun, changedFiles) {
  const absPath = path.join(rootDir, relPath);
  if (!fs.existsSync(absPath)) {
    return;
  }
  const original = fs.readFileSync(absPath, "utf8");
  const updated = transformFn(original);
  if (updated === original) {
    return;
  }
  if (!dryRun) {
    fs.writeFileSync(absPath, updated, "utf8");
  }
  changedFiles.push(relPath);
}

/**
 * @param {string} rootDir
 * @param {string} fromRel
 * @param {string} toRel
 * @param {boolean} dryRun
 * @param {Array<{ from: string; to: string }>} renamedFiles
 */
function applyRename(rootDir, fromRel, toRel, dryRun, renamedFiles) {
  if (!fromRel || fromRel === toRel) {
    return;
  }
  if (!dryRun) {
    fs.renameSync(path.join(rootDir, fromRel), path.join(rootDir, toRel));
  }
  renamedFiles.push({ from: fromRel, to: toRel });
}

/**
 * @param {{
 *   rootDir: string;
 *   currentSlug: string;
 *   identifiers: { displayName: string; slug: string; dbName: string };
 *   dryRun: boolean;
 *   changedFiles: string[];
 *   renamedFiles: Array<{ from: string; to: string }>;
 * }} params
 */
function renameGrafanaFiles({
  rootDir,
  currentSlug,
  identifiers,
  dryRun,
  changedFiles,
  renamedFiles,
}) {
  const grafanaYamlRel = findMatchingFile(
    rootDir,
    "docker/observability/grafana/provisioning",
    `${currentSlug}.yaml`,
    ".yaml",
  );
  if (grafanaYamlRel) {
    applyTransform(
      rootDir,
      grafanaYamlRel,
      (c) => transformGrafanaYaml(c, identifiers),
      dryRun,
      changedFiles,
    );
    applyRename(
      rootDir,
      grafanaYamlRel,
      `docker/observability/grafana/provisioning/${identifiers.slug}.yaml`,
      dryRun,
      renamedFiles,
    );
  }

  const dashboardRel = findMatchingFile(
    rootDir,
    "docker/observability/grafana/dashboards",
    `${currentSlug}-overview.json`,
    "-overview.json",
  );
  if (dashboardRel) {
    applyTransform(
      rootDir,
      dashboardRel,
      (c) => transformGrafanaDashboard(c, identifiers),
      dryRun,
      changedFiles,
    );
    applyRename(
      rootDir,
      dashboardRel,
      `docker/observability/grafana/dashboards/${identifiers.slug}-overview.json`,
      dryRun,
      renamedFiles,
    );
  }
}

/**
 * Renames static app branding across config, env, Docker, Grafana, CI, tests, and docs.
 * @param {{ displayName: string; rootDir?: string; dryRun?: boolean }} options
 */
export function renameApp({
  displayName,
  rootDir = process.cwd(),
  dryRun = false,
}) {
  const current = readCurrentBranding(rootDir);
  const identifiers = deriveAppIdentifiers(displayName);
  for (const target of [
    `docker/observability/grafana/provisioning/${identifiers.slug}.yaml`,
    `docker/observability/grafana/dashboards/${identifiers.slug}-overview.json`,
  ]) {
    const old = target.replace(identifiers.slug, current.slug);
    if (old !== target && fs.existsSync(path.join(rootDir, target))) {
      throw new Error(`Refusing to overwrite existing file: ${target}`);
    }
  }
  /** @type {string[]} */
  const changedFiles = [];
  /** @type {Array<{ from: string; to: string }>} */
  const renamedFiles = [];

  /** @type {Array<[string, (content: string) => string]>} */
  const updates = [
    ["src/lib/shared/app-config.ts", (c) => transformAppConfig(c, identifiers)],
    ["package.json", (c) => transformPackageJson(c, identifiers)],
    [".env.example", (c) => transformEnvFile(c, identifiers)],
    [".env", (c) => transformEnvFile(c, identifiers)],
    ["docker-compose.yml", (c) => transformDockerCompose(c, identifiers)],
    [
      "docker-compose.test.yml",
      (c) => transformDockerComposeTest(c, identifiers),
    ],
    [
      ".github/workflows/ci.yml",
      (c) => transformTestDbReference(c, identifiers),
    ],
    ["playwright.config.ts", (c) => transformTestDbReference(c, identifiers)],
    [
      "src/test-utils/test-postgres-lifecycle.ts",
      (c) => transformTestDbReference(c, identifiers),
    ],
    ["README.md", (c) => transformMarkdownDoc(c, current, identifiers)],
    ["GLOSSARY.md", (c) => transformMarkdownDoc(c, current, identifiers)],
  ];

  for (const [relPath, fn] of updates) {
    applyTransform(rootDir, relPath, fn, dryRun, changedFiles);
  }

  renameGrafanaFiles({
    rootDir,
    currentSlug: current.slug,
    identifiers,
    dryRun,
    changedFiles,
    renamedFiles,
  });

  return {
    identifiers,
    previous: current,
    changedFiles,
    renamedFiles,
    dbNameChanged: current.dbName !== identifiers.dbName,
    dryRun,
  };
}

/**
 * @param {ReturnType<typeof renameApp>} result
 */
function printSummary(result) {
  const mode = result.dryRun ? " (dry-run)" : "";
  const { displayName, slug, dbName } = result.identifiers;
  console.log(
    `Renamed app branding${mode}: "${displayName}" (slug: ${slug}, db: ${dbName})`,
  );

  if (result.changedFiles.length === 0 && result.renamedFiles.length === 0) {
    console.log("No files needed updates.");
    return;
  }

  for (const file of result.changedFiles) {
    console.log(`  updated: ${file}`);
  }
  for (const rename of result.renamedFiles) {
    console.log(`  renamed: ${rename.from} -> ${rename.to}`);
  }
  if (result.dbNameChanged) {
    console.log(
      "\nPostgres DB name changed. Recreate the Postgres volume when ready.",
    );
  }
}

function main() {
  try {
    const args = parseCliArgs(process.argv.slice(2));
    if (args.help) {
      console.log('Usage: pnpm app:rename "<New App Name>" [--dry-run]');
      return;
    }
    const result = renameApp({
      displayName: args.displayName,
      dryRun: args.dryRun,
    });
    printSummary(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  main();
}
