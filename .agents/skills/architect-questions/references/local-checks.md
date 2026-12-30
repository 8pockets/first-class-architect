# ローカル検証

リポジトリのルートで実行する。Python 3.11以上とPyYAMLを使い、一時ファイルは毎回新しい場所に作る。既存問を解き直す場合は、対象章のYAMLや差分の本文を開く前に次の再判定を行う。

```sh
SKILL="$PWD/.agents/skills/architect-questions"
WORK="$(mktemp -d)"
```

## 正答を伏せた再判定

```sh
uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" --out "$WORK/blind" \
  --chapter steel --blind
```

1. 問題一覧A列の版と番号を一組ずつ指定する。対象番号が分からない場合は章IDを指定した `--chapter steel --blind` で章内の全問を出し、`questions.md` で対象を特定して別の出力先に絞り直す。試作には[試作の一覧出力](#試作の一覧出力)の `--draft` を使う。
2. 解答者に渡すのは `questions.md` と、そこから参照する設問図だけ。作問者は空の `answer-checks.md` に、固定条件、A・Bそれぞれの仮判定と理由、境界・反例を記録する。判定が定まらなければ不足条件を記す。すでに答えを見た場合は「既見」、作問者本人なら「自己点検」と併記し、初見の結果と区別する。
3. **対象全問の仮判定を記録してから**、台帳、原典、解説や見本、過去の監査記録、作問者用の `report.json`、`export.json`、`priority.yaml`、`author-preview.html` を開く。登録正答と照合し、初回の理由を残したまま、原典の位置、判断の変更点と採否を最後の欄に追記する。
4. `--blind` と `--draft` はどちらも同じ対象の `lesson-checks.md` を空欄で生成する。再判定後に[解説の品質監査](lesson-audit.md)を行う。解答者には監査表や集計を渡さない。

改題時は[改訂前後の照合](explanations.md#改訂前後の照合)で使う問題一覧と復習データを前後で保存する。対象外の差分を除き、対象の設問・両肢・正答・解説・出典を再判定表と照合する。条件を直した後は新たに出力して解き直す。過去問との対応、優先度、前提も再点検する。学習版を引き継ぐのは知識・判断・正答が同じ場合に限り、ID別に実際の出力を確かめる。

## 語の偏りと重複の確認

```sh
uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" --out "$WORK/audit" --chapter steel --cue のみ --cue 一律
```

`report.json` の `existing` が既存問題の結果。問題番号のある章を対象に、同じ設問文（幅・空白を正規化）、片側だけに特定語を含む問題、解説の句読点を点検する。点検語は「だけ」を標準に、`--cue` で増やせる。語を含む側が誤答だった割合の分母はその語が片側にある問題数。全体の正答率とは別。重複候補は意味と条件も読む。

## 解説監査の集計

`lesson-checks.md` の上の表に7項目と実画面の記号・所見、下の表に根拠を記す。下の表は「修正と再確認」以外が必須。各欄は1行とし、文中の縦線には全角の「｜」を使う。表の見出し、区切り行、問題番号と並び順は保つ。

```sh
AUDIT="$WORK/blind"  # 新章の試作では現在の "$TRIAL"
uv run --locked python "$SKILL/scripts/lesson_audit.py" "$AUDIT" > "$AUDIT/lesson-results.md"
```

対象を同じフォルダの `questions.md` と照合し、各問の総合判定・不足欄と件数を出す。終了値は全問合格で0、未点検・根拠確認待ち・要修正が残れば1、表の不備や7項目の所見の重複などで集計できなければ2。入力を直したら再集計する。出力に直接合格を書き込まない。所見の妥当性や原典との一致は確認者が判断する。

## 前提関係と新規導入順

Node.js 22.12以上でブラウザと同じ選定処理を実行する。`review.py` の `report.json` で `study_order` を章ごとに読む。`questions` は点検した問題数、`with_prerequisites` は明示した前提のある問題数、`links` は関係数。`order_checked` が真なら、章全体の連番と前提の先行を照合済み。`high_in_first_50` は新規50問目までに含まれるS・Aの数、`last_high` は最後のS・Aが現れる位置。未評価の試作では順番を確定しない。

正式登録前には `node --test tests/study-session.test.mjs tests/study-ui.test.mjs` と `uv run --locked python -m pytest tests/test_question_sheet.py` も実行する。前提が残り枠を使い切ったときの繰り越し、下層のない小項目、当日の解説閲覧、復習の優先、保存済みセットの順番を確認する。前提のある問題数や関係数が変わる場合は根拠を見直して回帰テストも更新する。

## 本試験知識表の索引

Poppler の `pdfinfo` と `pdftotext` を使う。`PDF` には指定されたファイル名かパスを設定する。ファイル名からの探索先と版の確認は[新章の教材の特定](chapter-release.md#教材と登録先を特定する)を参照。例は2026年版のRC造の章別PDF。ページや件数を別の版に流用しない。

```sh
uv run --locked python "$SKILL/scripts/index_material.py" "$PDF" --subject 構造 --pages 16 18 --topic 床スラブ --expect 13 > "$WORK/index.json"
```

- 5桁コード、大項目、小項目が同じ行で始まる表に限る。`--topic` は小項目欄の先頭行の表記と照合する。省略すると指定範囲にある全項目の候補を拾う。行数を別に確認したら `--expect` で照合する。
- PDFのページは1始まりで両端を含む。SHA-256、科目、所在、原典コードを残す。表の範囲・件数・元号・科目は原典で確認する。先頭の年度2桁の解釈は[教材発行元の説明](https://5569et.com/news200816-faq2/)も参照。コードの重複があれば掲載位置を読み比べる。別の科目や異なる版を同じ索引に入れない。

## 判断と出典の対応

構造は[対象章の根拠表](structure.md)と[演習区分・TACと参考画像の記録](structure-memory.md)を先に作る。再試作では `report.json` の `courses` と `tac`、`reference/`、`practice-preview.html` を確認する。構造の変更時は `uv run --locked python -m pytest tests/test_structure_study.py tests/test_question_selection.py tests/test_chapter_skill.py` を実行する。計画だけを照合する場合は `--chapter 章ID` を付ける。

`plan.yaml` は公開用YAMLとは別に置く。以下は書式例で、索引が2肢だけの場合。実際のファイルでは対象範囲の全コードを収録し、`sha256` は確認したPDFの値にする。

```yaml
subject: 構造
sha256: "照合したPDFのSHA-256"
years:
  "25133": 2013
  "05113": 2023
decisions:
  - judgment: 一般の床版で厚さの下限を決める
    coverage: 未出題
    sources: ["25133"]
    reserve: ["05113"]
    item: slab-thickness-short-span
    rationale: 先に押さえると次の比較に使える。初見確認用は作問と頻度集計から外す。
    misconception: 二つの条件の片方を落とす。
    transfer: 異なる寸法での再判定
```

- 年度が確定しないコードの値は `null` とし、複数年度の根拠から外す。抽出に誤りがあれば対象ページを取り直す。
- `coverage` は試作前の「直接」「解説のみ」「未出題」「未確認」。前二者は `existing_ids` に対応するM列のIDをリストで記す。`sources` は判断に対応する作問用コード。複数の判断に共通の出典を使える。`reserve` は初見確認専用で、別の判断にも再使用しない。別媒体での重複と、過去に本人が見たかは人が確かめる。
- 試作する判断だけに `item` を置き、差分内の問題の `id` とそろえる。「直接」の既出判断は既存問を使う。条件差により別の判断が必要なら、その判断を新しい行に分ける。見送りや未確認なら `item` を省略し、`rationale` に理由を書く。コードの件数と判断の件数は別に集計する。
- `report.json` の `plan.judgments[].years` は作問用出典の年度候補。初見用は含めない。試験対策の優先度を検討するときは、別に生成される `priority.yaml` を使い、[本試験の照合と年度集計](exam-priority.md) を行う。`coverage` と出典の年度候補から直接出題の回数を推定しない。

## 試作の一覧出力

[作問前の候補表](selection.md#作問前の候補表を固定する)を指定した試作では `priority.yaml` に採用候補を、[採否表](selection.md)の `selection.yaml` に採用とその他の全候補を出す。計画だけの実行では採点表に全判断が入る。コードのない候補も作問前の候補表に入れる。候補表を省いた試作はプレビュー専用。正式検査前に候補表を渡して試作し直す。`comparison.json` は設問・両肢と比較対象（構造では対象章のみ）の候補を含む作問者用。正答を伏せて解く人には見せない。

`draft.yaml` は作業用に台帳の外に置く。小項目は `id`、`title`、`principles`。問題は `docs/principle-catalog.md` に従い、各問の出典位置 `locator` に使用したコードを記す。初見用コードは記さない。

- 新章は `version`、`id`、`title`、`order`、`question_edition`（初版）、`sections` の6キーで章全体を渡す。仮番号は1から連番。正本の章ファイルを作る前に行う。出力先の `draft.yaml` は再判定した内容を照合するために保存する。[一括実行](chapter-release.md)では最新の試作先 `$TRIAL` を使う。
- 学習計画のある章では、更新した章全体の計画を用意する。構造の本登録前の照合は[章全体の再編試作](structure.md#試作時の照合)を使う。追加分だけ先に確認する場合は下記コマンドに `--learning-plan "$WORK/learning-plan.yaml"` を付ける。既存の計画・番号・版を含む全問の重複と前提順を一時コピー内で検査する。計画を除去して検査を通さない。
- 既存の番号付き追加章には `id`、`question_edition`（現在の版）、`sections` の3キーで追加分だけを渡す。最大番号の次から仮採番する。既存章を丸ごと置換しない。

```sh
TRIAL="${TRIAL:-$WORK/trial}"
uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" \
  --index "$WORK/index.json" --plan "$WORK/plan.yaml" \
  --candidates "$WORK/candidates.yaml" --draft "$WORK/draft.yaml" --out "$TRIAL"
```

- 計画のみ調べる場合は `--draft` と `--candidates` を外す。再試作では `--previous-trial` に直前の試作フォルダを指定する。5桁コードの索引を持たない教材は `--index` と `--plan` の両方を外し、`--candidates` は残す。別に照合した計画は採否表の `出題計画` に記す。この場合も `--draft` の全問が `priority.yaml` に入るので、公式問題の対応を別に調べて記入する。
- 読み取ったリポジトリの一時コピーで既存データを `principle_catalog validate` で検証する。候補を加えた章は共通出力で再検証し、既存行を照合して候補だけを `export.json` に保存する。見出しはA〜X、各行はA〜M。X列の学習IDは `learning_ids` にM列の問題IDをキーにして出す。解説画像はM列の問題IDと対応させて別に選定し、試作ではURL・出典記事・着目点をローカルに保存する。正式登録ではR〜W列の既存入力を保護する。前提は `prerequisites` に出す。N列は本登録先で計算し、O・Q列は試作後の採点を経て確定する。台帳のURLは未公開を示す `preview.invalid`。
- 両肢の仮判定後に、作問者だけが `$TRIAL/author-preview.html` をブラウザで開く。試作した問の設問・正解・解説・出典と、自作図の拡大、操作例の初期値・条件変更・リセットを確認できる。補足を閉じ、図を見ずに本文だけで理由を追えるか、操作後も登録正答が変わらないかを確認する。HTMLは単独で開ける。関連問題へのリンクは同じ試作内に限る。外部の参考画像、採点、学習記録には接続しない。
- 本登録時は章全体の `export-question-sheet` を使う。P列は同じ章・版の直接の前提番号を `Q001、Q002` のように記入する。指定がない場合は空欄。Q列は `introduction_order` が示す全層・未着手の通し順を数値で入れる。復習と本人の履歴は含めない。変更した問以外の順位も照合し、保存後にM列のIDごとにP・Q列を再読する。
- 正式登録時は `data/principles/learning-priorities/<章ID>.yaml` に学習キーごとの `rank`、`basis`、`direct` を記す。採点結果の `learning_priority`、`priority_basis`、`direct` を順に使う。全件検証後に本番用の正規出力を取り直す。O列は `priorities` をM列の問題IDで照合し、値とセルのメモを反映する。X列に同じ問題IDの学習IDを保存し、N列が同じ行のX列を参照していることを確認する。
- `questions.md` は正答なし。`question.figure` があるときは、設問用のSVGを同じフォルダに保存し、設問と選択肢の間から参照する。確認者にはこのMarkdownと参照先のSVGを同じフォルダに入れて渡し、図が表示されることを確認する。解説図・試算・解説画像は含めない。`report.json` には監査結果・計画・試作分の件数が入る。内容の重複、原典の正しさ、出題条件の十分性は機械検査では確定しない。
- 番号のない章は集計外として表示する。鉄骨の再編試作には[章内限定の --rebuild](structure.md)が使える。鉄骨の追加・既存問の改訂では差分の自動追加を使わず、別の作業コピーに必要な台帳一式をそろえ、プロジェクトの検証・出力コマンドを使う。
- 既存の出力先には書き込まない。試作を渡すときは必要な成果物を指定先またはGit管理外の `tmp/outputs/` にまとめ、購入資料の本文や個人の学習記録は除く。

## 個人版への反映

スキルの更新を個人版にも反映するときは、リポジトリのルートで正本と配布先の差分を確認する。手順書・スクリプト・設定を一緒に反映する。配布先だけにあるファイルは削除しない。

```sh
SKILL="$PWD/.agents/skills/architect-questions"
PERSONAL="${CODEX_HOME:-$HOME/.codex}/skills/architect-questions"
rsync -rtcin --exclude='__pycache__/' --exclude='*.pyc' "$SKILL/" "$PERSONAL/"
```

差分を確認したら `-rtcin` を `-rtci` に替えてコピーし、もう一度 `-rtcin` で転送対象が残っていないことを確かめる。同じ試作を両方の `review.py` に渡し、出力先を分けて `export.json` の学習IDと設問図を含む成果物を照合する。
