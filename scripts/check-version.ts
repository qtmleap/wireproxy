import { readFileSync } from "node:fs";
import { join } from "node:path";

const CHROME_VERSION_RE = /^\d+\.\d+\.\d+$/;
const TAG_VERSION_RE = /^v(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?$/;

export interface VersionCheckResult {
  version: string;
  tag: string | null;
}

export function checkVersions(
  root = process.cwd(),
  tag?: string,
): VersionCheckResult {
  const pkg = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as { version?: string };
  const manifest = JSON.parse(
    readFileSync(join(root, "public", "manifest.json"), "utf8"),
  ) as { version?: string };

  if (!pkg.version || !CHROME_VERSION_RE.test(pkg.version)) {
    throw new Error(
      `package.json version "${pkg.version ?? ""}" must match X.Y.Z (e.g. 0.1.0)`,
    );
  }

  if (!manifest.version || !CHROME_VERSION_RE.test(manifest.version)) {
    throw new Error(
      `public/manifest.json version "${manifest.version ?? ""}" must match X.Y.Z`,
    );
  }

  if (pkg.version !== manifest.version) {
    throw new Error(
      `Version mismatch: package.json (${pkg.version}) !== public/manifest.json (${manifest.version})`,
    );
  }

  const normalizedTag = tag?.trim() || null;
  if (normalizedTag) {
    const match = TAG_VERSION_RE.exec(normalizedTag);
    if (!match) {
      throw new Error(
        `Release tag "${normalizedTag}" must match vX.Y.Z or vX.Y.Z-prerelease`,
      );
    }
    const baseTagVersion = match[1];
    if (baseTagVersion !== pkg.version) {
      throw new Error(
        `Tag "${normalizedTag}" (base ${baseTagVersion}) does not match package.json/manifest.json version (${pkg.version})`,
      );
    }
  }

  return {
    version: pkg.version,
    tag: normalizedTag,
  };
}

if (import.meta.main) {
  const tagArgIndex = process.argv.indexOf("--tag");
  const tag =
    tagArgIndex !== -1 ? process.argv[tagArgIndex + 1] : process.env.RELEASE_TAG;
  const result = checkVersions(process.cwd(), tag);
  console.log(
    `Version check passed: ${result.version}${result.tag ? ` (tag: ${result.tag})` : ""}`,
  );
}
