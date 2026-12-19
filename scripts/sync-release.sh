#!/usr/bin/env bash
set -euo pipefail

REPO="${WIREPROXY_REPO:-qtmleap/wireproxy}"
DEST_DIR="${WIREPROXY_EXT_DIR:-$HOME/.local/share/wireproxy-extension}"
FORCE=0

if [[ "${1:-}" == "--force" ]]; then
  FORCE=1
fi

API_URL="https://api.github.com/repos/${REPO}/releases/latest"
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "$API_URL")"

read -r TAG ZIP_NAME ZIP_URL SUMS_URL < <(
  python3 -c '
import json, sys
data = json.load(sys.stdin)
tag = data.get("tag_name", "")
zip_asset = next((a for a in data.get("assets", []) if a["name"].endswith(".zip")), None)
sums_asset = next((a for a in data.get("assets", []) if a["name"] == "SHA256SUMS.txt"), None)
if not tag or not zip_asset or not sums_asset:
    sys.exit("Latest release is missing expected zip or SHA256SUMS.txt assets")
print(tag, zip_asset["name"], zip_asset["browser_download_url"], sums_asset["browser_download_url"])
' <<<"$RELEASE_JSON"
)

CURRENT_TAG=""
if [[ -f "$DEST_DIR/.version" ]]; then
  CURRENT_TAG="$(tr -d '[:space:]' < "$DEST_DIR/.version")"
fi

if [[ "$FORCE" -eq 0 && "$CURRENT_TAG" == "$TAG" && -f "$DEST_DIR/manifest.json" ]]; then
  echo "[wireproxy-sync] Already up to date ($TAG) at $DEST_DIR"
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

curl -fsSL "$ZIP_URL" -o "$TMP_DIR/$ZIP_NAME"
curl -fsSL "$SUMS_URL" -o "$TMP_DIR/SHA256SUMS.txt"

(
  cd "$TMP_DIR"
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 -c SHA256SUMS.txt >/dev/null
  else
    sha256sum -c SHA256SUMS.txt >/dev/null
  fi
)

mkdir -p "$TMP_DIR/unpacked" "$DEST_DIR"
unzip -qo "$TMP_DIR/$ZIP_NAME" -d "$TMP_DIR/unpacked"

if [[ ! -f "$TMP_DIR/unpacked/manifest.json" ]]; then
  echo "[wireproxy-sync] Error: manifest.json not found in archive" >&2
  exit 1
fi

if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete --exclude '.version' "$TMP_DIR/unpacked/" "$DEST_DIR/"
else
  find "$DEST_DIR" -mindepth 1 -maxdepth 1 ! -name '.version' -exec rm -rf {} +
  cp -R "$TMP_DIR/unpacked/." "$DEST_DIR/"
fi

printf '%s\n' "$TAG" > "$DEST_DIR/.version"
echo "[wireproxy-sync] Synced WireProxy $TAG to $DEST_DIR"

if [[ "$(uname -s)" == "Darwin" ]] && command -v osascript >/dev/null 2>&1; then
  osascript -e "display notification \"WireProxy ${TAG} を同期しました（Chrome の拡張機能画面で再読み込みすると反映されます）\" with title \"WireProxy Updated\"" >/dev/null 2>&1 || true
fi
