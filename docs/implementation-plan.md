# Cloudflare 移行計画 — Phase 0

調査対象は `main` の `8e4e8555c62890ef86c56ada2e508084a2dd8ff5`。2026年11月29日確認。構成と機能の根拠は[実装設計書](./ARCHITECT_STUDY_DESIGN_CLOUDFLARE.md)と現行コード。Phase 1 以降の実装・公開・実データ移行は、それぞれの承認後に行う。手動設定は[セットアップ手順](./setup.md)、承認対象の設計判断は[ADR 0001](./adr/0001-cloudflare-migration.md)に記載した。

## 現行構成と配信の確認

| 対象 | 確認結果 |
| --- | --- |
| 技術スタック | Python 3.11 以上、`uv`、PyYAML。CI は Python 3.13。`principle_catalog/site.py` が HTML を生成し、ブラウザは素の JavaScript と CSS で動く。SPA ルーター、既存 API、ログイン、ビルド用の Node パッケージはない。 |
| ビルド | `uv run --locked python -m principle_catalog build --output _site`。`--base-url` の既定値は `https://8pockets.github.io/first-class-architect/`。HTTPS・ポートなし・末尾 `/` のディレクトリ URL を受け付ける。canonical、OGP、CSS・JS の URL、調査ページからの復帰リンクにも反映される。 |
| 成果物 | `index.html`、同内容の `404.html`、`research/index.html`、CSS 1 本、JS 6 本、OGP 画像 1 枚、`.nojekyll`、`.principle-catalog-output`。生成先の安全な置換には最後のマーカーが必要。 |
| 現行公開 | [GitHub Pages](https://8pockets.github.io/first-class-architect/) が `200`。リポジトリは公開、Pages は GitHub Actions 配信で独自ドメインなし。最新の成功デプロイは調査対象と同じコミット。ルート、`/research/`、静的アセット 8 点はローカル生成物とバイト一致。存在しないパスは `404`。[成功したデプロイ](https://github.com/8pockets/first-class-architect/actions/runs/46232915002) |
| 教材・識別子 | `data/principles/steel/*.yaml` に本文、二択、正答、解説、出典、分類・補助データ。`manifest.yaml`、`question-editions.yaml`、`identities.yaml`、`migration.yaml`、`coverage-tiers.yaml` で固定印刷番号、問題版、ID・旧参照、導入層の履歴を維持。ブラウザの問題改訂は内容由来のハッシュで、印刷用の版・番号とは別。 |
| 画面と機能 | 確認済み鉄骨カード 311 問（骨格 47・標準 149・発展 115）、追加確認 6 問（うち独自図 3 問）、検索・分類・印刷・パーマリンク・解説開閉・前提カードへの寄り道・出典・Google 検索・ChatGPT 用の依頼文コピー。今日の10問・今日の復習・途中再開と成績、理解メモ、お気に入り、回答のバックアップと統合復元がある。 |
| 旧調査ページ | `/research/` は `noindex,follow` の移行案内。現在の暫定問題は 0 件。旧フラグメントから移行先にたどれる。生成器には暫定カードを出力できる経路があるため、今後 Cloudflare 用ビルドで未承認の本文や暫定正答の混入を検出する。 |
| 公開範囲 | 公開 HTML には確認済みの問題・正答・解説・出典参照と、`data/public_progress.yaml` 由来の公開用の粗い進捗 1 件が含まれる。生成物に利用者の生の履歴やメモは含まれず、追跡ファイルと生成物の確認で購入 PDF・PPTX や `.study/` は見つからなかった。この確認の範囲は現行コミットと生成物。 |
| CI/CD | `.github/workflows/ci.yml` は PR と対象ファイルの `main` 更新を検査。`pages.yml` は対象ファイルの `main` 更新と手動実行で公開。双方が版・ID 等の履歴整合、台帳の検証、pytest、JS 構文・Node テスト、静的ビルドを実行。ブラウザ受け入れスクリプトは別途実行。 |

## 設計との違いと実装方針

1. **静的配信。** 既存 Python ビルドと HTML/CSS/JS を再利用する。Phase 1 で Cloudflare 用の `_site-worker/` を追加し、既存の `_site/` と混在させない。Cloudflare 版のみサイト内 href・CSS・JS をルート相対にし、canonical と OGP には環境の `--base-url` を使う。これでローカルでも同一 origin の実物を検証できる。`assets.directory` は `_site-worker/`、`binding` は `ASSETS`、`html_handling` は `auto-trailing-slash`、`not_found_handling` は `404-page` を候補にする。`run_worker_first` は `['/api', '/api/*']`。未知の API は JSON `404`、既知ルートの非対応メソッドは `Allow` 付き JSON `405`、非 API の Worker 到達分は `ASSETS.fetch()` で処理する。Phase 1 でブラウザナビゲーション・アセット欠落・`/research` の転送を実機構で確認する。[Static Assets 設定](https://developers.cloudflare.com/workers/static-assets/binding/)・[HTML ルーティング](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/)
2. **公開教材と非公開データ。** 現行の確認済み台帳は公開範囲の承認を得て、現行画面・静的配信を維持する案。Catalog Sheet は本人向け学習機能の教材・問題の正本とし、新規・非公開の本文や問題は認証 API 経由にする。生成先にアップロードするファイルをパスで許可リスト化し、`.nojekyll` とビルドマーカーはアップロード対象から外す。出力に draft・暫定正答、鍵、バックアップ、PDF、利用者データが入らないこともテストする。静的成果物に残る公開用の粗い進捗は公開範囲の確認項目とし、Sheet の実績から生成しない。台帳自体を認証対象にする選択肢と影響は ADR に記録した。
3. **教材と採点の互換性。** 台帳の固定 ID、問題改訂ハッシュ、印刷番号、出典、旧リンク、独立した追加確認 ID を保持する。現行は任意の A/B 二択、設計の新規 P0 演習は `true_false`。A/B を一律に真偽へ変換しない。Phase 1 は合成 fixture で両画面と API を検証。実教材は人間が出典と真偽の対応を確認した鉄骨の小規模なセットから始め、既存全 311 問は台帳から引き続き利用できる。移行対象にする場合は固定 ID・旧改訂ハッシュ・Sheet の整数 revision の対応表を作り、分類・前提・出典と合わせて dry-run で照合する。公開済み revision の正答を後から上書きしない。
4. **認証と API。** Worker は TypeScript + Fetch API + Wrangler を最小限追加。Google Identity Services の JS callback と `jose` 等の実行互換性を Phase 1 で確認する。ID token はブラウザメモリに置き、Worker で署名・`alg`・`iss`・`aud`・`exp`・`sub` と許可された本人を検証する。認証済み応答は `Cache-Control: no-store`。更新系は origin を検証し、CORS は同一 origin 前提。ログは設計書のメタデータに限定する。Sheets 用の認証は Worker 側サービスアカウントで独立させる。[Google の ID token 検証](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
5. **永続化。** 正本は非公開の Catalog Sheet と Learning Sheet。既存 UI の閲覧・10問・復習と、ログインして使う同期モードを並行して提供する。新規同期対象は回答・教材完了・設定。IndexedDB は認証後のキャッシュと未同期キューに使い、同じ回答を二重登録しない。Sheet は `batchGet`、`RAW` 追記、イベント ID で論理重複排除。並行追記やタイムアウト後の再送で重複行が出ても集計は 1 件にする。学習計画は重複排除後の履歴から決定的に再生する。D1、KV、R2、Durable Objects、Apps Script は導入しない。[Sheets API の制限](https://developers.google.com/workspace/sheets/api/limits)・[追記 API](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append)

## 回答履歴・メモ・途中セットを移す手順

旧 URL と Worker は origin が異なるため、同じブラウザでも LocalStorage が引き継がれない。既存コードの保存先は以下のとおり。実際の利用者のブラウザ内の件数と内容は、利用者が各端末・ブラウザプロファイルで移行を行う際に確認する。

| データ | 現行の保存先と内容 | 提案する引き継ぎ |
| --- | --- | --- |
| 回答・解説閲覧 | `architect-steel-history:v1:event:`。`answer`/`view`、イベント ID・試行 ID、問題 ID・改訂、日時・記録時の日付/時差、独力区分。既存の履歴 JSON に含まれる。 | 既存 JSON の読み込みを維持し、同じファイルの再取り込みで増えないことを確認。旧改訂、解説閲覧、独力区分を元のまま保持。 |
| 理解メモ・お気に入り | `architect-steel-notes:v1:item:` と `architect-steel-favorites:v1:item:`。問題 ID 単位。現行の履歴 JSON の対象外。 | Phase 2 で明示操作のローカル移行用 JSON に追加。旧 URL 上で出力し、Worker 側で取り込み前に件数と競合を表示。同じ ID で内容が異なる場合は利用者が選択。 |
| 途中の学習セット | `architect-steel-study-session:v1`。問題順、回答済み、再開位置など。現行の履歴 JSON の対象外。 | 同じ移行用 JSON に含め、既存の `validateSession` と改訂調整を再利用。現行セットがある場合は候補を表示し、既定では温存。 |
| CLI の学習記録 | `.study/` は Git 対象外の別ローカル領域。公開用の粗い進捗は別途投影。 | ブラウザ移行の対象外。必要になれば別途、項目と本人の同意を確認する。 |

Phase 2 で旧 origin 用エクスポーターと Worker 用インポーターを合成データで検証する。旧 origin 上で動かせる手段として、承認済みの既存 Pages への限定的な配信を別途判断する。既存の回答履歴 JSON だけでも先にバックアップ可能。実移行ではファイルをローカルで保管し、移行元を残したまま、実行前プレビュー → 確認 → 取り込み → 同一ファイルの再取り込み → 件数・画面・再開位置の照合まで行う。複数プロファイルに記録があるときは、それぞれから書き出す。

旧履歴には自信度や回答所要時間がなく、`view` と独力判定には新しい `Attempts` で表現できない意味がある。新しい習熟度や間隔反復に推定値で混ぜず、旧履歴は元の形式で復元する。別端末でも旧履歴を使う必要があれば、承認したうえで Learning Sheet に元イベントを保つ互換タブを追加し、件数・ID・旧版を照合する。理解メモ・お気に入り・途中セットは今回の案ではローカル復元の対象。これらの端末間同期が必要なら、項目と権限を Phase 2 前に決める。

## Phase ごとの実装と承認ゲート

各 Phase で変更ファイル、実行コマンドと結果、手動確認、未解決事項を報告する。モックが完結するローカル受け入れを用意し、実接続は独立したステージングで確認する。次の Phase は人間の確認後に着手する。

| Phase | 実装と自動検証 | 人間による確認 |
| --- | --- | --- |
| 0 調査 | 本書、手動セットアップ、ADR、現行のテストとビルド・公開物の比較。 | ADR の公開範囲・本人認証・移行対象と、Phase 1 の範囲を確認する。 |
| 1 ホスティング・データ基盤 | 既存 SSG と別出力、Worker ルーティング、`/api/v1/health`・`/me`・`/catalog`、fixture、Sheets の schema・adapter・初期化 dry-run。モックで公開・保護・エラー・旧アンカー・静的出力チェックを通し、段階承認済みの別 Worker、別 OAuth client、別 Sheet で読み取りを確認。既存ブラウザ受け入れの折りたたみ対応を整理。 | 320px/スマホと PC で台帳・調査ページ・直接 URL・リロード・404・印刷を確認。本人だけ `/me` と `/catalog` が読め、一般アクセスでは既存の公開画面だけが見えることを確認。 |
| 2 履歴・同期 | 自信度、サーバー採点、`/state`、`/attempts:sync`、`/lesson-events:sync`、`/settings`、IndexedDB、エクスポート・移行 dry-run。障害・並行追記・遅延・同一 ID 再送/競合・再ログイン・未同期キューの復元を検証。 | ステージングの PC とスマホで回答→通信断→再読込→再認証→同期し、Sheet と別端末の結果を照合。合成の旧バックアップで各項目・競合・再取り込みを確認。 |
| 3 適応学習 | 診断、理解度とカバー率、復習、`/daily-plan`、ダッシュボード、教材導線。時刻固定のテストと全履歴 1 万件の合成 fixture で再生・CPU・シート読取を確認。 | 誤答→復習→改善、5/15/30/60 分、既存の学習方法との併用、AI なしの一連の学習を確認。P0 受け入れを承認する。 |
| 切替 | Phase 0〜3 の承認後、別承認で本番 Worker と本番 Sheet を設定し、公開範囲と読み書きを再確認。実データはバックアップ→dry-run→承認→移行→照合の順。旧 Pages の停止にも別の承認を挟む。 | 移行元の各ブラウザでバックアップ取得、新環境の動作・件数・表示、旧 URL の告知または終了、切り戻しの順序を確認。 |
| 4 AI・図解 | 明示操作だけで呼び出す AI コーチ、出力検証、障害時の決定的プラン、鉄骨の操作型教材 1 件。 | 送信項目、予算、提案と図解の正確性を承認。 |
| 5 拡張 | インポート・validator、追加科目と模試。必要性に応じて性能調整。 | 出典・内容と運用を確認。 |

## デプロイ、ブックマーク、切り戻し

- 初期はローカルと GitHub Actions の検証で同じ固定バージョンを使い、公開は承認後に Wrangler で手動実行する案。Workers Builds または GitHub の手動デプロイを後で選ぶ場合は、一つの公開経路を選び、権限と保護環境を確認する。Phase 1 では Worker のブランチを更新しても既存 Pages に影響しないよう、`main` へ入れる差分と `pages.yml` のパス条件を確認する。
- 代表 URL は `/`、`/research/`、`/#structure.steel.fire-strength-fireproofing`、`/research/#structure.steel.fire-strength-fireproofing`、旧 ID と旧分類アンカー、未知の非 API パス。必要に応じ Cloudflare 側で `/first-class-architect/` 以下の互換転送を用意し、query と fragment が維持されるかブラウザで確認する。フラグメントは HTTP リクエストに含まれないため、アプリ側の既存アンカーと旧 ID 解決が必要。旧 `github.io` のブックマークからの転送は、Pages 停止後は Worker から提供できない。必要なら切替告知期間を設ける。
- 切替前に Pages の最後の既知正常コミット・成功 run、Worker の正常 version ID、Sheet の schema/version とバックアップ、旧ブラウザのバックアップを記録。障害時は先に同期の書き込みを止め、Worker の既知正常 version に戻してから、続けて使える旧 Pages の案内や復旧を行う。Sheet の行は Worker のロールバック対象外。事前バックアップと新規イベントを照合してから、復元が必要か判断し、取り消し・再投入は承認を得る。[Workers のロールバック](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)・[GitHub Pages の停止と再開](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site)

## Phase 0 検証結果

| 検証 | 結果 |
| --- | --- |
| `uv run --locked python -m principle_catalog validate` | 確認済み 311/311、調査中の問題 0、試験目標 265/265、公開用の粗い進捗 1。 |
| `uv run --locked python -m pytest`、`node --test tests/*.test.mjs`、既存 JS に `node --check` | pytest 266 件、Node 107 件がすべて成功。既存 JS 6 本の構文検査も成功。 |
| `uv run --locked python -m principle_catalog build --output <作業用ディレクトリ>/pages` と `--output <作業用ディレクトリ>/worker --base-url https://phase0.example.invalid/` | どちらも 311/311。13 ファイルの一覧が一致。HTML の公開ベース URL をそろえると全ファイルがバイト一致。Cloudflare 実行時のルーティングは Phase 1 の検証対象。 |
| GitHub Pages の読み取り検証 | `gh api` で対象コミットの最新デプロイ成功を確認。公開 HTML 2 点・アセット 8 点を取得し、既定ビルドとのバイト一致を確認。未知のパスは 404。 |
| 既存のブラウザ受け入れ | `browser-layout.acceptance.js` は「台帳について」配下の教材・試験範囲を、`browser-history.acceptance.js` はカードの「補助情報」配下の履歴を、親を開かず押すためタイムアウト。Phase 1 で現在の操作順に合わせる。 |
| 現行の画面操作による追加確認 | 作業用の HTTP サーバーと隔離した Chrome の 320・390・768・1280px で実施。各幅で 311 問と追加 6 問、教材・試験範囲の開閉、解説の一括開閉、横はみ出しの有無、回答・理解メモ・お気に入りの保存とリロード後の10問セット再開、調査ページの旧アンカーから台帳への遷移を確認。4 幅すべて成功。データは合成し、現行ビルドの絶対リンクをテスト内でローカル向けに置換した。 |

## Phase 1 ローカル検証と次の承認

Phase 0 の公開範囲と履歴の引き継ぎ方は承認済み。Cloudflare 用ビルド、GitHub Pages 用ビルド、TypeScript Worker、読み取り専用の Catalog adapter、ヘッダー初期化 dry-run を実装した。Worker 版に本人向けの `/learning/` を追加し、`/api/v1/auth-config` が設定済みの公開 Client ID だけを返す。学習履歴や台帳の採点ルールは現行のまま。

| 検証 | 結果 |
| --- | --- |
| `build --target workers` と既定の Pages ビルド | 両方 311/311。既存 Pages の 13 ファイルは Phase 0 生成物とバイト一致。Cloudflare 版は同一 origin のリンク、教材と既存 ID・問題改訂、旧調査リンクを保持。ビルドマーカーと `.assetsignore` はローカル Worker から `404`。 |
| `uv run --locked python -m pytest` / `node --test tests/*.test.mjs` | Python 268 件、既存 JavaScript 107 件が成功。 |
| `npm run typecheck` / `npm run test:worker` | 型検査と Worker テスト 7 件が成功。署名・issuer・audience・期限・本人の検証、保護 API、期限内の公開済み問題、Sheets の `401` 後の再取得、`429` / `503`、catalog schema と初期化計画を確認。 |
| `npm exec -- wrangler deploy --env staging --dry-run --outdir tmp/phase1-bundle` / `npm run test:worker-runtime` | ローカルでのバンドル生成と workerd 統合試験が成功。署名済みテストトークン、模擬 JWKS とトークン交換、模擬 `batchGet` を通過。 |
| `wrangler dev --local` | `/`、`/research/`、`/learning/` とアセットを取得。API の JSON `404` / `405`、未ログイン `401`、非 API の HTML `404` を確認。 |
| 既存ブラウザ受け入れ | 折りたたみの操作順を更新し、ローカル Worker の 320・390・768・1280px のレイアウト検証と 390・1280px の履歴、バックアップ、印刷検証を通過。 |
| 本人向け画面 | 390px の Chrome で Google のブラウザ SDK と API 応答をモックし、ログイン・教材一覧・ログアウトと、トークンがブラウザストレージに残らないことを確認。ローカル Worker で旧調査アンカーからの遷移と再読込も確認。 |

ステージング公開と、専用 Google OAuth・テスト用 Catalog Sheet の読み取り接続は別の承認対象。Phase 2 はステージングでの受け入れ後に確認を挟む。

## Phase 1 ステージング公開と確認

2026年11月29日、承認後に `wrangler deploy --env staging` で `architect-study-staging` を初回公開した。バージョン ID は `ad40f35b-1469-42de-82a7-737d6e0bfffc`。Cloudflare が表示したバインディングは `ASSETS` のみ。 [ステージング](https://architect-study-staging.8pockets.workers.dev/)

### 既存画面

- `/`、`/research/`、`/learning/` と静的ファイル9点の公開レスポンスはステージング用生成物とバイト一致。`/research` は `/research/` へ `307`。未定義ページ・未定義アセット・ビルドマーカーは HTML の `404`。
- Chrome の320・390・768・1280pxの既存レイアウト検証と、390・1280pxの履歴・バックアップ・復元・印刷の受け入れを通過。390・1280pxで311問と追加確認6問、今日の10問の再開、お気に入り、理解メモ、旧調査リンクからの遷移と再読込も確認した。検証データは隔離したブラウザにのみ保存した。

### API

- `/api/v1/health` は JSON `200`。`/api/v1/auth-config` は `googleClientId: null`。`/learning/` は Google ログイン未設定を表示した。
- 未認証の `/api/v1/me` と `/api/v1/catalog` は JSON `401`、未定義 API は JSON `404`、Catalog の `POST` と `OPTIONS` は JSON `405`。すべて `Cache-Control: no-store` で、他 origin を許可する CORS ヘッダーは付かないことを確認した。

GitHub Pages は HTTP `200`。公開中の HTML は既存ビルドと一致した。次の承認対象は、実 Google ログインと承認済みのテスト用 Catalog Sheet 接続。 [既存 GitHub Pages](https://8pockets.github.io/first-class-architect/)・[セットアップ手順](./setup.md)

### Google ログインと Catalog の実接続準備

- ステージング用 Google Cloud プロジェクト `architect-study-staging` で Sheets API を有効化した。合成データだけを含む非公開 Catalog を作成し、サービスアカウント `catalog-reader` に閲覧権限を付与した。
- Worker と同じ Sheets adapter をローカルから実行し、実 Google のトークン交換と `batchGet` がともに `200`。`fixture-1` からトピック・教材・問題・出典を各1件取得した。問題は有効な revision 2 のみ返った。
- Google Cloud CLI が本人アカウントから取得した ID token を Google JWKS、SDK の audience、署名、有効期限、確認済みメールで照合し、`sub` を取得した。本人の `sub`、サービスアカウント鍵、テスト Catalog ID をステージング Worker に Secret として登録した。

### ステージングの実ログインと Catalog 表示

2026年11月29日、利用者が作成した OAuth Web Client の登録済み生成元を照合し、ステージングだけに Client ID を設定した。Worker version は `30311c81-0a3e-4ba2-9f9a-16e0b74b1cd7`。 [本人向け学習](https://architect-study-staging.8pockets.workers.dev/learning/)

- **実 Google ログイン。** Chrome で本人アカウントを選択し、実際の Google ログインを完了した。`/learning/` に「本人確認が完了しました。」と表示された。未ログインで直接呼び出した `/api/v1/me` と `/api/v1/catalog` はいずれも `401`。別の有効な Google アカウントを拒否するケースは署名済みモックで検証済み。
- **Catalog 表示。** 同じブラウザで「テスト専用トピック」と「1トピック・教材1件・問題1問」を確認した。ステージング Worker の実接続で、閲覧専用サービスアカウントによる読み取り結果が表示された。アプリ内のログアウト操作で表示が消え、Google ログインボタンに戻った。
- **既存配信。** GitHub Pages は `200`。公開 HTML は既存ビルドと一致した。Phase 2 はこの結果を利用者が確認した後に着手する。 [既存 GitHub Pages](https://8pockets.github.io/first-class-architect/)

## Phase 2 ローカル実装と検証

本人向けの演習、自信度、教材完了、学習設定と、学習履歴の JSON・CSV 出力を追加した。回答と教材完了は IndexedDB の未同期キューに保存してから画面に反映する。通信が戻ると `/attempts:sync`・`/lesson-events:sync` に送信し、`/state` から履歴を更新する。サーバーは指定 revision で採点し、学習データは Catalog と別の Learning Sheet を要求する。

### 学習履歴の保存と同期

- 署名済みモックと模擬 Sheets を使う workerd で、回答の追記、同じイベント ID の再送、履歴1件を確認した。Node の Worker テストでは、追記後の応答消失、並行追記、イベント ID の競合、`429` の再試行、別 origin の拒否、教材完了と設定の書き込みを検証した。並行追記で同じ ID の行が発生しても、履歴で採用するのは先頭の1行。
- Chrome の390pxと1280pxの隔離コンテキストで、オフライン保存 → ページ再読み込み → 失効応答 → 再ログイン → 同期を確認した。別端末相当のコンテキストで回答1件、教材完了、学習時間15分を確認した。320pxでも横はみ出しはなく、未同期がある状態でログアウトを取り消すと記録が残り、明示的に破棄するとログアウトできた。

### 旧履歴と端末内データの引き継ぎ

- 別々のローカル origin で、旧側の JSON 書き出しと新側の取り込みを確認した。回答と閲覧の履歴2件、理解メモ1件、お気に入り1件、途中セット1件の計5件を復元。同じファイルの再取り込みは0件。旧版と独力区分を保ち、台帳を開くと途中セットを再開できた。
- 取り込み前のプレビューで保存済みのメモと競合を表示し、変更は明示操作の後に適用した。既存の回答履歴だけのバックアップとの互換、書き込み失敗時の復元もテストした。旧履歴は現行と同じブラウザ内の保存先へ引き継ぐ。

### 検証結果と次の確認

- Python 269件、ブラウザ用 JavaScript 111件、Worker 14件が成功。型検査、workerd の模擬 Sheets 試験、既存のレイアウト・履歴の受け入れ、新しい [Phase 2 ブラウザ試験](../tests/browser-phase2.acceptance.js)を通過した。
- ローカル検証時点で既定の Pages 生成物13ファイルは既存ビルドとバイト一致。GitHub Pages は `200`、公開前のステージングでは `/api/v1/state` が `404` だった。
- ローカルの再現手順と Learning Sheet の準備は [セットアップ手順](./setup.md#phase-2-のブラウザ検証)を参照。旧 Pages に引き継ぎ用ページを公開する場合は、移行作業の承認時に扱う。

## Phase 2 ステージング検証

2026年11月29日に承認を受けてステージングを公開した。Worker version は `0434f4a6-a545-4ab7-9c1e-5cb71168a89e`。Catalog と別の非公開 Learning Sheet を作成し、ステージングのサービスアカウントに Learning の編集権限を付与した。Catalog は従来の閲覧権限で接続した。 [本人向け学習](https://architect-study-staging.8pockets.workers.dev/learning/)

### 学習履歴の保存と同期

- Chrome で実 Google ログインし、テスト Catalog の問題に正解して自信度「不安」を保存した。教材を学習済みにし、1日の学習時間を15分に設定した。未同期0件・要確認0件を確認した。
- Learning Sheet で `Attempts` に回答1行（問題 revision 2、正解、自信度 `unsure`）、`LessonEvents` に教材完了1行、`Settings` に15分・`Asia/Tokyo` の設定1行を確認した。
- 幅390pxの Chrome で再読み込みして実 Google ログインを行い、回答1件・教材完了・15分の設定を読み直せた。横はみ出しはなく、ログアウト後は履歴が非表示になった。通信断・認証切れ・別端末相当のブラウザでの復元は上記のローカルモックで確認した。ステージングでのモバイル確認は Chrome の幅変更で実施した。

### 旧履歴と端末内データの引き継ぎ

- ステージングの引き継ぎ画面で合成バックアップをプレビューし、回答・閲覧履歴2件、理解メモ1件、お気に入り1件、途中セット1件を取り込んだ。再取り込みは0件。台帳の「続きから」で2問中1問を回答済みの状態から再開できた。 [学習データの引き継ぎ](https://architect-study-staging.8pockets.workers.dev/history-transfer/)

### 既存配信と API

- ステージングの台帳・調査・本人向け学習・引き継ぎ画面と `/api/v1/health` は `200`。未ログインでの `/me`、`/catalog`、`/state`、回答・教材完了の同期、設定の更新はすべて `401`。
- GitHub Pages は `200` で稼働し、公開中の HTML とアセット11ファイルは既定ビルドとバイト一致した。旧 Pages の引き継ぎページは未公開。Phase 3 はこの結果を利用者が確認した後に着手する。 [既存 GitHub Pages](https://8pockets.github.io/first-class-architect/)

## Phase 3 適応学習のローカル検証

今回の対象は本人向け学習画面と認証済み API。診断、復習、理解度・カバー率、JST での回答時間、教材・前提知識への導線を追加した。理解度は最新の問題版だけを対象にし、カバー率が0%より大きく50%未満の場合は「判定材料不足」と表示する。適応学習の計算はブラウザと Worker で共通化した。ブラウザは最後に取得した教材・履歴と端末内の未同期データで再計算する。診断・復習セットは、回答と同時に進み具合を端末へ記録する。

- **学習 API。** `GET /state` に `algorithmVersion`、トピック別の `mastery`、`reviewQueue`、14日分の `activity` を追加した。 `GET /daily-plan?minutes=5` は5・15・30・60分を受け付ける。省略時は学習設定を使う。未ログインは `401`、不正な時間は `400`。Learning と Catalog は既存スキーマを使用する。 [Worker の学習 API](../worker/src/learning.ts)・[共通の学習ロジック](../principle_catalog/static/adaptive-learning.js)
- **学習の流れ。** Chrome の320pxと1280pxで、時間変更、計画から教材を開く、診断で誤答、結果までの正答・解説非表示、再ログインでの診断結果復元、期限到来の復習、理解度0→67の改善を確認した。別のブラウザコンテキストでも回答2件と集計が一致した。 [ブラウザ試験](../tests/browser-phase3.acceptance.js)
- **性能。** 合成回答10,000件、公開問題312問で、Learning の1リクエストあたりの `batchGet` は1回（約2.02 MB）。温まったローカル workerd での応答中央値は `/state` 約54 ms、`/daily-plan` 約28 ms。Node 上で JSON 解析から応答シリアライズまでに使った CPU はどちらも中央値約26 ms。Cloudflare 上の CPU 時間は未計測で、履歴がこの規模に達した場合の Free 枠は未確認。履歴増加時は実測し、必要なら月別シート・再生成できる集計の保存、またはプラン変更を検討する。 [性能試験](../worker/test/phase3-performance.mjs)・[Workers の CPU 制限](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)
- **回帰。** Python 269件、Node のブラウザ用ロジック111件、Worker 21件、型検査、ローカルのバンドル生成と workerd 統合試験が成功した。既存の台帳レイアウトは320・390・768・1280px、履歴・バックアップ・印刷と Phase 2 の同期・引き継ぎは390・1280pxで受け入れを通過。既定の Pages 生成物13ファイルは既存ビルドと一致。GitHub Pages は `200`、ステージングの新設 API は公開前のため `404`。 [既存 GitHub Pages](https://8pockets.github.io/first-class-architect/)

確認手順は [Phase 3 セットアップ](./setup.md#phase-3-のブラウザ検証)を参照。ステージングでの公開と P0 の受け入れは、ローカル結果の確認後に行う。

## Phase 3 ステージング検証

2026年11月29日に承認を受け、ステージングに version `42b64964-0fe0-4150-be40-f3833ddb4515` を公開した。Phase 2 のテスト用 Catalog・Learning Sheet と Google ログイン設定を使った。 [本人向け学習](https://architect-study-staging.8pockets.workers.dev/learning/)

### 実 Google ログインと診断

- 実 Google ログイン後、Phase 2 の回答1件、教材完了、学習時間15分を読み込んだ。初期の理解度は60。
- 診断の合成問題で「誤り・自信あり」を選び、結果を開くまで解説、回答履歴、理解度が表示されないことを確認した。Learning Sheet に診断の誤答が1行追加され、理解度は20に更新された。再読み込み・再ログイン後は診断結果と回答2件を復元した。
- Chrome の幅390pxで横はみ出しがなく、復習予定に「前回は誤答」「自信のあった誤答」が出た。教材への導線で本文・出典・学習済みの状態を確認した。

### 日次プランと復習

- 診断の10分後に実際に期限が到来し、今日の学習に復習1問が表示された。5・15・30・60分のすべてで同じ期限到来問題を選べた。テスト用 Catalog は1トピック1問で、複数トピックへの配分はローカルモックで検証した。
- 「正しい・自信あり」で復習を完了すると、理解度は20から66に、正答率は50%から67%に更新された。期限到来は0問になり、次回予定は翌日の同時刻になった。Chrome の幅390pxで再読み込みして再ログインし、理解度66、回答3件、未同期0件、学習時間15分を確認した。ログアウト後は学習履歴と理解度が非表示になった。
- Learning Sheet の `Attempts` は、Phase 2 の演習1行と今回追加した診断・復習各1行の計3行。復習の回答時刻は診断から10分21秒後だった。 `LessonEvents` と `Settings` は Phase 2 からの各1行だった。

### 既存配信と API

- ステージングの台帳、調査、本人向け学習、引き継ぎ画面と新規・変更アセットは公開ビルドとバイト一致。ヘルスは `200`、未ログインの `/daily-plan`・`/state`・`/catalog` は `401`、未定義 API は JSON `404`。
- Worker のログで実ログイン時の `GET /state` と復習の `POST /attempts:sync` が `200`。履歴2〜3件での `/state` の CPU は観測3回で1・4・12 ms、復習の同期1回は15 msだった。認証済み `/daily-plan` の応答は署名付きローカルモックで確認。履歴1万件での Cloudflare CPU は未計測。 [Workers の CPU 制限](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)
- GitHub Pages は `200`。公開中の HTML とアセット11ファイルは既定ビルドとバイト一致した。 [既存 GitHub Pages](https://8pockets.github.io/first-class-architect/)

P0 のステージング検証結果を利用者に共有し、本番切替、実データ移行、旧 Pages の停止はそれぞれの承認を待つ。

## 本番切替の準備

Phase 3 のステージング結果を利用者が確認済み。本番向け URL での Worker ビルド、GitHub Pages 配信物の確保、旧パスを使った履歴引き継ぎのリハーサルを完了した。次の実行範囲は本番公開と接続確認で、旧履歴の移行と Pages の停止はそれぞれ別に確認する。 [本番切替手順と検証結果](./cutover.md)
