# ローカル検証と本番運用

検証はローカルのモックで行う。本番はCloudflare Workersの `architect-study` で、同じオリジンから学習サイトとAPIを配信する。 [本番サイト](https://architect-study.8pockets.workers.dev/)

## ローカルのモック検証

Gitの履歴を含むチェックアウトを使う。浅いクローンでは `git fetch --unshallow` で旧教材の保存コミットを取得する。ビルドはGitから一時フォルダへ過去の教材を復元する。Workerの標準ビルドでは、公開先の `_site-worker/` と同じ階層に `_site-worker-records.json` を作る。後者は個人情報を含まない旧問の資料で、Workerのコードだけに組み込む。公開フォルダには配置しない。

Python 3.11以上、`uv`、Node.js 22.12以上を使う。リポジトリのルートで依存関係を入れ、静的ファイルとローカル検証用のWorkerバンドルを生成する。

```sh
uv sync --locked --group dev
npm ci
uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.example.invalid/
npm run typecheck
npm run test:worker
npm exec -- wrangler deploy --env production --dry-run --outdir tmp/worker-bundle
npm run test:worker-runtime
npm exec -- playwright install chromium webkit
npm run test:pwa
npm run test:subjects
npm run test:records
npm run dev:mock
```

`test:pwa` は一時的なHTTPSモックを自動起動し、WebKitとChromiumで起動、再試行、通信断・復帰、回答の同期と画面復元を確認する。PRと本番配信前の検証でも実行する。

`test:subjects` は構造計画・施工計画・現場管理が入った現行ビルドを使う。科目別の模擬ブックで、途中セットを残した復習、科目や章を切り替えた後の再開、工程表と技術者配置の操作例、一方のブックだけが書き込めない場合の再送を検証する。

`dev:mock` は `http://127.0.0.1:8765/` にサイトを配信し、Google認証とSheetsを合成データで再現する。Playwrightのモックログイン用の応答は8767で配信する。各試験の前にモックを再起動すると、合成記録が初期化される。

- TOPと各チャプター、`/research/` の旧調査リンクを開く。`/learning/` はTOPへ転送される。`/api/v1/health` は `200`、未ログインの `/api/v1/steel/state` は `401` を確認する。
- Playwrightでログイン、回答・同期、再読み込み、途中セットの再開を確認する。 [統合台帳](../tests/browser-steel.acceptance.js) · [URLと履歴](../tests/browser-study-navigation.acceptance.js)
- [構造TOPの受け入れ試験](../tests/browser-chapters.acceptance.js) はWorker版とPages形式のビルドを使う。後者は別のターミナルで以下のように起動する。

```sh
uv run --locked python -m principle_catalog build --output tmp/pages-root/first-class-architect
uv run --locked python -m http.server 8766 --bind 127.0.0.1 --directory tmp/pages-root
```

### 学習画面のスタイル

Workers版とPages版は同じHTMLとCSSを使う。`@heroui/styles` のライトテーマとボタン、カード、チップを `principle_catalog/static/heroui.css` に収録し、ダーク配色と画面の配置は `styles.css` で調整する。配信時は自サイトから読み込み、Python単独でもビルドできる。

右上の設定から「自動」「ライト」「ダーク」を選べる。初期値の「自動」は端末の配色変更に追従する。`appearance.js` は描画前にこのブラウザの設定（`localStorage` の `architect-appearance:v1`）を読み込む。「自動」に戻すと設定を削除する。学習記録の同期や引き継ぎには含めない。印刷は白地を保つ。

HeroUIのバージョンを更新するときは、`npm ci` の後に `npm run ui:styles` でCSSを再生成する。抽出箇所が変わった場合は `scripts/vendor-heroui.mjs` を確認する。サイトを再ビルドし、`npm run test:pwa` で選択肢の幅、小項目の絞り込み、図の拡大と解説を開いたときの位置を確認する。

### 復習と分析のモック検証

新しいモックで [苦手な問題の受け入れ試験](../tests/browser-review.acceptance.js) を実行する。RC造の合成履歴を使い、小項目からの絞り込み、正解直後の改善中表示、TOPの集計を確認できる。Workerの `npm run test:worker` はモック上の分析タブへの書き込みと、同名タブがある場合の保護も確認する。

### 解説画像の表示確認

`GET /api/v1/explanation-images/steel` と `GET /api/v1/explanation-images/rc` はゲストも利用できる。Workerは公開済みの問題IDを使って専用列の文字列を絞り込み、章ごとの結果を5分間キャッシュする。画像本体の保存や中継は行わない。画像を取得できないときは問題文と解説だけでも利用できる。端末での検証は `npm run test:pwa` がモックで行う。 [登録方法](./principle-catalog.md#解説画像を登録差し替えする)

### 同じ学習記録の二重保存を防ぐ

Web Locks に対応したブラウザでは、同じアカウントのタブが順番に同期する。各タブは送信前に「学習記録」を読み、操作IDと内容が一致する記録を未送信の一覧から外す。同じIDで内容が異なるときは同期を止め、端末の記録を残す。

サーバーでは `JOURNAL_LOCK`（Cloudflare Durable Object）を本人ごとに使い、履歴の取得、操作IDの照合、追記を順番に行う。学習データの保存先は引き続き「学習記録」。読み取りだけのリクエストとレポートの再集計はこの待ち列に含めない。ローカルと本番のバインディングは [wrangler.jsonc](../wrangler.jsonc) にある。設定が使えないときは追記を中止し、端末に未送信データを残す。

途中セット（`session`）では、別の操作IDでも、章の保存キー、更新元の操作IDの集合、保存内容がすべて同じときは最初の1件だけを追記する。時刻の近さは判定に使わない。後から同じ状態に戻した操作は更新元が違うので残る。過去の行と参照関係は変更しない。

オフライン中の次の操作が省略されたIDを参照する場合に備え、`JOURNAL_LOCK` に省略したIDと保存済みIDの対応だけを記録する。次の操作を追記するときは保存済みIDを参照する。応答を受け取れず端末とシートで更新元のIDだけが異なる場合は、再送してサーバーが照合するまで端末の記録を残す。

### 学習記録が増えたとき

「学習記録」は同じタブに追記し続ける。手動での分割や古い行の削除は不要。Worker は読み込み開始時のシートの行数を確認し、最大2,000行ずつ取得する。長いメモなどで応答が8 MiBを超えた場合は、読み込む行数を半分にして同じ位置から再試行する。途中に空行があっても末尾まで確認する。

途中で読み込みに失敗した場合は、追記せずにエラーを返す。未同期の記録がある端末ではブラウザの保存データを保持したまま再同期する。集計だけが失敗した場合は、次の履歴送信で再集計する。 [学習記録を残す理由](./adr/0003-learning-journal.md) · [大きな履歴と再送のテスト](../worker/test/steel.test.mjs)

## 問題数とCIの実行時間

[CI](../.github/workflows/ci.yml) は4つのジョブを並列に実行する。WebKitとChromiumは別々のジョブで実行し、片方が失敗してももう片方は最後まで実行する。4つすべてが成功したときだけ `validate` が通る。

| 検証 | 問題データ | 対象 |
| --- | --- | --- |
| `catalog` | 検証中のコミットの全問 | YAML、履歴、公開内容、全章の問題ID・出題順、公開サイトとWorkerの生成 |
| `regression` | 固定の491問 | 台帳の破損、履歴移行、試作、別設定のビルドなどを再現するPythonテスト |
| `browser (webkit)` | 固定の491問 | `npm run test:pwa` のWebKit側 |
| `browser (chromium)` | 固定の491問 | `npm run test:pwa` のChromium側 |

[固定データのジョブ](../.github/workflows/regression.yml) は専用の作業環境で `data/` だけを `FIXTURE_COMMIT` の版にする。コードとテストには検証中のコミットを使う。問題を追加するたびに固定データを更新する必要はない。形式変更で更新する場合は、対象の問題と旧URLが残り、ブラウザテストが通ることを確認する。新章固有の画面は公開前に最新データのモックでも確認する。

新しいPythonテストは既定で最新の全問を使う。入力を意図的に壊す場合など、固定データで再現できるテストだけに `@pytest.mark.fixed_catalog` を付ける。手元では現行教材に `uv run --locked python -m pytest -m "not fixed_catalog"` を使う。固定教材用は独立した一時コピーで [回帰テスト](../.github/workflows/regression.yml) と同じ教材を使い、`-m fixed_catalog` で実行する。

Workersには `catalog` の生成物だけを渡す。GitHub Pagesも最新の全問から生成し、公開前に固定データのPythonテストの成功を確認する。

## 本番運用

1. [ローカルのモック検証](#ローカルのモック検証) を行い、PRの `validate` が成功してから `main` へマージする。アプリを生成する教材YAMLの変更では、問題ID・版と出典も確認する。 [チャプターと問題の作成・公開](./principle-catalog.md)
2. マージコミットの `Validate principle catalog` で、`validate` と `deploy-production` の成功を確認する。CIは同じコミットの静的ファイルとWorkerを配信し、`--keep-vars` でCloudflare側の設定を保持する。配信開始時に `main` の最新コミットを確認する。 [GitHub Actions](https://github.com/8pockets/first-class-architect/actions) · [CIの本番設定](#github-actionsの本番設定)
3. 配信されたサイトでTOP、各チャプター、鉄骨の旧固定リンクを開く。ヘルスAPI `/api/v1/health` が `200`、未ログインの `/api/v1/steel/state` が `401` を確認する。配信履歴ではCIログのWorker version IDを照合できる。
4. 本人として認証後の状態を照合する場合は、GoogleでログインしてTOPの進捗、チャプターの「続きから」、同期状態を確認する。障害調査では `npm exec -- wrangler tail --env production` またはCloudflareのログから、発生時刻・HTTP状態・request ID・versionを照合する。 [学習画面の仕様](./study-site.md) · [Wranglerのログ](https://developers.cloudflare.com/workers/wrangler/commands/workers/#tail)

## 本番セットアップ

### 非公開ブックとサービスアカウント

1. Google Cloudの本番プロジェクト `architect-study-production` でGoogle Sheets APIを有効にする。本番用サービスアカウントの資格情報はリポジトリ外に保管する。 [APIの有効化](https://developers.google.com/workspace/guides/enable-apis) · [サービスアカウント鍵の管理](https://docs.cloud.google.com/iam/docs/keys-create-delete)
2. 統合済みの **Architect Study Learning (production)** を「制限付き」で共有し、本番サービスアカウントを編集者にする。ブックのURLからIDを控え、`LEARNING_SPREADSHEET_ID` に指定する。 [Driveの共有設定](https://support.google.com/drive/answer/2494822)
3. `npm run sheets:plan` で「学習記録」の固定ヘッダーを確認する。既存データを照合する場合は、タブ名をキー、各タブの行配列を値とするJSONを `npm run sheets:plan -- --learning-snapshot <ファイル>` に渡す。見出しが違う場合は終了コード1になる。このコマンドは確認用で、ブックには書き込まない。

### 本番ブックのタブ名

構造は従来の **Architect Study Learning (production)**。施工は **Architect Study Learning - 施工** を制限付きで作り、同じ本番サービスアカウントに編集権限を付ける。各ブックの `学習記録` は [固定の15列](../worker/src/sheet-schema.ts) で開始する。自動集計5タブは最初の同期時に専用IDで作成する。施工のブックIDは `wrangler secret put CONSTRUCTION_SPREADSHEET_ID --env production` に渡す。構造の設定は維持する。IDがないときやブックを取り違えたときに他科目へ代替保存しない。

APIの科目名は構造が既存の `steel`、他科目は科目ID。施工では `/api/v1/construction/state` と `/api/v1/construction/sync` を使用する。同期キュー・同時書き込み制御・集計と解説画像の参照は科目別。各科目の設定名は [科目設定](../principle_catalog/subjects.json) を参照。新科目を含むローカルビルドは `node --experimental-strip-types --test tests/browser-subjects.acceptance.js` で施工計画と現場管理を使い、復習と途中再開を検証できる。

個人の学習記録、章ごとの問題一覧、自動集計の3種類を扱う。

- 「学習記録」は `/api/v1/steel/state` で読み込み、`/api/v1/steel/sync` で追記する。旧名 `SteelJournal` は「学習記録」がない場合だけ使う。新規作成時は「学習記録」にする。
- 「鉄骨構造の問題一覧」「RC造の問題一覧」はサイトと同じ教材から出力する。M列の問題IDで解説画像（R〜W列）を対応付け、X列の学習IDで「学習記録」のD列を照合してN列に理解メモを表示する。 [問題一覧への保存と照合](./principle-catalog.md#google-sheetsへの保存と照合)
- 旧学習画面と専用APIは廃止した。`/learning/` はTOPへ転送する。旧ブックから移行する際は、現行の8タブで読み書きできることを確認し、バックアップを取ってから不要なタブを整理する。

学習記録を送信すると、同期後に以下の5タブのうち集計対象が変わったものだけを自動更新する。教材の分類と問題の版はサイトと同じビルドの `assets/review-items.json` を使う。学習者の回答は公開アセットに含めない。

| 自動集計タブ | 専用シートID | 内容 |
| --- | --- | --- |
| 問題別成績 | 152400001 | 現行版の問題ごとの独力の結果・練習回数・最終独力日・学習ID・問題の版・習熟度レベルと名前（N・O列） |
| 苦手分野 | 152400002 | 上段は章別の集計（「3問」などの文字列）、下段は小項目別の内訳（数値）。C〜F列を列ごとに合計できる |
| 復習予定 | 152400003 | 復習予定日、集計時点の推定想起確率、安定度、難易度、習熟度レベルと名前（I・J列） |
| お気に入り | 152400004 | 登録日時（日本時間）、チャプター、問題番号、小項目、問題文、理解メモ |
| 習熟度 | 152400005 | 全章とチャプターごとの問題数・判定済みの問題数・平均習熟度・Lv.0〜5の問題数。平均はLv.0を除き、判定済みが0問のときは空欄 |

「問題別成績」「苦手分野」「復習予定」「習熟度」は1行目に最終集計日時（JST）を1回表示し、2行目に列見出しを置く。「お気に入り」は1行目が列見出し。「問題別成績」のA列、「復習予定」のD列、「お気に入り」のC列は問題番号から該当の問題を開ける。

「問題別成績」のL列「学習ID」は、各問題一覧のX列、学習記録のD列（固定ヘッダー `question_id`）と照合する。解説画像の照合には各問題一覧のM列「問題ID」を使う。

- 回答、手応えの変更（`rating`）、独力の判定に関わる解説の閲覧、日本時間で日付が変わった後の最初の送信では、成績・苦手分野・復習予定・習熟度を再集計する。
- お気に入りの登録・解除や登録中の問題のメモ変更では「お気に入り」を更新する。公開中の問題を登録日時の新しい順に並べる。メモの編集は登録日時を変えない。
- 出題範囲・途中セットの変更や同じ操作の再送だけなら、集計済みのタブは書き直さない。複数の操作を同時に受け取った場合は、必要な更新を一度に書き込む。

各タブに前回の集計対象から計算した照合値を Google Sheets の開発者メタデータとして保存する。キーは `architect-study.report.v1`、メタデータIDは専用シートIDと同じ値を使う。照合値は集計結果と同じ一括更新で保存する。初回・教材変更時には全タブ、タブが削除された場合は不足分を次の送信で作り直す。集計ロジックや表示形式を変更したら照合値の計算にも変更を反映する。

現行の照合値には `v3:` が付く。`v2:` からの初回更新では「問題別成績」と「復習予定」に習熟度の2列を追加する。従来の集計範囲の右に列がある場合、その手前に挿入して既存の入力を右へ移す。追加列だけに列幅を設定する。さらに古い形式からの初回更新では、以前の集計範囲まで古い値とリンクを消し、列幅と固定行を設定する。以降の自動更新は新しい列範囲だけに書き込み、列幅を維持する。

これらの集計列は再作成されるため、手入力のメモは別の場所に残す。更新対象のタブ名と専用IDが一致しない場合、集計は書き込まない。「学習記録」の保存と集計処理は独立している。集計時刻は各タブの最終更新時刻。更新に失敗した場合は、Workerの警告、同名タブ・IDの競合、APIのエラーを確認する。次の履歴送信で再集計する。

シートを手動で変更する前に変更履歴で版を控え、更新範囲・件数・影響する履歴を確認する。変更後は本人の画面で履歴と同期を照合する。 [Google Sheetsの変更履歴](https://support.google.com/docs/answer/190843)

### 本人ログインの設定

1. Google Auth Platformでアプリの表示情報と利用対象を設定し、アプリケーションの種類が **Web application** のOAuthクライアントを使う。**Authorized JavaScript origins** には本番の `https://architect-study.8pockets.workers.dev` を登録する。JavaScriptコールバックを使い、リダイレクトURI欄は空欄にする。 [Google Sign-Inの設定](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
2. 許可する本人の識別子を取得する場合は、`http://localhost` と `http://localhost:8787` を登録した開発用クライアントで `GOOGLE_OAUTH_CLIENT_ID='<開発用Client ID>' npm run google:owner-sub` を実行する。`http://localhost:8787/` で本人がログインし、表示された `sub` を本番 WorkerのSecretへ登録する。確認後はブラウザとローカルサーバーを閉じる。 [本人識別子の確認スクリプト](../scripts/google-owner-sub.mjs)

### Workerの設定

本番の `architect-study` は `workers.dev` で配信し、Preview URLsは無効にする。環境設定は `wrangler.jsonc` の `production` にある。CLIで参照する場合は、`npm ci` で固定したWranglerを使用する。 [Workerの設定ファイル](../wrangler.jsonc) · [workers.devの設定](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)

| 名前 | 登録種別 | 本番の値 |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | Text | 本番のWeb Client ID。 |
| `ALLOWED_ORIGINS` | Text | `https://architect-study.8pockets.workers.dev`。 |
| `LEARNING_SPREADSHEET_ID` | Secret | 統合ブックのID。 |
| `ALLOWED_GOOGLE_SUB` | Secret | 検証済みの本人の `sub`。 |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Secret | 本番用サービスアカウントのJSON鍵。 |
| `SESSION_SIGNING_KEY` | Secret | `openssl rand -hex 32` で生成する署名鍵。更新後は本人の再ログインが必要になる。 |
| `AI_ENABLED` | Text | `false`。 |

シークレットは対象の本番Workerに登録し、一覧では名前だけを確認する。ローカルの非公開設定はGit対象外の `.dev.vars` や `.env` で管理する。鍵・トークン・本人識別子・個人の学習記録は作業ログと分けて保管する。鍵を更新する場合は新しい鍵でログインとシートの接続を確認してから旧鍵を無効化する。 [Workersのシークレット](https://developers.cloudflare.com/workers/configuration/secrets/)

### GitHub Actionsの本番設定

1. Cloudflareで対象アカウントに限定した `Edit Cloudflare Workers` のCI用APIトークンを用意する。 [CloudflareのCI認証](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/#api-token)
2. GitHubの `production` 環境のSecretに `CLOUDFLARE_API_TOKEN`、環境変数に `CLOUDFLARE_ACCOUNT_ID` を登録する。配布ブランチは `main` を使う。 [GitHub Environments](https://github.com/8pockets/first-class-architect/settings/environments)
3. 設定後は `main` のCIで配信と疎通を確認する。 [本番運用](#本番運用)

## 切り戻しと学習記録の復旧

### Workerまたは静的ファイルの障害

1. `npm exec -- wrangler deployments status --env production` で現行versionを控え、`npm exec -- wrangler versions list --env production` で候補を調べる。
2. 候補のWorkerで現行のシート構成、タブ名、利用可能な鍵と記録を扱えるか、合成データで照合する。「学習記録」に「分からない」の回答や章別の途中セット・出題範囲のキーがある場合は、これらに対応した版を選ぶ。シートの行はWorkerの切り戻し後も保持されるため、読み取り互換性を確かめてから配信する。 [学習記録のキー判定](../principle_catalog/static/steel-journal.js) · [Cloudflareのロールバック](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
3. 対象を確認し、承認後に `npm exec -- wrangler rollback <VERSION_ID> --env production` またはCloudflareの **Workers & Pages → architect-study → Deployments** から切り戻す。配信割合、公開ページ、APIの `200/401`、本人の学習記録と途中セットの再開を照合する。
4. 修正または原因コミットのrevertをローカルで検証し、`main` のCIから配信する。利用できる互換版がない場合も、現在の記録を読める修正版で復旧する。

### Google Sheetsの障害

「学習記録」の `operation_id` と `record_key` を使って、現在の行と変更前の版をコピー上で照合する。復旧対象、件数、その間に記録された変更を確認し、承認された行または版を復元する。復旧後は履歴、途中セットの再開位置、同期状態を再確認する。

### 旧Pagesのブラウザデータを回収する場合

1. 元のブラウザプロファイルや端末にデータがあるか、手元にJSONがあるかを確認する。JSONがあれば、書き出しは不要。本番の学習画面には手動取り込み機能がない。旧データは自動同期の対象外なので、元のファイルを保管する。
2. 旧オリジンの書き出し画面が必要な場合は、承認後にGitHub Pagesを一時復旧する。**Settings → Pages** で **Source** が **GitHub Actions** であることを確認し、`Deploy GitHub Pages` を再有効化する。最終成功runの **Re-run all jobs** を使う。再実行できない場合は同runのSHA `0a828ba43ea4f631610517646be4894b48c50691` から再生成し、復旧用のワークフローで同じ成果物を配信する。旧トップと旧引き継ぎ画面が `200` で、配信ファイルが復旧用成果物と一致することを確認する。 [最終配信run](https://github.com/8pockets/first-class-architect/actions/runs/46246897930) · [GitHub Pagesの再公開](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site#re-enabling-a-site-that-has-been-unpublished)
3. 元の端末とブラウザで引き継ぎ画面を開き、JSONを書き出す。回収後は旧Pagesの一時公開を停止する。復旧する場合は、現行の学習記録との差分件数と競合を事前に確認し、承認された記録だけを復元する。 [学習記録の同期](./study-site.md#学習記録の同期)

初回の本番切替、旧Pagesの停止、学習記録の移行時に行った照合は当時の記録を参照する。 [移行記録](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/migration.md) · [Cloudflare移行の決定](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/adr/0001-cloudflare-migration.md)
