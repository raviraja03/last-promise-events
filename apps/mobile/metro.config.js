// Metro configuration for the Consumer app.
//
// Shared source packages live in ../../packages (no npm workspaces; see docs/mobile/ARCHITECTURE.md §2.1).
// - watchFolders lets Metro bundle files from ../../packages.
// - Bare imports made *from* a shared package (react, react-native, zod, …) are resolved as if they
//   came from this app, so there is exactly one copy of each library: this app's node_modules.
//   Without this, an import in ../../packages would walk up to the website's node_modules at the
//   repository root and could load a second React.
// - The @lp/* names themselves come from the "paths" in tsconfig.json.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const packagesRoot = path.resolve(projectRoot, '../../packages');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [...(config.watchFolders ?? []), packagesRoot];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];

const isBareImport = (name) => !name.startsWith('.') && !path.isAbsolute(name) && !name.startsWith('@lp/');
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (context.originModulePath.startsWith(packagesRoot + path.sep) && isBareImport(moduleName)) {
    return context.resolveRequest(
      { ...context, originModulePath: path.join(projectRoot, 'package.json') },
      moduleName,
      platform,
    );
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
