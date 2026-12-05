import { chmod, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "rolldown";
import { build as buildView } from "vite";
import react from "@vitejs/plugin-react";

const output = fileURLToPath(new URL("../dist/encelium.mjs", import.meta.url));
await build({
  input: fileURLToPath(new URL("../src/main.ts", import.meta.url)),
  platform: "node",
  external: [/^node:/],
  output: { file: output, format: "esm", banner: "#!/usr/bin/env node" },
});
await chmod(output, 0o755);
await buildView({
  configFile: false, root: fileURLToPath(new URL("../indicator", import.meta.url)),
  base: "./", plugins: [react()], logLevel: "warn",
  build: { outDir: fileURLToPath(new URL("../dist/indicator", import.meta.url)), emptyOutDir: true },
});
await copyFile(new URL("../indicator/window.cjs", import.meta.url), new URL("../dist/indicator/window.cjs", import.meta.url));
await copyFile(new URL("../indicator/preload.cjs", import.meta.url), new URL("../dist/indicator/preload.cjs", import.meta.url));
