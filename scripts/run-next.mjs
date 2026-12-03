// Runs `next dev` / `next start` using the port defined in .env.
// Uses PORT if set, otherwise the port from NEXT_PUBLIC_SITE_URL.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const command = process.argv[2] ?? "dev";

if (existsSync(".env")) process.loadEnvFile(".env");

let port = process.env.PORT;
if (!port && process.env.NEXT_PUBLIC_SITE_URL) {
  try {
    port = new URL(process.env.NEXT_PUBLIC_SITE_URL).port;
  } catch {}
}

const args = ["next", command, ...(port ? ["-p", port] : [])];
const child = spawn("npx", args, { stdio: "inherit", shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
