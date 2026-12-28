# 鉄骨関連の公式出題照合（2017–2026）

以下は2026年10月6日時点の照合記録。対象は一級建築士の学科 IV（構造）にある鉄骨関連の学習論点であり、学科 IV 全範囲や合格を保証するものではない。

## K6-R4 の変更点

2026年12月28日、[設問別の対応](../../data/principles/steel/exam-coverage.yaml)を150問に合わせて再点検した。以下の表の「265」は旧版で解説まで含めて数えた対象数。新版で設問の正誤を決める条件まで一致するのは194件、周辺の内容を扱うのは68件、未対応は3件。比較方法と学習記録の扱いは[改訂記録](steel-k6-r4.md)を参照。

## 旧版の調査結果

公式問題 10 年分の各 30 問・全 4 肢、合計 300 問・1,200 肢をテキストで確認した。鉄骨関連を含む 86 問から 265 件の学習論点を記録し、既存カードと補完カードの設問・結論・条件への意味上の対応を確認した。独立した 265 個の小テストを作ったという意味ではなく、カードの解説・適用条件で対応する論点も含む。

現在の対応は [exam-coverage.yaml](../../data/principles/steel/exam-coverage.yaml)。年度、問題番号、PDF ページ、冊子ページ、関連する肢、独自の論点要約、問題形式、対応カードコード、検証メモを記録している。転載を避けるため、問題文・選択肢・原図・正答一覧そのものは保存していない。

| 年度 | 鉄骨関連を含む問題 | 前提力学の参照枠 | その他の対象外 | 対応確認した論点 |
| --- | ---: | ---: | ---: | ---: |
| 2017 | 9 | 6 | 15 | 31 |
| 2018 | 9 | 6 | 15 | 26 |
| 2019 | 7 | 6 | 17 | 27 |
| 2020 | 7 | 6 | 17 | 24 |
| 2021 | 10 | 6 | 14 | 26 |
| 2022 | 9 | 7 | 14 | 25 |
| 2023 | 10 | 6 | 14 | 26 |
| 2024 | 7 | 6 | 17 | 26 |
| 2025 | 10 | 6 | 14 | 29 |
| 2026 | 8 | 7 | 15 | 25 |
| 合計 | 86 | 62 | 152 | 265 |

図から履歴曲線を選ぶ 2023 年 No.18 は、全 4 肢を確認した一つの図識別課題として数える。したがって「265」は肢数・問題数・カード数と同じではない。関連問題内の非鉄骨肢も除外理由を記録した。

## 範囲と判定方法

鉄骨の部材・接合・柱脚・耐火だけでなく、鋼材の材料規格、耐震計算ルート、冷間成形角形鋼管、鋼材ダンパー、合成梁、CFT、SRC、RC と S の混合架構、鋼管杭の腐食、鋼材製造の環境負荷までを含めた。SRC 全体などを無制限に拡張せず、公式試験の鉄骨との接点に対応する。

一般構造力学の応力図・断面性能・座屈・振動など 62 問は、鉄骨を理解する前提分野として記録した。これらを鉄骨固有の対応率の分母から外している。木造・RC・PC・一般的な免震装置等の固有事項だけの問題は対象外とし、各問題に理由を残した。将来これらを学べるサイトに拡張する場合は別の対応表が必要となる。

照合は単語や見出しの一致ではなく、対象材料、板厚、長期・短期、許容・終局、架構形式、破壊機構、規定の適用条件を比較した。初回の候補対応 128 件、内容不足 133 件、図・計算形式不足 4 件を分け、補完後に意味を再確認した。過去の候補時点の公開状態は `candidate_editorial_status_at_audit` に履歴として残るため、現在の公開可否を表すフィールドとして使用しない。

図・表のある全ページを目視確認したとはしていない。学科 IV 全問はテキストで範囲を選別し、履歴図、補完の根拠に必要な表・図などを個別に目視した。力学の前提分野の図解演習を全て実装したという判定ではない。

## 補完した内容

補完は [39-exam-supplement.yaml](../../data/principles/steel/39-exam-supplement.yaml) の 95 カードに整理した。主な追加は次のとおり。

