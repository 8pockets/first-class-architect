# チャプターと問題の作成・公開

各科目の原理台帳は、Git上のYAMLから本番の問題・解説・出典を生成する。鉄骨構造は `data/principles/steel/`、RC造など追加チャプターは `data/principles/chapters/` に置く。出題画面と学習記録の仕様はサイトのガイドを参照する。 [学習サイトの使い方](./study-site.md)

## 教材と参照範囲

構造の新規作問では「項目別ファイル_文章問題」にある章別PDFを1章ずつ使用する。教材本体はリポジトリ外で管理する。以下のページ番号はPDF上のページを指す。教材の版は台帳にあるSHA-256で照合する。 [教材の識別情報](../data/principles/steel/manifest.yaml)

| チャプター | 参照範囲 |
| --- | --- |
| 鉄骨構造 | K6-R7の171問。章別PDF「06_鉄骨構造.pdf」P1〜58。骨格47問、標準82問、発展42問。[演習順と補足](../data/principles/steel/learning-plan.yaml)は初回112問・追加36問・手動23問・採点外9問。[K6-R6](https://github.com/8pockets/first-class-architect/blob/bb2c4660b230656a92da7db369929dd78fdd8d70/data/principles/steel/archive/k6-r6/manifest.yaml)と同じ判断169問の学習ID・学習版を維持。Q006・039は新規ID。 [鉄骨の公式出題照合](./research/steel-official-exam-coverage.md) |
| 荷重・外力 | [K4-R2の100問](../data/principles/chapters/loads.yaml)。骨格26問、標準54問、発展20問。比較問題12問を末尾に追加。章別PDF「04_荷重・外力.pdf」、各問の法令・告示と規準を参照。[旧版104問](https://github.com/8pockets/first-class-architect/blob/bb2c4660b230656a92da7db369929dd78fdd8d70/data/principles/chapters/archive/k4-r1/loads.yaml)のうち84問は学習IDと学習版を維持。判断を変えた4問は新規IDを使う。13問は関連する解説にまとめ、3問は出題を終了。 |
| 構造計画 | [K5-R2の73問](../data/principles/chapters/planning.yaml)。骨格23問、標準36問、発展14問。比較問題9問を末尾に追加。章別PDF「05_構造計画.pdf」、本試験の図表と各問の告示を参照。[旧版81問](https://github.com/8pockets/first-class-architect/blob/bb2c4660b230656a92da7db369929dd78fdd8d70/data/principles/chapters/archive/k5-r1/planning.yaml)から51問の学習IDと学習版を維持。10問を別の判断に改め、3問を新設。残る20問は他問や解説にまとめた。 |
| RC造 | [K7-R4の177問](../data/principles/chapters/rc.yaml)。章別PDF「07_鉄筋コンクリート構造.pdf」P1〜94。骨格45問、標準89問、発展43問。[演習計画](../data/principles/chapters/learning-plans/rc/learning-plan.yaml)は初回110問・追加63問・手動4問・採点外22問・補足29項目。[K7-R3](https://github.com/8pockets/first-class-architect/blob/bb2c4660b230656a92da7db369929dd78fdd8d70/data/principles/chapters/archive/k7-r3/rc.yaml)と同じ判断173問は学習ID・学習版を維持。Q006・040・137・144は新規ID。 |
| 木質構造 | [K10-R3の63問](../data/principles/chapters/timber.yaml)。初回45問、追加14問、苦手別4問。出題範囲は「10_木質構造.pdf」全40ページ。[学習順と補足](../data/principles/chapters/learning-plans/timber/learning-plan.yaml)には採点外の暗記チェック6問と補足9件を収録。[K10-R2の59問](https://github.com/8pockets/first-class-architect/blob/caa89d96bec02aa33c5f35ab8f4e9f39ece2f8dc/data/principles/chapters/timber.yaml)のうち、同じ判断と正答を保つ36問だけ学習IDと学習版を維持する。 |
| 地盤・土質 | [K11-R2の85問](../data/principles/chapters/soil.yaml)。章別PDF「11_地盤・土質.pdf」P1〜24。[演習計画](../data/principles/chapters/learning-plans/soil/learning-plan.yaml)は初回57問・追加28問。 |
| 基礎構造 | [K12-R1の65問](../data/principles/chapters/foundation.yaml)。章別PDF「12_基礎構造.pdf」P1〜22。[演習計画](../data/principles/chapters/learning-plans/foundation/learning-plan.yaml)は初回45問・追加20問。分割前のK11-R1の115問は旧リンク用に保管。 |

## 改訂前の教材と学習記録

各章の正本と学習画面は現行問だけを扱う。[旧教材の保存先](../principle_catalog/edition_history.py)には公開時点のコミットを登録する。発行済み番号・識別子・学習版と移行の根拠を維持する。学習IDと学習版を引き継ぐのは判断と正答が同じ場合に限る。[旧問の保存手順](../.agents/skills/architect-questions/references/records.md)に沿って改訂前後を照合する。

## 作問と出典確認

1. 所有する教材や一次資料で、出題する判断、成立条件、例外、版・年度を確認する。異なる年度の規定を使うときは、設問の条件とその年度の根拠を照合する。
2. 一問につき一つの判断を問う。対象と比較条件を示し、設問は「正しい結論はどちらか。」で終える。A/Bは短い相反する結論にし、一つの判断軸を反転させる。各選択肢は40文字以内、A/Bの文字数差は10文字以内。選択肢の表現に正解の手がかりがある場合は書き直す。
3. 正答、理由、結論を左右する条件を説明し、出典の資料名と具体的な位置を記載する。数値や図を扱うときは、設問・答え・図の対応を確認する。購入教材の本文・原典問題文・原図はリポジトリ外で管理し、掲載する問題と図は独自に作成する。
4. 根拠が支える範囲を主張・説明・条件で確認する。記事やAIの説明、検索結果は資料を探す手がかりとして使い、根拠欄は確認できた教材、公式出題、法令・規準などで埋める。確認が済んだ問題から公開用YAMLに加える。

### 問題画面だけで解けるか確認する

- 解説と出典を閉じ、設問・選択肢・同じカードの図だけで、対象と判断に必要な条件が特定できるか確かめる。解説も手元に資料がない状態で読める文章にする。資料名やページは出典欄に残す。
- 規定値を思い出す問題では、対象の部材・規準・適用条件を明記し、問う値は解説で示す。式の適用を問う問題では、式・変数・単位を示し、計算や境界の判断を学習者に残す。特定の例を一律の規定として扱わない。
- `validate` は、設問・選択肢・表示する解説にある「教材」「上記の表」「前述」などの参照表現や、図のない問題の「下図」などを検出する。言葉を消しても条件が不足する場合があるため、解説を隠して解き直す。

| 内容の型 | 解説の組み立て |
| --- | --- |
| 原理 `principle` | 結論を先に示し、なぜそうなるかを説明する。比較するときは固定する条件と変える量を分ける。 |
| 規定 `rule` | 適用する規定とその条件を示し、数値の読み方や計算、例外を説明する。 |
| 識別 `identification` | 用語の意味と見分ける場所や順番を示し、混同しやすい相手と比べる。 |

どの型でも、新しい解説には「答えの決め手」「問題ごとの小見出しと本文」「間違えやすい点」「覚え方」を置く。 [作問スキルの記入例と照合手順](../.agents/skills/architect-questions/references/explanations.md) に沿って `display_content.lesson` を加える。`heading`、`mistake`、`takeaway` を記載し、必要な場合に比較表、模式図または操作例、補足、関連問題を付ける。参考画像は解説を開いたときに表示する。画像がない問題では「参考画像」の見出しも表示しない。操作例の入力値と判定はそのカード内の試算として扱い、採点・保存・コピー用の解答には使わない。

同じ知識・判断・正答を保つ解説の改訂では、改訂後の `_content_revision` を `content`、改訂前の公開済み `assets/review-items.json` の学習版を `revision` として、学習IDごとに記録する。問題や解説が記録した内容と一致するときだけ学習版を引き継ぐ。問う内容を変更する場合は対応する項目を削除する。

- 鉄骨構造は [鉄骨の学習版](../data/principles/steel/review-revisions.yaml) を使い、`manifest.yaml` の設問監査と `exam-coverage.yaml` の該当カードの監査をやり直す。
- 追加章は `data/principles/chapters/review-revisions/<チャプターID>.yaml` を使う。[RC造の例](../data/principles/chapters/review-revisions/rc.yaml) では `structure.rc.〜` が学習ID。学習版を引き継ぐ問題がなければファイルは不要。

公開前に問題一覧のI・J列以外に意図しない変更がなく、`review-items.json` に差分がないことを確かめる。

## 新しいチャプターを追加する

[科目設定](../principle_catalog/subjects.json)で表示名、教材ディレクトリ、問題版の先頭文字、Workerの保存先を管理する。構造の章IDとURLはそのまま維持する。追加科目の章IDは `科目ID-章の短い英名` とし、例えば施工計画は `construction-planning`、学習IDは `construction.planning.<設問ID>` とする。構造計画の `planning` とは別の章。問題番号は構造 K、施工 C、計画 P、環境・設備 E、法規 L に教材の章番号を続ける。科目内で章名を一意に保つ。TOPは構造が `/`、他科目が `/subjects/<科目ID>/`。問題を登録した科目だけにタブが付く。

[RC造の定義](../data/principles/chapters/rc.yaml) を参考に `data/principles/chapters/<チャプターID>.yaml` を追加する。たとえばRC造の「材料の強さと剛性」は、チャプター `rc` の小項目 `unit-1` に入っている。

| 設定 | 記載内容 |
| --- | --- |
| `version`、`id`、`title`、`order` | 形式の版は `1`。チャプターIDはファイル名と一致させ、英小文字で始まる40文字以内の小文字・数字・ハイフンの文字列とする。`steel` は既存の鉄骨専用。`title` がTOPの名前。追加章は正の整数 `order`、同じ値ではIDの順に読み込む。 |
| `question_edition` | 問題一覧を作る章には教材の章番号と問題版を `K7-R3` の形式で指定する。TOP・お気に入り・習熟度別では科目内で章番号順に並ぶ。問題版のない章は末尾に読み込み順で並ぶ。版を進める場合も `K7` のような章コードを維持する。 |
| `sections` | 小項目の `id`、`title`、出題する `principles`。小項目には一問以上を置く。 |
| `principles` の各項目 | 固定の `id`、`type`、`tier`、題名 `principle`、`question`、`conclusion`、`reason`、`conditions`、`sources`。問題版がある章では正の整数 `number` を重複なく割り当てる。規定・識別には型に合う `display_content` も記載する。 |
| `question` | 設問を `prompt`、選択肢を `choices.A` と `choices.B`、正解の記号を `correct` に記載する。 |
| `tier` | 骨格が `1`、標準が `2`、発展が `3`。骨格から使用する最高の層まで、各層に問題を置く。 |
| `prerequisites` | 判断に必要な前提がある場合だけ、同じ章の問題の `id` を配列で指定する。RC造のK7-R3 Q030なら `[beam-flexure-shear, v3-beam-clear-span]` と書く。重複、未知のID、上の層への依存、自分自身を含む循環はエラー。番号の大小は問わない。 |
| `display_content` | 原理には `lesson` だけを入れ、本文には `conclusion` と `reason` を使う。規定は `rule`、空でない配列 `applicability`、配列 `numbers_exceptions`。識別は `definition` と空でない配列 `distinguishing_conditions`。規定と識別にも `lesson` を加える。 |
| 旧形式の解説 | `lesson` がない場合も読み込める。旧形式の原理は `display_content` を省き、識別は `confusable_points` の配列を使う。識別を改訂するときは `confusable_points` を `lesson.mistake` に移す。 |
| `sources` | 各出典に `kind`、`title`、`locator`、`supports` を記載する。複数の出典を合わせて `statement`、`explanation`、`conditions` の3つを支える。必要に応じて `url` にHTTPSの参照先を記載する。 |

ビルドするとTOPにチャプターが並び、`/chapters/<チャプターID>/` に学習ページが生成される。出題・復習・途中セットはチャプター単位で使える。構造の追加チャプターの学習キーと固定リンクには `structure.<チャプターID>.<問題のid>` を使う。公開後は両方の `id` を維持する。問題版のある章では、チャプターと問題の `id` の単語を1つのハイフンで区切る。

「さらに調べる」は全チャプターの問題カードに自動で付く。Google検索には、チャプター名、小項目名、解説の見出し（`principle`）、「解説」を使う。鉄骨構造など、問題ごとに検索語が登録されている場合はそちらを優先する。新しい章に検索語の登録やボタンの実装は不要。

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

印刷時の通し番号は表示順に付く。版付きの参照番号は絞り込み後も引き継ぐ。問題文・選択肢・正解・図・解説の変更は原則として新しい版になる。保存済みの旧版の履歴は当時の状態で残る。

学習版の引き継ぎの有無にかかわらず、監査値と公式出題の対応を再確認する。

- [鉄骨関連の公式出題照合と保守方法](./research/steel-official-exam-coverage.md)
- [既存169問の根拠確認](./research/steel-source-completion-2026-10.md) · [本試験知識表14項目の確認記録](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/research/steel-source-completion-00-2026-10.md)
- [2026年10月の鉄骨の分類・公開版・監査の記録](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/steel-catalog-release-2026-10.md)

## 学習優先度

各章の学習キー（`item.id`）に対する評価を [learning-priorities](../data/principles/learning-priorities/) の章別YAMLで管理する。導入層・教材の版・問題番号とは独立している。評価だけを変える場合は問題版や学習履歴を変更しない。

- `rank` はS・A・B・C、`basis` は「出題と理解」「理解と応用」「不可欠な前提」。`direct` は対象20年度のその科目の本試験で直接出題を確認したかを示す。直接出題を確認できず未調査の年度が残るときは「理解と応用」・`false` で暫定評価する。20年度すべてを調べて0件と確定した場合のみ「出題と理解」・`false` を使い、上限50点でBまたはCとなる。「不可欠な前提」によるSへの引き上げは別に扱う。
- [作問時の評価手順](../.agents/skills/architect-questions/references/exam-priority.md) に従って採点し、調査資料や解答は優先度のファイルに含めない。新章の試作時はファイルを省略できる。正式登録時は全問の評価を用意し、検証コマンドでIDの過不足を確認する。
- 公開カードとシートのO列は同じ評価を使う。鉄骨は学習キーがM列の問題IDと同じ。RC造の学習キーは `structure.rc.beam-flexure-shear` のようにL列のURLの末尾と同じ。

## Google Sheetsへの保存と照合

問題を追加するときは、YAMLを編集し、対象科目のブック（構造は **Architect Study Learning (production)**、施工は **Architect Study Learning - 施工**） のチャプター別問題一覧にも保存する。鉄骨は「鉄骨構造の問題一覧」、RC造は「RC造の問題一覧」。新しいチャプターは「章のタイトル＋の問題一覧」のタブを同じ24列で作る。 [本番ブックのタブ名](./setup.md#本番ブックのタブ名)

| 列 | 鉄骨構造の例 | RC造の例 | 採番規則 |
| --- | --- | --- | --- |
| A 問題番号 | `K6-R7 Q001` | `K7-R4 Q028` | 問題版とゼロ埋めした番号。新規問題には未使用の次の番号を振る。同じ版では表示順を変えても既存番号を維持する。 |
| M 問題ID | `S-K6-FRAME-H-SECTION-AXIS-ROLE` | `RC-K7-BEAM-FLEXURE-SHEAR` | 構造の略号、教材の章コード、問題の識別子を大文字とハイフンでつなぐ。版を進めても問題IDを維持する。 |
| X 学習ID | `S-K6-FRAME-H-SECTION-AXIS-ROLE` | `structure.rc.beam-flexure-shear` | 教材の `item.id`。学習記録のD列、公開データの `itemId` と一致する。 |

1. YAMLの出典を確認し、`uv run --locked python -m principle_catalog validate` を実行してから、対象チャプターをエクスポートする。JSONの `headers` がA:Xの列名、`rows` がA:Mの文字列。O:Qは順に `priorities`、`prerequisites`、`introduction_order`、X列は `learning_ids` に出力する。どれもM列の問題IDをキーにする。順番の計算にはNode.jsでサイトと同じ処理を使う。対象を絞る場合は `--question-id` にM列の問題IDを指定する。複数あるときは繰り返し指定する。

   ```sh
   uv run --locked python -m principle_catalog export-question-sheet --chapter rc --base-url https://architect-study.8pockets.workers.dev/
   ```

2. 保存直前に対象タブのA:Xの見出しとM列とX列のIDを読み、エクスポートと照合する。M列をキーに既存行を特定し、新規IDは最後の問題の直後にN列の数式を除いてA:Xが空の行を確保して追加する。問題版を進める場合は対象版のA列をまとめて更新する。再実行時は保存済みIDを再確認する。競合や重複があれば該当行を保全し、解消できない差分を報告する。
3. A:Mを文字列として保存する。L列には表示URLと同じリンク先を設定する。既存の鉄骨の旧固定リンクは維持する。X列には同じ行のM列で引いた `learning_ids` の値を文字列で保存する。N列はどの章も `problem, INDEX($X:$X, ROW())` で同じ行の学習IDを参照する。新しい行には既存のN列から数式だけをコピーする。新しいタブでも鉄骨と同じ式を使う。初めての科目では式だけを移し、同じブックの学習記録を参照する。学習記録・既存の回答やメモを他科目へ転記しない。保存先は対象の問題一覧に限定する。
   N列「理解メモ」は閲覧用。新しいタブでも `N2:N` に編集時の警告を設定し、データの入力規則でカスタム数式 `=ISFORMULA(N2)` を使って無効な入力を拒否する。問題を追加したら、追加行にも数式と入力規則があることを確認する。
4. O列「学習優先度」にはM列のIDで照合した `rank` を文字列として、`note` をセルのメモとして別に書き込む。優先度だけの更新ではA:Nを保つ。N列に空欄を含めた一括書き込みは避ける。
5. P列「前提問題」は同じ章・版の番号を `Q001、Q002` の形式で記入し、指定なしは空欄とする。章別の演習順を指定した鉄骨構造では、Q列の1〜148を通常出題に使い、149〜171を苦手別として手動選択に限る。RC造は1〜173が通常出題、174〜177が苦手別。木質構造は1〜59が通常出題、60〜63が苦手別。Q列「新規導入順（全層）」は全層を未着手から始めたときの順番を数値で記入する。本人の着手や復習は含まない。問題の追加、優先度や前提の変更時は章全体を再出力して差分を反映し、行の並びは保つ。
6. 保存後に見出しと更新行を読み直す。A:Xの列順、A列の採番、M列とX列それぞれの一意性を確認し、追加行のA:Mとリンク先、既存行の更新箇所、O列とメモ、P列、Q列、X列をエクスポートと照合する。N列は同じ行のX列を参照していることと、既存の理解メモが保たれていることを確認する。計算エラーがないことと保存件数を報告し、アクセスできない場合や不一致が残る場合は未完了の範囲を示す。

### 旧問を保管する

章別タブには現行問だけを置く。現行から外れる学習IDの行は同じブックの「旧問題保管」へ一度だけコピーし、A:Xの値・注記・数式と保護設定を再読照合してから元の行を除く。L列は本人の学習記録へのリンクに更新する。表示用フィルターで隠れた行も含めてM・X列を照合する。学習記録タブの行は変更しない。

### 解説画像を登録・差し替えする

解説画像は問題一覧で管理する。設問中の図（K列）、問題と解説のYAML、学習の版はそのまま保つ。新規作問時は[作問手順](../.agents/skills/architect-questions/SKILL.md)で紹介する2サイトから先に探す。適切な図や写真が見つからない場合は空欄にし、問題IDと理由を残す。

| 入力内容 | 1枚目 | 2枚目 |
| --- | --- | --- |
| 画像ファイルのHTTPS URL | R | U |
| 出典記事のURL | S | V |
| 図のどこを見るかを示す一文 | T | W |

- 手入力はR列だけでも表示できる。2枚目も同様にU列に入力する。URLは文字列として貼り付ける。画像URLだけ変更した場合は隣の2項目が残るため、出典と着目点も確認する。画像URLを空欄にするとその画像の表示が消える。
- 自動登録はM列のIDを照合し、3項目を組で登録して読み直す。入力済みの組は保護し、通常のYAMLからの再出力ではR:Wを上書きしない。並べ替えは行全体を対象にする。
- 公開問題に紐づくR:Wはゲストにも表示される。理解メモは学習サイトの解説内で編集する。専用APIはM列とR:Wだけを読み、見出し違い、IDの重複、未公開のID、数式の内容を表示しない。更新後は約5分を目安に解説を開き直す。再デプロイは不要。

## ローカルで検証して公開する

```sh
uv sync --locked --group dev
uv run --locked python -m principle_catalog validate
uv run --locked python -m pytest -m "not fixed_catalog"
uv run --locked python -m principle_catalog build --target workers --base-url https://architect-study.8pockets.workers.dev/
```

`validate` で形式、識別子、出典欄などを照合する。技術的な正答と成立条件は資料に戻って確認する。チャプターを追加したら、モックでTOPの表示、チャプターへの移動、回答・保存、別チャプターとの途中セットの再開を確認する。発行済みの鉄骨の台帳はCIが以前の版とも照合する。 [ローカル検証](./setup.md#ローカルのモック検証) · [本番運用](./setup.md#本番運用) · [CIの検証項目](../.github/workflows/ci.yml)

鉄骨パイロットで使ったローカルCLIと記録形式は当時の仕様に記録している。 [パイロットの自動準備と保存先](https://github.com/8pockets/first-class-architect/blob/f826fe2e0942f39f82e6e600698d0db2a53c807e/docs/morning-study-set-automation.md)
