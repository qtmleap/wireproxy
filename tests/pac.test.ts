import { describe, expect, test } from "bun:test";
import {
  extractHostFromUrl,
  formatPacProxyDirective,
  generatePacScript,
  matchesPattern,
  normalizePattern,
  shouldProxyHost,
} from "../src/pac";
import { sanitizeConfig } from "../src/storage";
import type { ExtensionConfig } from "../src/types";

function evalPac(
  config: ExtensionConfig,
  url: string,
  host: string,
): string {
  const script = generatePacScript(config);
  const fn = new Function(`${script}\nreturn FindProxyForURL;`)() as (
    u: string,
    h: string,
  ) => string;
  return fn(url, host);
}

describe("normalizePattern", () => {
  test("extracts host from full URL", () => {
    expect(normalizePattern("https://Internal.Example.COM:8443/app?a=1")).toBe(
      "internal.example.com",
    );
  });

  test("strips leading dots, trailing dots, path, and port", () => {
    expect(normalizePattern(" .example.com. ")).toBe("example.com");
    expect(normalizePattern("app.corp.local:3000/dashboard")).toBe(
      "app.corp.local",
    );
    expect(normalizePattern("*.corp.local")).toBe("*.corp.local");
  });

  test("rejects invalid inputs", () => {
    expect(normalizePattern("")).toBeNull();
    expect(normalizePattern("*")).toBeNull();
    expect(normalizePattern("foo bar.com")).toBeNull();
    expect(normalizePattern('evil.com"; alert(1);//')).toBeNull();
  });
});

describe("matchesPattern", () => {
  test("matches exact domain and subdomains when no wildcard", () => {
    expect(matchesPattern("example.com", "example.com")).toBe(true);
    expect(matchesPattern("api.example.com", "example.com")).toBe(true);
    expect(matchesPattern("a.b.example.com", "example.com")).toBe(true);
    expect(matchesPattern("notexample.com", "example.com")).toBe(false);
  });

  test("matches wildcard patterns", () => {
    expect(matchesPattern("a.corp.local", "*.corp.local")).toBe(true);
    expect(matchesPattern("corp.local", "*.corp.local")).toBe(false);
    expect(matchesPattern("dev-api.internal", "dev-*.internal")).toBe(true);
  });
});

describe("extractHostFromUrl", () => {
  test("extracts http/https hosts and ignores browser internal pages", () => {
    expect(extractHostFromUrl("https://Sub.Example.com/path")).toBe(
      "sub.example.com",
    );
    expect(extractHostFromUrl("chrome://extensions")).toBeNull();
    expect(extractHostFromUrl(undefined)).toBeNull();
  });
});

describe("generatePacScript and shouldProxyHost parity", () => {
  const baseConfig: ExtensionConfig = {
    mode: "domains",
    proxy: { scheme: "SOCKS5", host: "127.0.0.1", port: 1080 },
    rules: [
      { pattern: "internal.example.com", enabled: true },
      { pattern: "*.corp.local", enabled: true },
      { pattern: "disabled.example.com", enabled: false },
    ],
  };

  test("routes only enabled matching domains via SOCKS5 without DIRECT fallback", () => {
    const cases: Array<[string, boolean]> = [
      ["internal.example.com", true],
      ["admin.internal.example.com", true],
      ["db.corp.local", true],
      ["corp.local", false],
      ["disabled.example.com", false],
      ["google.com", false],
      ["127.0.0.1", false],
      ["localhost", false],
    ];

    for (const [host, expected] of cases) {
      expect(shouldProxyHost(host, baseConfig)).toBe(expected);
      expect(evalPac(baseConfig, `https://${host}/`, host)).toBe(
        expected ? "SOCKS5 127.0.0.1:1080" : "DIRECT",
      );
    }
  });

  test("supports all mode while keeping loopback DIRECT", () => {
    const allConfig: ExtensionConfig = {
      ...baseConfig,
      mode: "all",
      proxy: { scheme: "HTTP", host: "127.0.0.1", port: 8080 },
    };

    expect(formatPacProxyDirective(allConfig.proxy)).toBe(
      "PROXY 127.0.0.1:8080",
    );
    expect(evalPac(allConfig, "https://example.org/", "example.org")).toBe(
      "PROXY 127.0.0.1:8080",
    );
    expect(evalPac(allConfig, "http://localhost:3000/", "localhost")).toBe(
      "DIRECT",
    );
    expect(evalPac(allConfig, "http://127.0.0.1:3000/", "127.0.0.1")).toBe(
      "DIRECT",
    );
  });

  test("returns DIRECT for everything when mode is off", () => {
    const offConfig: ExtensionConfig = { ...baseConfig, mode: "off" };
    expect(
      evalPac(
        offConfig,
        "https://internal.example.com/",
        "internal.example.com",
      ),
    ).toBe("DIRECT");
  });
});

describe("sanitizeConfig", () => {
  test("deduplicates and cleans malformed storage values", () => {
    const cleaned = sanitizeConfig({
      mode: "domains",
      proxy: { scheme: "SOCKS5", host: " 127.0.0.1 ", port: "1080" },
      rules: [
        { pattern: "https://Example.COM/x", enabled: true },
        { pattern: "example.com", enabled: false },
        { pattern: "bad domain", enabled: true },
      ],
    });

    expect(cleaned.proxy).toEqual({
      scheme: "SOCKS5",
      host: "127.0.0.1",
      port: 1080,
    });
    expect(cleaned.rules).toEqual([{ pattern: "example.com", enabled: true }]);
  });
});
