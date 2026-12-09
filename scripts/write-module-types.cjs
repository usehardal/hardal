// Marks each build folder's module format so Node reads .js files correctly.
const { writeFileSync } = require("node:fs");

writeFileSync("dist/esm/package.json", JSON.stringify({ type: "module" }) + "\n");
writeFileSync("dist/cjs/package.json", JSON.stringify({ type: "commonjs" }) + "\n");
