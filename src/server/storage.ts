import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { unavailable } from "@/server/http";

/**
 * File storage. STORAGE_DRIVER=local keeps files on this server's disk under STORAGE_LOCAL_DIR
 * (default ./storage). No object-storage driver exists yet (blocker MB4).
 */
function root() {
  if (process.env.STORAGE_DRIVER !== "local") throw unavailable("File uploads are not configured yet.");
  return path.resolve(process.env.STORAGE_LOCAL_DIR || "storage");
}

const safeKey = (key: string) => {
  if (!/^[a-z0-9-]+\/[a-z0-9-]+\.[a-z0-9]+$/.test(key)) throw new Error("Invalid storage key");
  return key;
};

export async function putObject(key: string, bytes: Uint8Array) {
  const file = path.join(root(), safeKey(key));
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes, { mode: 0o600 });
}

export async function getObject(key: string) {
  return readFile(path.join(root(), safeKey(key)));
}

export const mediaPath = (id: string | null | undefined) => (id ? `/api/v1/media/${id}` : null);
