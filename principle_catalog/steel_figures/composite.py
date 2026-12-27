"""Answer diagrams for steel composite."""

from principle_catalog.diagram_shapes import (
    AMBER,
    BLUE,
    CONCRETE,
    GRAY,
    INK,
    ORANGE,
    PAPER,
    PLATE,
    RED,
    arrow,
    dot,
    label,
    path,
    rect,
)

from .common import (
    anchors,
    axes,
    beam,
    column,
    compare,
    dimension,
    guide,
    pull,
    section,
    slab,
)


def crane(load):
    return (
        path("M5 51H47M113 51H155", INK, 4)
        + dot(24, 43, 7)
        + dot(136, 43, 7)
        + rect(12, 17, 136, 18, PLATE)
        + path("M80 35V74", INK, 2)
        + rect(56, 74, 48, 28, load, GRAY)
    )


def deck_floor(top, bottom):
    return (
        rect(8, 6, 144, 20, CONCRETE, GRAY)
        + path("M8 26h13l6 9h19l6 -9h12l6 9h20l6 -9h12l6 9h19l6 -9h13", top, 4, CONCRETE)
        + section(80, 70, 60, 56, color=bottom)
    )


def test_points():
    values = [(76, 540, "室温"), (151, 596, "300℃"), (226, 485, "400℃"), (301, 311, "500℃")]
    return "".join(
        dot(x, 157 - (v - 250) * 0.32, 4, BLUE, BLUE)
        + label(x if v > 325 else x - 37, 145 - (v - 250) * 0.32 if v > 325 else 151, str(v), BLUE)
        + label(x, 179, t, INK, 12)
        for x, v, t in values
    )


def reinforced():
    return rect(18, 5, 124, 102, CONCRETE, GRAY) + "".join(dot(x, y, 4) for x in (32, 128) for y in (18, 94))


def concrete_frame():
    return (
        rect(9, 18, 142, 74, CONCRETE, GRAY)
        + rect(24, 30, 112, 49, PLATE)
        + path("M24 31H136M24 78H136", INK, 5)
    )


def buried():
    return (
        rect(5, 47, 150, 62, CONCRETE, GRAY)
        + rect(34, 1, 92, 46, CONCRETE, GRAY)
        + path("M45 6V97M115 6V97", INK, 3)
        + rect(69, 0, 22, 95)
        + path("M57 60H103M57 83H103", INK, 4)
    )


def floor_shear(held):
    start = 23 if held else 46
    return (
        path("M9 89H151", INK, 8)
        + path(f"M46 24H144L{start + 98} 84H{start}Z", INK, 2, CONCRETE)
        + guide("M23 84V24H121V84")
        + arrow(47, 12, 119, 12, RED)
        + (
            arrow(119, 105, 47, 105, BLUE) + "".join(dot(x, 85, 4, AMBER, ORANGE) for x in (32, 72, 112))
            if held
            else arrow(23, 74, 45, 74, ORANGE)
        )
    )


def src_column(solid):
    web = (
        rect(35, 21, 90, 72, PLATE, BLUE)
        if solid
        else "".join(
            rect(29, y - 5, 102, 10, PLATE, BLUE) + dot(35, y, 3, AMBER) + dot(125, y, 3, AMBER)
            for y in (25, 57, 89)
        )
    )
    return (
        path("M35 18V99M125 18V99", INK, 10) + web + arrow(32, 7, 121, 7, RED) + path("M14 102H146", INK, 5)
    )


