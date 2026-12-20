// node --import ./test-loader.mjs <test file>
import { register } from "node:module";

const hooks = `
  export async function resolve(specifier, context, next) {
    if (specifier === "@seelen-ui/lib") {
      return { url: new URL("./lib-stub.mjs", ${JSON.stringify(import.meta.url)}).href, shortCircuit: true };
    }
    return next(specifier, context);
  }
`;
register("data:text/javascript," + encodeURIComponent(hooks));
