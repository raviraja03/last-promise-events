// Development loop without the Nest CLI: tsc in watch mode + node --watch on the compiled output.
// Reads apps/api/.env if present (never committed). Stop with Ctrl+C.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const apiRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const tsc = join(dirname(require.resolve("typescript/package.json")), "bin", "tsc");
const children = [];

function run(args, label) {
  const child = spawn(process.execPath, args, { cwd: apiRoot, stdio: "inherit" });
  child.on("exit", (code) => {
    if (code !== 0 && code !== null) console.error(`[dev] ${label} exited with code ${code}`);
  });
  children.push(child);
  return child;
}

// One full build first so dist/main.js exists before node starts watching it.
const initial = spawn(process.execPath, [tsc, "-p", "tsconfig.build.json"], {
  cwd: apiRoot,
  stdio: "inherit",
});
initial.on("exit", (code) => {
  if (code !== 0) {
    console.error("[dev] initial build failed");
    process.exit(code ?? 1);
  }
  run([tsc, "-p", "tsconfig.build.json", "--watch", "--preserveWatchOutput"], "tsc");
  const envFile = join(apiRoot, ".env");
  run(
    [
      "--enable-source-maps",
      "--watch-path=dist",
      ...(existsSync(envFile) ? [`--env-file=${envFile}`] : []),
      "dist/main.js",
    ],
    "api",
  );
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    for (const child of children) child.kill(signal);
    process.exit(0);
  });
}
