#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="$HOME/.local/bin"
BIN_PATH="$BIN_DIR/wireproxy-sync"
EXT_DIR="${WIREPROXY_EXT_DIR:-$HOME/.local/share/wireproxy-extension}"
PLIST_LABEL="com.qtmleap.wireproxy.sync"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist"
LOG_PATH="$HOME/Library/Logs/wireproxy-sync.log"

mkdir -p "$BIN_DIR" "$EXT_DIR" "$(dirname "$PLIST_PATH")" "$(dirname "$LOG_PATH")"
install -m 755 "$SCRIPT_DIR/sync-release.sh" "$BIN_PATH"

# 初回同期を実行して最新版を配置
WIREPROXY_EXT_DIR="$EXT_DIR" "$BIN_PATH"

if [[ "$(uname -s)" == "Darwin" ]]; then
  cat <<EOF > "$PLIST_PATH"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>Label</key>
    <string>${PLIST_LABEL}</string>
    <key>ProgramArguments</key>
    <array>
      <string>${BIN_PATH}</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
      <key>PATH</key>
      <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
      <key>WIREPROXY_EXT_DIR</key>
      <string>${EXT_DIR}</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>StartInterval</key>
    <integer>3600</integer>
    <key>StandardOutPath</key>
    <string>${LOG_PATH}</string>
    <key>StandardErrorPath</key>
    <string>${LOG_PATH}</string>
  </dict>
</plist>
EOF

  GUI_DOMAIN="gui/$(id -u)"
  launchctl bootout "$GUI_DOMAIN/$PLIST_LABEL" >/dev/null 2>&1 || true
  launchctl bootstrap "$GUI_DOMAIN" "$PLIST_PATH"

  echo "Installed launchd agent: $PLIST_PATH (checks every 1 hour)"
  echo "Extension directory: $EXT_DIR"
  echo "Load '$EXT_DIR' once in chrome://extensions (Load unpacked)."
fi
