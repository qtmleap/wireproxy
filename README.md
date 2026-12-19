# WireProxy (Chrome Extension / TypeScript)

指定したドメインだけを、Docker 上の WireGuard (+ SOCKS5 プロキシ) やローカルの `wireproxy` 経由で接続する Manifest V3 の Chrome 拡張機能です。

## 特徴

- **最小権限**: `proxy` / `storage` / `tabs` / `alarms` と GitHub Releases API のみ（Web ページの中身を読む権限なし）
- **ドメイン単位の PAC 生成**: 登録したドメイン（＋サブドメイン）またはワイルドカード（例: `*.corp.local`）のみプロキシ経由、その他は `DIRECT`
- **フェイルクローズ**: マッチしたドメインは `DIRECT` にフォールバックしないため、VPN 停止時の IP リークを防止
- **リモート DNS 解決**: `SOCKS5` 指定により WireGuard 側（Docker コンテナ内）の DNS で名前解決されるため、プライベートドメインにも対応
- **ワンクリック追加 & バッジ表示**: 現在開いているタブのドメインを 1 クリックで登録でき、対象タブではツールバーアイコンに `WG` バッジを表示

## ビルド

```bash
bun install
bun run typecheck
bun run test
bun run build # assets/icon.svg から 16/48/128px PNG アイコン生成も含めて dist/ に出力
```

ビルドすると `dist/` に拡張機能一式が出力されます。

## Chrome への読み込み

1. Chrome で `chrome://extensions` を開く
2. 右上の **デベロッパー モード** を ON にする
3. **パッケージ化されていない拡張機能を読み込む** からこのリポジトリの `dist/` ディレクトリを選択する

## 自動更新（macOS / Unpacked 運用）

拡張機能本体が 6 時間ごとに GitHub Releases の最新版をチェックしてポップアップで通知するのに加え、付属スクリプトで **最新 ZIP の自動取得・SHA-256 検証・展開** を定期実行できます。

```bash
./scripts/install-auto-updater.sh
```

これを実行すると以下がセットアップされます：

1. `~/.local/bin/wireproxy-sync` をインストールし、最新版を `~/.local/share/wireproxy-extension` へ展開
2. `launchd` エージェント (`com.qtmleap.wireproxy.sync`) を登録し、ログイン時と 1 時間ごとに最新リリースを自動同期（新バージョン同期時は macOS 通知を表示）

Chrome の `chrome://extensions` で一度だけ `~/.local/share/wireproxy-extension` を読み込んでおけば、以降は自動で中身が最新化され、Chrome の再起動または拡張機能ページの再読み込みで反映されます（手動同期は `wireproxy-sync`）。

自動同期を解除したい場合：

```bash
launchctl bootout "gui/$(id -u)/com.qtmleap.wireproxy.sync"
rm -f ~/Library/LaunchAgents/com.qtmleap.wireproxy.sync.plist
```

## Docker 側のセットアップ例 (`compose.yaml`)

### WireGuard 設定ファイル (`wg0.conf`) の準備

WireGuard サーバーや対応 VPN サービスからクライアント用の設定ファイル（`.conf`）を取得します。

- **MEGA VPN の場合**: [https://mega.nz/fm/account/vpn](https://mega.nz/fm/account/vpn) から WireGuard 設定ファイルをダウンロードできます。
- Docker 構成では `./config/wg_confs/wg0.conf` に配置してください（ローカルの `wireproxy` を使う場合は `WGConfig` にダウンロードしたファイルのパスを指定します）。

### `compose.yaml`

WireGuard コンテナに軽量な SOCKS5 サイドカー（`serjs/go-socks5-proxy`）を `network_mode: "service:wireguard"` で共有させ、ホストの `127.0.0.1:1080` に公開します（テンプレート: [docker/compose.example.yaml](./docker/compose.example.yaml)）。

```yaml
services:
  wireguard:
    image: lscr.io/linuxserver/wireguard:latest
    container_name: wireguard
    cap_add:
      - NET_ADMIN
      - SYS_MODULE
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=Asia/Tokyo
    volumes:
      # 手元の wg0.conf を ./config/wg_confs/wg0.conf に配置
      - ./config:/config
    ports:
      # 外部に露出しないよう必ず 127.0.0.1 にバインドする
      - "127.0.0.1:1080:1080"
    sysctls:
      - net.ipv4.conf.all.src_valid_mark=1
    restart: unless-stopped

  socks5:
    image: serjs/go-socks5-proxy:latest
    container_name: wireguard-socks5
    environment:
      - REQUIRE_AUTH=false
      - PROXY_PORT=1080
    # WireGuard コンテナのネットワークを共有（ports は wireguard 側に定義）
    network_mode: "service:wireguard"
    depends_on:
      - wireguard
    restart: unless-stopped
```

すでに別の WireGuard コンテナが動いている場合は、既存の `wireguard` サービスに `ports: ["127.0.0.1:1080:1080"]` を追加し、上の `socks5` サービスだけを追記すれば利用できます。

### 起動と疎通確認

```bash
docker compose up -d

# WireGuard 経由の出口 IP が返れば OK（--socks5-hostname で DNS もコンテナ側で解決）
curl --socks5-hostname 127.0.0.1:1080 https://ifconfig.me
```

> **注意**: `ports` を `"1080:1080"` にすると LAN 全体に認証なしの SOCKS5 プロキシが露出してしまいます。必ず `"127.0.0.1:1080:1080"` としてループバック限定にしてください。

> **安定・高速化のヒント**:
> - `AllowedIPs = 0.0.0.0/0` の環境でホストからの SOCKS5 接続が弾かれる場合は、`wg0.conf` の `[Interface]` に `PostUp = nft insert rule ip wg-quick-wg0 preraw iifname "eth0" accept` を追加してください。
> - TLS 接続がタイムアウトする場合は、`[Interface]` に `MTU = 1280` を指定すると解消しやすくなります。
> - DNS もホスト（Tailscale / Netskope 等）を通さず WireGuard トンネル内から直接引きたい場合は、`nameserver 1.1.1.1` を書いた `resolv.conf` を `socks5` コンテナの `/etc/resolv.conf:ro` へマウントしてください。

### Docker を使わずローカルの `wireproxy` を使う場合

`~/.config/wireproxy.conf` に以下を書いて `wireproxy -d` で起動すれば、同じ `127.0.0.1:1080` でそのまま繋がります。

```ini
WGConfig = /path/to/your-wg0.conf

[Socks5]
BindAddress = 127.0.0.1:1080
```

## CI / リリース手順

- **CI ([integration.yaml](./.github/workflows/integration.yaml))**: `master` への push および Pull Request ごとにバージョン整合性チェック・型チェック・テスト・ZIP パッケージ化を実行し、ビルド成果物を Artifact として保存します。
- **CD / Release ([deployment.yaml](./.github/workflows/deployment.yaml))**: `v*` タグを push すると自動で検証・パッケージングを行い、`wireproxy-vX.Y.Z.zip` と `SHA256SUMS.txt` を添付した GitHub Release を作成します。

リリース手順の例：

```bash
# 1. package.json と public/manifest.json の version を同じ値（例: 0.1.0）に揃える
bun run check:version

# 2. コミットしてタグを作成・push
git tag v0.1.0
git push origin master --tags
```
