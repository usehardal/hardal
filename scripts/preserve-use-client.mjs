import { readFileSync, writeFileSync } from "node:fs";

for (const file of ["dist/react.js", "dist/react.cjs"]) {
  const source = readFileSync(file, "utf8");
  if (source.startsWith('"use client"') || source.startsWith("'use client'")) {
    continue;
  }
  writeFileSync(file, `"use client";\n${source}`);
}
