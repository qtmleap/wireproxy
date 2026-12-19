import type { ExtensionConfig, ProxyEndpoint } from "./types";

const ALLOWED_PATTERN_RE = /^[a-z0-9.*:[\]-]+$/;

/**
 * ユーザー入力（ドメイン / ワイルドカード / URL）をパターン文字列へ正規化する。
 * 無効な入力の場合は null を返す。
 */
export function normalizePattern(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    try {
      candidate = new URL(candidate).hostname;
    } catch {
      return null;
    }
  } else {
    // パスやクエリが混ざっていてもホスト部分だけ取り出す
    candidate = candidate.split(/[/?#]/, 1)[0] ?? "";
    // IPv6 リテラル ([::1]) 以外の ":port" を除去
    if (!candidate.startsWith("[")) {
      const colonCount = (candidate.match(/:/g) ?? []).length;
      if (colonCount === 1) {
        candidate = candidate.split(":", 1)[0] ?? "";
      }
    }
  }

  candidate = candidate.toLowerCase().replace(/^\.+/, "").replace(/\.+$/, "");

  if (!candidate || !ALLOWED_PATTERN_RE.test(candidate)) {
    return null;
  }

  // 単なる "*" のみは全通信モードと紛らわしいため不可
  if (candidate === "*") {
    return null;
  }

  return candidate;
}

/**
 * タブ URL からルーティング判定対象のホスト名を抽出する。
 * chrome:// などの内部ページは null を返す。
 */
export function extractHostFromUrl(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "http:" &&
      parsed.protocol !== "https:" &&
      parsed.protocol !== "ws:" &&
      parsed.protocol !== "wss:"
    ) {
      return null;
    }
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

/**
 * ホスト名がルールパターンに一致するかを判定する。
 * - ワイルドカードなし ("example.com"): 完全一致またはサブドメイン ("*.example.com") に一致
 * - ワイルドカードあり ("*.example.com", "dev-*.corp.local"): グロブ一致
 */
export function matchesPattern(host: string, pattern: string): boolean {
  const h = host.toLowerCase();
  const p = pattern.toLowerCase();

  if (p.includes("*")) {
    const escaped = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${escaped}$`).test(h);
  }

  return h === p || h.endsWith(`.${p}`);
}

export function shouldProxyHost(host: string, config: ExtensionConfig): boolean {
  if (config.mode === "off") {
    return false;
  }
  if (isLoopbackHost(host)) {
    return false;
  }
  if (config.mode === "all") {
    return true;
  }
  return config.rules.some(
    (rule) => rule.enabled && matchesPattern(host, rule.pattern),
  );
}

export function formatPacProxyDirective(proxy: ProxyEndpoint): string {
  const directive = proxy.scheme === "HTTP" ? "PROXY" : "SOCKS5";
  const host =
    proxy.host.includes(":") && !proxy.host.startsWith("[")
      ? `[${proxy.host}]`
      : proxy.host;
  return `${directive} ${host}:${proxy.port}`;
}

/**
 * Chrome の chrome.proxy.settings.set に渡す PAC スクリプト文字列を生成する。
 * - ローカルホストは常に DIRECT（ループ防止）
 * - マッチした通信はフォールバックなしのフェイルクローズ（VPN 停止時の IP リーク防止）
 */
export function generatePacScript(config: ExtensionConfig): string {
  const proxyDirective = formatPacProxyDirective(config.proxy);
  const enabledPatterns = config.rules
    .filter((rule) => rule.enabled)
    .map((rule) => rule.pattern);

  const modeJson = JSON.stringify(config.mode);
  const proxyJson = JSON.stringify(proxyDirective);
  const patternsJson = JSON.stringify(enabledPatterns);

  return `
function FindProxyForURL(url, host) {
  var h = (host || "").toLowerCase();
  if (
    h === "localhost" ||
    h.slice(-10) === ".localhost" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "[::1]"
  ) {
    return "DIRECT";
  }

  var mode = ${modeJson};
  var proxy = ${proxyJson};

  if (mode === "off") {
    return "DIRECT";
  }
  if (mode === "all") {
    return proxy;
  }

  var patterns = ${patternsJson};
  for (var i = 0; i < patterns.length; i++) {
    var p = patterns[i];
    if (p.indexOf("*") !== -1) {
      var escaped = p.replace(/[.+?^$()|[\\]\\\\{}]/g, "\\\\$&").replace(/\\*/g, ".*");
      if (new RegExp("^" + escaped + "$").test(h)) {
        return proxy;
      }
    } else if (h === p || (h.length > p.length && h.slice(-(p.length + 1)) === "." + p)) {
      return proxy;
    }
  }

  return "DIRECT";
}
`.trim();
}
