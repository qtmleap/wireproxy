import { extractHostFromUrl, normalizePattern, shouldProxyHost } from "./pac";
import { loadConfig, saveConfig } from "./storage";
import type { ExtensionConfig, ProxyMode, ProxyScheme } from "./types";

function getRequiredElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing element: #${id}`);
  }
  return el as T;
}

const conflictBanner = getRequiredElement<HTMLDivElement>("conflict-banner");
const modeButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>("[data-mode]"),
);
const currentTabCard = getRequiredElement<HTMLElement>("current-tab-card");
const currentHostEl = getRequiredElement<HTMLSpanElement>("current-host");
const currentStatusEl = getRequiredElement<HTMLSpanElement>("current-status");
const toggleCurrentBtn =
  getRequiredElement<HTMLButtonElement>("toggle-current-btn");
const domainForm = getRequiredElement<HTMLFormElement>("domain-form");
const domainInput = getRequiredElement<HTMLInputElement>("domain-input");
const domainError = getRequiredElement<HTMLParagraphElement>("domain-error");
const rulesList = getRequiredElement<HTMLUListElement>("rules-list");
const rulesEmpty = getRequiredElement<HTMLParagraphElement>("rules-empty");
const proxyForm = getRequiredElement<HTMLFormElement>("proxy-form");
const proxySchemeSelect = getRequiredElement<HTMLSelectElement>("proxy-scheme");
const proxyHostInput = getRequiredElement<HTMLInputElement>("proxy-host");
const proxyPortInput = getRequiredElement<HTMLInputElement>("proxy-port");
const proxyFeedback =
  getRequiredElement<HTMLParagraphElement>("proxy-feedback");
const proxySummary = getRequiredElement<HTMLSpanElement>("proxy-summary");

let currentConfig: ExtensionConfig;
let currentHost: string | null = null;

function setFeedback(el: HTMLElement, message: string, isError = false): void {
  el.textContent = message;
  el.hidden = message.length === 0;
  el.classList.toggle("is-error", isError);
}

function renderMode(): void {
  for (const btn of modeButtons) {
    const active = btn.dataset.mode === currentConfig.mode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

function renderCurrentTab(): void {
  if (!currentHost) {
    currentTabCard.hidden = true;
    return;
  }

  currentTabCard.hidden = false;
  currentHostEl.textContent = currentHost;

  const proxied = shouldProxyHost(currentHost, currentConfig);
  currentStatusEl.textContent = proxied ? "WG 経由" : "直結";
  currentStatusEl.className = `pill ${proxied ? "pill-wg" : "pill-direct"}`;

  const exactRule = currentConfig.rules.find(
    (rule) => rule.pattern === currentHost,
  );
  if (exactRule) {
    toggleCurrentBtn.textContent = "ルールから削除";
    toggleCurrentBtn.classList.add("btn-danger");
  } else {
    toggleCurrentBtn.textContent = "+ このドメインを追加";
    toggleCurrentBtn.classList.remove("btn-danger");
  }
}

function renderRules(): void {
  rulesList.replaceChildren();
  rulesEmpty.hidden = currentConfig.rules.length > 0;

  for (const rule of currentConfig.rules) {
    const li = document.createElement("li");
    li.className = "rule-item";

    const label = document.createElement("label");
    label.className = "rule-label";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = rule.enabled;
    checkbox.addEventListener("change", () => {
      void updateConfig({
        ...currentConfig,
        rules: currentConfig.rules.map((item) =>
          item.pattern === rule.pattern
            ? { ...item, enabled: checkbox.checked }
            : item,
        ),
      });
    });

    const patternText = document.createElement("span");
    patternText.className = "rule-pattern";
    if (!rule.enabled) {
      patternText.classList.add("is-disabled");
    }
    patternText.textContent = rule.pattern;

    label.append(checkbox, patternText);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "icon-btn";
    removeBtn.textContent = "×";
    removeBtn.title = `${rule.pattern} を削除`;
    removeBtn.addEventListener("click", () => {
      void updateConfig({
        ...currentConfig,
        rules: currentConfig.rules.filter(
          (item) => item.pattern !== rule.pattern,
        ),
      });
    });

    li.append(label, removeBtn);
    rulesList.append(li);
  }
}

function renderProxyForm(): void {
  proxySchemeSelect.value = currentConfig.proxy.scheme;
  proxyHostInput.value = currentConfig.proxy.host;
  proxyPortInput.value = String(currentConfig.proxy.port);
  proxySummary.textContent = `${currentConfig.proxy.scheme} ${currentConfig.proxy.host}:${currentConfig.proxy.port}`;
}

function renderAll(): void {
  renderMode();
  renderCurrentTab();
  renderRules();
  renderProxyForm();
}

async function updateConfig(next: ExtensionConfig): Promise<void> {
  currentConfig = await saveConfig(next);
  renderAll();
}

for (const btn of modeButtons) {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.mode as ProxyMode | undefined;
    if (!mode || mode === currentConfig.mode) {
      return;
    }
    void updateConfig({ ...currentConfig, mode });
  });
}

