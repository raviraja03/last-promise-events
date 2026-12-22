import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";

import {
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3ServiceException,
} from "@aws-sdk/client-s3";

import { loadConfig } from "../src/config/index.js";
import { S3Storage, type S3ClientLike } from "../src/infrastructure/storage/index.js";

const SETTINGS = {
  bucket: "lpe-test-media",
  region: "ap-south-1",
  endpoint: undefined,
  forcePathStyle: false,
  accessKeyId: undefined,
  secretAccessKey: undefined,
  keyPrefix: "staging",
};

class StubS3 implements S3ClientLike {
  readonly sent: unknown[] = [];
  readonly objects = new Map<string, Buffer>();

  async send(command: unknown): Promise<unknown> {
    this.sent.push(command);
    if (command instanceof PutObjectCommand) {
      this.objects.set(String(command.input.Key), Buffer.from(command.input.Body as Buffer));
      return {};
    }
    if (command instanceof GetObjectCommand) {
      const bytes = this.objects.get(String(command.input.Key));
      if (!bytes) {
        throw new S3ServiceException({
          name: "NoSuchKey",
          $fault: "client",
          $metadata: { httpStatusCode: 404 },
        });
      }
      return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } };
    }
    if (command instanceof HeadBucketCommand) return {};
    throw new Error("unexpected command");
  }
}

describe("S3 object storage (D30)", () => {
  it("writes and reads objects under the environment's key prefix", async () => {
    const stub = new StubS3();
    const storage = new S3Storage(SETTINGS, stub);
    await storage.put("media/abc/original.png", Buffer.from("png-bytes"), "image/png");
    const put = stub.sent[0] as PutObjectCommand;
    assert.equal(put.input.Bucket, "lpe-test-media");
    assert.equal(put.input.Key, "staging/media/abc/original.png");
    assert.equal(put.input.ContentType, "image/png");
    assert.equal(put.input.ContentLength, 9);
    assert.deepEqual(await storage.get("media/abc/original.png"), Buffer.from("png-bytes"));
  });

  it("returns null for a missing object and passes other errors through", async () => {
    const stub = new StubS3();
    const storage = new S3Storage(SETTINGS, stub);
    assert.equal(await storage.get("media/missing"), null);
    const failing = new S3Storage(SETTINGS, {
      send: async () => {
        throw new S3ServiceException({
          name: "AccessDenied",
          $fault: "client",
          $metadata: { httpStatusCode: 403 },
        });
      },
    });
    await assert.rejects(failing.get("media/x"), { name: "AccessDenied" });
    await assert.rejects(failing.check(), { name: "AccessDenied" });
  });

  it("refuses keys the API did not generate", async () => {
    const storage = new S3Storage(SETTINGS, new StubS3());
    for (const key of ["../etc/passwd", "Media/UPPER", "/leading", "a//b", ""]) {
      await assert.rejects(storage.put(key, Buffer.from("x"), "text/plain"), /invalid storage key/, key);
    }
  });

  it("checks the bucket for readiness", async () => {
    const stub = new StubS3();
    await new S3Storage(SETTINGS, stub).check();
    assert.ok(stub.sent[0] instanceof HeadBucketCommand);
    assert.equal((stub.sent[0] as HeadBucketCommand).input.Bucket, "lpe-test-media");
  });

  // Live: TEST_S3_ENDPOINT, TEST_S3_BUCKET, TEST_S3_ACCESS_KEY_ID, TEST_S3_SECRET_ACCESS_KEY (MinIO locally).
  const live = process.env.TEST_S3_ENDPOINT;
  it(
    "round-trips against a real S3-compatible server",
    { skip: live ? false : "TEST_S3_ENDPOINT not set" },
    async () => {
      const config = loadConfig({
        MEDIA_STORAGE: "s3",
        S3_ENDPOINT: live,
        S3_FORCE_PATH_STYLE: "true",
        S3_BUCKET: process.env.TEST_S3_BUCKET,
        S3_ACCESS_KEY_ID: process.env.TEST_S3_ACCESS_KEY_ID,
        S3_SECRET_ACCESS_KEY: process.env.TEST_S3_SECRET_ACCESS_KEY,
        S3_KEY_PREFIX: "test",
      });
      const storage = new S3Storage(config.media.s3!);
      await storage.check();
      const key = `media/${randomUUID()}/original.bin`;
      const bytes = Buffer.from(Array.from({ length: 70_000 }, (_, i) => i % 251));
      await storage.put(key, bytes, "application/octet-stream");
      assert.deepEqual(await storage.get(key), bytes);
      assert.equal(await storage.get(`media/${randomUUID()}/none`), null);
    },
  );
});
