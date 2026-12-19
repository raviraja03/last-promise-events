import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist/**", "dist-test/**", "src/generated/**", ".prisma/**"]),
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    rules: {
      // Logs go through the Nest/pino logger so they are structured and carry the request ID.
      "no-console": "error",
      eqeqeq: ["error", "always"],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@prisma/client",
              message:
                "Use PrismaService (src/infrastructure/prisma); the client is generated into src/generated.",
            },
            { name: "@nestjs/config", message: "Use the zod ConfigModule in src/config." },
            { name: "class-validator", message: "Validate with zod schemas (@Body({ schema }))." },
          ],
        },
      ],
    },
  },
  {
    files: ["test/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly" } },
    rules: { "no-console": "off" },
  },
]);
