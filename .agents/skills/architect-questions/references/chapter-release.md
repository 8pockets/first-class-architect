# 新章の作成と本番反映

入力は教材PDFのファイル名と学習サイトに表示するチャプター名。例は `$architect-questions 10_木質構造.pdf 木質構造`。この呼び出しには対象章のSheets登録、PR作成、mainへのマージ、本番確認を含む。途中で範囲を限定されたらその指定に従う。各工程の結果を次の工程に使い、計画の提示やPR作成だけで作業を終えない。

## 教材と登録先を特定する

古いチェックアウトで `principle_catalog/subjects.json` が見つからないときは、今の作業を保ったまま最新の対象版を別の作業場所に用意し、科目と資料を照合する。以下の `SKILL` は、一連の作業で読み始めた正本の絶対パスを使う。作業場所を移ったときに別の版へ戻さない。

1. 作業中の `first-class-architect` を使う。プロジェクト外からの呼び出しなら `~/Documents/first-class-architect` を探し、対象が `8pockets/first-class-architect` か確認する。ルートで `AGENTS.md`、`GLOSSARY.md`、`docs/principle-catalog.md`、`docs/setup.md` の本番運用と `.github/workflows/ci.yml` を確認する。以下の `PDF` は指定されたファイル名に置き換える。

   ```sh
   set -eu
   SKILL="$PWD/.agents/skills/architect-questions"
   WORK="$(mktemp -d)"
   TRIAL="$WORK/trial"
   PDF='10_木質構造.pdf'
   uv run --locked python "$SKILL/scripts/index_material.py" "$PDF" --inspect > "$WORK/source.json"
   ```

2. ファイル名だけなら `principle_catalog/subjects.json` の各科目の教材フォルダ、その親の通し版、作業ディレクトリから同名のPDFを探す。明示パスは指定先だけを使う。見つからなければ添付や指定教材フォルダ内の移動先も調べる。`--inspect` の `catalog_subject` は掲載候補。章扉と目次を読み、章名・科目・版・章番号と照合する。候補が絞れない場合や指定と内容が矛盾する場合は該当点だけ確認する。以降は特定した絶対パスを使い、索引のSHA-256を照合する。教材、抜粋、絶対パス、調査表はGit・Sheets・PRに載せない。
3. 対象リポジトリ、最新の `origin/main`、作業中の差分、同じ章のPR・公開状況を確認する。新章は最新のmainから専用ブランチを用意し、無関係な変更があれば別のworktreeで進める。作業先を移っても `SKILL` にはこの手順書と同じ版の絶対パスを保ち、`--repo` には新章を作る作業先を指定する。既存章のYAML、問題版、公開済み学習IDと版を比較用に控える。
4. 表示名には指定の章名を使う。`rc.yaml` を見本に短い英小文字の固定ID、既存章に続く `order`、教材の章番号に対応する初版を決める。例は `timber`、`K10-R1`、`K10-R1 Q001`。施工は章IDに `construction-` を付け、版は `C1-R1` から始める。先頭0を落とすのは章番号だけ。章ID、章コード、同名・別名の既存章、問題一覧タブの競合を調べる。既存章を上書きしたり別IDで二重登録したりしない。同じ依頼の再開なら確認できた差分から続ける。

## 全ページから作問し、公開する問題を確定する

構造は[一章ずつの手順](structure.md)で範囲を決める。構造の新章・追加では初回と再試作の両方に根拠表を使う。[演習と補足の選定・TAC記事と画像の照合](structure-memory.md)は必須。比較項目を章内に絞り、採用分だけ執筆する。下のコマンドでは構造の場合にだけ `$WORK/scope.yaml` を用意する。

[章の出題範囲と一問ずつの採否](selection.md)を先に読む。候補表作成時と試作後の2回、独立して解く判断と解説で学ぶ内容を分ける。直近10年度は同科目の対象出題から逆にも照合し、その前の10年度で補足する。保留・暫定評価の再調査、指摘の修正、再検査までを初回作業に含める。

