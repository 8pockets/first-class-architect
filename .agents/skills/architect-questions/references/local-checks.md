# ローカル検証

リポジトリのルートで実行する。Python 3.11以上とPyYAMLを使い、一時ファイルは毎回新しい場所に作る。

```sh
SKILL="$PWD/.agents/skills/architect-questions"
WORK="$(mktemp -d)"
uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" --out "$WORK/audit" --cue のみ --cue 一律
```

`report.json` の `existing` が既存問題の結果。問題番号のある章を対象に、同じ設問文（幅・空白を正規化）、片側だけに特定語を含む問題、解説の句読点を点検する。点検語は「だけ」を標準に、`--cue` で増やせる。語を含む側が誤答だった割合の分母はその語が片側にある問題数。全体の正答率とは別。重複候補は意味と条件も読む。

## 正答を伏せた再判定

```sh
uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" --out "$WORK/blind" \
  --blind 'K6-R3 Q073' 'K6-R3 Q191' 'K7-R1 Q001'
```

- 問題一覧A列の版と番号を一組ずつ指定する。`--blind` に番号を付けなければ番号付きの全問を出力する。試作には `--draft` を使い、既存問題とは出力先を分ける。
- どちらも `questions.md` と設問図だけで解き、作問者は `answer-checks.md` に各肢の理由、境界・反例、原典との照合結果と採否を記入する。表は空欄で生成される。スクリプトは正答が一つに決まるかまでは判定しない。判定前は正答や手掛かりを含む `report.json` や試作の `export.json` を見せない。
- 改題時は[改訂前後の照合](explanations.md#改訂前後の照合)で使う問題一覧と復習データを前後で保存する。対象外の差分を除き、対象の設問・両肢・正答・解説・出典を再判定表と照合する。条件を直した後は新たに出力して解き直す。過去問との対応、優先度、前提も再点検する。学習版を引き継ぐのは知識・判断・正答が同じ場合に限り、ID別に実際の出力を確かめる。

## 前提関係と新規導入順

Node.js 22.12以上でブラウザと同じ選定処理を実行する。`review.py` の `report.json` で `study_order` を章ごとに読む。`questions` は点検した問題数、`with_prerequisites` は明示した前提のある問題数、`links` は関係数。`order_checked` が真なら、章全体の連番と前提の先行を照合済み。`high_in_first_50` は新規50問目までに含まれるS・Aの数、`last_high` は最後のS・Aが現れる位置。未評価の試作では順番を確定しない。

正式登録前には `node --test tests/study-session.test.mjs tests/study-ui.test.mjs` と `uv run --locked python -m pytest tests/test_question_sheet.py` も実行する。前提が残り枠を使い切ったときの繰り越し、下層のない小項目、当日の解説閲覧、復習の優先、保存済みセットの順番を確認する。前提のある問題数や関係数が変わる場合は根拠を見直して回帰テストも更新する。

## 本試験知識表の索引

Poppler の `pdftotext` があるとき、`PDF` に指定されたローカル教材の絶対パスを設定して実行する。例は2026年版のRC造の章別PDF。ページや件数を別の版に流用しない。

```sh
uv run --locked python "$SKILL/scripts/index_material.py" "$PDF" --subject 構造 --pages 16 18 --topic 床スラブ --expect 13 > "$WORK/index.json"
```

- 5桁コード、大項目、小項目が同じ行で始まる表に限る。`--topic` は小項目欄の先頭行の表記と照合する。省略すると指定範囲にある全項目の候補を拾う。行数を別に確認したら `--expect` で照合する。
- PDFのページは1始まりで両端を含む。SHA-256、科目、所在、原典コードを残す。表の範囲・件数・元号・科目は原典で確認する。先頭の年度2桁の解釈は[教材発行元の説明](https://5569et.com/news200816-faq2/)も参照。コードの重複があれば掲載位置を読み比べる。別の科目や異なる版を同じ索引に入れない。

## 判断と出典の対応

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
- 試作する判断だけに `item` を置き、差分内の問題の `id` とそろえる。見送りや未確認なら省略し、`rationale` に理由を書く。コードの件数と判断の件数は別に集計する。
- `report.json` の `plan.judgments[].years` は作問用出典の年度候補。初見用は含めない。試験対策の優先度を検討するときは、別に生成される `priority.yaml` を使い、[本試験の照合と年度集計](exam-priority.md) を行う。`coverage` と出典の年度候補から直接出題の回数を推定しない。

## 試作の一覧出力

追加章の既存の番号付き台帳には、差分ファイル `draft.yaml` を使える。トップは `id`（章ID）、`question_edition`（現在の版）、`sections` の3キー。小項目は `id`、`title`、`principles` に新規問題だけを入れる。問題のキーと型は対象章の実データと `docs/principle-catalog.md` に従い、最大番号の次から仮採番する。各問の出典位置 `locator` に使用したコードを記し、初見用コードは記さない。

```sh
uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" \
  --index "$WORK/index.json" --plan "$WORK/plan.yaml" \
  --draft "$WORK/draft.yaml" --out "$WORK/trial"
```

- 計画のみ調べる場合は `--draft` を外す。5桁コードの索引を持たない教材は `--index` と `--plan` の両方を外し、対応と初見用の分離を手作業で照合する。この場合も `--draft` の全問が `priority.yaml` に入るので、公式問題の対応を別に調べて記入する。
- 読み取ったリポジトリの一時コピーで既存データを `principle_catalog validate` で検証する。候補を加えた章は共通出力で再検証し、既存行を照合して候補だけを `export.json` に保存する。見出しはA〜X、各行はA〜M。X列の学習IDは `learning_ids` にM列の問題IDをキーにして出す。解説画像はM列の問題IDと対応させて別に選定し、試作ではURL・出典記事・着目点をローカルに保存する。正式登録ではR〜W列の既存入力を保護する。前提は `prerequisites` に出す。N列は本登録先で計算し、O・Q列は試作後の採点を経て確定する。台帳のURLは未公開を示す `preview.invalid`。
- 本登録時は章全体の `export-question-sheet` を使う。P列は同じ章・版の直接の前提番号を `Q001、Q074` のように記入する。指定がない場合は空欄。Q列は `introduction_order` が示す全層・未着手の通し順を数値で入れる。復習と本人の履歴は含めない。変更した問以外の順位も照合し、保存後にM列のIDごとにP・Q列を再読する。
- 正式登録時は `data/principles/learning-priorities/<章ID>.yaml` に学習キーごとの `rank`、`basis`、`direct` を記す。採点結果の `learning_priority`、`priority_basis`、対象期間内に直接出題を確認したかを使う。全件検証後に本番用の正規出力を取り直す。O列は `priorities` をM列の問題IDで照合し、値とセルのメモを反映する。X列に同じ問題IDの学習IDを保存し、N列が同じ行のX列を参照していることを確認する。
- `questions.md` は正答なし。`question.figure` があるときは、設問用のSVGを同じフォルダに保存し、設問と選択肢の間から参照する。確認者にはこのMarkdownと参照先のSVGを同じフォルダに入れて渡し、図が表示されることを確認する。解説図・試算・解説画像は含めない。`report.json` には監査結果・計画・試作分の件数が入る。内容の重複、原典の正しさ、出題条件の十分性は機械検査では確定しない。
- 番号のない章は集計外として表示する。鉄骨は既存監査に対応。鉄骨の追加・新しい章・改訂は台帳の構造が異なるので、差分の自動追加は使わない。別の作業コピーに必要な台帳一式をそろえ、プロジェクトの検証・出力コマンドを使う。
- 既存の出力先には書き込まない。試作を渡すときは必要な成果物を指定先またはGit管理外の `tmp/outputs/` にまとめ、購入資料の本文や個人の学習記録は除く。

## 個人版への反映

スキルの更新を個人版にも反映するときは、リポジトリのルートで正本と配布先の差分を確認する。手順書・スクリプト・設定を一緒に反映する。配布先だけにあるファイルは削除しない。

```sh
SKILL="$PWD/.agents/skills/architect-questions"
PERSONAL="${CODEX_HOME:-$HOME/.codex}/skills/architect-questions"
rsync -rtcin --exclude='__pycache__/' --exclude='*.pyc' "$SKILL/" "$PERSONAL/"
```

差分を確認したら `-rtcin` を `-rtci` に替えてコピーし、もう一度 `-rtcin` で転送対象が残っていないことを確かめる。同じ試作を両方の `review.py` に渡し、出力先を分けて `export.json` の学習IDと設問図を含む成果物を照合する。