toggleCurrentBtn.addEventListener("click", () => {
  if (!currentHost) {
    return;
  }

  const exists = currentConfig.rules.some(
    (rule) => rule.pattern === currentHost,
  );
  if (exists) {
    void updateConfig({
      ...currentConfig,
      rules: currentConfig.rules.filter((rule) => rule.pattern !== currentHost),
    });
    return;
  }

  const nextMode: ProxyMode =
    currentConfig.mode === "off" ? "domains" : currentConfig.mode;
  void updateConfig({
    ...currentConfig,
    mode: nextMode,
    rules: [{ pattern: currentHost, enabled: true }, ...currentConfig.rules],
  });
});

domainForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const normalized = normalizePattern(domainInput.value);
  if (!normalized) {
    setFeedback(
      domainError,
      "有効なドメインまたは URL を入力してください（例: internal.example.com）",
      true,
    );
    return;
  }

  if (currentConfig.rules.some((rule) => rule.pattern === normalized)) {
    setFeedback(domainError, `"${normalized}" はすでに登録されています`, true);
    return;
  }

  setFeedback(domainError, "");
  domainInput.value = "";

  const nextMode: ProxyMode =
    currentConfig.mode === "off" ? "domains" : currentConfig.mode;
  void updateConfig({
    ...currentConfig,
    mode: nextMode,
    rules: [{ pattern: normalized, enabled: true }, ...currentConfig.rules],
  });
});

proxyForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const scheme: ProxyScheme =
    proxySchemeSelect.value === "HTTP" ? "HTTP" : "SOCKS5";
  const host = proxyHostInput.value.trim();
  const port = Number(proxyPortInput.value);

  if (!host || /\s/.test(host)) {
    setFeedback(proxyFeedback, "有効なホスト名または IP を入力してください", true);
    return;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    setFeedback(proxyFeedback, "ポートは 1〜65535 の整数で指定してください", true);
    return;
  }

  void updateConfig({
    ...currentConfig,
    proxy: { scheme, host, port },
  }).then(() => {
    setFeedback(proxyFeedback, "プロキシ設定を保存しました");
    window.setTimeout(() => setFeedback(proxyFeedback, ""), 2000);
  });
});

async function init(): Promise<void> {
  const [config, tabs, proxyDetails] = await Promise.all([
    loadConfig(),
    chrome.tabs.query({ active: true, currentWindow: true }),
    chrome.proxy.settings.get({}),
  ]);

  currentConfig = config;
  currentHost = extractHostFromUrl(tabs[0]?.url);
  conflictBanner.hidden =
    proxyDetails.levelOfControl !== "controlled_by_other_extensions";

  renderAll();
}

void init();
