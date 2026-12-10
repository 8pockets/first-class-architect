# Cloudflare・Google Cloud の手動セットアップ

運用環境はローカルと本番。ローカル検証はモックを使い、本番 Worker `architect-study` は `main` の CI から配信する。[本番の運用手順](./cutover.md#本番運用)

## 0. ローカルでモック検証する

リポジトリで Python 3.11 以上、`uv`、Node.js 22.12 以上を用意する。以下のコマンドは作業用の静的 HTML、テスト鍵と合成データを使用する。`test:worker-runtime` は直前の dry-run が生成した Worker バンドルを workerd 上で起動し、Google の鍵配信、トークン交換、Sheets をローカルの応答に差し替える。

```sh
uv sync --locked --group dev
npm ci
uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.example.invalid/
npm run typecheck
npm run test:worker
npm run sheets:plan
npm exec -- wrangler deploy --dry-run --outdir tmp/worker-bundle
npm run test:worker-runtime
npm exec -- wrangler dev --local --ip 127.0.0.1 --port 8765
```

`http://127.0.0.1:8765/` と `/research/` を開き、既存の機能と固定リンクを確認する。`/learning/` はトップにリダイレクトする。`/api/v1/health` は JSON `200`、未ログインの `/api/v1/steel/state` は `401`、未知の `/api` 以下は JSON `404`、存在しないページは HTML `404`。ローカルの `--base-url` はメタデータ用で、CSS・JS やサイト内リンクは同じ origin を参照する。

### 統合した台帳学習のモック検証

Workers用ビルドとバンドルのdry-run後に `npm run dev:mock` を起動し、Playwrightで統合台帳とURL・ブラウザ履歴を検証する。認証・シート・旧履歴は合成データを使う。試験ごとにモックを再起動すると記録が初期化される。 [統合台帳](../tests/browser-steel.acceptance.js)・[URLと履歴](../tests/browser-study-navigation.acceptance.js)・[構造別TOPと章の切り替え](../tests/browser-chapters.acceptance.js)

ログイン後、同じブラウザで再読み込みして学習を再開できることを確認する。学習中のセッションは自動延長され、ログアウト後は再ログインが必要になる。

実シート接続の承認後、対象環境の非公開Learningスプレッドシートに `SteelJournal` タブを追加し、`npm run sheets:plan` が出力する `SteelJournal` のヘッダーだけを1行目に入れる。旧タブは参照用として保管する。実データを取り込む前に、現行Chromeの記録をJSONへ書き出して保管し、サイトのプレビューで項目別件数と競合を確認する。

以下のPhase 2・3のブラウザ手順は、統合前の版で使った検証記録。

### Phase 2 のブラウザ検証

ローカル用のバンドルを上の `--dry-run` で生成してから、2つの端末で次のコマンドを実行する。先に通常の `wrangler dev` を使っている場合はポート 8765 を空けておく。

```sh
uv run --locked python -m principle_catalog build --output tmp/phase2-old-root/first-class-architect --include-history-transfer
uv run --locked python -m http.server 8766 --bind 127.0.0.1 --directory tmp/phase2-old-root
```

```sh
npm run dev:mock
```

`tests/browser-phase2.acceptance.js` を既存のブラウザ受け入れと同じ Playwright ランナーで実行する。8765 は認証・Sheets 通信を差し替えた workerd、8766 は GitHub Pages と同じ `/first-class-architect/` 配下に置いた別 origin、8767 はブラウザテスト用の署名済みモック応答。旧 origin で JSON を保存し、新 origin で取り込む。既定の Pages ビルドには引き継ぎページが含まれない。


### Phase 3 のブラウザ検証

Phase 1 と同じ Worker 用ビルド・バンドルの dry-run を行い、`npm run dev:mock` で合成シートを起動する。前に試したモックの学習履歴はプロセス内にあるため、各受け入れテスト前にモックを再起動する。Cloudflare と Google Cloud の設定は Phase 2 と共通。

1. Playwright で [Phase 3 ブラウザ試験](../tests/browser-phase3.acceptance.js)を実行する。幅320pxと1280pxで、合成教材 → 診断の誤答 → 復習 → 理解度改善を確認する。試験中はブラウザの時計を調整して10分待たずに復習期限を到来させる。
2. 手動で確認するときは [ローカルの学習画面](http://127.0.0.1:8765/learning/) を開く。モックログインを行い、「今日使える時間」を5・15・30・60分に変えて計画を確認し、教材を完了する。「診断を始める」で「誤り」「自信あり」を選んで保存すると、「結果を見る」で理解度0、試行1回、自信のあった誤答1問を確認できる。
3. 10分後に「期限到来の復習を始める」で同じ問題に「正しい」「自信あり」と回答する。理解度67、正答率50%、試行2回、次回は翌日が表示される。台帳へ戻るリンクから既存の「今日の10問」なども使える。
4. 履歴1万件の再現には `node --experimental-strip-types worker/test/phase3-performance.mjs` を実行する。Node の CPU 計測と workerd の応答時間は別々に出力される。

## 1. 本番 Worker を確認する

Cloudflare の **Workers & Pages → architect-study → Settings → Domains & Routes** で、本番の `workers.dev` が有効で Preview URLs が無効であることを確認する。手動で本番の状態を確認する場合は、`npm ci` で固定した Wrangler を使用する。[workers.dev の設定](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

```sh
npm exec -- wrangler login
npm exec -- wrangler whoami
npm exec -- wrangler deployments status --env production
```

## 2. Google Cloud プロジェクトと Google Sheets API

1. [Google Cloud Console](https://console.cloud.google.com/) で本番 `architect-study-production` を選ぶ。新規構築時は管理する Google アカウントでプロジェクトを作る。[プロジェクトの作成](https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects)
2. 対象プロジェクトを選び、**API とサービス → ライブラリ → Google Sheets API → 有効にする**。**有効な API とサービス** で Google Sheets API が表示されることを確認する。P0 のアプリは Sheets API を使用する。Sheets の作成や共有は利用者がブラウザで行う。[Google Workspace API の有効化](https://developers.google.com/workspace/guides/enable-apis)

## 3. サービスアカウントと非公開シート

1. **IAM と管理 → サービス アカウント → サービス アカウントを作成**。環境が分かる名前にする。作成画面のプロジェクトロールとサービスアカウントへのアクセスの付与は飛ばせる。Sheets へのアクセスはファイル共有から付与する。ドメイン全体の委任は使わない。[サービスアカウントの作成](https://developers.google.com/workspace/guides/create-credentials#service-account)
2. 作成したサービスアカウントの **キー → 鍵を追加 → 新しい鍵を作成 → JSON** で作成し、ダウンロード先からリポジトリ外の本人だけが読める場所へ保管する。組織ポリシーで発行できない場合は、実接続を保留してモック検証を続け、管理者と承認済みの認証方式を決める。[サービスアカウント鍵の作成と制約](https://docs.cloud.google.com/iam/docs/keys-create-delete)
3. 本番 Catalog と Learning の **共有 → 一般的なアクセス → 制限付き** を確認する。本番サービスアカウントを Catalog の **閲覧者**、Learning の **編集者** として個別に追加する。[Drive の共有設定](https://support.google.com/docs/answer/2494822)
4. 各ブラウザ URL の `/spreadsheets/d/` と次の `/` の間を ID として控え、本番の2ファイルを照合する。
5. `npm run sheets:plan` で固定ヘッダーを確認する。既存ファイルを確認するときは `npm run sheets:plan -- --catalog-snapshot /ローカルのファイル.json --learning-snapshot /ローカルのファイル.json` にタブ名から行配列への JSON を渡す。ヘッダーの競合があれば終了コード 1 を返す。本番の保存先は「学習記録」（旧名 `SteelJournal`）。日本語名と旧名の両方を確認に使える。 [本番のタブ名](./cutover.md#本番ブックのタブ名)

## 4. 本人ログイン用の Google OAuth Web Client

1. Google Cloud Console の **Google Auth Platform** → **Get started** を開く。**Branding** でアプリ名、サポート用メール、連絡先を設定する。**Audience** は環境に合わせて選ぶ。個人利用で管理画面に **Personal** が提示され、作成者だけの利用で足りる場合は本番の候補になる。それ以外は個人 Gmail など組織外アカウントなら **External**、対象 Google Workspace 組織内に限る場合は **Internal** を選び、外部テストで必要なら **Test users** に対象を追加する。基本プロフィールだけの Google Sign-In ではテストユーザー制限に例外があるため、本人の制限は Worker が `sub` で行う。[Google Auth Platform の初期設定](https://support.google.com/cloud/answer/15544987)・[Audience の仕様](https://support.google.com/cloud/answer/15549945)
2. **Clients → Create client → Web application**。**Authorized JavaScript origins** に実際の `https://architect-study.8pockets.workers.dev` を登録する。`/`、`/api/v1`、query は入力しない。Phase 1 でローカル実ログインを試す開発用 Client に限り `http://localhost` と実際のポート付き origin（例 `http://localhost:8787`）を登録する。JS callback を使うため **Authorized redirect URIs** は空欄。ユーザー向け OAuth に Sheets スコープを追加しない。[Google Sign-In の Web Client 設定](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
3. 表示されたクライアント ID を控える。`GOOGLE_OAUTH_CLIENT_ID` は公開設定に使える。クライアントシークレットはこの構成のログイン処理では使用しない。
4. 実 Google ログインが承認された後、`http://localhost` と `http://localhost:8787` を許可した開発用 Web Client ID を使い、`GOOGLE_OAUTH_CLIENT_ID='<開発用 Client ID>' npm run google:owner-sub` を実行する。`http://localhost:8787/` を開き、許可する本人のアカウントでログインする。ローカルサーバーが署名・issuer・audience・期限と nonce を検証し、`ALLOWED_GOOGLE_SUB` をブラウザだけに表示する。その値を担当環境の Worker Secret に直接登録してウィンドウを閉じ、`Ctrl+C` でサーバーを止める。トークンと `sub` は Issue・チャット・スクリーンショット・ログに記録しない。本番 Client でも本人のログインを検証する。[Google の ID token 検証](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

## 5. Worker の環境変数とシークレット

1. Phase 1 で作成した対象 Worker の **Settings → Variables and Secrets → Add** を開く。表に従い対象環境だけに設定する。ダッシュボードで設定する変数を次回 Wrangler デプロイで消さないよう、Phase 1 の設定では `keep_vars` と環境別の設定方針を確認する。[Cloudflare の変数](https://developers.cloudflare.com/workers/configuration/environment-variables/)・[シークレットの設定](https://developers.cloudflare.com/workers/configuration/secrets/)

| 名前 | 登録種別 | 本番で指定する値 |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | Text | 本番用の Web Client ID。フロントの公開設定と一致させる。 |
| `ALLOWED_ORIGINS` | Text | `https://architect-study.8pockets.workers.dev`。`localhost` は開発環境だけ。 |
| `CATALOG_SPREADSHEET_ID` | Secret | 本番 Catalog の ID。 |
| `LEARNING_SPREADSHEET_ID` | Secret | 本番 Learning の ID。 |
| `AI_ENABLED` | Text | `false`。 |
| `ALLOWED_GOOGLE_SUB` | Secret | 検証済みの本人 `sub`。空の場合は保護 API が拒否する。 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Secret | 本番用 JSON 鍵ファイルの内容。 |
| `SESSION_SIGNING_KEY` | Secret | `openssl rand -hex 32` で生成する64桁の16進文字列。既存鍵の更新後はセッションが無効になる。 |

2. シークレットを CLI で登録する場合は、対象 Worker が作成されてから次を実行する。`ALLOWED_GOOGLE_SUB` はプロンプトに入力し、鍵は実ファイルから標準入力で渡す。プレースホルダーを実パスに変更する。`wrangler secret put` はシークレットを付与した新バージョンをデプロイするので、承認済みの対象かを確認する。設定後は名前だけを確認し、動作は次の手順で検証する。[Wrangler でのシークレット登録](https://developers.cloudflare.com/workers/configuration/secrets/)

```sh
npm exec -- wrangler secret put ALLOWED_GOOGLE_SUB --env production
npm exec -- wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON --env production < '/リポジトリ外/本番用の鍵.json'
npm exec -- wrangler secret list --env production
```

3. ローカルの実接続試験には Phase 1 で用意する Git 対象外の `.dev.vars` 系ファイルを使う。鍵 JSON、`.dev.vars`、`.env`、学習履歴のバックアップはリポジトリへ追加しない。共有するログは HTTP 状態・request ID・件数までとする。
4. 鍵の更新時は新しい鍵を発行 → 該当 Worker の Secret を更新 → 認証とシートの読み書き確認 → 古い鍵の無効化・削除を行う。削除済みの鍵を参照する Worker version へ切り戻す場合は、使用可能な鍵と組み合わせて先に動作を確認する。[Google の鍵管理](https://docs.cloud.google.com/iam/docs/keys-create-delete)・[Workers のロールバック](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## 6. GitHub Actions から本番へ配信する

1. Cloudflare の **Manage Account → Account API tokens** で、対象アカウントに限定した `Edit Cloudflare Workers` の CI 専用トークンを作成する。[Cloudflare の CI 認証設定](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#api-token)
2. GitHub の **Settings → Environments → production** で、**Environment secrets** に `CLOUDFLARE_API_TOKEN`、**Environment variables** に `CLOUDFLARE_ACCOUNT_ID` を設定する。配布ブランチは `main` を指定する。[GitHub Environments](https://github.com/8pockets/first-class-architect/settings/environments)
3. `main` へのマージ後、**Actions → Validate principle catalog** で `validate` と `deploy-production` の成功を確認する。CI はテスト後に本番 Worker と静的ファイルを配信する。Worker の Google 認証・シート設定は Cloudflare 側の Variables and Secrets で管理する。[本番の運用と切り戻し](./cutover.md#本番運用)
