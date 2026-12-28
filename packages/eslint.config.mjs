// Lint config for the shared packages: the Consumer app's Expo rules, with bare imports resolved from
// apps/consumer/node_modules (where the packages' peer dependencies are installed). The @lp/* aliases are
// resolved and type-checked by TypeScript (`npm run typecheck` in apps/consumer), so ESLint skips them.
// Run via `npm run lint` in apps/consumer.
import { fileURLToPath } from 'node:url';

import consumerConfig from '../apps/consumer/eslint.config.mjs';

const consumerNodeModules = fileURLToPath(new URL('../apps/consumer/node_modules', import.meta.url));

export default [
  ...consumerConfig,
  {
    settings: {
      'import/resolver': {
        node: { extensions: ['.js', '.jsx', '.ts', '.tsx', '.d.ts', '.json'], paths: [consumerNodeModules] },
      },
    },
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^@lp/'] }],
    },
  },
];
