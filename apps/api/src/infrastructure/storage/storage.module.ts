import { type DynamicModule, Global, Module } from "@nestjs/common";

import type { AppConfig } from "../../config/index.js";
import { LocalDiskStorage, OBJECT_STORAGE } from "./object-storage.js";

@Global()
@Module({})
export class StorageModule {
  static register(config: AppConfig): DynamicModule {
    // Only the local driver exists; the configuration refuses it in production (D15).
    const storage = new LocalDiskStorage(config.media.localDir);
    return {
      module: StorageModule,
      providers: [{ provide: OBJECT_STORAGE, useValue: storage }],
      exports: [OBJECT_STORAGE],
    };
  }
}
