import {
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";

import type { AppConfig } from "../../config/index.js";
import { assertStorageKey, type ObjectStorage } from "./object-storage.js";

type S3Settings = NonNullable<AppConfig["media"]["s3"]>;

/** The part of the SDK client this driver uses (lets tests supply a stand-in). */
export interface S3ClientLike {
  send(command: unknown): Promise<unknown>;
}

/**
 * S3-compatible object storage (D7 / D30): AWS S3 (Mumbai) in production, MinIO locally, R2 if legal
 * review allows it for public media. Objects are private: the bucket must block public access, and
 * the API streams bytes to authorised callers itself. Every key is prefixed with S3_KEY_PREFIX so
 * staging and production can never read or overwrite each other's objects.
 */
export class S3Storage implements ObjectStorage {
  private readonly client: S3ClientLike;
  private readonly bucket: string;
  private readonly prefix: string;

  constructor(settings: S3Settings, client?: S3ClientLike) {
    this.bucket = settings.bucket;
    this.prefix = settings.keyPrefix ? `${settings.keyPrefix}/` : "";
    this.client =
      client ??
      new S3Client({
        region: settings.region,
        endpoint: settings.endpoint,
        forcePathStyle: settings.forcePathStyle,
        // Static keys only when configured; otherwise the SDK's chain (instance role, AWS_* env, profile).
        credentials:
          settings.accessKeyId && settings.secretAccessKey
            ? { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey }
            : undefined,
        maxAttempts: 3,
      });
  }

  private objectKey(key: string): string {
    assertStorageKey(key);
    return this.prefix + key;
  }

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(key),
        Body: bytes,
        ContentType: contentType,
        ContentLength: bytes.length,
      }),
    );
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      const result = (await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: this.objectKey(key) }),
      )) as { Body?: { transformToByteArray(): Promise<Uint8Array> } };
      if (!result.Body) return null;
      return Buffer.from(await result.Body.transformToByteArray());
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  /** Readiness: the bucket exists and these credentials may use it. */
  async check(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }
}

function isNotFound(error: unknown): boolean {
  if (error instanceof S3ServiceException) {
    return error.name === "NoSuchKey" || error.name === "NotFound" || error.$metadata.httpStatusCode === 404;
  }
  return (error as { name?: string } | null)?.name === "NoSuchKey";
}
