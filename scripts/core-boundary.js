import { readdir } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

// globalThis and self are included because they expose the browser globals indirectly.
const FORBIDDEN = ["chrome", "browser", "document", "window", "screen", "globalThis", "self"];
const marker = (name) => `__FVAO_FORBIDDEN_${name}__`;

async function listScripts(dir) {
  let entries;
  try {
    entries = await readdir(dir, { recursive: true, withFileTypes: true });
  } catch (error) {
    // The core does not exist until its first real feature; callers see an empty file list.
    if (error.code === "ENOENT") return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isFile() && /\.[cm]?js$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

/**
 * Reports references to browser globals and imports that leave coreDir.
 * esbuild's `define` replaces only unbound identifiers, so comments, strings,
 * property names and local variables with the same name are not reported.
 */
export async function checkCoreBoundary(coreDir) {
  const root = path.resolve(coreDir);
  const files = await listScripts(root);
  const violations = [];

  for (const file of files) {
    const imports = [];
    const result = await build({
      entryPoints: [file],
      bundle: true,
      write: false,
      format: "esm",
      treeShaking: false,
      logLevel: "silent",
      define: Object.fromEntries(FORBIDDEN.map((name) => [name, marker(name)])),
      plugins: [
        {
          name: "collect-imports",
          setup(pluginBuild) {
            pluginBuild.onResolve({ filter: /.*/ }, (args) => {
              if (args.kind === "entry-point") return undefined;
              imports.push(args.path);
              return { path: args.path, external: true };
            });
          },
        },
      ],
    });

    const name = path.relative(root, file).replaceAll("\\", "/");
    const code = result.outputFiles[0].text;
    for (const global of FORBIDDEN) {
      if (code.includes(marker(global))) violations.push(`${name}: global ${global}`);
    }
    for (const specifier of imports) {
      const target = path.relative(root, path.resolve(path.dirname(file), specifier));
      const isInside = /^\.\.?\//.test(specifier) && !target.startsWith("..") && !path.isAbsolute(target);
      if (!isInside) violations.push(`${name}: import ${specifier}`);
    }
  }

  return { files: files.length, violations };
}
