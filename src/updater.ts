export const GITHUB_REPO = "qtmleap/wireproxy";
export const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const UPDATE_STORAGE_KEY = "wgProxyUpdateState";
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface UpdateState {
  currentVersion: string;
  latestVersion: string | null;
  hasUpdate: boolean;
  releaseUrl: string | null;
  checkedAt: number | null;
}

export function normalizeVersionTag(version: string): string {
  return version.trim().replace(/^v/i, "");
}

/**
 * SemVer 文字列を比較する（a > b なら 1、a < b なら -1、同じなら 0）。
 * プレリリース（-rc.1 等）は同一ベース番号の安定版より古いとみなす。
 */
export function compareVersions(a: string, b: string): number {
  const cleanA = normalizeVersionTag(a);
  const cleanB = normalizeVersionTag(b);

  const [baseA = "", preA = ""] = cleanA.split("-", 2);
  const [baseB = "", preB = ""] = cleanB.split("-", 2);

  const partsA = baseA.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const partsB = baseB.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA !== numB) {
      return numA > numB ? 1 : -1;
    }
  }

  if (preA === preB) {
    return 0;
  }
  if (!preA) return 1;
  if (!preB) return -1;
  return preA > preB ? 1 : -1;
}

export function evaluateUpdate(
  currentVersion: string,
  latestTag: string,
  releaseUrl: string,
  checkedAt: number,
): UpdateState {
  const latestVersion = normalizeVersionTag(latestTag);
  const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
  return {
    currentVersion: normalizeVersionTag(currentVersion),
    latestVersion,
    hasUpdate,
    releaseUrl: releaseUrl || RELEASES_PAGE_URL,
    checkedAt,
  };
}

export function getCurrentVersion(): string {
  return chrome.runtime.getManifest().version;
}

export async function loadUpdateState(): Promise<UpdateState> {
  const currentVersion = getCurrentVersion();
  const stored = await chrome.storage.local.get(UPDATE_STORAGE_KEY);
  const raw = stored[UPDATE_STORAGE_KEY] as Partial<UpdateState> | undefined;

  if (!raw || typeof raw !== "object") {
    return {
      currentVersion,
      latestVersion: null,
      hasUpdate: false,
      releaseUrl: null,
      checkedAt: null,
    };
  }

  const latestVersion =
    typeof raw.latestVersion === "string" ? raw.latestVersion : null;
  return {
    currentVersion,
    latestVersion,
    hasUpdate: latestVersion
      ? compareVersions(latestVersion, currentVersion) > 0
      : false,
    releaseUrl: typeof raw.releaseUrl === "string" ? raw.releaseUrl : null,
    checkedAt: typeof raw.checkedAt === "number" ? raw.checkedAt : null,
  };
}

export async function checkForUpdate(force = false): Promise<UpdateState> {
  const existing = await loadUpdateState();
  const now = Date.now();

  if (
    !force &&
    existing.checkedAt !== null &&
    now - existing.checkedAt < UPDATE_CHECK_INTERVAL_MS
  ) {
    return existing;
  }

  try {
    const response = await fetch(LATEST_RELEASE_API_URL, {
      headers: {
        Accept: "application/vnd.github+json",
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return existing;
    }

    const data = (await response.json()) as {
      tag_name?: string;
      html_url?: string;
    };

    if (!data.tag_name) {
      return existing;
    }

    const next = evaluateUpdate(
      existing.currentVersion,
      data.tag_name,
      data.html_url ?? RELEASES_PAGE_URL,
      now,
    );
    await chrome.storage.local.set({ [UPDATE_STORAGE_KEY]: next });
    return next;
  } catch {
    return existing;
  }
}
