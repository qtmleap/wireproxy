import {
  DEFAULT_CONFIG,
  type DomainRule,
  type ExtensionConfig,
  type ProxyMode,
  type ProxyScheme,
} from "./types";
import { normalizePattern } from "./pac";

export const STORAGE_KEY = "wgProxyConfig";

function isProxyMode(value: unknown): value is ProxyMode {
  return value === "off" || value === "domains" || value === "all";
}

function isProxyScheme(value: unknown): value is ProxyScheme {
  return value === "SOCKS5" || value === "HTTP";
}

export function sanitizeConfig(raw: unknown): ExtensionConfig {
  if (!raw || typeof raw !== "object") {
    return structuredClone(DEFAULT_CONFIG);
  }

  const obj = raw as Record<string, unknown>;
  const mode: ProxyMode = isProxyMode(obj.mode) ? obj.mode : DEFAULT_CONFIG.mode;

  const rawProxy =
    obj.proxy && typeof obj.proxy === "object"
      ? (obj.proxy as Record<string, unknown>)
      : {};

  const scheme: ProxyScheme = isProxyScheme(rawProxy.scheme)
    ? rawProxy.scheme
    : DEFAULT_CONFIG.proxy.scheme;

  const host =
    typeof rawProxy.host === "string" && rawProxy.host.trim().length > 0
      ? rawProxy.host.trim()
      : DEFAULT_CONFIG.proxy.host;

  const parsedPort =
    typeof rawProxy.port === "number"
      ? rawProxy.port
      : Number(rawProxy.port);
  const port =
    Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
      ? parsedPort
      : DEFAULT_CONFIG.proxy.port;

  const rules: DomainRule[] = [];
  const seen = new Set<string>();
  if (Array.isArray(obj.rules)) {
    for (const item of obj.rules) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      if (typeof record.pattern !== "string") continue;
      const normalized = normalizePattern(record.pattern);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      rules.push({
        pattern: normalized,
        enabled: record.enabled !== false,
      });
    }
  }

  return {
    mode,
    proxy: { scheme, host, port },
    rules,
  };
}

export async function loadConfig(): Promise<ExtensionConfig> {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return sanitizeConfig(result[STORAGE_KEY]);
}

export async function saveConfig(config: ExtensionConfig): Promise<ExtensionConfig> {
  const sanitized = sanitizeConfig(config);
  await chrome.storage.local.set({ [STORAGE_KEY]: sanitized });
  return sanitized;
}
