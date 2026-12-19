import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { generateIcons } from "./generate-icons";

const root = process.cwd();
const distDir = join(root, "dist");
const publicDir = join(root, "public");

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

generateIcons(join(publicDir, "icons"));
cpSync(publicDir, distDir, { recursive: true });

const result = await Bun.build({
  entrypoints: [
    join(root, "src", "background.ts"),
    join(root, "src", "popup.ts"),
  ],
  outdir: distDir,
  target: "browser",
  format: "esm",
  sourcemap: "none",
  minify: false,
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

console.log(`Built extension to ${distDir}`);
