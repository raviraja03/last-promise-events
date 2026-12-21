/**
 * Identifies an uploaded image from its bytes, never from the file name or the declared Content-Type
 * (both are client-controlled). Pure: no I/O. Only JPEG, PNG and WebP are accepted; SVG (scriptable),
 * GIF, HEIC and everything else are refused.
 */

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AcceptedImageType = (typeof ACCEPTED_IMAGE_TYPES)[number];

export interface SniffedImage {
  readonly mimeType: AcceptedImageType;
  readonly extension: "jpg" | "png" | "webp";
  readonly width: number;
  readonly height: number;
}

/** Refuse decompression bombs: a small file can declare enormous dimensions. */
export const MAX_IMAGE_DIMENSION = 12_000;
export const MAX_IMAGE_PIXELS = 50_000_000;

function png(bytes: Buffer): SniffedImage | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || !signature.every((byte, index) => bytes[index] === byte)) return null;
  if (bytes.toString("latin1", 12, 16) !== "IHDR") return null;
  return {
    mimeType: "image/png",
    extension: "png",
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

function jpeg(bytes: Buffer): SniffedImage | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1]!;
    // Fill bytes and markers without a length.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end of image or scan before a frame header
    const length = bytes.readUInt16BE(offset + 2);
    if (length < 2) return null;
    // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return {
        mimeType: "image/jpeg",
        extension: "jpg",
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7),
      };
    }
    offset += 2 + length;
  }
  return null;
}

function webp(bytes: Buffer): SniffedImage | null {
  if (bytes.length < 30) return null;
  if (bytes.toString("latin1", 0, 4) !== "RIFF" || bytes.toString("latin1", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("latin1", 12, 16);
  const base = { mimeType: "image/webp", extension: "webp" } as const;
  if (chunk === "VP8 ") {
    // Lossy: a key frame starts with the 9D 01 2A start code; 14-bit dimensions follow.
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    return { ...base, width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(21);
    return { ...base, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return { ...base, width, height };
  }
  return null;
}

export type SniffResult =
  | { readonly ok: true; readonly image: SniffedImage }
  | { readonly ok: false; readonly reason: "UNSUPPORTED_TYPE" | "BAD_DIMENSIONS" };

export function sniffImage(bytes: Buffer): SniffResult {
  const image = png(bytes) ?? jpeg(bytes) ?? webp(bytes);
  if (!image) return { ok: false, reason: "UNSUPPORTED_TYPE" };
  const { width, height } = image;
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    return { ok: false, reason: "BAD_DIMENSIONS" };
  }
  return { ok: true, image };
}
