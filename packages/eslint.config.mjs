// Lint config for the shared packages: the Consumer app's Expo rules, with bare imports resolved from
// apps/mobile/node_modules (where the packages' peer dependencies are installed). The @lp/* aliases are
// resolved and type-checked by TypeScript (`npm run typecheck` in apps/mobile), so ESLint skips them.
// Run via `npm run lint` in apps/mobile.
import { fileURLToPath } from 'node:url';

import mobileConfig from '../apps/mobile/eslint.config.mjs';

const mobileNodeModules = fileURLToPath(new URL('../apps/mobile/node_modules', import.meta.url));

export default [
  ...mobileConfig,
  {
    settings: {
      'import/resolver': {
        node: { extensions: ['.js', '.jsx', '.ts', '.tsx', '.d.ts', '.json'], paths: [mobileNodeModules] },
      },
    },
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^@lp/'] }],
    },
  },
];
