import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

import { createPrismaClient, type PrismaClient } from "../infrastructure/prisma/index.js";

/**
 * Opens the database for a one-off command. Reads DATABASE_URL from the environment, or from
 * apps/api/.env when present. Never prints the URL.
 */
export function openCliDatabase(): PrismaClient {
  const envFile = join(process.cwd(), ".env");
  if (!process.env.DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    process.stderr.write("DATABASE_URL is not set (environment or apps/api/.env).\n");
    process.exit(1);
  }
  return createPrismaClient({ url, poolMax: 2 });
}

export function argValue(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : undefined;
}

export const hasFlag = (name: string) => process.argv.includes(`--${name}`);

export function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => rl.question(question, (answer) => (rl.close(), resolve(answer.trim()))));
}

/** Reads a line without echoing it (passwords). Requires an interactive terminal. */
export function promptHidden(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const writable = rl as unknown as { _writeToOutput: (text: string) => void };
  let asked = false;
  writable._writeToOutput = (text: string) => {
    if (!asked) {
      process.stdout.write(text);
      asked = true;
    }
  };
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    }),
  );
}

export async function runCli(main: () => Promise<void>): Promise<void> {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
