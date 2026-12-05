# 本番切替・運用手順

2026年11月29日に本番公開、旧学習データの移行、GitHub Pages の公開停止を順に承認・実施した。Cloudflare Workers + Static Assets で台帳と API を同じ origin から配信し、ログイン後の学習データは Google Sheets に保存する。

2026年11月30日にステージング Worker の公開ルートを無効化した。旧 URL のトップとヘルス API は `404` を返す。現在の開発・配布手順には、ローカルのモックと本番の GitHub Actions を使用する。以下のステージングの記録は移行時のもの。

## 対象環境と確認済みの状態

| 対象 | 切替完了時の状態 |
| --- | --- |
| [本番台帳](https://architect-study.8pockets.workers.dev/)・[本人向け学習](https://architect-study.8pockets.workers.dev/learning/) | Worker は `architect-study`、Wrangler 環境は `production`。version `8390b7bd-22ef-40f1-abb8-6ae8f48461ac` がトラフィックの100%。 |
| [旧 GitHub Pages](https://8pockets.github.io/first-class-architect/) | 公開停止済み。`Deploy GitHub Pages` は `disabled_manually`、未完了 run は0件。最終配信は引き継ぎページ付きの `0a828ba43ea4f631610517646be4894b48c50691`。 [成功 run 46246897930](https://github.com/8pockets/first-class-architect/actions/runs/46246897930) |
| [ステージング](https://architect-study-staging.8pockets.workers.dev/) | `architect-study-staging`、version `42b64964-0fe0-4150-be40-f3833ddb4515` が100%。実ログイン、テスト Sheet への診断・復習の書き込み、再ログイン後の読み取りを確認済み。 [Phase 3 の検証記録](./implementation-plan.md#phase-3-ステージング検証) |
| Google Cloud と Sheets | 本番プロジェクトは `architect-study-production`。本番専用サービスアカウントは非公開 Catalog の閲覧者と非公開 Learning の編集者。Catalog の公開版は `steel-foundation-1`。 |

## 移行結果

旧 Pages に引き継ぎ用 HTML 1点と JS 2点を追加し、既存の公開ファイル11点が配信前後でバイト一致することを確認した。同じ Chrome プロファイルで旧 origin のデータを JSON にバックアップし、件数と競合の確認後に本番 origin へ56件を取り込んだ。 [本番の引き継ぎ画面](https://architect-study.8pockets.workers.dev/history-transfer/)

| 項目 | 取り込みと照合結果 |
| --- | --- |
| 学習履歴 | 回答26件・閲覧27件が元の履歴と一致。本番側の別の回答2件も保持された。 |
| 理解メモ | 1件が一致し、対象の問題画面に表示された。 |
| お気に入り | 1件の解除済み状態が保存された。 |
| 途中セット | 1セット。10問中1問完了の状態が戻り、「続きから」で未回答の第2問が開いた。 |

取り込みと再取り込みの照合で競合は0件。取り込み後の書き出しを使った再取り込みの照合では追加0件だった。4項目の保存先は本番 origin のブラウザ内ストレージで、本人向け学習の同期記録は Learning Sheet に保存する。旧 JSON はリポジトリ外の端末内に保管した。

### GitHub Pages 停止後の検証

| 確認対象 | 結果 |
| --- | --- |
| 旧 URL | ワークフローの無効化後、GitHub の Pages 設定で公開を停止。CDN キャッシュ失効後、旧トップ、調査、履歴引き継ぎ、`assets/catalog.js` はすべて `404`。 |
| 本番台帳 | `/` と `/learning/` は `200`。Chrome で台帳311問を表示し、移行済みの途中セットを第2問から再開できた。 |
| Google ログイン | Chrome で実 Google ログインし、本人確認が完了した。`/api/v1/health` と `/api/v1/auth-config` は `200`、未認証の `/api/v1/me`・`/api/v1/catalog`・`/api/v1/state` は `401`。 |
| 学習機能 | 本番 Catalog の3トピック・3教材・6問を表示し、教材本文の展開、演習の選択肢、回答履歴と同期状況の読み取りを確認した。 |

## 台帳学習の統合と SteelJournal への移行

2026年11月30日（日本時間）、本番公開と実データ移行をそれぞれ承認後に実施した。鉄骨構造の公開台帳311問を出題元とし、トップに「今日の10問」「今日の復習」と右上の Google ログインを集約した。未ログインでも台帳と解説を閲覧でき、本人のログイン後に回答や進捗を保存できる。追加確認6問は図と解説の参照資料として掲載した。旧 `/learning/` はトップに `302` で転送する。 [本番台帳](https://architect-study.8pockets.workers.dev/)

学習記録の正本は既存の非公開 Learning スプレッドシートの `SteelJournal`。回答・閲覧、理解メモ、お気に入り、セットの進捗、出題範囲を保存する。通信断中に開いているセットを続けた場合は、記録を端末に一時保存し、再接続後に同期する。同じ Google アカウントで保存済みセットを別ブラウザからも再開できる。旧「本人向け学習」のタブは参照用として保管した。 [シート設定手順](./setup.md#統合した台帳学習のモック検証)

### 公開後の確認

| 環境 | バージョンと確認結果 |
| --- | --- |
| ステージング | `916b1200-ab4f-491c-a2bc-5d6ed6cbc5fa`。実 Google ログインで10問を開始し、テスト用 `SteelJournal` に合成データ7行を保存。別ブラウザで同じアカウントにログインし、10問中1問完了で第2問（K6-R3 Q042）から再開した。 |
| 本番 | `8a61e19e-15ef-4a41-99dd-ce19feb345dd` を100%配信。公開台帳311問、`/research/`・`/history-transfer/`・`/api/v1/health` の `200`、未ログイン時の `/api/v1/steel/state` の `401` を確認。本人アカウントで Google ログインし、骨格の10問を表示して第1問から開始した。検証用セット1行の同期を照合し、その行を取り除いてから実データを移行した。 |

### 本番 Chrome の学習記録58件の移行

本番 Chrome の現行データを `/history-transfer/` から JSON に書き出し、リポジトリ外に保管した。本番トップの **学習データの引き継ぎ・バックアップ → この端末の記録を引き継ぐ** で、バックアップと同じ追加58件・競合0件を確認した。承認後に **この内容で取り込む** を実行し、`SteelJournal!A2:O59` の58件すべてがバックアップと一致し、重複が0件であることを照合した。

| 項目 | 照合件数 |
| --- | ---: |
| 回答履歴 | 28件 |
| 閲覧履歴 | 27件 |
| 理解メモ | 1件 |
| お気に入り（解除済み） | 1件 |
| 途中セット | 1件 |
| **合計** | **58件** |

本番 Chrome で **続きから** を押し、10問中0問完了の状態で第1問（K6-R3 Q299）にフォーカスが移り、「Sheetsと同期済み」と表示されることを確認した。

## 本番運用

### デプロイと確認

1. [ローカルのモック](./setup.md#0-ローカルでモック検証する)で機能を確認し、PR の `validate` を通過してから `main` にマージする。`main` への push で CI が再度検証し、その実行で生成した静的ファイルと同じコミットの Worker を配信する。配信は同時に1件ずつ実行し、配信開始時点で `main` の先頭と一致するコミットを対象とする。
2. [GitHub Actions](https://github.com/8pockets/first-class-architect/actions) で `validate` と `deploy-production` の結果を確認する。後者のログに Worker の version が出る。`--keep-vars` で本番の Cloudflare 側の変数を維持し、配信後に公開ページ、ヘルス API と未ログインの学習状態 API を確認する。[CI 用の初回設定](./setup.md#6-github-actions-から本番へ配信する)
3. 本番 Chrome で Google ログイン、「今日の10問」と「続きから」、同期状態を確認する。アプリのログ調査には Cloudflare の **Workers & Pages → architect-study**、または `npm exec -- wrangler tail --env production` を使い、発生時刻、HTTP 状態、request ID、version を照合する。[Wrangler のログ](https://developers.cloudflare.com/workers/wrangler/commands/workers/#tail)


### 教材・シート・認証設定

- 公開台帳の311問と追加資料6件は既存のカタログデータからビルドする。問題の改訂時は固定 ID と改訂ハッシュを照合する。Learning の「学習記録」の固定ヘッダーは `npm run sheets:plan` で確認する。 [教材と採点の方針](./implementation-plan.md#設計との違いと実装方針)
- Learning を手動で変更する前に Google Sheets の変更履歴で変更前の版を記録し、更新対象とヘッダーを照合する。変更後に本番トップを開き直し、Google ログイン後に件数と同期状態を確認する。 [シート構成の照合](./setup.md#統合した台帳学習のモック検証)・[Google Sheets の変更履歴](https://support.google.com/docs/answer/190843)
- 本番 OAuth の JavaScript 生成元は `https://architect-study.8pockets.workers.dev`。シート ID・鍵・本人識別子は本番 Worker の Secret で管理する。鍵を更新する場合は、新しい鍵で本人ログインとシート接続を確認してから古い鍵を無効化する。 [認証・鍵の設定](./setup.md)

### 教材と学習記録を同じブックにまとめる

既存の Learning ブックに `Topics`、`Lessons`、`Questions`、`Sources`、`SteelQuestions` をコピーし、`Meta` に旧 Catalog と同じ `catalog_version` を加える。`schema_version` は両方で共通の `1` を使う。`SteelQuestions` は公開台帳311問の閲覧用で、サイトの出題はリポジトリの YAML からビルドする。`SteelJournal` と `過去問診断` は既存の Learning ブックで使い続ける。

1. 同一ブックに対応した Worker を `main` から配信し、Actions の成功を確認する。
2. 本番 Worker の `CATALOG_SPREADSHEET_ID` を既存の `LEARNING_SPREADSHEET_ID` と同じ値に更新する。Learning は引き続き制限付き共有とし、サービスアカウントは現行の編集権限を使う。旧 Catalog は切り戻し用に保管する。 [Worker のシークレット](https://developers.cloudflare.com/workers/configuration/secrets/)
3. 本人ログインで旧 API の `/api/v1/catalog` と `/api/v1/state`、トップの「今日の10問」の再開と `SteelJournal` の同期を確認する。旧 API にだけ問題が出る場合は `CATALOG_SPREADSHEET_ID` を旧 Catalog の ID に戻す。

### 本番ブックのタブ名

普段使うタブは「鉄骨構造の問題一覧」「学習記録」「過去問診断」。旧教材と旧学習履歴のタブを確認する場合は以下を参照する。

| 現在の名前 | 旧名 |
| --- | --- |
| 鉄骨構造の問題一覧 | `SteelQuestions` |
| 学習記録 | `SteelJournal` |
| システム情報 | `Meta` |
| 旧学習の設定 | `Settings` |
| 旧学習の回答履歴 | `Attempts` |
| 旧教材の学習履歴 | `LessonEvents` |
| 旧教材の論点 | `Topics` |
| 旧教材 | `Lessons` |
| 旧学習の問題 | `Questions` |
| 旧教材の出典 | `Sources` |

日本語名と旧名の両方に対応した Worker を本番に配信してから、統合先でタブの名前を変更する。タブ名対応より前の Worker に切り戻す場合は、先に統合先のタブを旧名へ戻し、デプロイ後に学習の再開と同期を確認する。切り戻し用に保管している旧 Catalog ブックは元のタブ名を使う。

## 切り戻し

### Worker または静的ファイルの障害

1. `npm exec -- wrangler deployments status --env production` で現行 version を控え、`npm exec -- wrangler versions list --env production` で動作確認済みの version が選べることを確認する。台帳の統合版は `8a61e19e-15ef-4a41-99dd-ce19feb345dd`、統合前の版は `8390b7bd-22ef-40f1-abb8-6ae8f48461ac`。統合前の版に戻した場合は旧 `/learning/` と従来のタブを使う。`SteelJournal` の行を保管し、統合版の復旧後に学習状態を照合する。
2. 対象 version と現在のシート構成・権限・サービスアカウント鍵が適合することを確認する。承認後、`npm exec -- wrangler rollback <VERSION_ID> --env production` の `<VERSION_ID>` を対象の ID に置き換えて実行する。または Cloudflare の **Workers & Pages → architect-study → Deployments** で対象 version の **Rollback** を選ぶ。 [Cloudflare の切り戻し手順](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
3. 対象 version の配信割合、公開ページ、API の `200/401`、Google ログイン後の学習状態と途中セットの再開を確認する。次に `main` の原因コミットを revert し、CI で検証・配信する。既存 version が使えない場合も、修正または revert をローカルで検証してから `main` で配信する。

「分からない」の記録が「学習記録」（旧 `SteelJournal`）にある場合は、この回答値の読み取りに対応した版を使う。画面を戻す場合も新しい履歴を保持したまま同期できることをローカルで確認する。

### Google Sheets の障害

Worker の切り戻し後もシートの行は現在の状態で残る。`SteelJournal` は `operation_id` と `record_key` を基準に現在のシートと変更前の版を照合する。変更前の版はまずコピーで確認し、復旧対象・件数と保持する更新を確認してから、承認された行または版を復元する。復元後は本番の履歴、セットの再開位置、同期状態を照合する。 [Google Sheets の変更履歴](https://support.google.com/docs/answer/190843)

### 旧 GitHub Pages を一時復旧する場合

1. 承認後、GitHub の **Settings → Pages** で Source が **GitHub Actions** であることを確認し、`Deploy GitHub Pages` を再有効化する。再実行期限内なら、最終配信の成功 run `46246897930` で **Re-run all jobs** を選ぶ。 [最終配信の成功 run](https://github.com/8pockets/first-class-architect/actions/runs/46246897930)・[GitHub Actions の再実行](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
2. 再実行できない場合は、記録済みの SHA `0a828ba43ea4f631610517646be4894b48c50691` から引き継ぎ用の配信物を再生成し、復旧用の workflow run が同じ内容を配信することを確認する。旧トップと旧引き継ぎページが `200` になり、既存ファイルが復旧用成果物と一致した後に旧 URL を案内する。復旧中の旧台帳は旧 origin のブラウザデータを使用する。 [GitHub Pages の再公開](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site#re-enabling-a-site-that-has-been-unpublished)

## 初回切替時の設定手順

以下は今回の初回切替で使用した手順。通常の更新には [本番運用](#本番運用) を使う。

### Google Cloud と本番用シート

1. [Google Cloud Console](https://console.cloud.google.com/) で本番用プロジェクトを作成または確認する。**API とサービス → ライブラリ → Google Sheets API** を有効にする。**IAM と管理 → サービス アカウント** で本番専用アカウントを用意する。JSON 鍵を作成できる場合はリポジトリ外に保管する。 [Google Sheets API の有効化](https://developers.google.com/workspace/guides/enable-apis)・[サービスアカウント鍵の作成](https://docs.cloud.google.com/iam/docs/keys-create-delete)
2. Google Sheets に **Architect Study Catalog (production)** と **Architect Study Learning (production)** を用意し、**共有 → 一般的なアクセス → 制限付き** を確認する。本番用サービスアカウントのファイル権限は Catalog が閲覧者、Learning が編集者。両 ID が互いに異なり、ステージングの ID とも異なることを控える。 [Drive の共有設定](https://support.google.com/drive/answer/2494822)
3. `npm run sheets:plan` で固定ヘッダーとタブを確認する。各 `Meta` の `schema_version` は `1`、Catalog には本番用 `catalog_version` を入れる。初回の `Settings`・`Attempts`・`LessonEvents` はヘッダーまでとし、公開前に両シートの版を記録する。既存シートを使用する場合は [ヘッダー照合手順](./setup.md#3-サービスアカウントと非公開シート) で `conflict` がないことを確認する。
4. **Google Auth Platform → Branding / Audience / Clients** で本番用 OAuth Web Client を作成する。**Authorized JavaScript origins** は `https://architect-study.8pockets.workers.dev` を登録する。入力は origin まで。JS callback を使うため **Authorized redirect URIs** は空欄。本人 `sub` は [本人確認手順](./setup.md#4-本人ログイン用の-google-oauth-web-client) に従って検証済みの値を使う。Client ID 以外は公開設定やチャットに転記せず、担当者が対象 Worker の Secret に登録する。 [Google Sign-In の Client 設定](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

### Cloudflare で公開して検証する

1. Wrangler の `whoami` と `deployments status --env production` で対象アカウント、Worker 名、既存デプロイの有無を再確認する。承認対象のソースと成果物のハッシュを控え、次のビルドを使う。

   ```sh
   uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.8pockets.workers.dev/
   npm exec -- wrangler deploy --env production --dry-run --outdir tmp/worker-bundle
   shasum -a 256 -c tmp/cutover-rehearsal/candidate.sha256
   ```

2. 初回は `npm exec -- wrangler deploy --env production` で公開台帳と API を公開する。認証設定を入れる前に `/api/v1/auth-config` の `googleClientId: null`、公開ページの `200`、保護 API の拒否を確認し、version ID を切り戻し用に記録する。GitHub Pages も同時に稼働させる。 [Wrangler のコマンド](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
3. Cloudflare の **Workers & Pages → architect-study → Settings → Variables and Secrets** で、`ALLOWED_GOOGLE_SUB`、`CATALOG_SPREADSHEET_ID`、`LEARNING_SPREADSHEET_ID`、`GOOGLE_SERVICE_ACCOUNT_JSON` を Secret として登録する。 `ALLOWED_ORIGINS` に本番 origin、最後に `GOOGLE_OAUTH_CLIENT_ID` に本番用 Client ID を Text として設定し、version ID を控える。その後の Wrangler 公開は `--env production --keep-vars` を使う。 [Worker のシークレット](https://developers.cloudflare.com/workers/configuration/secrets/)
4. 下表を確認して結果を共有する。API の基点は `/api/v1`。ログや画面共有には公開 URL、HTTP 状態、件数、version ID を記録する。初回接続の確認は登録済みの教材と空の学習履歴の読み取りから始める。本番で最初の回答を保存する際は、回答1件と Sheet の1行を照合する。

| 確認 | 合格条件 |
| --- | --- |
| 公開台帳・調査 | `/`、`/research/`、台帳の `#structure.steel.fire-strength-fireproofing`、調査の既存アンカーが開く。PC とスマホで検索・学習セット・再開・解説・印刷を確認。 |
| API・認証 | `/health` は `200`、未ログインの `/me`・`/catalog`・`/state`・`/daily-plan` と更新 API は `401`、不明な API は JSON `404`。本人だけ Catalog・履歴を取得可能。 |
| 学習画面 | 本番 Catalog の件数、出典、版、教材と既存台帳への導線が合意内容と一致。本人のログアウト後は履歴が見えなくなる。 |
| 運用 | Cloudflare のログで `5xx`、CPU 超過、Sheets エラーの有無を確認。履歴1万件の CPU はローカル計測で約26 ms、Cloudflare 上での同規模の検証は未実施。 [Workers の制限](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)・[Sheets の制限](https://developers.google.com/workspace/sheets/api/limits) |

## 旧履歴の移行手順

この節は初回切替時の手順。旧 Pages の公開中に手順1・2を実施した。現在の取り込みは [本番 Chrome の学習記録58件の移行](#本番-chrome-の学習記録58件の移行) を参照する。

1. 回答・閲覧履歴だけなら、旧台帳の **使い方・履歴の管理 → 履歴をバックアップ** で書き出せる。理解メモ・お気に入り・途中セットも必要な場合は、旧 GitHub Pages のビルド手順を `uv run --locked python -m principle_catalog build --output _site --include-history-transfer` にして公開する。既定ビルドとの差分が引き継ぎ用の3ファイルだけであることを確認する。 [最終配信時の Pages ワークフロー](https://github.com/8pockets/first-class-architect/blob/0a828ba43ea4f631610517646be4894b48c50691/.github/workflows/pages.yml)
2. 使ってきた端末・ブラウザプロファイルごとに、旧ホストの `/first-class-architect/history-transfer/` で **移行用ファイルを保存**。JSON を手元に保管し、元のブラウザデータも残す。
3. 本番 Worker の `/history-transfer/` でファイルを選択し、回答・閲覧履歴、理解メモ、お気に入り、途中セットの件数と競合を確認する。既存の保存値を使うか、バックアップの値に置き換えるかは利用者が選ぶ。照合結果を共有し、実行する対象・競合の扱いが確認できたら **この内容で取り込む** を押す。
4. 本番台帳で件数、旧改訂、メモ、お気に入り、途中セットの位置を照合。同じファイルを再選択して新規追加が0件であることを確認する。引き継いだデータの保存先は、本番 origin における各ブラウザのローカルストレージ。新規同期の学習データは Learning Sheet に記録される。

## GitHub Pages の停止手順

本番の確認と端末ごとの履歴照合を終え、必要なブックマークやリンクを新 URL へ更新する。旧 URL から案内を出す場合は公開中に行う。GitHub Pages 停止後は旧ホストからの転送ができなくなる。

1. GitHub の **Actions → Deploy GitHub Pages → … → Disable workflow** で自動配信を止め、進行中の run を確認する。
2. **Settings → Pages → Your site is live at** のメニューから **Unpublish site** を選ぶ。旧 URL の停止、本番の公開ページと保護 API の継続を別ブラウザで確認する。 [GitHub Pages の停止と再開](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site)・[ワークフローの無効化](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows)

## 準備で検証した結果

| 検証 | 結果 |
| --- | --- |
| 本番向けビルド | `validate` と `deploy --env production --dry-run` が成功。台帳311問、試験範囲265/265、暫定公開問題0。Worker のコードは Phase 3 ステージング用の dry-run とバイト一致。 |
| ローカルの本番候補 | workerd で本番 canonical、台帳・調査・学習・引き継ぎの配信、認証未設定の状態、保護 API の読み書き拒否、JSON `404/405` と HTML `404` を確認。 |
| 既存 Pages と引き継ぎ用ビルド | 公開 HTML・アセット11点と取得した Actions 配信アーカイブの中身は既定ビルドとバイト一致。引き継ぎ用ビルドは既存の13ファイルを保ち、引き継ぎページと JS 2本だけを追加。 |
| 履歴引き継ぎのリハーサル | GitHub Pages と同じ `/first-class-architect/` 配下を別 origin で再現。Chrome 390px でオフライン保存からの同期、旧履歴2件・メモ・お気に入り・途中セットの計5件の復元、再取り込み0件、途中セット再開を確認。別コンテキストの1280pxでも同期済みの学習履歴が表示された。 |
| シート構成 | Catalog 5タブ、Learning 4タブの初期化計画をローカルで生成。 |
| 回帰 | Worker 21件、Python の配信・ビルド検証10件、workerd の同期試験に合格。Chrome で台帳の表示、履歴と印刷、Phase 3 の診断と復習を再確認した。 |

作業用のハッシュ一覧と取得した Pages の配信アーカイブは、Git 管理外の `tmp/cutover-rehearsal/` に置いた。

## 本番公開記録

2026年11月29日、切替手順の承認後に本番の公開台帳を配信した。初回の認証未設定 version は `bf08bba1-b5ab-42c1-b7d0-1f81699e4f5d`。Sheets の設定を追加した version は `73092a59-93f1-4267-89a4-2a61bf475c35`。

- 本番の台帳、調査、学習、引き継ぎの公開 HTML は生成物と一致。台帳311問、ヘルス `200`、未ログインの保護 API `401`、不明な API `404` を確認。旧 GitHub Pages の公開ファイル11点も既定ビルドと一致した。 [本番台帳](https://architect-study.8pockets.workers.dev/)・[既存 GitHub Pages](https://8pockets.github.io/first-class-architect/)
- Sheets API を本番専用プロジェクトで有効化し、本番サービスアカウントに非公開 Catalog の閲覧権限と、非公開 Learning の編集権限を付与した。ステージングとは別のファイル。Worker と同じアダプターを使い、本番サービスアカウントによる2シートの読み取りとヘッダー・型の検証に成功した。Learning に回答・教材完了・設定の行は0件。
- Catalog には断面二次半径・細長比・弾性座屈の3トピック、3教材、6問、4出典を登録した。新規教材・真偽問題は設計書の人間レビューに備えて `draft` とした。2問の既存台帳参照と改訂の対応を下に記録した。 [教材作成フロー](./ARCHITECT_STUDY_DESIGN_CLOUDFLARE.md#11-教材作成フローcodex用)・[MIT の講義資料 §9.5](https://ocw.mit.edu/courses/2-080j-structural-mechanics-fall-2013/5a7038cb6ca0db1dda868e9d669b6836_MIT2_080JF13_Lecture9.pdf)

| 台帳の固定 ID | 既存問題の改訂ハッシュ | Catalog の対応 ID と revision |
| --- | --- | --- |
| `S-K6-18-SLENDERNESS` | `726a4cea5db94ee439d53bee6bb5772ee042e0c69c1a0d9a43059bc54909d431` | `structure.steel.compression-member-slenderness` / 1 |
| `S-K6-18-ELASTIC-STRENGTH` | `b1efa651ff81f438965e97c1702851e6617fc75a903acdc45a45d745d4a0fa5f` | `structure.steel.compression-elastic-buckling-strength-independence` / 1 |

### 本番 OAuth 登録と Catalog 公開

- Google Cloud の本番プロジェクトで Web Client ID、承認済み JavaScript 生成元 `https://architect-study.8pockets.workers.dev`、空のリダイレクト URI を照合。本番 Worker version `8390b7bd-22ef-40f1-abb8-6ae8f48461ac` に登録した。 [本番プロジェクトの Google Auth Platform](https://console.cloud.google.com/auth/overview?project=architect-study-production)
- Chrome で実 Google ログインし、本人確認に成功した。Worker のログで `GET /me`・`GET /catalog`・`GET /state` がそれぞれ `200`。学習履歴は画面で0件、未同期0件、要確認0件を確認。未ログインの `GET /catalog` は `401`。 [本番の学習画面](https://architect-study.8pockets.workers.dev/learning/)
- 初回ログインでは、本番 Catalog の版が `steel-foundation-draft-1` で全行が `draft` のため、学習画面は0件だった。利用者の承認後に `Topics!H2:H4`・`Lessons!I2:I4`・`Questions!O2:O7` の12行を `published` にし、`Meta!B3` の版を `steel-foundation-1` に更新した。
- 再ログイン後は、断面二次半径・細長比・弾性座屈の3トピック、教材3件、問題6問を表示。Chrome のデスクトップ表示で全3教材を開き、本文と出典を確認した。この初回確認時点で Learning の回答・教材完了・設定は0件。 [本番の学習画面](https://architect-study.8pockets.workers.dev/learning/)
