# プロジェクトの移行記録

過去の移行と確認結果を記録する。現在の配信・設定は [本番運用](./cutover.md) と [セットアップ](./setup.md) を参照する。

## 旧WayfinderからGitHub Issuesへの移行

2026年8月2日に、用語集、学習科学の調査レポート、Wayfinder地図、意思決定チケット10件を移した。移行時点では解決済み2件、未解決8件。地図と意思決定をGitHub Issuesへ、用語集・研究レポート・教材参照をGitリポジトリへ置いた。旧ディレクトリ `/Users/shin/Documents/Codex/2026-08-02/new-chat` は読み取り用バックアップとして保管する。 [当時のWayfinder地図](https://github.com/8pockets/first-class-architect/issues/1) · [移行時の記録](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/migration.md)

現在は確定した仕様と手順を文書に、未決の作業と議論をGitHub Issuesに置く。 [README](../README.md)

## Cloudflare Workers への移行

既存のPythonビルド、鉄骨の教材、公開リンクを維持しながら、配信をGitHub PagesからWorkersへ移した。公開する問題・解説と、本人認証が必要な学習記録の境界を設け、旧履歴を元の形式で移行した。 [採択時の判断](./adr/0001-cloudflare-migration.md) · [移行前の設計書](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/ARCHITECT_STUDY_DESIGN_CLOUDFLARE.md)

### Phase 0〜3の検証

| Phase | 当時の主な確認結果 |
| --- | --- |
| 0 | Pagesの既存ビルドとWorkers用の成果物を照合した。台帳の内容、印刷、出典と固定リンク、個人記録の公開境界を確認した。 |
| 1 | ローカルモックとステージングで静的ページ、ヘルス、保護API、Googleログイン、非公開Catalogの読み取りを確認した。 |
| 2 | モックとステージングで通信断後の同期、受領応答が失われた場合の再送、追加件数・競合のプレビュー、旧バックアップの再取り込み、途中セットの再開を確認した。 |
| 3 | モックとステージングで、旧本人向け画面の診断と復習、5・15・30・60分のプラン、再ログイン後の復元を確認した。合成回答1万件と公開問題312問の旧APIで、ローカルworkerdの応答中央値は `/state` が約54 ms、`/daily-plan` が約28 ms。Nodeで測ったCPU時間は両方とも約26 ms。Cloudflare上での同規模の計測値はない。 |

各Phaseの手順、承認、測定条件、ステージングの結果は当時の文書に残る。AIコーチの設計案は旧設計書のPhase 4を参照する。 [Phase別の確認結果](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/implementation-plan.md) · [Phase 3のステージング検証](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/implementation-plan.md#phase-3-ステージング検証) · [旧ローカル検証手順](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/setup.md#phase-2-のブラウザ検証) · [AIコーチの設計案](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/ARCHITECT_STUDY_DESIGN_CLOUDFLARE.md#10-aiコーチphase-4--p1)

### 本番の切替と学習記録の引き継ぎ

| 日付 | 実施と照合 |
| --- | --- |
| 2026-11-29 | 本番Workerを配信し、台帳311問、公開ファイル、ヘルスと保護APIを照合した。当初は非公開のCatalogとLearningを別ブックで使い、実Googleログインと旧Catalogの3トピック・3教材・6問を確認した。 |
| 2026-11-29 | 旧PagesのChromeから書き出した **56件** を本番オリジンのブラウザへ移した。内訳は回答26、閲覧27、理解メモ1、お気に入り1、途中セット1。本番側にあった回答2件も保持した。競合0、同じファイルの再取り込みで追加0を確認し、途中セットの第2問から再開した。確認後に旧Pagesを停止した。 |
| 2026-11-30 | 台帳と学習画面を統合し、本番ブラウザから非公開の `SteelJournal` に **58件** を移した。内訳は回答28、閲覧27、理解メモ1、お気に入り1、途中セット1。バックアップと全件一致し、競合・重複0を照合した。同じGoogleアカウントで途中セットと同期状態を確認した。 |
| 2026-11-30 | ステージングの公開ルートを停止した。ローカルモックで検証し、`main` のCIで本番を更新する運用に移った。 [PR #42](https://github.com/8pockets/first-class-architect/pull/42) |
| 2026-12-05 | 本番の旧教材タブと学習記録をLearningブックへ統合する構成、および旧名・日本語名のタブを読み取る構成を採用した。 [PR #43](https://github.com/8pockets/first-class-architect/pull/43) · [PR #44](https://github.com/8pockets/first-class-architect/pull/44) |
| 2026-12-10 | 構造別TOPとRC造の最初の1問を本番に反映した。鉄骨311問と固定リンク、チャプターごとの学習セットと再開を検証した。 [PR #49](https://github.com/8pockets/first-class-architect/pull/49) · [本番の配信run](https://github.com/8pockets/first-class-architect/actions/runs/48466856832) |

旧Pagesの最終配信物には履歴引き継ぎ画面が含まれる。本番切替前後のWorker version、復元の照合、旧Catalogの設定・検証結果は当時の記録にまとまっている。 [旧Pagesの最終配信run](https://github.com/8pockets/first-class-architect/actions/runs/46246897930) · [初回切替・実データ移行の記録](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/cutover.md) · [当時の教材作成案](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/ARCHITECT_STUDY_DESIGN_CLOUDFLARE.md#11-教材作成フローcodex用)

### 互換性

旧本人向け画面のAPIは互換用に残っており、以前の教材と学習履歴は旧タブで参照できる。現行の学習サイトの出題はYAMLから生成し、回答や閲覧は「学習記録」に保存する。履歴の引き継ぎでは当時の問題版・イベントID・独力かどうかの区分を保つ。 [WorkerのAPI](../worker/src/index.ts) · [旧教材と学習記録のタブ](./cutover.md#本番ブックのタブ名)
