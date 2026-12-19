import { extractHostFromUrl, generatePacScript, shouldProxyHost } from "./pac";
import { loadConfig, STORAGE_KEY } from "./storage";
import type { ExtensionConfig } from "./types";
import { checkForUpdate } from "./updater";

const UPDATE_ALARM_NAME = "wireproxy-check-update";

async function applyProxyConfig(config: ExtensionConfig): Promise<void> {
  const hasActiveRules = config.rules.some((rule) => rule.enabled);
  const shouldClear =
    config.mode === "off" || (config.mode === "domains" && !hasActiveRules);

  if (shouldClear) {
    await chrome.proxy.settings.clear({ scope: "regular" });
    return;
  }

  const pacScript = generatePacScript(config);
  await chrome.proxy.settings.set({
    value: {
      mode: "pac_script",
      pacScript: {
        data: pacScript,
      },
    },
    scope: "regular",
  });
}

async function updateBadgeForTab(
  tabId: number | undefined,
  url: string | undefined,
  config: ExtensionConfig,
): Promise<void> {
  if (tabId === undefined) {
    return;
  }

  try {
    if (config.mode === "off") {
      await chrome.action.setBadgeText({ tabId, text: "" });
      return;
    }

    if (config.mode === "all") {
      await chrome.action.setBadgeText({ tabId, text: "ALL" });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#2563eb" });
      return;
    }

    const host = extractHostFromUrl(url);
    if (host && shouldProxyHost(host, config)) {
      await chrome.action.setBadgeText({ tabId, text: "WG" });
      await chrome.action.setBadgeBackgroundColor({ tabId, color: "#88171A" });
    } else {
      await chrome.action.setBadgeText({ tabId, text: "" });
    }
  } catch {
    // タブがすでに閉じられている場合は無視する
  }
}

async function refreshActiveTabs(config: ExtensionConfig): Promise<void> {
  const tabs = await chrome.tabs.query({ active: true });
  await Promise.all(
    tabs.map((tab) => updateBadgeForTab(tab.id, tab.url, config)),
  );
}

async function syncAll(): Promise<void> {
  const config = await loadConfig();
  await applyProxyConfig(config);
  await refreshActiveTabs(config);
}

function ensureUpdateAlarm(): void {
  chrome.alarms.create(UPDATE_ALARM_NAME, { periodInMinutes: 360 });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureUpdateAlarm();
  void syncAll();
  void checkForUpdate(false);
});

chrome.runtime.onStartup.addListener(() => {
  ensureUpdateAlarm();
  void syncAll();
  void checkForUpdate(false);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === UPDATE_ALARM_NAME) {
    void checkForUpdate(false);
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !(STORAGE_KEY in changes)) {
    return;
  }
  void syncAll();
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  void (async () => {
    const [config, tab] = await Promise.all([
      loadConfig(),
      chrome.tabs.get(tabId).catch(() => undefined),
    ]);
    await updateBadgeForTab(tabId, tab?.url, config);
  })();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!changeInfo.url && changeInfo.status !== "complete") {
    return;
  }
  void (async () => {
    const config = await loadConfig();
    await updateBadgeForTab(tabId, changeInfo.url ?? tab.url, config);
  })();
});

chrome.proxy.onProxyError.addListener((details) => {
  console.warn("[WireProxy] Proxy error:", details);
});

// Service Worker がイベントで復帰した際も最新状態を反映する
void syncAll();
