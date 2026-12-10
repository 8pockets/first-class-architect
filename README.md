# 一級建築士学習設計

2027年の一級建築士学科試験に向けて、本番で使える理解を作り、働きながら継続できる学習方法を設計するプロジェクトです。

TOPに構造のチャプターが並び、各章の着手数と今日できる復習数を確認できます。鉄骨構造は骨格47・標準149・発展115の311問、鉄筋コンクリート構造（RC造）は梁の曲げ降伏とせん断破壊を扱う1問から始めます。いずれも自作2択問題に正答・解説・出典が付きます。

- [構造の学習](https://architect-study.8pockets.workers.dev/)

新しい章を追加するときは、RC造の定義を参考に `data/principles/chapters/<章ID>.yaml` に章名・表示順・小項目・出典確認済みの問題を追加します。章IDと問題IDは履歴や固定リンクに使うため、公開後は維持します。`uv run --locked python -m principle_catalog validate` が問題形式と出典欄を検証し、ビルドするとTOPと章ページに反映されます。 [RC造の定義](./data/principles/chapters/rc.yaml)

Cloudflare への移行結果と本番の運用・切り戻しは[本番切替手順](./docs/cutover.md)に記録しています。各 Phase の記録は[移行計画](./docs/implementation-plan.md)、開発環境や手動設定は[セットアップ手順](./docs/setup.md)を参照してください。

旧来の根拠確認中100件は、出典・条件の確認と必要な訂正を経て学習カードへ移行しました。[調査ページ](https://architect-study.8pockets.workers.dev/research/)では旧調査の固定リンクから移行案内を参照できます。Google検索は補助的な資料探しであり、公開根拠の代わりにはしません。

Workers版の台帳では、問題と解説を誰でも閲覧できます。右上のGoogleログインで本人確認すると、「今日の10問」や一覧での回答・閲覧履歴、理解メモ、お気に入り、出題範囲、途中セットを非公開のGoogle Sheetsと同期します。「学習データの引き継ぎ・バックアップ」で端末内の旧記録やJSONの件数と競合を確認し、取り込めます。

小分け学習では、章ごとに1日最大10問を出し、期限が来た復習を先に入れ、残りを新規問題から選びます。問題が少ない章は、開始前に出題数を表示します。「分からない」を選ぶとその場で正解と解説が開き、終了画面でも見直せます。復習は、前回の独力での結果が誤答、「分からない」、正解の順です。残った復習は「今日の復習」から追加できます。途中のセットは章ごとに保存し、最初の未完了の問題から再開できます。追加確認6問は図と解説の参照資料です。 [小分け学習と履歴の仕様](./docs/steel-learning-interface.md)

成績・使い方・検索条件は折りたたんで表示します。学習中は進捗と答えの一括開閉を小さな固定バーにまとめ、終了・一覧への移動は「その他」から操作できます。Google検索は正解・解説を開くと表示され、内容の種類（原理・規定・識別）・回答履歴・出典は「補助情報」から開けます。

正解・解説の「理解メモ」に、問題ごとに自分の言葉で書き残せます。空欄にして「メモを保存」を押すと削除できます。

各問題の☆／★でお気に入りを登録・解除でき、「一覧・検索」の「お気に入りのみ」で他の条件と組み合わせて絞り込めます。お気に入りは固定の問題IDで管理し、問題改訂後も引き継ぎます。

2026-10改訂の詳細と確認範囲は[改訂記録](./docs/steel-catalog-release-2026-10.md)を参照してください。

## 現在の方針

- 本質的な理解は、資料なしで理由を説明でき、条件変更後の結論を予測でき、数日後にも再現できる状態とする。
- 主教材は一つに絞り、過去問は得点練習ではなく理解不足を見つける診断問題として使う。
- ChatGPTは、自分の説明後に条件や矛盾を問う対話コーチとして使う。
- Codexは、ローカル教材から学習セットを作り、記録とGitHub上の計画を管理する教材担当として使う。
- NotebookLMは通常の学習ループに含めない。

## ドキュメント

- [用語集](./CONTEXT.md)
- [朝30分の基本学習ループ](./docs/morning-study-loop.md)
- [学習科学の調査レポート](./docs/research/learning-science-principles.md)
- [疲れた日でも翌日に戻れる学習運用](./docs/sustainable-study-operation.md)
- [誤答を次の学習へ変える最小記録](./docs/error-record.md)
- [2週間の構造パイロット検証基準](./docs/pilot-evaluation.md)
- [構造から他科目へ展開する条件](./docs/cross-subject-expansion.md)
- [毎朝の学習セット自動準備](./docs/morning-study-set-automation.md)
- [教材とパイロット範囲](./docs/materials.md)
- [鉄骨構造の原理台帳](./docs/principle-catalog.md)
- [鉄骨構造台帳の内容レビュー](./docs/steel-catalog-content-review.md)
- [鉄骨構造の導入層監査](./docs/steel-coverage-tier-audit.md)
- [耐火・特殊荷重8項目の根拠監査](./docs/research/steel-fire-special-source-review.md)
- [旧Wayfinderからの移行記録](./docs/migration.md)

## 意思決定の進め方

計画の正本はGitHub IssuesのWayfinder地図です。

- [Wayfinder地図を表示する](https://github.com/8pockets/first-class-architect/issues?q=is%3Aissue+label%3Awayfinder%3Amap)
- 1回の対話では1つの意思決定チケットだけを解決する。
- 解決内容の詳細はチケットに置き、地図には要点とリンクだけを残す。
- 開いていて、依存先が解決済みで、担当者のいないチケットが次の候補となる。

## 教材について

試験教材のPDFやPowerPointは、容量と権利上の理由からリポジトリへ保存しません。ローカルの保存場所と対象範囲だけを[教材一覧](./docs/materials.md)で管理します。
