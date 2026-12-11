# 本番運用と切り戻し

本番はCloudflare Workersの `architect-study`。同じオリジンから学習サイトとAPIを配信する。検証用にはローカルモックを使う。初回公開、旧Pagesの停止、ステージングの廃止と学習記録の移行は [移行の記録](./migration.md) を参照する。 [本番サイト](https://architect-study.8pockets.workers.dev/)

## 本番運用

1. [ローカルのモック検証](./setup.md#ローカルのモック検証) を行い、PRの `validate` が成功してから `main` へマージする。アプリを生成する教材YAMLの変更では、問題ID・版と出典も確認する。 [チャプターと問題の作成・公開](./principle-catalog.md)
2. マージコミットの `Validate principle catalog` で、`validate` と `deploy-production` の成功を確認する。CIは同じコミットの静的ファイルとWorkerを配信し、`--keep-vars` でCloudflare側の設定を保持する。配信開始時に `main` の最新コミットを確認する。 [GitHub Actions](https://github.com/8pockets/first-class-architect/actions) · [CIの本番設定](./setup.md#github-actionsの本番設定)
3. 配信されたサイトでTOP、各チャプター、鉄骨の旧固定リンクを開く。ヘルスAPI `/api/v1/health` が `200`、未ログインの `/api/v1/steel/state` が `401` を確認する。配信履歴ではCIログのWorker version IDを照合できる。
4. 本人として認証後の状態を照合する場合は、GoogleでログインしてTOPの進捗、チャプターの「続きから」、同期状態を確認する。障害調査では `npm exec -- wrangler tail --env production` またはCloudflareのログから、発生時刻・HTTP状態・request ID・versionを照合する。 [学習画面の仕様](./study-site.md) · [Wranglerのログ](https://developers.cloudflare.com/workers/wrangler/commands/workers/#tail)

## 本番ブックのタブ名

本番の `CATALOG_SPREADSHEET_ID` と `LEARNING_SPREADSHEET_ID` は、統合済みの非公開 **Architect Study Learning (production)** を指す。普段使うタブは「学習記録」「鉄骨構造の問題一覧」「過去問診断」。Webの個人記録は「学習記録」に保存する。「鉄骨構造の問題一覧」は閲覧用で、サイトの問題はリポジトリのYAMLから生成する。旧教材と旧学習履歴は互換APIと移行記録の参照に使う。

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

ヘッダーは `npm run sheets:plan` で照合できる。シートを手動で変更する前に変更履歴で版を控え、更新範囲・件数・影響する履歴を確認する。変更後は本人の画面で履歴と同期を照合する。 [非公開ブックの設定](./setup.md#非公開ブックとサービスアカウント) · [Google Sheetsの変更履歴](https://support.google.com/docs/answer/190843)

## 切り戻し

### Workerまたは静的ファイルの障害

1. `npm exec -- wrangler deployments status --env production` で現行versionを控え、`npm exec -- wrangler versions list --env production` で候補を調べる。
2. 候補のWorkerで現行のシート構成、タブ名、利用可能な鍵と記録を扱えるか、合成データで照合する。「学習記録」に「分からない」の回答や章別の途中セット・出題範囲のキーがある場合は、これらに対応した版を選ぶ。シートの行はWorkerの切り戻し後も保持されるため、読み取り互換性を確かめてから配信する。 [学習記録のキー判定](../principle_catalog/static/steel-journal.js) · [Cloudflareのロールバック](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
3. 対象を確認し、承認後に `npm exec -- wrangler rollback <VERSION_ID> --env production` またはCloudflareの **Workers & Pages → architect-study → Deployments** から切り戻す。配信割合、公開ページ、APIの `200/401`、本人の学習記録と途中セットの再開を照合する。
4. 修正または原因コミットのrevertをローカルで検証し、`main` のCIから配信する。利用できる互換版がない場合も、現在の記録を読める修正版で復旧する。

### Google Sheetsの障害

「学習記録」の `operation_id` と `record_key` を使って、現在の行と変更前の版をコピー上で照合する。復旧対象、件数、その間に記録された変更を確認し、承認された行または版を復元する。復旧後は履歴、途中セットの再開位置、同期状態を再確認する。

### 旧Pagesのブラウザデータを回収する場合

1. 元のブラウザプロファイルや端末にデータがあるか、手元にJSONがあるかを確認する。JSONがあれば、本番の「学習データの引き継ぎ・バックアップ」で追加件数と競合を確認したうえで取り込む。
2. 旧オリジンの書き出し画面が必要な場合は、承認後にGitHub Pagesを一時復旧する。**Settings → Pages** で **Source** が **GitHub Actions** であることを確認し、`Deploy GitHub Pages` を再有効化する。最終成功runの **Re-run all jobs** を使う。再実行できない場合は同runのSHA `0a828ba43ea4f631610517646be4894b48c50691` から再生成し、復旧用のワークフローで同じ成果物を配信する。旧トップと旧引き継ぎ画面が `200` で、配信ファイルが復旧用成果物と一致することを確認する。 [最終配信run](https://github.com/8pockets/first-class-architect/actions/runs/46246897930) · [GitHub Pagesの再公開](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site#re-enabling-a-site-that-has-been-unpublished)
3. 元の端末とブラウザで引き継ぎ画面を開き、JSONを書き出す。本番で本人として追加件数と競合を確認し、取り込んだ記録と再開位置を照合する。 [同期とバックアップ](./study-site.md#同期とバックアップ)
