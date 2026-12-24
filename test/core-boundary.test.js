import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCoreBoundary } from "../scripts/core-boundary.js";

async function checkSources(t, sources) {
  const dir = await mkdtemp(path.join(tmpdir(), "fvao-core-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const [name, code] of Object.entries(sources)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), code);
  }
  return checkCoreBoundary(dir);
}

test("src/core has no browser dependency", async (t) => {
  const { files, violations } = await checkCoreBoundary(
    fileURLToPath(new URL("../src/core", import.meta.url)),
  );
  t.diagnostic(`src/core files scanned: ${files}`);
  assert.ok(files > 0, "no src/core files were scanned");
  assert.deepEqual(violations, []);
});

for (const name of ["chrome", "browser", "document", "window", "screen", "globalThis", "self"]) {
  test(`boundary check rejects ${name}`, async (t) => {
    for (const code of [
      `export const value = () => ${name}.example;`,
      `export const value = typeof ${name};`,
      `export function value() { const { example } = ${name}; return example; }`,
      `export const value = { ${name} };`,
      `function unused() { return ${name}; }`,
      `if (false) { ${name}.example(); }`,
      `export function value() { return 1; ${name}.example(); }`,
    ]) {
      const result = await checkSources(t, { "nested/bad.js": code });
      assert.deepEqual(result, { files: 1, violations: [`nested/bad.js: global ${name}`] }, code);
    }
  });
}

test("boundary check rejects imports that leave the core", async (t) => {
  const { violations } = await checkSources(t, {
    "bad.js": `import "../chromium/content.js"; import "some-package"; export * from "./ok.js";`,
    "ok.js": "export const ok = 1;",
  });
  assert.deepEqual(violations, ["bad.js: import ../chromium/content.js", "bad.js: import some-package"]);
});

test("boundary check accepts comments, strings, properties and local names", async (t) => {
  const result = await checkSources(t, {
    "ok.js": `// document.body
      export const text = "window.screen";
      export const ratio = (candidate) => candidate.screen.width;
      export const local = (screen, window) => screen.width / window.width;`,
  });
  assert.deepEqual(result, { files: 1, violations: [] });
});
