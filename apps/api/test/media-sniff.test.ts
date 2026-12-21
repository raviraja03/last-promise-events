import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { sniffImage } from "../src/modules/media/index.js";
import { GIF_BYTES, jpegBytes, pngBytes, SVG_BYTES, webpLosslessBytes } from "./support/images.js";

describe("image sniffing (type and dimensions from the bytes)", () => {
  it("recognises PNG, JPEG and WebP with their dimensions", () => {
    assert.deepEqual(sniffImage(pngBytes(1200, 630)), {
      ok: true,
      image: { mimeType: "image/png", extension: "png", width: 1200, height: 630 },
    });
    assert.deepEqual(sniffImage(jpegBytes(800, 600)), {
      ok: true,
      image: { mimeType: "image/jpeg", extension: "jpg", width: 800, height: 600 },
    });
    assert.deepEqual(sniffImage(webpLosslessBytes(640, 480)), {
      ok: true,
      image: { mimeType: "image/webp", extension: "webp", width: 640, height: 480 },
    });
  });

  it("refuses SVG (scriptable), GIF, text and truncated files", () => {
    for (const bytes of [
      SVG_BYTES,
      GIF_BYTES,
      Buffer.from("hello"),
      pngBytes(10, 10).subarray(0, 20),
      Buffer.alloc(0),
    ]) {
      assert.deepEqual(sniffImage(bytes), { ok: false, reason: "UNSUPPORTED_TYPE" });
    }
  });

  it("refuses decompression bombs and zero-sized images", () => {
    assert.deepEqual(sniffImage(pngBytes(20_000, 10)), { ok: false, reason: "BAD_DIMENSIONS" });
    assert.deepEqual(sniffImage(pngBytes(10_000, 10_000)), { ok: false, reason: "BAD_DIMENSIONS" });
    assert.deepEqual(sniffImage(pngBytes(0, 10)), { ok: false, reason: "BAD_DIMENSIONS" });
  });
});
