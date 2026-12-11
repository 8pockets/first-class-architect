# チャプターと問題の作成・公開

構造の原理台帳は、Git上のYAMLから本番の問題・解説・出典を生成する。鉄骨構造は `data/principles/steel/`、RC造など追加チャプターは `data/principles/chapters/` に置く。出題画面と学習記録の仕様はサイトのガイドを参照する。 [学習サイトの使い方](./study-site.md)

## 教材と参照範囲

主教材は `2026_構造_文章問題.pdf`（全509ページ）。教材本体はリポジトリ外で管理する。以下のページ番号はPDF上のページを指す。教材の版は台帳にあるSHA-256で照合する。 [教材の識別情報](../data/principles/steel/manifest.yaml)

| チャプター | 参照範囲 |
| --- | --- |
| 鉄骨構造 | P158〜215。P158の章扉、P159〜175の本試験知識表、P176〜211の解説、P212〜215の演習解説を含む。補完問題では公式試験や教材の関連章も参照する。 [鉄骨の公式出題照合](./research/steel-official-exam-coverage.md) |
| RC造 | 最初の一問は梁の曲げ降伏とせん断破壊の順序。P224の問題コード27264・24113を参照した。 [RC造の問題データ](../data/principles/chapters/rc.yaml) |

## 作問と出典確認

1. 所有する教材や一次資料で、出題する判断、成立条件、例外、版・年度を確認する。異なる年度の規定を使うときは、設問の条件とその年度の根拠を照合する。
2. 一問につき一つの判断を問う。対象と比較条件を示し、設問は「正しい結論はどちらか。」で終える。A/Bは短い相反する結論にし、一つの判断軸を反転させる。各選択肢は40文字以内、A/Bの文字数差は10文字以内。選択肢の表現に正解の手がかりがある場合は書き直す。
3. 正答、理由、結論を左右する条件を説明し、出典の資料名と具体的な位置を記載する。数値や図を扱うときは、設問・答え・図の対応を確認する。購入教材の本文・原典問題文・原図はリポジトリ外で管理し、掲載する問題と図は独自に作成する。
4. 根拠が支える範囲を主張・説明・条件で確認する。記事やAIの説明、検索結果は資料を探す手がかりとして使い、根拠欄は確認できた教材、公式出題、法令・規準などで埋める。確認が済んだ問題から公開用YAMLに加える。

| 内容の型 | 解説の3項目 |
| --- | --- |
| 原理 `principle` | 結論・理由・結論を左右する条件 |
| 規定 `rule` | 規定・適用範囲・数値と例外 |
| 識別 `identification` | 定義・識別条件・混同注意 |

## 新しいチャプターを追加する

[RC造の定義](../data/principles/chapters/rc.yaml) を参考に `data/principles/chapters/<チャプターID>.yaml` を追加する。たとえばRC造の「梁の設計」は、チャプター `rc` の小項目 `beams` に入っている。

| 設定 | 記載内容 |
| --- | --- |
| `version`、`id`、`title`、`order` | 形式の版は `1`。チャプターIDはファイル名と一致させ、英小文字で始まる40文字以内の小文字・数字・ハイフンの文字列とする。`steel` は既存の鉄骨専用。`title` がTOPの名前、正の整数 `order` が鉄骨に続く追加チャプターの表示順。同じ `order` ではID順。 |
| `sections` | 小項目の `id`、`title`、出題する `principles`。小項目には一問以上を置く。 |
| `principles` の各項目 | 固定の `id`、`type`、`tier`、題名 `principle`、`question`、`conclusion`、`reason`、`conditions`、`sources`。規定・識別には型に合う `display_content` も記載する。 |
| `question` | 設問を `prompt`、選択肢を `choices.A` と `choices.B`、正解の記号を `correct` に記載する。 |
| `tier` | 骨格が `1`、標準が `2`、発展が `3`。骨格から使用する最高の層まで、各層に問題を置く。 |
| `display_content` | `rule` は `rule`、`applicability`、`numbers_exceptions`。`identification` は `definition`、`distinguishing_conditions`、`confusable_points`。どちらも二つ目は空でないリストとし、三つ目は該当がなければ空リストを使う。 |
| `sources` | 各出典に `kind`、`title`、`locator`、`supports` を記載する。複数の出典を合わせて `statement`、`explanation`、`conditions` の3つを支える。必要に応じて `url` にHTTPSの参照先を記載する。 |

