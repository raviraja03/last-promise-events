import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Unit tests run with Node type stripping, which rejects parameter properties.
      "@typescript-eslint/parameter-properties": "error",
      // Server-only modules must not leak into client bundles: keep imports explicit.
      "no-restricted-imports": [
        "error",
        { paths: [{ name: "next/router", message: "App Router only: use next/navigation." }] },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
