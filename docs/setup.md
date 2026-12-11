# ローカル検証と本番セットアップ

普段の検証にはローカルのモックを使う。本番 Worker `architect-study` は `main` のCIから配信する。 [本番運用と切り戻し](./cutover.md)

## ローカルのモック検証

Python 3.11以上、`uv`、Node.js 22.12以上を使う。リポジトリのルートで依存関係を入れ、静的ファイルとローカル検証用のWorkerバンドルを生成する。

```sh
uv sync --locked --group dev
npm ci
uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.example.invalid/
npm run typecheck
npm run test:worker
npm exec -- wrangler deploy --env production --dry-run --outdir tmp/worker-bundle
npm run test:worker-runtime
npm run dev:mock
```

`dev:mock` は `http://127.0.0.1:8765/` にサイトを配信し、Google認証とSheetsを合成データで再現する。Playwrightのモックログイン用の応答は8767で配信する。各試験の前にモックを再起動すると、合成記録が初期化される。

- TOPと各チャプター、`/research/` の旧調査リンクを開く。`/learning/` はTOPへ転送される。`/api/v1/health` は `200`、未ログインの `/api/v1/steel/state` は `401` を確認する。
- Playwrightでログイン、回答・同期、再読み込み、途中セットの再開を確認する。 [統合台帳](../tests/browser-steel.acceptance.js) · [URLと履歴](../tests/browser-study-navigation.acceptance.js)
- [構造別TOPの受け入れ試験](../tests/browser-chapters.acceptance.js) はWorker版とPages形式のビルドを使う。後者は別のターミナルで以下のように起動する。

```sh
uv run --locked python -m principle_catalog build --output tmp/pages-root/first-class-architect
uv run --locked python -m http.server 8766 --bind 127.0.0.1 --directory tmp/pages-root
```

## 非公開ブックとサービスアカウント

1. Google Cloudの本番プロジェクト `architect-study-production` でGoogle Sheets APIを有効にする。本番用サービスアカウントの資格情報はリポジトリ外に保管する。 [APIの有効化](https://developers.google.com/workspace/guides/enable-apis) · [サービスアカウント鍵の管理](https://docs.cloud.google.com/iam/docs/keys-create-delete)
2. 統合済みの **Architect Study Learning (production)** を「制限付き」で共有し、本番サービスアカウントを編集者にする。ブックのURLからIDを控え、`CATALOG_SPREADSHEET_ID` と `LEARNING_SPREADSHEET_ID` に同じ値を指定する。 [Driveの共有設定](https://support.google.com/drive/answer/2494822)
3. `npm run sheets:plan` で固定ヘッダーを確認する。既存データを照合する場合は、タブ名をキー、各タブの行配列を値とするJSONを `--catalog-snapshot` と `--learning-snapshot` へ渡せる。統合ブックのスナップショットは両方の引数に同じファイルを渡す。競合したヘッダーがあれば終了コード1になる。 [本番ブックのタブ名](./cutover.md#本番ブックのタブ名)

## 本人ログインの設定

1. Google Auth Platformでアプリの表示情報と利用対象を設定し、アプリケーションの種類が **Web application** のOAuthクライアントを使う。**Authorized JavaScript origins** には本番の `https://architect-study.8pockets.workers.dev` を登録する。JavaScriptコールバックを使い、リダイレクトURI欄は空欄にする。 [Google Sign-Inの設定](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
2. 許可する本人の識別子を取得する場合は、`http://localhost` と `http://localhost:8787` を登録した開発用クライアントで `GOOGLE_OAUTH_CLIENT_ID='<開発用Client ID>' npm run google:owner-sub` を実行する。`http://localhost:8787/` で本人がログインし、表示された `sub` を本番 WorkerのSecretへ登録する。確認後はブラウザとローカルサーバーを閉じる。 [本人識別子の確認スクリプト](../scripts/google-owner-sub.mjs)

## Workerの設定

本番の `architect-study` は `workers.dev` で配信し、Preview URLsは無効にする。環境設定は `wrangler.jsonc` の `production` にある。CLIで参照する場合は、`npm ci` で固定したWranglerを使用する。 [Workerの設定ファイル](../wrangler.jsonc) · [workers.devの設定](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

| 名前 | 登録種別 | 本番の値 |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | Text | 本番のWeb Client ID。 |
| `ALLOWED_ORIGINS` | Text | `https://architect-study.8pockets.workers.dev`。 |
| `CATALOG_SPREADSHEET_ID`、`LEARNING_SPREADSHEET_ID` | Secret | 両方に統合ブックのIDを指定する。 |
| `ALLOWED_GOOGLE_SUB` | Secret | 検証済みの本人の `sub`。 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Secret | 本番用サービスアカウントのJSON鍵。 |
| `SESSION_SIGNING_KEY` | Secret | `openssl rand -hex 32` で生成する署名鍵。更新後は本人の再ログインが必要になる。 |
| `AI_ENABLED` | Text | `false`。 |

シークレットは対象の本番Workerに登録し、一覧では名前だけを確認する。ローカルの非公開設定はGit対象外の `.dev.vars` や `.env` で管理する。鍵・トークン・本人識別子・個人の学習記録は作業ログと分けて保管する。鍵を更新する場合は新しい鍵でログインとシートの接続を確認してから旧鍵を無効化する。 [Workersのシークレット](https://developers.cloudflare.com/workers/configuration/secrets/)

## GitHub Actionsの本番設定

1. Cloudflareで対象アカウントに限定した `Edit Cloudflare Workers` のCI用APIトークンを用意する。 [CloudflareのCI認証](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#api-token)
2. GitHubの `production` 環境のSecretに `CLOUDFLARE_API_TOKEN`、環境変数に `CLOUDFLARE_ACCOUNT_ID` を登録する。配布ブランチは `main` を使う。 [GitHub Environments](https://github.com/8pockets/first-class-architect/settings/environments)
3. マージ後の配信と確認は [本番運用](./cutover.md#本番運用) に従う。初回移行時のモック・ステージングの手順は [移行の記録](./migration.md#cloudflare-workers-への移行) を参照する。
