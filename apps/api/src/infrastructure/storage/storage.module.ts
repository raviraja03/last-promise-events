import { type DynamicModule, Global, Module } from "@nestjs/common";

import type { AppConfig } from "../../config/index.js";
import { LocalDiskStorage, OBJECT_STORAGE, type ObjectStorage } from "./object-storage.js";
import { S3Storage } from "./s3-storage.js";

@Global()
@Module({})
export class StorageModule {
  static register(config: AppConfig): DynamicModule {
    // The configuration refuses the local driver in production and staging (D15, D30).
    const storage: ObjectStorage = config.media.s3
      ? new S3Storage(config.media.s3)
      : new LocalDiskStorage(config.media.localDir);
    return {
      module: StorageModule,
      providers: [{ provide: OBJECT_STORAGE, useValue: storage }],
      exports: [OBJECT_STORAGE],
    };
  }
}
