# WireProxy (Chrome Extension / TypeScript)

指定したドメインだけを、Docker 上の WireGuard (+ SOCKS5 プロキシ) やローカルの `wireproxy` 経由で接続する Manifest V3 の Chrome 拡張機能です。

## 特徴

- **最小権限**: `proxy` / `storage` / `tabs` のみ（Web ページの中身を読む権限なし）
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

## Docker 側のセットアップ例

既存の WireGuard コンテナがある場合、[docker/docker-compose.example.yml](./docker/docker-compose.example.yml) のように `serjs/go-socks5-proxy` を `network_mode: "service:wireguard"` で並べて `127.0.0.1:1080` に公開してください。

ローカルの `wireproxy` を使う場合は、`~/.config/wireproxy.conf` で `[Socks5]` の `BindAddress = 127.0.0.1:1080` を設定して `wireproxy -d` で起動すればそのまま繋がります。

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
