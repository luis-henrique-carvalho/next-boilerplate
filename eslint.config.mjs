import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  eslintPluginPrettierRecommended,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "**/node_modules/**",
    "**/dist/**",
    "**/coverage/**",
    "test-results/**",
    "playwright-report/**",
    "**/generated/**",
    "graphify-out/**",
    ".agents/**",
    "**/.agents/**",
    ".worktrees/**",
    "**/.worktrees/**",
    "drizzle/**",
    "docs/**",
    "src/components/ui/**",
    "**/*.json",
  ]),
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["**/*.{ts,js,mjs}"],
    rules: {
      "max-lines-per-function": [
        "error",
        {
          max: 80,
          skipBlankLines: true,
          skipComments: true,
          IIFEs: true,
        },
      ],
    },
  },
  {
    files: ["**/*.{tsx,jsx}"],
    rules: {
      "react/no-multi-comp": ["error", { ignoreStateless: false }],
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "react/self-closing-comp": "error",
      "react/jsx-no-useless-fragment": "error",
      "react/jsx-curly-brace-presence": [
        "error",
        { props: "never", children: "never" },
      ],
      "react/no-array-index-key": "warn",
      "max-lines-per-function": [
        "error",
        {
          max: 200,
          skipBlankLines: true,
          skipComments: true,
          IIFEs: true,
        },
      ],
    },
  },
  {
    files: [
      "src/features/*/components/**",
      "src/features/*/hooks/**",
      "src/components/**",
      "src/hooks/**",
    ],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/db",
                "@/db/*",
                "**/*.server",
                "**/*.server.*",
                "drizzle-orm",
                "drizzle-orm/*",
                "postgres",
              ],
              message:
                "Client/UI code cannot import server modules, Drizzle, or database clients directly. Use Server Actions (*.actions.ts) or pass DTOs from Server Components.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/**/*.server.ts",
      "src/app/api/**/*.ts",
      "src/features/*/server/**/*.ts",
      "src/db/**/*.ts",
      "src/lib/auth.ts",
      "src/lib/inngest/**/*.ts",
    ],
    ignores: ["**/*.test.ts", "**/*.spec.ts"],
    rules: {
      "no-console": "error",
    },
  },
  {
    files: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "react/no-multi-comp": "off",
    },
  },
  {
    files: [
      "**/*.test.{ts,tsx,js,mjs}",
      "**/*.spec.{ts,tsx,js,mjs}",
      "**/*.e2e-spec.{ts,tsx,js,mjs}",
      "**/tests/**",
      "**/testing/**",
      "**/*.config.*",
    ],
    rules: {
      "max-lines-per-function": "off",
    },
  },
]);

export default eslintConfig;
