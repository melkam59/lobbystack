import { defineConfig } from "tsup";

// brand/build-on-server.sh sets this. esbuild still drops unused code; the second pass and the source map need more memory.
const lowMemoryBuild = process.env.LOW_MEMORY_BUILD === "true";

export default defineConfig({
  // documentExtraction runs as its own worker thread entry; see extractDocumentTextInThread.
  entry: ["src/index.ts", "src/documentExtraction.ts"],
  outDir: "dist/runtime",
  format: ["esm"],
  platform: "node",
  target: "node26",
  bundle: true,
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  splitting: false,
  sourcemap: !lowMemoryBuild,
  clean: false,
  treeshake: !lowMemoryBuild,
  noExternal: [/^@callcenter\//],
});
