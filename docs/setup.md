# Cloudflare・Google Cloud の手動セットアップ

ステージングと本番では Worker、OAuth Web Client、サービスアカウント、スプレッドシートを分ける。下のローカル検証はアカウント情報なしで実行できる。ステージングへの公開と実シートへの接続は承認後、本番は [移行計画](./implementation-plan.md) の切替承認後に行う。Worker 名は `architect-study-staging` と `architect-study`。実際の `workers.dev` サブドメイン、ID、独自ドメインは管理画面で確認する。

## 0. ローカルでモック検証する

リポジトリで Python 3.11 以上、`uv`、Node.js 22.12 以上を用意する。以下のコマンドは作業用の静的 HTML、テスト鍵と合成データを使用する。`test:worker-runtime` は直前の dry-run が生成した Worker バンドルを workerd 上で起動し、Google の鍵配信、トークン交換、Sheets をローカルの応答に差し替える。

```sh
uv sync --locked --group dev
npm ci
uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.example.invalid/
npm run typecheck
npm run test:worker
npm run sheets:plan
npm exec -- wrangler deploy --env staging --dry-run --outdir tmp/worker-bundle
npm run test:worker-runtime
npm exec -- wrangler dev --local --ip 127.0.0.1 --port 8765
```

`http://127.0.0.1:8765/` と `/research/` を開き、既存の機能と固定リンクを確認する。`/learning/` はトップにリダイレクトする。`/api/v1/health` は JSON `200`、未ログインの `/api/v1/steel/state` は `401`、未知の `/api` 以下は JSON `404`、存在しないページは HTML `404`。ローカルの `--base-url` はメタデータ用で、CSS・JS やサイト内リンクは同じ origin を参照する。

### 統合した台帳学習のモック検証

Workers用ビルドとバンドルのdry-run後に `npm run dev:mock` を起動し、[統合台帳のブラウザ受け入れ](../tests/browser-steel.acceptance.js) を Playwright で実行する。認証・シート・旧履歴は合成データを使う。試験ごとにモックを再起動すると記録が初期化される。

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

ステージングで書き込みを確認する承認後は、Catalog と別の非公開 `Learning (staging)` に `npm run sheets:plan` の Learning ヘッダーを作り、`Meta` の2行目を `schema_version, 1` にする。ステージングのサービスアカウントに Learning の編集権限を付け、Worker の `LEARNING_SPREADSHEET_ID` と `ALLOWED_ORIGINS` にそれぞれ Learning の ID とステージングの origin を設定する。

### Phase 3 のブラウザ検証

Phase 1 と同じ Worker 用ビルド・バンドルの dry-run を行い、`npm run dev:mock` で合成シートを起動する。前に試したモックの学習履歴はプロセス内にあるため、各受け入れテスト前にモックを再起動する。Cloudflare と Google Cloud の設定は Phase 2 と共通。