- 材料規格: SN の A/B/C、降伏点レンジと板厚、BCR/BCP、TMCP、SUS、シャルピー、化学成分、方向による性質。
- 耐震計算: ルートの適用条件・確認項目、冷間成形柱の応力割増し・柱梁耐力比・局部崩壊、Ds と部材種別。
- 制振: ダンパーと主架構の役割分担、取付部の剛性・変形、疲労、配置、残留変形。
- 合成・混合構造: スタッド、合成梁の圧縮フランジ、CFT の局部座屈・拘束・耐火・力伝達、SRC の累加と柱脚、RC 柱 S 梁・RC コア。

「ダンパー支持部モデル」は取付部剛性のカードへ統合し、支持部変形を引く独自数値例で問う。「圧縮材の中間補剛力」は既存の補剛強度・剛性カードへ統合した。未公開カードの段階で整理したため、この 2 件に公開コード移行はない。

同じ見出しでも不足していた説明を補った例は、SN400B の板厚別 F、ルート1-2の剛性率・層間変形角と偏心率の違い、BCR と BCP の割増し係数の大小、CFT の剛性とコンクリート拘束による強度、SUS の耐食・耐火、天然ゴム系免震の不足する減衰、筋かい付き架構の Ds 比較である。

既存カードにも、通しダイアフラムの板厚内部に梁フランジを納める条件、降伏比と塑性化領域の関係を補った。履歴図は公式原図を複製せず、ラーメンと筋かい、細長比の異なる筋かいを比べる自作 2 図を使用する。降伏比と摩擦接合の必要本数も、数値を変えた独自設問で確認する。

## 2026年10月の配置と学習順

補完95件を骨格10件、標準60件、発展25件に配置した。新しい小項目には骨格の代表を一問ずつ置き、数値の細部や条件付きの例外は主に標準と発展に置いた。

| 小項目 | 代表 | 狙い |
| --- | --- | --- |
| 鋼材の種別・材料規格 | `SN-C-THICKNESS` | 用途に応じた材料種別選択を、板厚方向性能から学ぶ |
| 構造計算ルート・耐震規定 | `ROUTE1-CO` | ルート1の地震力割増しを計算ルートの入口にする |
| 冷間成形角形鋼管の設計 | `COLD-ROUTE1` | 通常のルートの地震力割増しと冷間成形柱の追加確認を区別する |
| 合成梁・合成床 | `COMPOSITE-STUD` | 鉄骨と床スラブが一体で働く力の伝達を押さえる |
| CFT柱 | `CFT-BUCKLING` | 充填コンクリートが鋼管の局部座屈を抑える機構を押さえる |
| SRC部材・柱脚 | `SRC-BENDING` | 鉄骨とRCの抵抗を累加する基本形を押さえる |
| 混構造の力の伝達 | `MIXED-RC-S-TRANSFER` | 異種部材の境界でも力を確実に伝える原則を押さえる |
| 鋼材ダンパー・制振 | `DAMPER-PLASTICITY` | 繰返し塑性変形によるエネルギー吸収を入口にする |
| 振動特性・耐震改修 | `STEEL-PERIOD` | 鉄骨造の略算周期の扱いと精算の違いを押さえる |
| 鋼材の環境負荷 | `EAF-CARBON` | 必要性能と製造段階の環境負荷を分けて評価する |

補完カードは単独で判断できる形にし、当時の95件の `prerequisites` は空にした。以下は、先に確認すると理解しやすい基礎カードの組み合わせ。

| 補完カード群 | 先に確認するとよい既存・基礎カード |
| --- | --- |
| SN490-F40・SN-THICKNESS-F・SUS-F | `structure.steel.f-value-definition` |
| SN-YIELD-RANGE・BCR-YIELD-RATIO | `structure.steel.yield-ratio-smaller-preferred` |
| CFT-BUCKLING・CFT-WIDTH-THICKNESS | `structure.steel.member-local-buckling-width-thickness` |
| ROUTE-BRACE-END・COLD-ROUTE2-RATIO | `structure.steel.brace-capacity-design-joint-overstrength`（先行降伏と接合部破断の区別） |
| DAMPER-CONNECTION・DAMPER-FATIGUE | `structure.steel.exam-damper-plasticity` |
| COMPOSITE-FULL・COMPOSITE-STUD-FORCE | `structure.steel.exam-composite-stud` |
| SRC-SHEAR・SRC-EMBEDDED-MIN | `structure.steel.exam-src-bending`（累加の対象を区別する入口） |

