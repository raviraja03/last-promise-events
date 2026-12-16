// Runs `next dev` / `next start` on the port configured in the environment.
//
// Next.js reads PORT only from the real process environment, not from .env files, because the
// HTTP server starts before .env is loaded. This wrapper reads PORT (or, failing that, the port
// of NEXT_PUBLIC_SITE_URL) from the .env files and passes ONLY that value to Next.js.
// All other variables are left for Next.js to load itself, so its "$" expansion rules (e.g. the
// "\$" escaping in ADMIN_PASSWORD_HASH) apply exactly as they do without this wrapper.
//
// Precedence: real environment > .env.<mode>.local > .env.local > .env.<mode> > .env
// Extra arguments are passed through, and an explicit `-p` / `--port` still wins:
//   npm run dev -- -p 4000
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { constants } from "node:os";
import { parseEnv } from "node:util";

const [command = "dev", ...extraArgs] = process.argv.slice(2);
const mode = command === "dev" ? "development" : "production";

const fileEnv = {};
for (const file of [".env", `.env.${mode}`, ".env.local", `.env.${mode}.local`]) {
  if (existsSync(file)) Object.assign(fileEnv, parseEnv(readFileSync(file, "utf8")));
}

function portFromUrl(value) {
  try {
    return value ? new URL(value).port : "";
  } catch {
    return "";
  }
}

const port =
  process.env.PORT ||
  fileEnv.PORT ||
  portFromUrl(process.env.NEXT_PUBLIC_SITE_URL || fileEnv.NEXT_PUBLIC_SITE_URL);

if (port && !(/^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535)) {
  console.error(`Invalid PORT "${port}": use a number between 1 and 65535.`);
  process.exit(1);
}

const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, command, ...extraArgs], {
  stdio: "inherit",
  env: port ? { ...process.env, PORT: port } : process.env,
});

// Forward stop signals so process managers (systemd, pm2, Docker) can shut Next.js down cleanly.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => child.kill(signal));
}

// Exit with Next's status; if it was stopped by a signal, use the conventional 128 + signal number.
child.on("exit", (code, signal) => {
  process.exit(signal ? 128 + (constants.signals[signal] ?? 0) : (code ?? 0));
});