1. [作問手順](../SKILL.md)の原典確認と出題表作成を行う。本試験知識表、解説、脚注、図表、計算・演習を含む全ページを調べ、公式過去問、法令・規準と必要な補足資料を照合する。ページごとに調査済み・未確認を残す。対象範囲の既存問と判断単位で突き合わせ、既出の問題ID、解説のみ、未出題、初見確認用、保留理由を記録する。構造は他章と比較しない。他科目では同じ科目の別章にある同じ判断を二重に作らない。条件を変えると別の判断になる場合は違いを明記する。
2. [全候補の固定IDと判断名](selection.md#作問前の候補表を固定する)を作問前に `$WORK/candidates.yaml` に保存する。問数は独立した判断とその前提から決める。既出の判断、同じ式への代入、解説で足りる例を整理し、試作する全問を自作する。設問単独で解ける2択、結論・理由・成立条件、誤解しやすい点と覚え方、出典の版・ページ・該当コードをそろえる。原文・原図は転載しない。初学者が力や変化を追える自作図、必要な操作例を用意し、外部の参考画像は出典と着目点を別に整理する。小項目、骨格・標準・発展、同じ章の直接の前提を決める。
3. [試作の一覧出力](local-checks.md#試作の一覧出力)に従い、台帳外の `$WORK/draft.yaml` に新章全体を置く。5桁コードの索引と出題計画が全問に対応するときは `--index` と `--plan` も渡す。解説由来などコードのない問が混在する場合は索引と計画の照合を別に行い、採否表にその計画のパスを記す。どちらの方法でも全候補の表を渡す。

   ```sh
   set -eu
   set --
   if test -f "$WORK/scope.yaml"; then
     set -- --scope "$WORK/scope.yaml" --material "$PDF"
   fi
   uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" "$@" \
     --candidates "$WORK/candidates.yaml" --draft "$WORK/draft.yaml" --out "$TRIAL"
   ```

4. [監査の分担](selection.md#作問担当と監査担当を分ける)に従い、正答・出題範囲・教材を独立して点検する。[正答を伏せた再判定](local-checks.md#正答を伏せた再判定)で全問のA・Bの仮判定、理由、境界・反例と検算を記録後、原典・登録正答と照合する。作問者本人は自己点検と明示する。その後に作問者用プレビューを開き、別工程で[解説の品質監査](lesson-audit.md)の7項目と実画面を全問個別に点検し、`lesson_audit.py` で集計する。指摘を直して再検証する。出典不足、正答が一つに定まらない問、未合格の問は公開対象から外し、前提・番号・関連リンクを再確認する。採用問がなければ空の章は作らない。
5. `$TRIAL` 内の `draft.yaml`、`export.json`、`questions.md`、設問図、プレビュー、`comparison.json` と `report.json` は試作時の控えとして変更しない。採用する各問の `answer-checks.md` の最終欄には「採用 A 原典の位置と照合結果」のように採否・確定した正答記号・根拠を空白で区切って書く。
6. 修正・除外したら作業用の `$WORK/draft.yaml` を直し、以下の手順で再試作する。初回に使った `--index`・`--plan` は必要な更新を行い、再指定する。候補表は追加だけを認める。外した候補は「その他」の行き先を確定する。正式登録後の再試作には、新章を追加する前の作業コピーを `--repo` に渡す。変更のない問だけ元の個別記録を学習IDで引き継ぎ、番号・前提・関連先も点検する。新規・変更問は両肢の再判定と解説監査をやり直し、採用問だけの最終版で全問合格を確認する。

   ```sh
   set -eu
   PREVIOUS="$TRIAL"
   TRIAL="$(mktemp -d "$WORK/review.XXXXXXXX")/trial"
   set --
   if test -f "$WORK/scope.yaml"; then
     set -- --scope "$WORK/scope.yaml" --material "$PDF"
   fi
   uv run --locked python "$SKILL/scripts/review.py" --repo "$PWD" "$@" \
     --previous-trial "$PREVIOUS" --candidates "$WORK/candidates.yaml" \
     --draft "$WORK/draft.yaml" --out "$TRIAL"
   ```

7. [学習優先度](exam-priority.md)に従い、最終試作の `$TRIAL/priority.yaml` を評価して `--require-all` と年度別検証付きの集計結果を同じフォルダの `priority.json` に保存する。初見用があれば同一科目の計画を `--reserve-plan` で照合する。採用IDと判定・監査・優先度のIDを突き合わせる。
8. 構造は暗記項目ごとに設問・両肢、解説先、解答後の画像と拡大表示を再確認し、`selection.yaml` の参考画像監査を埋める。完成した設問・両肢を比較対象（構造は対象章のみ）と照合し、[採否表](selection.md#採否表への記入)を仕上げる。外した候補の行き先と、採用した全問の必要性を点検する。未合格の監査担当や重要な判断の不足があれば章全体の登録を止め、調べ直して手順6へ戻る。下の検査を通し、未解決の重要な不足がないことを確認する。

   ```sh
   set -eu
   uv run --locked python "$SKILL/scripts/selection.py" "$TRIAL"
   ```

9. 最終試作と同じ章全体を `data/principles/chapters/<章ID>.yaml`、全学習IDの評価を `data/principles/learning-priorities/<章ID>.yaml` に登録する。構造は試作の演習区分と小セットから `data/principles/chapters/learning-plans/<章ID>/learning-plan.yaml` を作る。版・全問の学習ID・出典名とページ数・用語・補足・採点外の確認を含め、対応する自作画像も同じ階層の reference/ に登録する。試作の全層順・苦手別の各IDが正式なQ列と公開データに一致するかを `check_chapter.py` で検査する。既存問のID・学習版・履歴を保つ。

## 検証して掲載する

1. `docs/principle-catalog.md` と `docs/setup.md` に従って検証、テスト、ビルド、モックでの受け入れ確認を行う。既存の章名や総数を固定したテストは検証内容を保って新章にも対応させる。TOP、共通の問題カード、図解・操作例、回答と保存、章をまたぐ途中再開を試す。本番で回答や学習記録を書き込まない。以下の `CHAPTER` は決定したIDを使う。

   ```sh
   set -eu
   CHAPTER=timber
   BASE=https://architect-study.8pockets.workers.dev/
   uv run --locked python -m principle_catalog validate
   uv run --locked python -m pytest -m "not fixed_catalog"
   # 固定教材専用の検査は .github/workflows/regression.yml の独立ジョブで確認する。
   # 手元で再現する場合も別の一時コピーだけを固定教材に差し替える。
   uv run --locked python -m principle_catalog build --target workers --base-url "$BASE"
   uv run --locked python "$SKILL/scripts/check_records.py" --chapter "$CHAPTER"
   uv run --locked python -m principle_catalog export-question-sheet --chapter "$CHAPTER" \
     --base-url "$BASE" > "$WORK/export.json"
   uv run --locked python "$SKILL/scripts/check_chapter.py" --chapter "$CHAPTER" --base-url "$BASE" \
     --trial "$TRIAL" --export "$WORK/export.json" --reviews _site-worker/assets/review-items.json
   ```

2. 外部書き込みの直前に、依頼範囲、操作権限、反映先と対象差分が一致することを確認する。`docs/principle-catalog.md` の「Google Sheetsへの保存と照合」に従い、利用可能なSheets連携で [科目に対応する非公開ブック](../../../../docs/setup.md#本番ブックのタブ名) の「章のタイトル＋の問題一覧」に正式出力を保存する。`export-question-sheet` は出力のみ。試作のJSONは使わない。A:Xの24列、M列の問題IDとX列の学習IDを照合する。N列の理解メモの式・保護・入力規則、L列のリンク先、O列のメモ、P・Q列、R:Wの画像・出典・着目点も確認し、手入力と既存行を保つ。学習記録や他章のタブには書き込まない。改訂を含む場合は[旧問の保存と検証](records.md)を適用し、「旧問題保管」と章別タブを照合する。
3. 構造は公開できる画像と出典・着目点の組を問題IDで照合し、該当するR〜W列に保存する。ローカル試作のSVGは自動では登録されない。保存先から見出し付きA:Xを未整形の値で読み直す。照合用のローカルコピーだけでデータ行のN列を空文字にし、二次元配列または `values` 付きJSONを一時領域の `$WORK/sheet.json` に置く。上の `check_chapter.py` に `--sheet "$WORK/sheet.json"` を加えて全行をM列で照合する。値の検査対象はA:M・O:Q・X。数式・保護・リンク先・メモ・画像は別途再読して確認する。不一致や未検証のままマージしない。
4. 新章の変更だけをコミット・pushし、対象リポジトリのmain宛てにPRを作成する。最新のPR差分と `validate` の成功を確認してマージする。マージ先の `Validate principle catalog` で `validate` と `deploy-production` の完了、実際の配信と疎通検証を確認する。新しいmainが先行するとジョブが成功しても配信を省略するため、その場合は変更を含む後続の配信を追う。
5. 配信された版と同じビルドを基準に、GETでTOP、新章のURL・固定リンク、既存章、`/api/v1/health` の200、未ログインの `/api/v1/steel/state` の401を確認する。章のHTMLと設問・正答・解説・出典を照合し、登録した画像はキャッシュ更新後の `/api/v1/explanation-images/<章ID>` と画面で確認する。既存学習IDと版が維持されていることを確認する。Sheetsの最新値で `$WORK/sheet.json` を作り直し、本番の公開データと突き合わせる。

   ```sh
   set -eu
   LIVE="$(mktemp -d "$WORK/published.XXXXXXXX")"
   mkdir -p "$LIVE/assets" "$LIVE/chapters/$CHAPTER"
   curl -fsS "${BASE}assets/review-items.json" -o "$LIVE/assets/review-items.json"
   curl -fsS "$BASE" -o "$LIVE/index.html"
   case "$CHAPTER" in
     construction-*|planning-*|environment-*|law-*)
       SUBDIR="subjects/${CHAPTER%%-*}"
       mkdir -p "$LIVE/$SUBDIR"
       curl -fsS "${BASE}${SUBDIR}/" -o "$LIVE/$SUBDIR/index.html" ;;
   esac
   curl -fsS "${BASE}chapters/$CHAPTER/" -o "$LIVE/chapters/$CHAPTER/index.html"
   uv run --locked python -c 'import json, sys; print(*json.load(open(sys.argv[1]))["prior"], sep="\n")' \
     "$TRIAL/comparison.json" > "$LIVE/peers.txt"
   while IFS= read -r PEER; do
     case "$PEER" in
       "") continue ;;
       *[!a-z0-9-]*) exit 1 ;;
     esac
     mkdir -p "$LIVE/chapters/$PEER"
     curl -fsS "${BASE}chapters/$PEER/" -o "$LIVE/chapters/$PEER/index.html"
   done < "$LIVE/peers.txt"
   uv run --locked python "$SKILL/scripts/check_chapter.py" --chapter "$CHAPTER" --base-url "$BASE" \
     --trial "$TRIAL" --export "$WORK/export.json" --reviews _site-worker/assets/review-items.json \
     --sheet "$WORK/sheet.json" --published "$LIVE/assets/review-items.json"
   ```

   各ブロックは同じシェルで上から実行する。別のシェルで再開するときは作業先と変数を復元する。途中で失敗したら後続の照合・登録・マージに進まない。再取得時は毎回新しい `LIVE` を作り、比較対象の章HTMLも含めてすべて取り直す。比較後に既存の設問・両肢・設問図が変わったら、新しい版で比較対象の重複を照合し直す。照合では試作と正式YAML、全問の採否・監査・優先度、画面の正答・重要度・前提・導入層、TOPから再計算したQ列、配信された各カードの本文・図とビルドの一致を確認する。

## 再開と完了報告

- 失敗したら原因を特定し、対象範囲内で修正・再検証する。通信断・再実行時は保存済みのM・X列、PR・マージ先・配信先を読み直し、未反映の差分だけを進める。既存タブやPRを重複作成しない。修正で出力が変わればSheetsも再照合する。
- アクセス不足、解消できない競合、既存章の移行など本人の判断が必要な箇所だけ確認する。独立して進められる作業を終え、未完了の工程・現状・再開点を残す。失敗した検証の省略、強制マージ、他の変更の巻き戻しはしない。
- 日本語で章のURL、教材名と調査範囲、採用総数、小項目別・導入層別・優先度別の件数、既出・保留と理由、採用・統合・解説移動・保留の件数と代表例、直接出題の追加と外れた判断、各監査の方法と結果、テスト、Sheetsの保存・照合件数と差分、PRと配信結果を報告する。構造は初回・追加・苦手別・補足別の件数、暗記項目の直接・補足・章外・未確認、掲載画像と実際の表示も報告する。本番画面とSheetsの両方で確認できた範囲を明記する。


## 再編した構造章を公開後に解説だけ修正する場合

設問、設問図、両肢、正答、問う判断が同じでも、本文を変えると学習版が更新される。公開後に解いた人の記録を維持するため、変更前の配信を上記の手順で別の保存先に取得する。判断の同一性を個別に確かめ、対象の学習IDだけに[解説改訂時の学習版](../../../../docs/principle-catalog.md)を設定する。

修正後の再試作と再監査を行い、ビルドと配信の両方の `check_chapter.py --rebuild` に `--lesson-base "$BEFORE/assets/review-items.json"` を追加する。`BEFORE` には修正前の同じ問題版のTOP、章HTML、公開一覧をそろえる。問題番号、学習ID、学習版、設問、設問図、両肢、正答、順序が一致しない場合は解説のみの変更として扱わない。旧問題版の削除を伴う再編の初回公開には使わない。