現在の配置は [分類](../../data/principles/steel/taxonomy.yaml) と [導入層](../../data/principles/steel/coverage-tiers.yaml) を参照する。 [補完95件の当時の対応表](https://github.com/8pockets/first-class-architect/blob/4b7a59d704eeda81093e886ef0998c8b77828a2b/docs/research/steel-exam-supplement-mapping.md#95-件の対応表)

## 根拠と年度差

出題範囲の一次資料は [JAEIC 公式問題一覧](https://www.jaeic.or.jp/shiken/1k/1k-mondai.html)。各取得 PDF の SHA-256 と確認日は YAML に保存している。

| 年度 | 公式 PDF |
| --- | --- |
| 2017 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2017-1st-gakka4_5.pdf) |
| 2018 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2018-1st-gakka4_5.pdf) |
| 2019 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2019-1st-gakka4_5.pdf) |
| 2020 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2020-1st-gakka4_5.pdf) |
| 2021 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2021-1st-gakka4_5.pdf) |
| 2022 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2022-1st-gakka4_5.pdf) |
| 2023 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2023-1st-gakka4_5.pdf) |
| 2024 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2024-1st-gakka4_5.pdf) |
| 2025 | [学科 IV・V](https://www.jaeic.or.jp/assets/pdf/shiken/1k/1k-mondai/1k-2025-1st-gakka4_5.pdf) |
| 2026 | [学科 IV・V](https://www.jaeic.or.jp/.assets/1k-2026-1st-gakka4_5.pdf) |

内容の説明・成立条件は、学習者所有の「2026_構造_文章問題.pdf」も実際に確認した。509 ページ、SHA-256 `33b77550756a6994fe07ab653aaf4ab046c08765c980a62f7f555eea2cda0ec8`。鉄骨章の PDF P158–215 以外を根拠にするカードは、`study_material` の参照に実際の PDF ページを示す。別章の記述を P158 等に付け替えたり、所有教材を公的な規格本文として扱ったりしない。教材本文・図はサイトへ転載しない。

2026 年の追加論点のうち、鋼種と疲労強さ、高温引張強さと F、パネルの早期降伏と骨組剛性、電炉材の製造段階の環境負荷は、[公式問題](https://www.jaeic.or.jp/.assets/1k-2026-1st-gakka4_5.pdf)と[公式正答肢](https://www.jaeic.or.jp/.assets/1k-2026-1st-gokakukijun.pdf)を対にして確認した規定・判断として掲載する。その資料が説明していない因果機構を推測で補わない。

2025 年施行のルート1-3は、[国土交通省の技術的助言](https://www.mlit.go.jp/common/001877517.pdf)の PDF P34（本文 P10、第8・1(1)）も確認した。高さ16m以下等の規模、Co=0.2による層間変形角1/200以下・1/120への緩和不可を、旧ルート1-1・1-2と分けて扱う。SN490B の降伏点上限は、形鋼ウェブ厚の例外があるため、数値設問を鋼板に限定した。[製造者の適用注記](https://www.shapes.nipponsteel.com/product/spec-manufacturing/)も確認に使用した。

## 維持管理

`load_exam_coverage` により、10 年の取得資料、300 問の重複・欠落、全肢選別、265 論点と集計、対応先の存在・公開状態、数値設問、図の実体を検証する。対応する161カードの内容ハッシュを `verified_card_revisions` に固定し、結論・条件・問題・図・根拠が変わったまま過去の照合結果を使うことも拒否する。ただし機械検査は説明の技術的正しさを証明しない。カードを変更するときは、対応する `verified_cards` と `verification_note` を再確認した後にスナップショットを更新する。

新年度では新しい問題・法令変更を追加照合する。回答履歴から連続誤答の多い論点が分かった場合は、数を増やす前に、条件が曖昧な問い・正答を推測できる選択肢・一つのカードに詰め込みすぎた説明を見直す。図計算への適用と一般構造力学の前提学習は、この鉄骨範囲の対応数とは別に評価する。
