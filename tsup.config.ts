import { defineConfig } from "tsup";

const shared = {
  sourcemap: true,
  splitting: false,
  treeshake: true,
  target: "es2018" as const,
  outDir: "dist",
};

export default defineConfig([
  {
    ...shared,
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    outExtension({ format }) {
      return { js: format === "cjs" ? ".cjs" : ".js" };
    },
  },
  {
    ...shared,
    entry: { react: "src/react/index.tsx" },
    format: ["esm", "cjs"],
    dts: true,
    clean: false,
    external: ["react", "react-dom"],
    banner: { js: '"use client";' },
    esbuildOptions(options) {
      options.jsx = "transform";
      options.jsxFactory = "React.createElement";
      options.jsxFragment = "React.Fragment";
    },
    outExtension({ format }) {
      return { js: format === "cjs" ? ".cjs" : ".js" };
    },
  },
]);
