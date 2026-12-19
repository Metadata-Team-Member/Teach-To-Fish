// Bundle src/main.js and Three.js into one self-hosted classic script (js/app.js)
// so the page needs zero external CDNs, zero inline scripts, and works under strict CSP.
import { build } from "esbuild";

await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  format: "iife",
  target: ["es2020"],
  minify: true,
  legalComments: "none",
  outfile: "js/app.js",
  logLevel: "info",
});
