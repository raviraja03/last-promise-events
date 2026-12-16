import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { requireMembership } from "@/server/authz";
import { db, HttpError, json, query, route } from "@/server/http";
import { rateLimit } from "@/server/request";
import { mediaPath, putObject } from "@/server/storage";

const MAX_BYTES = 10 * 1024 * 1024;
const schema = z.object({
  purpose: z.enum(["BUSINESS_LOGO", "BUSINESS_COVER", "PORTFOLIO", "VERIFICATION_DOCUMENT"]),
  businessId: z.uuid(),
});

/** Detects the real file type from its first bytes; the client's Content-Type is not trusted. */
function sniff(bytes: Uint8Array): { mime: string; ext: string } | null {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp" && /^(heic|heix|mif1|msf1)$/.test(String.fromCharCode(...b.slice(8, 12)))) return { mime: "image/heic", ext: "heic" };
  if (String.fromCharCode(...b.slice(0, 5)) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  return null;
}

async function readBinary(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "BAD_REQUEST", "Send the file as the request body.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Files can be at most 10 MB."); }
    chunks.push(value);
  }
  if (!size) throw new HttpError(400, "BAD_REQUEST", "The file is empty.");
  return Buffer.concat(chunks);
}

/** `POST /api/v1/uploads?purpose=…&businessId=…` with the raw file as the body. */
export const POST = route(async (request) => {
  const auth = await requireUser(request, { verified: true });
  const q = query(request, schema);
  await requireMembership(auth.user.id, q.businessId, q.purpose === "VERIFICATION_DOCUMENT" ? "OWNER" : "MANAGER");
  await rateLimit(`upload:${auth.user.id}`, 60, 3600);
  const bytes = await readBinary(request);
  const type = sniff(bytes);
  const allowed = q.purpose === "VERIFICATION_DOCUMENT" ? type !== null : type !== null && type.mime !== "application/pdf";
  if (!type || !allowed) throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", q.purpose === "VERIFICATION_DOCUMENT" ? "Upload a JPEG, PNG, WebP, HEIC or PDF file." : "Upload a JPEG, PNG, WebP or HEIC image.");
  const id = randomUUID();
  const storageKey = `${q.purpose.toLowerCase().replace(/_/g, "-")}/${id}.${type.ext}`;
  await putObject(storageKey, bytes);
  await db().mediaAsset.create({ data: { id, uploadedByUserId: auth.user.id, businessId: q.businessId, purpose: q.purpose, visibility: q.purpose === "VERIFICATION_DOCUMENT" ? "PRIVATE" : "PUBLIC", storageKey, mimeType: type.mime, byteSize: bytes.byteLength } });
  return json({ mediaId: id, url: mediaPath(id) }, 201);
});
