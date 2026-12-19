import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";

const ICON_SIZES = [16, 48, 128] as const;

export function generateIcons(
  outDir: string,
  svgPath = join(process.cwd(), "assets", "icon.svg"),
): void {
  const svg = readFileSync(svgPath, "utf8");
  mkdirSync(outDir, { recursive: true });

  for (const size of ICON_SIZES) {
    const resvg = new Resvg(svg, {
      fitTo: {
        mode: "width",
        value: size,
      },
    });
    const pngData = resvg.render().asPng();
    writeFileSync(join(outDir, `icon-${size}.png`), pngData);
  }
}

if (import.meta.main) {
  generateIcons(join(process.cwd(), "public", "icons"));
}