FIGURES = {
    "fire-coat": (
        "同じ火熱を受けた鋼材の温度を比べる。被覆があると同じ温度に届く時刻が遅くなる。",
        (
            axes("鋼材温度", "加熱時間")
            + path("M32 150Q87 37 326 33", RED, 3)
            + path("M32 150C138 150 177 78 326 52", BLUE, 3)
            + guide("M32 89H335M88 89V162M203 89V162")
            + label(130, 45, "被覆なし", RED)
            + label(279, 105, "被覆あり", BLUE)
            + arrow(88, 139, 203, 139, ORANGE)
            + label(131, 195, "同じ火熱での模式図", INK, 13)
        ),
    ),
    "heated-beam": (
        "両端を支えた梁の中央に同じ力を加える。加熱後に鋼が軟らかくなると、燃えていなくてもたわみが大きくなる。",
        (
            compare(
                "加熱前",
                "高温になった後",
                beam(6),
                beam(38) + "".join(arrow(x, 107, x, 83, ORANGE) for x in (47, 80, 113)),
                "たわみが小さい",
                "たわみが増える",
                "支えと荷重は同じ。加熱による変化を誇張",
            )
        ),
    ),
    "hot-yield": (
        "熱膨張を除いた応力度とひずみの模式図。400℃では最初の傾きが小さく、降伏強度も室温の371から299N/mm²に下がった試験例。",
        (
            axes("応力度（N/mm²）", "ひずみ")
            + path("M32 162L122 43L204 43Q263 42 320 27", INK, 3)
            + path("M32 162L145 66Q212 62 320 52", RED, 3)
            + dot(122, 43, 4)
            + dot(145, 66, 4, RED, RED)
            + label(174, 32, "室温 371")
            + label(233, 90, "400℃ 299", RED)
            + label(146, 143, "傾きが小さくなる", RED, 13)
            + arrow(143, 128, 108, 101, RED)
            + label(121, 196, "降伏強度の試験例と模式線", INK, 13)
        ),
    ),
    "hot-tension": (
        "SN490Bの引張強さの試験例。室温540、300℃で596、400℃で485、500℃で311N/mm²。厚さ40mm以下のFは325N/mm²。",
        (
            label(180, 20, "SN490Bの引張強さの試験例（N/mm²）")
            + path("M26 32V157H339", INK, 1.6)
            + path("M27 133H336", ORANGE, 2)
            + label(70, 124, "F ＝ 325", ORANGE, 13)
            + test_points()
            + label(180, 201, "橙は厚さ40 mm以下の基準強度。点は実測値", INK, 13)
        ),
    ),
    "crane-load": (
        "レール上の天井走行クレーン。車輪荷重には下につるした荷も含む。クレーンの地震力の算定では特別な場合を除き、つり荷を除ける。",
        (
            compare(
                "最大車輪荷重",
                "クレーンの地震力",
                crane(AMBER)
                + arrow(80, 75, 80, 110, RED)
                + arrow(24, 32, 24, 77, RED)
                + arrow(136, 32, 136, 77, RED),
                crane(PAPER) + arrow(35, 8, 124, 8, BLUE) + label(80, 95, "荷", GRAY, 12),
                "吊り荷も含める",
                "本体の自重を使う",
                "右は特別な場合を除いた算定上の扱い",
            )
        ),
    ),
    "composite-yield": (
        "床を上にした合成断面。鉄骨の下縁が最初に降伏した後も、上下の圧縮と引張が広がる段階までスタッドで力を伝える。",
        (
            compare(
                "下の縁が降伏",
                "全塑性に達する例",
                slab() + path("M52 103H108", BLUE, 4) + arrow(128, 88, 109, 101, BLUE),
                slab()
                + rect(13, 13, 134, 22, AMBER, ORANGE)
                + section(y=70, width=56, height=58, color=BLUE),
                "内側にはまだ余裕",
                "床は圧縮、鋼は引張",
                "中立軸が床と鉄骨の境にある例。青は降伏域",
            )
        ),
    ),
    "slab-width": (
        "梁の真上から左右に離れるほど床の圧縮応力度が小さくなる分布を、同じ合力を持つ長方形に置き換える。左50、中央20、右50で120cm。",
        (
            compare(
                "床の幅と圧縮の分布",
                "計算する幅に置換",
                rect(12, 52, 136, 16, CONCRETE, GRAY)
                + section(y=88, width=20, height=30)
                + path("M12 52Q45 49 80 5Q115 49 148 52Z", ORANGE, 2, AMBER),
                rect(12, 52, 136, 16, CONCRETE, GRAY)
                + section(y=88, width=20, height=30)
                + rect(20, 35, 120, 17, AMBER, ORANGE)
                + dimension(20, 28, 70, "50")
                + dimension(70, 28, 90, "20")
                + dimension(90, 28, 140, "50"),
                "梁の近くで大きい",
                "有効幅 120 cm",
                "幅方向の模式図。中央20 cmは上フランジ",
            )
        ),
    ),
    "deck-load": (
        "上から見た床。手前の太線が壁。床の奥を右に押し、手前を壁に固定すると、壁から左向きの反力を受けて床が平行四辺形になろうとする。接合部が滑ると床ごとずれて壁へ十分な力が伝わらない。",
        (
            compare(
                "壁に留めた床",
                "壁との間で滑る床",
                floor_shear(True),
                floor_shear(False),
                "壁が左へ引き止める",
                "手前の辺も右へ動く",
                "上から見た床。太線は壁、破線は元の位置",
            )
        ),
    ),
    "stud-balance": (
        "支点と曲げ最大位置の間で床だけを切り出す。支点側の圧縮力はゼロ、中央側は600kN。スタッド群が逆に合計600kNを伝える。",
        (
            label(71, 24, "支点側")
            + label(266, 24, "最大曲げ位置")
            + rect(43, 54, 223, 54, CONCRETE)
            + path("M266 48V113", ORANGE, 3)
            + arrow(344, 81, 270, 81, RED)
            + label(310, 65, "600 kN", RED, 13)
            + label(21, 87, "0", RED)
            + "".join(
                path(f"M{x} 115V88m-5 0h10", INK, 4) + arrow(x, 123, x + 33, 123, BLUE)
                for x in (60, 117, 174, 231)
            )
            + label(177, 152, "スタッドが床を押す力の合計 600 kN", BLUE, 14)
            + label(180, 194, "床だけを取り出すと、左右の力は釣り合う", INK, 13)
        ),
    ),
    "deck-deflection": (
        "合成床はデッキプレートとコンクリートが一体で働き、その下で床を支える鉄骨梁とは、長期たわみの係数が異なる。",
        (
            compare(
                "上の床を確認",
                "下の鉄骨梁を確認",
                deck_floor(ORANGE, GRAY),
                deck_floor(GRAY, BLUE),
                "床は4 × 1.5 ＝ 6 mm",
                "梁は4 × 1 ＝ 4 mm",
                "初めのたわみを両方とも4 mmとした計算例",
            )
        ),
    ),
    "cft-slender": (
        "短い円形CFT柱の断面で、鋼管がコンクリートの膨らみを押さえる。細長い柱では、柱全体の横たわみが先に大きくなることがある。",
        (
            compare(
                "短い柱の断面",
                "細長い柱の側面",
                dot(80, 55, 42, CONCRETE)
                + dot(80, 55, 37, PLATE)
                + pull(55, 39, 121, inward=True)
                + arrow(80, 0, 80, 23, RED)
                + arrow(80, 110, 80, 87, RED),
                column(28, 13) + label(36, 57, "lk/D", INK, 13) + label(36, 75, "＝15", INK, 13),
                "管が膨らみを抑える",
                "全体が横にたわむ",
                "15は12を超えるため拘束分を上乗せしない",
            )
        ),
    ),
    "cft-plate": (
        "中空の管壁は圧縮されると内側に変形できる。中に詰めたコンクリートがこの向きの変形を抑える。",
        (
            compare(
                "中空鋼管の壁",
                "コンクリート充填後",
                guide("M43 20V90")
                + path("M43 20Q105 55 43 90M119 20V90", INK, 5)
                + arrow(43, 0, 43, 19, RED)
                + arrow(43, 110, 43, 91, RED),
                rect(43, 20, 76, 70, CONCRETE)
                + path("M43 20V90M119 20V90", INK, 5)
                + arrow(43, 0, 43, 19, RED)
                + arrow(43, 110, 43, 91, RED)
                + arrow(87, 55, 47, 55, BLUE),
                "管の内側へ波打つ",
                "内側から支える",
                "鋼管の一部を縦に切って変形を拡大した図",
            )
        ),
    ),
    "cft-heat": (
        "火を受けた鋼管が先に熱くなる。時間がたっても中心のコンクリートは温度の上昇が遅く、圧縮力を受け持てる。",
        (
            compare(
                "加熱直後",
                "さらに時間が経つ",
                rect(33, 24, 94, 81, CONCRETE, RED)
                + arrow(5, 64, 32, 64, RED)
                + arrow(155, 64, 128, 64, RED)
                + arrow(34, 0, 34, 23)
                + arrow(126, 0, 126, 23),
                rect(33, 24, 94, 81, AMBER, RED)
                + rect(53, 24, 54, 81, CONCRETE, GRAY)
                + arrow(5, 64, 32, 64, RED)
                + arrow(155, 64, 128, 64, RED)
                + arrow(80, 0, 80, 52, BLUE),
                "外側から熱くなる",
                "中心にも圧縮を渡す",
                "縦断面。赤は外からの熱、橙は温まった範囲",
            )
        ),
    ),
    "cft-transfer": (
        "梁のせん断力が外側の鋼管に入る。管内に突き出す鋼板を介してコンクリートへ力を渡す一例。",
        (
            compare(
                "梁から柱へ",
                "管内を拡大",
                rect(8, 2, 71, 104, CONCRETE)
                + path("M10 2V106M78 2V106", INK, 6)
                + rect(81, 30, 70, 38)
                + arrow(127, 2, 127, 53, RED)
                + arrow(78, 23, 78, 83, RED),
                rect(12, 1, 96, 107, CONCRETE, GRAY)
                + path("M108 1V108", INK, 7)
                + path("M108 51H43", ORANGE, 8)
                + arrow(123, 6, 123, 49, RED)
                + arrow(68, 56, 68, 97, BLUE),
                "まず鋼管が受ける",
                "板の下で中身を押す",
                "柱の縦断面。鋼板を介して力を渡す一例",
            )
        ),
    ),
    "src-moment": (
        "SRC断面の鉄骨と周りの鉄筋コンクリートに柱軸力を配分する。配分後の曲げ耐力が100と60なら合計160kN·m。",
        (
            compare(
                "鉄骨が負う軸力",
                "RCが負う軸力",
                section(80, 64, 58, 58) + arrow(80, 0, 80, 31, RED),
                reinforced()
                + section(80, 60, 58, 58, color=PAPER)
                + arrow(49, 0, 49, 29, RED)
                + arrow(111, 0, 111, 29, RED),
                "曲げ 100 kN·m",
                "曲げ 60 kN·m",
                "軸力は両者の合計で柱1本分。曲げは計160 kN·m",
            )
        ),
    ),
    "src-cracked": (
        "下側のコンクリートに曲げひび割れが入ると引張を伝えにくくなる。内部にはひびをまたぐ鉄骨が残る。",
        (
            compare(
                "ひび割れ前",
                "ひび割れ後",
                concrete_frame() + pull(104),
                concrete_frame()
                + path("M57 92l4 -13 -4 -7 8 -10M93 92l5 -10 -5 -8 7 -18", RED, 2)
                + path("M24 78H136", BLUE, 5)
                + pull(104),
                "下側は引張",
                "鉄骨はつながる",
                "内部の鉄骨が見えるようにした側面図",
            )
        ),
    ),
    "src-web": (
        "SRC柱内の鉄骨を横から比較。下を固定して上を右へ押す。充腹形は一枚のウェブが面を埋め、格子形は上下に間隔をあけた横の帯板で左右の縦材をつなぐ。",
        (
            compare(
                "充腹形",
                "格子形",
                src_column(True),
                src_column(False),
                "一枚の板でつなぐ",
                "横の帯板でつなぐ",
                "柱の下を固定して上を押す。丸は接合部の例",
            )
        ),
    ),
    "src-uplift": (
        "SRC柱が引かれたとき、非埋込みでは基礎の上で底板からアンカーボルトへ力が伝わる。埋込みでは内部のずれ止めからも基礎に渡せる例。",
        (
            compare(
                "非埋込みの例",
                "埋込みの例",
                rect(26, 1, 108, 71, CONCRETE, GRAY)
                + anchors()
                + path("M32 8V97M128 8V97", INK, 3)
                + arrow(80, 35, 80, 0, BLUE)
                + arrow(45, 95, 45, 52, BLUE)
                + arrow(115, 95, 115, 52, BLUE),
                buried()
                + arrow(80, 35, 80, 0, BLUE)
                + arrow(60, 60, 60, 40, BLUE)
                + arrow(100, 83, 100, 63, BLUE),
                "底板を引き上げる",
                "深い位置でも渡す",
                "引張力を基礎へ渡すための定着が必要",
            )
        ),
    ),
    "src-limit": (
        "鉄骨断面から埋込みの支圧まで一続きの力の経路では、120と90の小さい方90kN·mが限界。別に周囲のRCが負担する。",
        (
            label(180, 22, "曲げが伝わる2つの経路（kN·m）")
            + rect(18, 43, 106, 54)
            + label(71, 64, "鉄骨断面")
            + label(71, 85, "120")
            + arrow(126, 70, 153, 70)
            + rect(155, 43, 103, 54, AMBER, ORANGE)
            + label(206, 64, "埋込み部")
            + label(206, 85, "90", ORANGE)
            + arrow(261, 70, 297, 70, ORANGE)
            + label(321, 76, "90", ORANGE)
            + rect(18, 120, 240, 41, CONCRETE)
            + label(138, 146, "周囲のRCが負担する分")
            + arrow(261, 140, 297, 140)
            + label(322, 146, "RC")
            + label(320, 111, "＋")
            + label(180, 194, "上段だけなら、先に限界に達する90を採る", INK, 13)
        ),
    ),
    "src-base-area": (
        "柱脚の平面で、底板の下のコンクリートとアンカーボルト、外側の鉄筋コンクリートを重複なく分けて軸力を配分する。",
        (
            compare(
                "底板の下に注目",
                "周囲のRCに注目",
                reinforced()
                + rect(46, 25, 68, 62, AMBER, ORANGE)
                + section(80, 56, 30, 32)
                + "".join(dot(x, y, 3) for x in (54, 106) for y in (34, 78)),
                reinforced() + rect(46, 25, 68, 62, PAPER, GRAY),
                "内側の点はボルト",
                "外側の点は主筋",
                "柱脚を上から見る。二つの範囲に軸力を分ける",
            )
        ),
    ),
    "hoop-through": (
        "上から見ると、柱を囲む帯筋が横に延びる鉄骨梁のウェブを横切る。梁を端から見ると、帯筋が上下フランジの間を通る。",
        (
            compare(
                "上から見る",
                "梁の端から見る",
                reinforced()
                + path("M4 55H156", INK, 6)
                + path("M25 11H135V101H25Z", ORANGE, 3)
                + dot(25, 55, 4, AMBER, ORANGE)
                + dot(135, 55, 4, AMBER, ORANGE),
                section(width=104) + path("M9 55H151", ORANGE, 4) + dot(80, 55, 5, AMBER, ORANGE),
                "帯筋とウェブの交点",
                "上下の板を避ける",
                "橙は柱の帯筋。左は上フランジを省いて表示",
            )
        ),
    ),
    "hybrid-joint": (
        "鉄骨梁の端からRC柱へ、フランジ付近でコンクリートを押す力と、接合部をせん断する力が伝わる例。",
        (
            compare(
                "梁から柱へ",
                "接合部を拡大",
                rect(12, 1, 67, 107, CONCRETE)
                + rect(36, 27, 117, 52)
                + path("M36 27H153M36 79H153", INK, 7)
                + arrow(47, 32, 47, 5, RED)
                + arrow(72, 74, 72, 103, RED),
                guide("M29 23H122V86H29Z")
                + path("M45 23H138L122 86H29Z", ORANGE, 2, AMBER)
                + arrow(36, 11, 127, 11, RED)
                + arrow(127, 100, 36, 100, RED),
                "フランジ付近の支圧",
                "交差部のせん断",
                "RC柱の中に入った鉄骨梁を横から見た例",
            )
        ),
    ),
    "core-share": (
        "同じ階で外周の鉄骨とRCコアが一緒に動くと、同じ変位に対して剛性の高いコアの抵抗力が大きい。",
        (
            compare(
                "同じ階を上から見る",
                "右にずれたとき",
                rect(21, 17, 118, 84, CONCRETE)
                + rect(61, 36, 38, 46, PLATE)
                + "".join(dot(x, y, 4) for x in (23, 137) for y in (20, 98))
                + arrow(3, 7, 38, 7, BLUE)
                + arrow(63, 7, 98, 7, BLUE),
                label(89, 25, "外周の鉄骨")
                + arrow(139, 38, 111, 38, ORANGE)
                + label(88, 75, "中央のRC壁")
                + arrow(139, 90, 18, 90, ORANGE),
                "床が両方をつなぐ",
                "橙は抵抗力の例",
                "横ずれが同じなら、硬い側の負担が大きい",
            )
        ),
    ),
}
