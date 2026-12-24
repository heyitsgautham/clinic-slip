// Lets plain `node` run the app's own TypeScript: "@/x" means src/x, and ".ts" or "/index.ts" may be left out.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const src = new URL("../../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    let url;
    if (specifier.startsWith("@/")) url = new URL(specifier.slice(2), src);
    else if (specifier.startsWith(".") && !context.parentURL?.includes("/node_modules/")) url = new URL(specifier, context.parentURL);
    for (const end of [".ts", "/index.ts"]) if (url && existsSync(fileURLToPath(url) + end)) return next(url.href + end, context);
    return next(url ? url.href : specifier, context);
  },
});
