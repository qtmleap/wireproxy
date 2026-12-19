import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildExtension } from "./build";
import { checkVersions } from "./check-version";

export async function packageExtension(
  root = process.cwd(),
  tag?: string,
): Promise<{ zipPath: string; checksumPath: string; label: string }> {
  const { version, tag: validatedTag } = checkVersions(root, tag);
  const label = validatedTag ?? `v${version}`;

  const distDir = await buildExtension(root);
  const releaseDir = join(root, "release");
  rmSync(releaseDir, { recursive: true, force: true });
  mkdirSync(releaseDir, { recursive: true });

  const zipName = `wireproxy-${label}.zip`;
  const zipPath = join(releaseDir, zipName);

  const proc = Bun.spawnSync(["zip", "-qr", zipPath, "."], {
    cwd: distDir,
    stdout: "inherit",
    stderr: "inherit",
  });

  if (proc.exitCode !== 0) {
    throw new Error(`zip command failed with exit code ${proc.exitCode}`);
  }

  const hash = createHash("sha256")
    .update(readFileSync(zipPath))
    .digest("hex");
  const checksumPath = join(releaseDir, "SHA256SUMS.txt");
  writeFileSync(checksumPath, `${hash}  ${zipName}\n`, "utf8");

  return { zipPath, checksumPath, label };
}

if (import.meta.main) {
  const tagArgIndex = process.argv.indexOf("--tag");
  const tag =
    tagArgIndex !== -1 ? process.argv[tagArgIndex + 1] : process.env.RELEASE_TAG;
  const { zipPath, checksumPath } = await packageExtension(process.cwd(), tag);
  console.log(`Packaged: ${zipPath}`);
  console.log(`Checksums: ${checksumPath}`);
}