ビルドするとTOPにチャプターが並び、`/chapters/<チャプターID>/` に学習ページが生成される。出題・復習・途中セットはチャプター単位で使える。公開後のチャプターIDと問題IDは保存記録や固定リンクの参照に使うため維持する。追加チャプターの問題コードは `structure.<チャプターID>.<問題ID>`。たとえばRC造の最初の問題は `structure.rc.beam-flexure-shear`。

## 鉄骨の問題を編集する

鉄骨の既存データは専用の台帳で管理する。出典別の保存ファイルと、画面の分野・小項目の割り当てを照合して編集する。

| 台帳 | 役割 |
| --- | --- |
| [manifest.yaml](../data/principles/steel/manifest.yaml)、[source-audit.yaml](../data/principles/steel/source-audit.yaml) | 教材の識別情報、監査範囲、件数と監査値。 |
| [taxonomy.yaml](../data/principles/steel/taxonomy.yaml)、[coverage-tiers.yaml](../data/principles/steel/coverage-tiers.yaml) | 分野・小項目と導入層・導入順。小項目の骨格代表を置き、同じ層では前提を先にする。 |
| [identities.yaml](../data/principles/steel/identities.yaml)、[migration.yaml](../data/principles/steel/migration.yaml) | 内部キー `S-K6-*`、公開コード、旧別名、統合・分割後の参照先。 |
| [question-editions.yaml](../data/principles/steel/question-editions.yaml) | 発行済み問題版と参照番号。発行済みの割り当てを保持し、問題版を改める場合は新しい版を追加する。 |
| [exam-coverage.yaml](../data/principles/steel/exam-coverage.yaml) | 公式出題の対応と、照合したカードの改訂情報。設問や成立条件を変えるときは出題との対応も見直す。 |

鉄骨では、前提を表す `prerequisites` と関連を表す `related` を使う。公開問題の前提として必要な問題は公開範囲に含める。正式な学習画面には `source_checked` の問題が出る。旧調査ページ `/research/` は、発行済みの調査リンクの移行先を案内する。

印刷時の通し番号は表示順に付く。版付きの参照番号は絞り込み後も引き継ぐ。問題文・選択肢・正解・図・学習内容に変更があれば改訂が作られ、保存済みの旧版の履歴は当時の状態で残る。

- [鉄骨関連の公式出題照合と保守方法](./research/steel-official-exam-coverage.md)
- [既存169問の根拠確認](./research/steel-source-completion-2026-10.md) · [本試験知識表14項目の確認記録](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/research/steel-source-completion-00-2026-10.md)
- [2026年10月の鉄骨の分類・公開版・監査の記録](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/steel-catalog-release-2026-10.md)

## ローカルで検証して公開する

```sh
uv sync --locked --group dev
uv run --locked python -m principle_catalog validate
uv run --locked python -m pytest
uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.8pockets.workers.dev/
```

`validate` で形式、識別子、出典欄などを照合する。技術的な正答と成立条件は資料に戻って確認する。チャプターを追加したら、モックでTOPの表示、チャプターへの移動、回答・保存、別チャプターとの途中セットの再開を確認する。発行済みの鉄骨の台帳はCIが以前の版とも照合する。 [ローカル検証](./setup.md#ローカルのモック検証) · [本番運用](./setup.md#本番運用) · [CIの検証項目](../.github/workflows/ci.yml)

鉄骨パイロットで使ったローカルCLIと記録形式は当時の仕様に記録している。 [パイロットの自動準備と保存先](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/morning-study-set-automation.md)
