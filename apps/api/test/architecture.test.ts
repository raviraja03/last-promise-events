import "reflect-metadata";

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { Type } from "@nestjs/common";

import {
  ANY_OF_PERMISSIONS,
  IS_PUBLIC,
  IS_SELF_SERVICE,
  REQUIRED_PERMISSIONS,
} from "../src/common/auth/index.js";
import { DOMAIN_MODULES } from "../src/modules/index.js";
import { isRegisteredPermission } from "../src/modules/rbac/index.js";
import { ProbeController } from "./fixtures/probe.module.js";

// Compiled to dist-test/test/, so the TypeScript sources are two levels up.
const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const srcRoot = join(apiRoot, "src");
const modulesRoot = join(srcRoot, "modules");

function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "generated" ? [] : tsFiles(full);
    return name.endsWith(".ts") ? [full] : [];
  });
}

function importsOf(file: string): string[] {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)].map(
    (match) => match[1]!,
  );
}

const toPosix = (path: string) => path.split(sep).join("/");

/** Routes of a controller that have none of @Public(), @SelfService(), @RequirePermission() or @RequireAnyPermission(). */
function unguardedRoutes(controller: Type): string[] {
  const classPublic = Reflect.getMetadata(IS_PUBLIC, controller) === true;
  const classPermissions = Reflect.getMetadata(REQUIRED_PERMISSIONS, controller) as string[] | undefined;
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype)
    .filter((name) => name !== "constructor" && typeof prototype[name] === "function")
    .filter((name) => Reflect.getMetadata("method", prototype[name] as object) !== undefined)
    .filter((name) => {
      const handler = prototype[name] as object;
      const isPublic =
        classPublic ||
        Reflect.getMetadata(IS_PUBLIC, handler) === true ||
        Reflect.getMetadata(IS_SELF_SERVICE, handler) === true;
      const permissions =
        (Reflect.getMetadata(REQUIRED_PERMISSIONS, handler) as string[] | undefined) ?? classPermissions;
      const anyOf = Reflect.getMetadata(ANY_OF_PERMISSIONS, handler) as string[] | undefined;
      return !isPublic && !(permissions && permissions.length > 0) && !(anyOf && anyOf.length > 0);
    })
    .map((name) => `${controller.name}.${name}`);
}

describe("architecture (ADR-004)", () => {
  it("registers exactly one domain module per folder in src/modules", () => {
    const folders = readdirSync(modulesRoot).filter((name) =>
      statSync(join(modulesRoot, name)).isDirectory(),
    );
    assert.deepEqual(Object.keys(DOMAIN_MODULES).sort(), folders.sort());
    assert.equal(folders.length, 19);
  });

  it("gives every module a public index.ts and a <name>.module.ts", () => {
    for (const name of Object.keys(DOMAIN_MODULES)) {
      assert.ok(statSync(join(modulesRoot, name, "index.ts")).isFile(), `${name}/index.ts`);
      assert.ok(statSync(join(modulesRoot, name, `${name}.module.ts`)).isFile(), `${name}/${name}.module.ts`);
    }
  });

  it("modules reach other modules only through their index.ts", () => {
    const violations: string[] = [];
    for (const file of tsFiles(modulesRoot)) {
      const owner = relative(modulesRoot, file).split(sep)[0]!;
      for (const specifier of importsOf(file)) {
        if (!specifier.startsWith(".")) continue;
        const target = relative(modulesRoot, resolve(dirname(file), specifier));
        if (target.startsWith("..")) continue; // outside src/modules
        const [targetModule, ...rest] = target.split(sep);
        if (targetModule !== owner && toPosix(rest.join("/")) !== "index.js") {
          violations.push(`${toPosix(relative(srcRoot, file))} -> ${specifier}`);
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  it("only infrastructure/prisma imports the generated Prisma client", () => {
    const violations = tsFiles(srcRoot)
      .filter((file) => !toPosix(relative(srcRoot, file)).startsWith("infrastructure/prisma/"))
      .filter((file) => importsOf(file).some((specifier) => specifier.includes("generated/prisma")))
      .map((file) => toPosix(relative(srcRoot, file)));
    assert.deepEqual(violations, []);
  });

  it("common/ and config/ never depend on domain modules", () => {
    const violations = tsFiles(srcRoot)
      .filter((file) => /^(common|config)\//.test(toPosix(relative(srcRoot, file))))
      .filter((file) =>
        importsOf(file).some(
          (specifier) =>
            specifier.startsWith(".") && toPosix(resolve(dirname(file), specifier)).includes("/src/modules/"),
        ),
      )
      .map((file) => toPosix(relative(srcRoot, file)));
    assert.deepEqual(violations, []);
  });

  const controllers = Object.values(DOMAIN_MODULES).flatMap(
    (module) => (Reflect.getMetadata("controllers", module) as Type[] | undefined) ?? [],
  );

  it("every route declares @Public(), @SelfService() or @RequirePermission() (deny-by-default contract)", () => {
    assert.ok(controllers.length > 0);
    assert.deepEqual(controllers.flatMap(unguardedRoutes), []);
    // The check itself works: the probe fixture has one deliberately undecorated route.
    assert.deepEqual(unguardedRoutes(ProbeController), ["ProbeController.undecorated"]);
  });

  it("every permission a route requires is in the code-owned registry (ADR-007)", () => {
    const unknown = controllers.flatMap((controller) => {
      const prototype = controller.prototype as Record<string, unknown>;
      return Object.getOwnPropertyNames(prototype)
        .filter((name) => name !== "constructor" && typeof prototype[name] === "function")
        .flatMap((name) => [
          ...((Reflect.getMetadata(REQUIRED_PERMISSIONS, prototype[name] as object) as
            string[] | undefined) ?? []),
          ...((Reflect.getMetadata(ANY_OF_PERMISSIONS, prototype[name] as object) as string[] | undefined) ??
            []),
        ])
        .filter((key) => !isRegisteredPermission(key))
        .map((key) => `${controller.name}: ${key}`);
    });
    assert.deepEqual(unknown, []);
  });

  it("no route combines @RequirePermission() with @RequireAnyPermission() (the guard would ignore the any-of)", () => {
    const mixed = controllers.flatMap((controller) => {
      const prototype = controller.prototype as Record<string, unknown>;
      return Object.getOwnPropertyNames(prototype)
        .filter((name) => name !== "constructor" && typeof prototype[name] === "function")
        .filter((name) => {
          const handler = prototype[name] as object;
          return (
            Reflect.getMetadata(REQUIRED_PERMISSIONS, handler) !== undefined &&
            Reflect.getMetadata(ANY_OF_PERMISSIONS, handler) !== undefined
          );
        })
        .map((name) => `${controller.name}.${name}`);
    });
    assert.deepEqual(mixed, []);
  });
});
