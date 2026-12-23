import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const pack = execSync("npm pack --dry-run --json", { encoding: "utf8" });
const parsed = JSON.parse(pack);
const files = parsed[0].files.map((file) => file.path);
const required = [
  "dist/index.js",
  "dist/index.cjs",
  "dist/index.d.ts",
  "dist/index.d.cts",
  "dist/react.js",
  "dist/react.cjs",
  "dist/react.d.ts",
  "dist/react.d.cts",
  "README.md",
  "package.json",
];

for (const file of required) {
  if (!files.includes(file)) {
    throw new Error(`pack is missing ${file}`);
  }
}

const react = readFileSync("dist/react.js", "utf8");
if (!react.includes('"use client"') && !react.includes("'use client'")) {
  throw new Error("dist/react.js is missing the use client directive");
}

console.log(`pack check ok (${files.length} files)`);
