import { describe, expect, test } from "bun:test";
import {
  compareVersions,
  evaluateUpdate,
  normalizeVersionTag,
} from "../src/updater";

describe("normalizeVersionTag", () => {
  test("strips leading v prefix and whitespace", () => {
    expect(normalizeVersionTag(" v0.2.0 ")).toBe("0.2.0");
    expect(normalizeVersionTag("V1.0.3")).toBe("1.0.3");
    expect(normalizeVersionTag("0.1.1")).toBe("0.1.1");
  });
});

describe("compareVersions", () => {
  test("compares major, minor, and patch versions", () => {
    expect(compareVersions("0.2.0", "0.1.9")).toBe(1);
    expect(compareVersions("0.1.1", "0.1.1")).toBe(0);
    expect(compareVersions("0.1.0", "0.1.1")).toBe(-1);
    expect(compareVersions("v1.0.0", "0.99.99")).toBe(1);
  });

  test("treats prerelease as older than final release of same base", () => {
    expect(compareVersions("0.2.0", "0.2.0-rc.1")).toBe(1);
    expect(compareVersions("0.2.0-rc.1", "0.2.0")).toBe(-1);
    expect(compareVersions("0.2.0-rc.2", "0.2.0-rc.1")).toBe(1);
  });
});

describe("evaluateUpdate", () => {
  test("flags update when latest release tag is newer", () => {
    const state = evaluateUpdate(
      "0.1.1",
      "v0.2.0",
      "https://github.com/qtmleap/wireproxy/releases/tag/v0.2.0",
      123456,
    );
    expect(state).toEqual({
      currentVersion: "0.1.1",
      latestVersion: "0.2.0",
      hasUpdate: true,
      releaseUrl: "https://github.com/qtmleap/wireproxy/releases/tag/v0.2.0",
      checkedAt: 123456,
    });
  });

  test("does not flag update when already on latest", () => {
    const state = evaluateUpdate(
      "0.2.0",
      "v0.2.0",
      "https://github.com/qtmleap/wireproxy/releases/tag/v0.2.0",
      123456,
    );
    expect(state.hasUpdate).toBe(false);
  });
});