1. Playwright で [Phase 3 ブラウザ試験](../tests/browser-phase3.acceptance.js)を実行する。幅320pxと1280pxで、合成教材 → 診断の誤答 → 復習 → 理解度改善を確認する。試験中はブラウザの時計を調整して10分待たずに復習期限を到来させる。
2. 手動で確認するときは [ローカルの学習画面](http://127.0.0.1:8765/learning/) を開く。モックログインを行い、「今日使える時間」を5・15・30・60分に変えて計画を確認し、教材を完了する。「診断を始める」で「誤り」「自信あり」を選んで保存すると、「結果を見る」で理解度0、試行1回、自信のあった誤答1問を確認できる。
3. 10分後に「期限到来の復習を始める」で同じ問題に「正しい」「自信あり」と回答する。理解度67、正答率50%、試行2回、次回は翌日が表示される。台帳へ戻るリンクから既存の「今日の10問」なども使える。
4. 履歴1万件の再現には `node --experimental-strip-types worker/test/phase3-performance.mjs` を実行する。Node の CPU 計測と workerd の応答時間は別々に出力される。

## 1. Cloudflare アカウントとステージングの URL を確認する

1. [Cloudflare ダッシュボード](https://dash.cloudflare.com/) にログインし、対象アカウントの **Workers & Pages** を開く。アカウントの `workers.dev` サブドメインを確認し、未設定の場合は画面の案内に従い登録する。Worker 名と組み合わせて `https://<ステージングWorker名>.<アカウントのサブドメイン>.workers.dev` が予定 origin になる。[workers.dev の設定](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)
2. Phase 1 で Wrangler の設定とモック受け入れが用意されたら、リポジトリで `npm ci` を実行し、固定したローカル Wrangler を使う。対象アカウントでブラウザ認証を行い、`whoami` でアカウントを確認する。[Wrangler の認証コマンド](https://developers.cloudflare.com/workers/wrangler/commands/general/)
3. `wrangler.jsonc` でステージングと本番の環境名を確認する。初期案は `staging` / `production`。バージョン URL (`preview_urls`) および PR 用 Previews は使わず、別 Worker をステージングとして使う。Version URL は同じ環境の設定・リソースで動くため、実シートの隔離には別環境が必要。[Workers の Version URLs](https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/)

```sh
npm exec -- wrangler login
npm exec -- wrangler whoami
```

4. ステージングでの作業が承認されたら、手順 0 の `--base-url` をステージングの実際の HTTPS URL（末尾 `/`）に替えて `_site-worker/` を再生成する。`npm exec -- wrangler deploy --env staging --dry-run` で対象を確認し、`npm exec -- wrangler deploy --env staging` で公開する。対象 Worker の **Settings → Domains & Routes** で実際の URL を控える。認証設定が空の間は `/api/v1/me` と `/api/v1/catalog` が拒否されることを確認する。この手順の対象は新しい Worker。[Wrangler のデプロイコマンド](https://developers.cloudflare.com/workers/wrangler/commands/workers/)

## 2. Google Cloud プロジェクトと Google Sheets API

1. [Google Cloud Console](https://console.cloud.google.com/) のプロジェクト選択 → **新しいプロジェクト** で、管理する Google アカウントのプロジェクトを作る。ステージングと本番でプロジェクトを分ければ API クォータや管理範囲も独立する。同じプロジェクトを使う場合でも Client、サービスアカウントとファイルは分け、接続権限を環境ごとに設定する。[プロジェクトの作成](https://docs.cloud.google.com/resource-manager/docs/creating-managing-projects)
2. 対象プロジェクトを選び、**API とサービス → ライブラリ → Google Sheets API → 有効にする**。**有効な API とサービス** で Google Sheets API が表示されることを確認する。P0 のアプリは Sheets API を使用する。Sheets の作成や共有は利用者がブラウザで行う。[Google Workspace API の有効化](https://developers.google.com/workspace/guides/enable-apis)

## 3. サービスアカウントと非公開シート

1. **IAM と管理 → サービス アカウント → サービス アカウントを作成**。環境が分かる名前にする。作成画面のプロジェクトロールとサービスアカウントへのアクセスの付与は飛ばせる。Sheets へのアクセスはファイル共有から付与する。ドメイン全体の委任は使わない。[サービスアカウントの作成](https://developers.google.com/workspace/guides/create-credentials#service-account)
2. 作成したサービスアカウントの **キー → 鍵を追加 → 新しい鍵を作成 → JSON** で作成し、ダウンロード先からリポジトリ外の本人だけが読める場所へ保管する。組織ポリシーで発行できない場合は、実接続を保留してモック検証を続け、管理者と承認済みの認証方式を決める。[サービスアカウント鍵の作成と制約](https://docs.cloud.google.com/iam/docs/keys-create-delete)
3. [Google スプレッドシート](https://sheets.google.com/) で空の `Catalog (staging)` と `Learning (staging)` を作る。各画面の **共有** で **一般的なアクセス → 制限付き** を確認。手順 1 のサービスアカウントのメールアドレスを個別に追加し、Catalog は **閲覧者**、Learning は **編集者** にする。本番シートを作る場合は本番サービスアカウントだけに対応する権限を付与する。組織の共有ポリシーで追加が拒否された場合は管理者に確認する。[Drive の共有設定](https://support.google.com/drive/answer/2494822)
4. 各ブラウザ URL の `/spreadsheets/d/` と次の `/` の間を ID として控える。ステージングと本番が同じ ID を指していないことを照合する。
5. `npm run sheets:plan` でタブと固定ヘッダーを出力する。既存ファイルを確認するときは `npm run sheets:plan -- --catalog-snapshot /ローカルのファイル.json --learning-snapshot /ローカルのファイル.json` にタブ名から行配列への JSON を渡す。ツールはローカルで追加・初期化・維持・競合を表示し、ヘッダーの競合があれば終了コード 1 を返す。反映承認後、所有者がテストシート上に手動でヘッダーを行1へ入力する。Catalog の `Meta` は `schema_version` を `1`、`catalog_version` を `fixture-1` とし、[合成データ](../worker/test/fixture.mjs)を入力できる。Catalog に対する Worker の権限は閲覧。Learning は `Meta` / `Settings` / `Attempts` / `LessonEvents` を準備し、書き込みの検証は Phase 2 で行う。

## 4. 本人ログイン用の Google OAuth Web Client

1. Google Cloud Console の **Google Auth Platform** → **Get started** を開く。**Branding** でアプリ名、サポート用メール、連絡先を設定する。**Audience** は環境に合わせて選ぶ。ステージングでは本人と承認済みテストアカウントで認可の違いを検証できる設定とする。個人利用で管理画面に **Personal** が提示され、作成者だけの利用で足りる場合は本番の候補になる。それ以外は個人 Gmail など組織外アカウントなら **External**、対象 Google Workspace 組織内に限る場合は **Internal** を選び、外部テストで必要なら **Test users** に対象を追加する。基本プロフィールだけの Google Sign-In ではテストユーザー制限に例外があるため、本人の制限は Worker が `sub` で行う。[Google Auth Platform の初期設定](https://support.google.com/cloud/answer/15544987)・[Audience の仕様](https://support.google.com/cloud/answer/15549945)
2. **Clients → Create client → Web application**。**Authorized JavaScript origins** に実際の `https://<ステージングWorker名>.<サブドメイン>.workers.dev` を登録する。`/`、`/api/v1`、query は入力しない。Phase 1 でローカル実ログインを試す開発用 Client に限り `http://localhost` と実際のポート付き origin（例 `http://localhost:8787`）を登録する。JS callback を使うため **Authorized redirect URIs** は空欄。ユーザー向け OAuth に Sheets スコープを追加しない。[Google Sign-In の Web Client 設定](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
3. 表示されたクライアント ID を控える。`GOOGLE_OAUTH_CLIENT_ID` は公開設定に使える。クライアントシークレットはこの構成のログイン処理では使用しない。
4. 実 Google ログインが承認された後、`http://localhost` と `http://localhost:8787` を許可した開発用 Web Client ID を使い、`GOOGLE_OAUTH_CLIENT_ID='<開発用 Client ID>' npm run google:owner-sub` を実行する。`http://localhost:8787/` を開き、許可する本人のアカウントでログインする。ローカルサーバーが署名・issuer・audience・期限と nonce を検証し、`ALLOWED_GOOGLE_SUB` をブラウザだけに表示する。その値を担当環境の Worker Secret に直接登録してウィンドウを閉じ、`Ctrl+C` でサーバーを止める。トークンと `sub` は Issue・チャット・スクリーンショット・ログに記録しない。本番 Client でも本人のログインを検証する。[Google の ID token 検証](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)

## 5. Worker の環境変数とシークレット

1. Phase 1 で作成した対象 Worker の **Settings → Variables and Secrets → Add** を開く。表に従い対象環境だけに設定する。ダッシュボードで設定する変数を次回 Wrangler デプロイで消さないよう、Phase 1 の設定では `keep_vars` と環境別の設定方針を確認する。[Cloudflare の変数](https://developers.cloudflare.com/workers/configuration/environment-variables/)・[シークレットの設定](https://developers.cloudflare.com/workers/configuration/secrets/)

| 名前 | 登録種別 | ステージングで指定する値 |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | Text | ステージング専用の Web Client ID。フロントの公開設定と一致させる。 |
| `ALLOWED_ORIGINS` | Text | HTTPS の実際のステージング origin。`localhost` は開発環境だけ。 |
| `CATALOG_SPREADSHEET_ID` | Secret | ステージング Catalog の ID。 |
| `LEARNING_SPREADSHEET_ID` | Secret | ステージング Learning の ID。 |
| `AI_ENABLED` | Text | `false`。 |
| `ALLOWED_GOOGLE_SUB` | Secret | 検証済みの本人 `sub`。空の場合は保護 API が拒否する。 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Secret | ステージング用 JSON 鍵ファイルの内容。 |

2. シークレットを CLI で登録する場合は、対象 Worker が作成されてから次を実行する。`ALLOWED_GOOGLE_SUB` はプロンプトに入力し、鍵は実ファイルから標準入力で渡す。プレースホルダーを実パスに変更する。`wrangler secret put` はシークレットを付与した新バージョンをデプロイするので、承認済みの対象かを確認する。設定後は名前だけを確認し、動作は次の手順で検証する。[Wrangler でのシークレット登録](https://developers.cloudflare.com/workers/configuration/secrets/)

```sh
npm exec -- wrangler secret put ALLOWED_GOOGLE_SUB --env staging
npm exec -- wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON --env staging < '/リポジトリ外/ステージング用の鍵.json'
npm exec -- wrangler secret list --env staging
```

3. ローカルの実接続試験には Phase 1 で用意する Git 対象外の `.dev.vars` 系ファイルを使う。鍵 JSON、`.dev.vars`、`.env`、学習履歴のバックアップはリポジトリへ追加しない。共有するログは HTTP 状態・request ID・件数までとする。
4. 鍵の更新時は新しい鍵を発行 → 該当 Worker の Secret を更新 → 認証とシートの読み書き確認 → 古い鍵の無効化・削除を行う。削除済みの鍵を参照する Worker version へ切り戻す場合は、使用可能な鍵と組み合わせて先に動作を確認する。[Google の鍵管理](https://docs.cloud.google.com/iam/docs/keys-create-delete)・[Workers のロールバック](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)

## 6. ステージングでの確認と本番切替

本番の対象環境、事前検証、履歴引き継ぎ、切り戻しの実施順は [本番切替手順](./cutover.md) を参照。

1. Phase 1 完了時にステージング URL を PC とスマホで開く。台帳・`/research/`・固定リンクを別タブから開き直し、JS と CSS が同じ origin から読まれることを確認。`/api/v1/health` は JSON `200`、未知の API は JSON `404`、既知ルートの未対応メソッドは `405`、未ログインの `/api/v1/me` と `/api/v1/catalog` は `401`。本人でログインして Catalog の合成データが表示され、許可されていない有効 token は Worker で `403` となることを確認する。Google 側で別アカウントがログインできない構成では、`403` はモックの署名済みトークン試験で確認する。
2. Phase 2・3 で同期と学習フローを確認する。本人で 1 回答し、テスト Learning Sheet への記録と別端末への反映を照合する。合成の旧バックアップを使い、回答・メモ・お気に入り・途中セットの移行を確認する。実際の学習履歴は本番切替で本人の承認後に扱う。
3. 本番承認後に、本番 Worker、OAuth Client、サービスアカウント、本番 Catalog / Learning を上記と同じ手順で設定する。作業前後に対象環境を照合し、`staging` 用の ID・鍵・origin から独立していることを確認。独自ドメインを採用する場合だけ Cloudflare の対象ゾーンで Worker の **Settings → Domains & Routes → Add → Custom Domain** を設定する。新 origin を Google の JavaScript origins、Worker の `ALLOWED_ORIGINS`、静的ページの canonical に反映して再確認する。[Workers の Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
4. 移行元の各ブラウザで **使い方・履歴の管理 → 履歴をバックアップ** を実行する。Phase 2 で用意する移行用エクスポートでメモ・お気に入り・途中セットも含め、dry-run と確認を経て復元する。新旧の回答件数・旧改訂・メモ・お気に入り・再開位置を照合し、必要なら旧 Pages に移転先を告知する。検証結果と最後の Pages デプロイ、Worker version、シートのバックアップを記録する。
5. **旧 Pages の停止承認を得た後**、GitHub の **Actions → Deploy GitHub Pages → … → Disable workflow** を選び、実行中・待機中の run の有無を確認する。リポジトリ管理者が **GitHub Pages** の **Your site is live at** 付近のメニューで **Unpublish site** を選び、旧 URL の停止と新 URL の継続を確認する。復旧が必要なときは Pages 用 workflow を再有効化し、既知正常版を再デプロイする。[GitHub Actions の無効化と再有効化](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)・[GitHub Pages の停止と再開](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site)
