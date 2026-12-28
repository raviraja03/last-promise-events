import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Expo app has its own ESLint config and lint script.
    "apps/**",
    // Shared packages are linted with the Expo rules (packages/eslint.config.mjs) via apps/consumer `npm run lint`.
    "packages/**",
  ]),
]);

export default eslintConfig;
