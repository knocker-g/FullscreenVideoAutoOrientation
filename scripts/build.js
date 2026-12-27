import { copyFile, cp, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const outdir = `${root}dist/chromium`;

async function stage(name, action) {
  try {
    await action();
  } catch (error) {
    throw new Error(`Build stage "${name}" failed: ${error.message}`, { cause: error });
  }
}

await stage("clean output", async () => {
  await rm(outdir, { recursive: true, force: true });
  await mkdir(outdir, { recursive: true });
});

await stage("bundle scripts", () =>
  build({
    absWorkingDir: root,
    entryPoints: ["src/chromium/content.js", "src/chromium/service-worker.js"],
    outdir,
    bundle: true,
    format: "iife",
    // Modules are strict; esbuild does not preserve that in classic output by itself.
    banner: { js: '"use strict";' },
    platform: "browser",
    target: "chrome88",
    logLevel: "warning",
  }),
);

await stage("copy manifest", () =>
  copyFile(`${root}manifests/chromium.json`, `${outdir}/manifest.json`),
);

await stage("copy icons", () =>
  cp(`${root}assets/icons`, `${outdir}/icons`, { recursive: true }),
);

await stage("copy translations", () =>
  cp(`${root}assets/_locales`, `${outdir}/_locales`, { recursive: true }),
);

console.log("Built dist/chromium");
