// The @lp packages use extensionless relative imports, which Node does not resolve by itself.
// Import this first in a test, then load the package source with a dynamic import().
import { register } from "node:module";

const hook = `export const resolve = (specifier, context, next) =>
  next(/^\\.\\.?\\//.test(specifier) && !/\\.\\w+$/.test(specifier) ? specifier + ".ts" : specifier, context);`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);
