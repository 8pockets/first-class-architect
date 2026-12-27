"""Answer diagrams for steel seismic."""

import itertools

from principle_catalog.diagram_shapes import (
    AMBER,
    BLUE,
    GRAY,
    INK,
    ORANGE,
    PAPER,
    RED,
    arrow,
    dot,
    label,
    path,
    rect,
)

from .common import axes, column, compare, dimension, guide, portal, pull, wave


def storeys(offsets):
    drawing = guide("M23 12V102M107 12V102")
    for y, (a, b) in enumerate(itertools.pairwise(offsets)):
        h = 102 - y * 30
        drawing += path(f"M{23 + a} {h}l{b - a} -30h84l{a - b} 30", INK, 3)
    return drawing


def perforated():
    return rect(19, 33, 122, 44) + dot(40, 55, 9, PAPER) + pull(55, 18, 142)


FIGURES = {
    "brace-order": (
        "引張力を大きくしたとき、軸部が降伏しても端部がつながる場合と、ボルト孔で端が先に切れる場合を比べる。",
        (
            compare(
                "軸部が先に降伏",
                "孔の周りが先に破断",
                perforated() + rect(76, 33, 40, 44, AMBER, ORANGE) + arrow(96, 0, 96, 30, ORANGE),
                perforated() + path("M45 33l-7 7 2 6M40 64l-5 8 4 6", RED, 4) + arrow(82, 9, 46, 32, RED),
                "端から力が伝わる",
                "本体が伸びる前に切断",
                "同じように引張力を増して破壊の順を比べる",
            )
        ),
    ),
    "buckling-class": (
        "圧縮で筋かい全体が曲がる現象と、断面を構成する薄い板が局所的に波打つ現象。前者は有効細長比、後者は幅厚比が目安。",
        (
            compare(
                "筋かい全体",
                "柱や梁の板の一部",
                column(28),
                rect(18, 21, 124, 69)
                + path("M18 21Q38 59 59 21T100 21T142 21", ORANGE, 4)
                + pull(59, 49, 111, inward=True),
                "有効細長比",
                "幅厚比",
                "座屈のしやすさから部材の種別を判定",
            )
        ),
    ),
    "route-one": (
        "建物全体にかかる地震力をCoが0.3以上となるように求める。通しダイアフラムを使うBCR柱の地震時の力が100kNなら、1.3倍で130kN。",
        (
            compare(
                "建物全体の地震力",
                "対象の柱に着目",
                storeys([0, 0, 0, 0])
                + arrow(156, 12, 110, 12, RED)
                + arrow(140, 42, 110, 42, RED)
                + arrow(128, 72, 110, 72, RED),
                rect(28, 6, 41, 98)
                + rect(69, 32, 78, 42)
                + path("M16 32H147M16 74H147", ORANGE, 6)
                + arrow(48, 0, 48, 28, RED)
                + label(108, 14, "100 kN", RED, 13),
                "Coは0.3以上",
                "柱は130 kN以上",
                "通しダイアフラムのBCR柱なら100 × 1.3",
            )
        ),
    ),
    "column-ratio": (
        "中間接合部で上下の柱端の曲げ耐力の和と、左右の梁端の和を別々に求める。左右各100なら柱は合計300kN·m以上。",
        (
            compare(
                "上下の柱端",
                "左右の梁端",
                path("M8 55H152", GRAY, 8)
                + path("M80 2V108", BLUE, 9)
                + dot(80, 55, 10, PAPER)
                + arrow(41, 28, 72, 36, BLUE)
                + arrow(120, 89, 88, 77, BLUE),
                path("M80 2V108", GRAY, 8)
                + path("M8 55H152", ORANGE, 9)
                + dot(80, 55, 10, PAPER)
                + label(35, 40, "100", ORANGE)
                + label(125, 40, "100", ORANGE),
                "合計300以上",
                "合計200",
                "梁を先に降伏させたい。単位はkN·m",
            )
        ),
    ),
    "sway-concentration": (
        "屋上の移動量は同じでも、各階にずれが分散する場合と、一階の柱だけが大きく変形する場合がある。",
        (
            compare(
                "各階で変形を分担",
                "一つの階に集中",
                storeys([0, 10, 20, 30]),
                storeys([0, 30, 30, 30]) + path("M23 102L53 72M107 102L137 72", ORANGE, 5),
                "各階で少しずつ動く",
                "柱端の回転が大きい",
                "屋上の移動量は同じ。破線は変形前の柱",
            )
        ),
    ),
    "damper-yield": (
        "横軸が同じ階のずれを示す。ダンパーが先に降伏し、主架構はその時点ではまだ力に比例して変形する。",
        (
            axes("抵抗力", "階のずれ")
            + path("M32 162L254 40H331", BLUE, 3)
            + path("M32 162L93 88L324 81", ORANGE, 3)
            + guide("M93 88V162M254 40V162")
            + dot(93, 88, 4, ORANGE, ORANGE)
            + dot(254, 40, 4, BLUE, BLUE)
            + label(287, 30, "主架構", BLUE)
            + label(104, 72, "ダンパー", ORANGE)
            + label(139, 192, "丸は降伏し始める位置", INK, 13)
        ),
    ),
    "ly-elongation": (
        "同じ座標での引張試験の模式図。LY225の225は降伏点や耐力の水準、SN400の400は引張強さの下限。低降伏点鋼は低い応力度で降伏し、その後も伸びる。",
        (
            axes("応力度", "ひずみ")
            + path("M32 162L98 79Q214 9 281 46", INK, 3)
            + path("M32 162L82 99Q196 66 327 82", ORANGE, 3)
            + dot(236, 33, 4)
            + dot(82, 99, 4, ORANGE, ORANGE)
            + label(240, 21, "SN400・引張強さの下限", INK, 13)
            + label(199, 111, "LY225・降伏点の水準", ORANGE, 13)
            + arrow(83, 128, 321, 128, ORANGE)
            + label(205, 150, "降伏後も伸びる", ORANGE, 13)
            + label(119, 195, "数字が指す位置の模式図", INK, 13)
        ),
    ),
    "elastic-limit": (
        "ヤング係数が等しい鋼材の弾性直線は重なる。高い応力で降伏する方が、弾性のまま大きなひずみまで達する。",
        (
            axes("応力度", "ひずみ")
            + path("M32 162L220 38H327", BLUE, 4)
            + path("M32 162L126 100H324", ORANGE, 3, dashed=True)
            + dot(126, 100, 4, ORANGE, ORANGE)
            + dot(220, 38, 4, BLUE, BLUE)
            + guide("M126 100V162M220 38V162")
            + label(267, 26, "降伏点が高い", BLUE)
            + label(255, 90, "降伏点が低い", ORANGE)
            + dimension(126, 155, 220, "差")
            + label(118, 195, "弾性域の傾きは同じ", INK, 13)
        ),
    ),
    "damper-position": (
        "配置を決める前に想定した同じ揺れ方で、ダンパーを1台置く位置を比べる。上下端が同じだけ動く階では装置の変形が小さい。層間のずれが大きい位置ほど働きやすい。",
        (
            compare(
                "上の階に1台",
                "下の階に1台",
                storeys([0, 27, 29, 31])
                + path("M92 42L94 12", ORANGE, 7)
                + arrow(81, 23, 110, 23, BLUE)
                + arrow(79, 55, 106, 55, BLUE),
                storeys([0, 27, 29, 31])
                + path("M65 102L92 72", ORANGE, 7)
                + arrow(65, 60, 92, 60, BLUE)
                + dot(65, 102, 4, BLUE, BLUE),
                "両端がほぼ同じ動き",
                "両端に大きなずれ",
                "同じ揺れを仮定。橙が装置、青が床の移動",
            )
        ),
    ),
    "damper-cycles": (
        "同じ振幅で1往復と4往復を比較。毎回、降伏範囲を超えると位置が戻っても塑性変形が積み重なる。",
        (
            compare(
                "1往復",
                "4往復",
                guide("M5 55H155") + wave(5, 55, 150, 39, 1, ORANGE),
                guide("M5 55H155") + wave(5, 55, 150, 39, 4, ORANGE),
                "元の位置へ戻る",
                "同じ振幅で繰り返す",
                "毎回降伏する例。横は時間、縦は装置の変形",
            )
        ),
    ),
    "panel-angle": (
        "階全体の横ずれは15mmで高さ3000mm。短いパネルは高さ600mmに対し12mmずれて角度は4倍になる。",
        (
            compare(
                "階高 3,000 mm",
                "パネル高さ 600 mm",
                guide("M61 10V110")
                + path("M61 110L63 70M87 50L91 10", INK, 6)
                + path("M63 70L87 50", ORANGE, 8)
                + arrow(61, 10, 91, 10, BLUE)
                + label(123, 15, "15 mm", BLUE, 13)
                + path("M18 110H139M61 110L91 10", GRAY, 1, dashed=True),
                guide("M41 30V100H125")
                + path("M41 100L125 30H155L71 100Z", ORANGE, 2, AMBER)
                + arrow(41, 18, 125, 18, BLUE)
                + label(83, 10, "12 mm", BLUE, 13),
                "15 ÷ 3,000 ＝ 1/200",
                "12 ÷ 600 ＝ 1/50",
                "右は橙の区間を拡大。横ずれを誇張して表示",
            )
        ),
    ),
    "residual-drift": (
        "主架構の戻す力がずれに比例する簡略例。戻る途中のダンパーの抵抗が大きいと、両者が釣り合う位置が原点から遠くなる。",
        (
            axes("力の大きさ", "残るずれ")
            + path("M32 162L262 33", BLUE, 3)
            + path("M32 116H254M32 62H254", ORANGE, 2)
            + guide("M114 116V162M210 62V162")
            + dot(114, 116, 4)
            + dot(210, 62, 4)
            + label(274, 21, "架構の戻す力", BLUE)
            + label(290, 67, "抵抗大", ORANGE)
            + label(290, 121, "抵抗小", ORANGE)
            + label(131, 195, "丸は戻る途中の釣合いの例", INK, 13)
        ),
    ),
    "damper-mount": (
        "同じ階のずれに対し、斜材の端どうしの距離が変わる。間柱型では支持部が曲がるとダンパーに渡る変形が減る例。",
        (
            compare(
                "ブレース型",
                "間柱型",
                guide("M17 100L117 23")
                + path("M17 100L144 23M17 100H144M17 23H144", INK, 4)
                + path("M62 73L100 50", ORANGE, 7)
                + arrow(117, 10, 144, 10, BLUE),
                guide("M63 100V23")
                + path("M17 100H144M17 23H144M63 100Q63 73 74 69M90 23Q90 43 80 52", INK, 5)
                + path("M74 69L80 52", ORANGE, 8)
                + arrow(63, 10, 90, 10, BLUE),
                "斜材が伸びる",
                "支持部も曲がる",
                "橙が装置。破線は横ずれが生じる前の位置",
            )
        ),
    ),
    "damping-wave": (
        "同じ周期で同じ振幅から自由に揺らす。4往復すると鉄骨造の設定例2％より、RC造の設定例3％の方が山が低くなる。",
        (
            compare(
                "鉄骨造の例 2％",
                "RC造の例 3％",
                guide("M5 55H155") + wave(5, 55, 150, 48, 4, BLUE, 0.02) + guide("M5 26H155"),
                guide("M5 55H155") + wave(5, 55, 150, 48, 4, ORANGE, 0.03) + guide("M5 26H155"),
                "振幅が大きく残る",
                "小さくなるのが早い",
                "同じ周期・初期振幅。破線上段は左の4往復後",
            )
        ),
    ),
    "retrofit-frame": (
        "既存RC柱と梁の内側に鉄骨枠を接合。水平力が取付部から枠へ、さらに斜材に流れ、補強前より抵抗する経路が増える。",
        (
            compare(
                "既存のRC骨組",
                "内側に鉄骨枠を追加",
                portal() + arrow(2, 9, 63, 9, BLUE),
                portal()
                + arrow(2, 9, 63, 9, BLUE)
                + rect(30, 35, 100, 60, PAPER, ORANGE)
                + path("M30 95L130 35M30 35L130 95", ORANGE, 5)
                + "".join(dot(x, 30, 4, AMBER, ORANGE) for x in (48, 80, 112))
                + arrow(112, 14, 112, 39, BLUE)
                + arrow(112, 44, 84, 61, BLUE),
                "柱と梁で受ける",
                "斜材も軸力で受ける",
                "橙が補強部分。丸印が既存骨組との取付部",
            )
        ),
    ),
}
