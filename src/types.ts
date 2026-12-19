export type ProxyMode = "off" | "domains" | "all";

export type ProxyScheme = "SOCKS5" | "HTTP";

export interface DomainRule {
  pattern: string;
  enabled: boolean;
}

export interface ProxyEndpoint {
  scheme: ProxyScheme;
  host: string;
  port: number;
}

export interface ExtensionConfig {
  mode: ProxyMode;
  proxy: ProxyEndpoint;
  rules: DomainRule[];
}

export const DEFAULT_CONFIG: ExtensionConfig = {
  mode: "domains",
  proxy: {
    scheme: "SOCKS5",
    host: "127.0.0.1",
    port: 1080,
  },
  rules: [],
};
