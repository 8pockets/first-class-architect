"""Answer diagrams for structural planning. Distorted shapes exaggerate small motions."""

from .diagram_shapes import AMBER, BLUE, GRAY, INK, ORANGE, PLATE, RED, arrow, dot, label, path, rect
from .load_diagrams import comparison, frame, scene, sway, wave


def floor(x, y, sag):
    return (
        path(f"M{x} {y}h128", GRAY, 1, dashed=True)
        + path(f"M{x} {y}q64 {2*sag} 128 0", INK, 4)
        + path(f"M{x-7} {y+11}l7 -10 7 10Z M{x+121} {y+11}l7 -10 7 10Z", INK, 2, PLATE)
        + arrow(x + 64, y - 36, x + 64, y + sag - 6, ORANGE)
    )


def grid(x, y, bays, width=42, height=96):
    return (
        frame(x, y, 2, height // 2, width * bays)
        + "".join(path(f"M{x + i*width} {y}v{height}", INK, 3) for i in range(1, bays))
    )


def plan(x, walls):
    return (
        rect(x, 51, 142, 98, "#f5f9fd")
        + "".join(path(f"M{x+w} 64v72", ORANGE, 7) for w in walls)
        + dot(x + 71, 100, 4, BLUE)
    )


def cores(x, bay):
    return grid(x, 49, 3) + rect(x + bay*42, 49, 42, 96, AMBER)


def bow(x, mode):
    # Ideal elastic buckling shapes. Hinges are free to rotate at their support point.
    column = path(f"M{x} 49V156", GRAY, 1, dashed=True) + rect(x-22, 156, 44, 7)
    if mode == "free":
        return column + path(f"M{x} 156Q{x} 95 {x+44} 49", ORANGE, 4) + arrow(x+3, 47, x+39, 47, BLUE)
    column += path(f"M{x-25} 43h50", INK, 3)
    if mode == "fixed":
        column += path(f"M{x} 156c0 -83 41 -56 0 -108", ORANGE, 4)
    else:
        column += path(f"M{x} 156q68 -54 0 -108", ORANGE, 4) + dot(x, 155, 5, "white")
    return column + dot(x, 48, 5, "white")


def wall_joint(x):
    return (
        rect(x, 55, 51, 102, AMBER) + path(f"M{x+51} 75h70v80 M{x+51} 116h70", INK, 4)
        + arrow(x+64, 79, x+64, 110, BLUE)
        + arrow(x+104, 111, x+104, 80, BLUE)
    )


PLANNING_DIAGRAMS = {
    "planning-sway-restraint": comparison(
        "甲　横に動ける", "乙　横に動けない", "柱脚を固定し、柱頭の回転を止めた2例",
        rect(39, 150, 56, 6), rect(225, 150, 56, 6),
        path("M67 150V80 M253 150V45", GRAY, 1, dashed=True),
        path("M67 150C67 110 111 120 111 80", ORANGE, 4),
        path("M253 150C253 123 317 123 317 98C317 71 253 71 253 45", ORANGE, 4),
        path("M86 80h50 M228 45h50", INK, 5),
        arrow(66, 59, 108, 59, BLUE),
        path("M226 45l-12 -7v14Z M280 45l12 -7v14Z", INK, 2, PLATE),
        label(36, 119, "4m"), label(221, 101, "6m"),
        label(90, 177, "座屈長さ 4m"), label(268, 177, "座屈長さ 3m"),
    ),
    "planning-frame": comparison(
        "ラーメン構造", "壁式構造", "床の水平力を枠で受けるか、壁で受けるか",
        frame(47, 72, 1, 77), arrow(16, 52, 73, 52, BLUE),
        path("M47 94V72H69 M113 72H135V94", ORANGE, 8), label(91, 123, "柱と梁"),
        rect(225, 72, 88, 77, AMBER), arrow(194, 52, 251, 52, BLUE), label(269, 117, "壁"),
    ),
    "planning-performance": comparison(
        "梁端が降伏", "層が崩壊する例", "左では柱が重さを支え続ける（変形を誇張）",
        sway(41, [0, 10, 18, 23], [1]), sway(213, [0, 34, 36, 37], [0]),
        arrow(95, 32, 95, 48, BLUE), path("M213 163l34 -38m38 38 34 -38", RED, 5),
    ),
    "planning-strength": scene(
        "同じ耐力で、右へどこまで進めるか", "甲は降伏後も長く力を保つ",
        path("M67 41V154H317"), label(40, 61, "力"), label(278, 174, "横ずれ"),
        path("M67 154L132 64H290L303 143", BLUE, 4), label(270, 51, "甲", BLUE),
        path("M67 154L132 64H165L178 143", RED, 3, dashed=True), label(196, 122, "乙", RED),
        dot(132, 64, 5, AMBER), label(131, 49, "降伏"),
    ),
    "planning-service": comparison(
        "荷重を受ける梁", "床の上下動", "折れなくても、たわみや振動は起きる",
        floor(27, 95, 30), floor(205, 95, 18), path("M205 95q64 -36 128 0", GRAY, 2, dashed=True),
        arrow(291, 96, 291, 67, BLUE), arrow(291, 96, 291, 130, BLUE),
        label(91, 159, "中央が下がる"), label(269, 159, "上下に繰り返す"),
    ),
    "planning-deep": scene(
        "RC梁の縦の寸法と有効長さ", "600 ÷ 6,000 ＝ 1/10　境界では確認が必要",
        rect(56, 87, 248, 25, AMBER), rect(44, 112, 24, 50), rect(292, 112, 24, 50),
        path("M56 80V48M304 80V48", GRAY), arrow(180, 61, 56, 61), arrow(180, 61, 304, 61),
        label(180, 52, "6,000mm"), path("M316 87h15v25h-15", ORANGE),
        label(180, 147, "梁せい 600mm", ORANGE), arrow(180, 132, 180, 112, ORANGE),
    ),
    "planning-deflect": comparison(
        "最大たわみ", "長期分を見込む", "8倍した24mmを、上限20mmと比べる",
        floor(27, 86, 4), floor(205, 86, 32), label(91, 155, "3mm"), label(269, 155, "24mm", RED),
        path("M205 113H333", RED, 1.5, dashed=True),
    ),
    "planning-vibration": comparison(
        "補強前", "補強後", "下段は同じ時間。硬い床ほど往復が速い",
        floor(27, 75, 20), floor(205, 75, 10),
        wave(30, 144, 2, 13, 122, INK), wave(208, 144, 2**1.5, 13, 122, BLUE),
    ),
    "planning-combined": scene(
        "圧縮が重なる側の検定比", "0.65 ＋ 0.45 ＝ 1.10　上限を超える",
        rect(37, 78, 169, 41), rect(206, 78, 117, 41, AMBER), label(121, 103, "軸力 0.65"),
        label(253, 103, "曲げ 0.45"), path("M297 58V144", RED, 2, dashed=True), label(297, 51, "上限1", RED),
        arrow(37, 144, 293, 144, INK), label(159, 167, "許容する範囲"),
    ),
    "planning-tower": comparison(
        "検討方向の立面", "直交方向の立面", "地上高さは同じ28m。幅が狭い向きほど細長い",
        frame(78, 39, 4, 27, 24), frame(241, 39, 4, 27, 56),
        label(91, 174, "幅6m　約4.67", RED), label(269, 174, "幅14m　2.0"),
    ),
    "planning-rcforce": comparison(
        "端で曲げ降伏", "せん断破壊", "梁端で回転する前の急な破壊を防ぐ",
        rect(36, 86, 124, 34), rect(22, 51, 18, 104), dot(50, 103, 10, AMBER),
        arrow(143, 49, 143, 84), rect(214, 86, 121, 34), rect(200, 51, 18, 104),
        path("M251 120l18 -12 -3 -5 21 -17", RED, 4), arrow(319, 49, 319, 84),
        label(91, 173, "鉄筋が伸びる"), label(269, 173, "斜めに割れる", RED),
    ),
    "planning-span": scene(
        "柱の中心から次の柱の中心まで", "最大の10mをルート1-2の12mと比べる",
        path("M38 77H322M38 138H322", GRAY, 2),
        "".join(path(f"M{x} 66v86", INK, 7) for x in (38, 116, 246, 322)),
        label(77, 57, "6m"), label(181, 57, "10m", ORANGE), label(284, 57, "6m"),
        arrow(180, 108, 121, 108, ORANGE), arrow(180, 108, 241, 108, ORANGE),
    ),
    "planning-brace": scene(
        "斜材の負担分を全体で割る", "筋かいの分担率は0.40。残りの0.60と区別",
        frame(41, 71, 1, 84, 95), path("M41 155L136 71", ORANGE, 5), arrow(21, 50, 101, 50, BLUE),
        rect(174, 84, 64, 38, AMBER), rect(238, 84, 96, 38),
        label(206, 107, "40%"), label(286, 107, "60%"), label(206, 146, "筋かい", ORANGE), label(286, 146, "枠"),
    ),
    "planning-foot": scene(
        "STKR柱の検討位置", "通し形式の例。1階柱脚に1.4倍以上",
        frame(54, 49, 2, 55, 91), path("M145 104v56", ORANGE, 6), dot(145, 159, 7, AMBER),
        arrow(202, 145, 155, 158, ORANGE), label(263, 145, "1階柱脚"),
        label(259, 71, "柱梁接合部"), arrow(200, 76, 148, 101),
    ),
    "planning-uplift": scene(
        "右向きの力で右が沈み、左が浮く", "杭に生じる力の向きを左右別々に見る",
        frame(138, 49, 3, 28, 84), arrow(40, 49, 132, 49, ORANGE),
        rect(132, 139, 13, 38), rect(215, 139, 13, 38),
        arrow(115, 153, 115, 90, BLUE), arrow(247, 89, 247, 152, RED),
        label(68, 119, "引抜き", BLUE), label(289, 119, "押込み", RED),
    ),
    "planning-angle": scene(
        "地面からの移動と、床どうしのずれ", "共通の12mmを引き、18mmを階高で割る",
        path("M80 45V167 M116 48V151", GRAY, 1.5, dashed=True),
        path("M116 145L170 69H248L194 145Z", INK, 3), arrow(80, 49, 170, 49, BLUE),
        label(210, 52, "30mm", BLUE), arrow(80, 158, 116, 158), label(150, 164, "12mm"),
        arrow(116, 92, 170, 92, ORANGE), label(215, 98, "18mm", ORANGE),
        path("M262 69h9v76h-9", GRAY), label(310, 113, "階高"),
    ),
    "planning-rock": comparison(
        "両端の沈みが同じ", "右側が深く沈む", "壁が回転すると、上端は横へずれる（誇張）",
        rect(51, 54, 80, 94), rect(39, 148, 104, 15),
        path("M233 141l19 -91 79 16 -19 91Z", INK, 2, AMBER),
        path("M222 139l101 21v14l-101 -21Z", INK, 2, PLATE),
        path("M233 141V50", GRAY, 1, dashed=True), arrow(233, 41, 253, 41, ORANGE),
        arrow(330, 122, 330, 160, RED),
    ),
    "planning-soft": comparison(
        "全て同じ硬さ", "2階の硬さが半分", "同じ力で2階のずれは2倍（誇張）",
        sway(47, [0, 10, 20, 30]), sway(213, [0, 10, 30, 40]),
        path("M223 125l20 -38M295 125l20 -38", ORANGE, 5), label(201, 111, "2階"),
    ),
    "planning-pilotis": comparison(
        "上の階に壁が多い", "1階に変形が集中", "1階の柱端に曲がりが集中（誇張）",
        sway(55, [0, 0, 0, 0]), rect(55, 49, 72, 76), sway(210, [0, 38, 38, 38], [0]),
        rect(248, 49, 72, 76), dot(210, 163, 5, AMBER), dot(282, 163, 5, AMBER),
        label(91, 150, "駐車場"),
    ),
    "planning-column": comparison(
        "柱端が曲げ降伏", "柱がせん断破壊", "帯筋で斜めの割れの広がりを抑える",
        rect(65, 46, 52, 118), rect(243, 46, 52, 118),
        path("M75 46v118M107 46v118", ORANGE, 4), path("M65 57h52M65 151h52", ORANGE, 7),
        "".join(path(f"M243 {y}h52", GRAY) for y in range(56, 158, 15)),
        path("M243 137l23 -31 -4 -7 33 -32", RED, 4),
    ),
    "planning-zero": comparison(
        "西と東の硬さ 2対1", "一律2倍で4対2", "橙は剛心、青は重心。二点間の距離は同じ",
        plan(20, []), plan(198, []),
        path("M20 66v68", INK, 8), path("M162 66v68", INK, 4), dot(67, 100, 5, AMBER, ORANGE),
        path("M198 66v68", INK, 16), path("M340 66v68", INK, 8), dot(245, 100, 5, AMBER, ORANGE),
        label(91, 173, "西　　　　　東"), label(269, 173, "西　　　　　東"),
    ),
    "planning-offset": scene(
        "東西の力の作用線に垂線を下ろす", "平面図。北を上にして南北の60cmを取る",
        arrow(67, 70, 313, 70, BLUE), label(297, 57, "東", BLUE),
        dot(213, 70, 5, BLUE), label(213, 56, "重心"), dot(125, 136, 5, INK),
        label(95, 142, "剛心"), path("M125 136V70h10v10h-10", ORANGE, 3),
        label(88, 108, "60cm", ORANGE), path("M125 136H213V70", GRAY, 1, dashed=True),
        label(169, 158, "80cm", GRAY),
    ),
    "planning-radius": comparison(
        "東西に揺れる床", "南北の壁を追加", "回転による両端の動き（矢印）を壁が抑える",
        plan(20, []), plan(198, [5, 137]), arrow(23, 120, 23, 78, BLUE), arrow(159, 78, 159, 120, BLUE),
        arrow(219, 120, 219, 78, BLUE), arrow(319, 78, 319, 120, BLUE),
        path("M33 101A58 39 0 0 1 149 101 M211 101A58 39 0 0 1 327 101", GRAY, 1, dashed=True),
        label(91, 172, "西　　　　　東"), label(269, 172, "西　　　　　東"),
    ),
    "planning-perimeter": comparison(
        "中央に寄せる", "外周に寄せる", "平面図。剛心から遠い壁ほど回転に効く",
        plan(20, [50, 92]), plan(198, [8, 134]), arrow(98, 100, 110, 100, BLUE),
        arrow(276, 100, 328, 100, BLUE), label(91, 173, "腕が短い"), label(269, 173, "腕が長い"),
    ),
    "planning-turn": scene(
        "境界梁が壁と柱に返す力", "壁の右縁が上がると、梁はその縁を押し下げる",
        wall_joint(111), label(136, 109, "壁"), label(254, 120, "柱"),
        label(63, 105, "浮上り", ORANGE), arrow(157, 173, 157, 147, ORANGE),
        path("M73 113L145 159", ORANGE, 1, dashed=True),
    ),
    "planning-middle": comparison(
        "中央のスパン", "端のスパン", "橙の壁の両側に梁があるのは中央の配置",
        cores(28, 1), cores(206, 0), arrow(32, 73, 65, 73, BLUE), arrow(150, 73, 117, 73, BLUE),
        arrow(286, 73, 253, 73, BLUE), label(91, 172, "両側から拘束"), label(269, 172, "片側から拘束"),
    ),
    "planning-share": scene(
        "同じ横ずれを二つの成分に分ける", "回転を抑えるほど壁自体の変形分が増える",
        label(76, 51, "壁の変形", BLUE), label(291, 51, "回転分", ORANGE),
        rect(50, 62, 100, 26), rect(150, 62, 160, 26, AMBER), label(180, 108, "境界梁が降伏"),
        rect(50, 121, 203, 26), rect(253, 121, 57, 26, AMBER), label(180, 167, "回転を抑えた例"),
    ),
    "planning-cap": scene(
        "頂部の梁と外周柱がつくる抵抗", "壁の回転を左右の柱が逆向きの力で抑える",
        frame(67, 68, 3, 32, 226), rect(154, 68, 52, 96), path("M67 68H293", ORANGE, 8), arrow(166, 47, 237, 47, BLUE),
        label(180, 120, "壁"), arrow(44, 46, 44, 100, BLUE), arrow(316, 100, 316, 46, BLUE),
        label(95, 50, "柱の反力"), label(266, 119, "外周柱"),
    ),
    "planning-axial": scene(
        "各梁から柱に入る上下の力", "中柱では左右の梁からの力が打ち消し合う",
        grid(61, 76, 2, 119, 90), arrow(39, 48, 98, 48, ORANGE),
        arrow(61, 116, 61, 78, BLUE), arrow(162, 78, 162, 116, RED),
        arrow(198, 116, 198, 78, BLUE), arrow(299, 78, 299, 116, RED),
        label(110, 105, "引く", BLUE), label(252, 105, "押す", RED),
        label(180, 61, "中柱"), label(299, 61, "外柱"),
    ),
    "planning-ductility": comparison(
        "小さい圧縮", "大きい圧縮", "同じ曲げによる縮みを加えた場合の圧縮縁",
        rect(36, 96, 36, 40), rect(72, 96, 44, 40, AMBER), rect(214, 96, 74, 40),
        rect(288, 96, 44, 40, AMBER), path("M154 73v73 M332 73v73", RED, 2, dashed=True),
        label(91, 57, "赤線は圧壊の目安", RED), label(269, 57, "残りの余裕が小さい", RED),
        label(91, 169, "青灰は軸力分"), label(269, 169, "橙は曲げ分"),
    ),
    "planning-joint": comparison(
        "両端が止まる", "途中に伸びる余地", "温度上昇で長くなる分を隙間に逃がす",
        rect(30, 86, 122, 26), rect(208, 86, 49, 26), rect(281, 86, 49, 26),
        "".join(rect(x, 68, 8, 62, GRAY) for x in (22, 152, 200, 330)),
        arrow(31, 99, 71, 99, RED), arrow(151, 99, 111, 99, RED),
        arrow(223, 99, 265, 99, ORANGE), arrow(315, 99, 273, 99, ORANGE),
        label(91, 156, "支点からの力", RED), label(269, 156, "端の移動", ORANGE),
    ),
    "planning-mixed": comparison(
        "別々に動く例", "一体に動く例", "変形の差を抑える力を接続部で伝える",
        rect(22, 66, 40, 90), path("M84 156l20 -90h45l-20 90", INK, 4),
        rect(202, 66, 40, 90), frame(259, 66, 2, 45, 67), rect(242, 62, 17, 9, AMBER),
        arrow(222, 47, 252, 47, ORANGE), arrow(284, 47, 254, 47, ORANGE),
        label(42, 116, "RC"), label(221, 116, "RC"), label(118, 107, "鉄骨"), label(293, 96, "鉄骨"),
    ),
    "planning-collision": scene(
        "隙間へ近づく二棟の外壁", "18 ＋ 12 ＝ 30mm。25mmの隙間を使い切る",
        rect(31, 48, 74, 120), rect(255, 48, 74, 120),
        arrow(105, 107, 194, 107, ORANGE), arrow(255, 121, 195, 121, ORANGE),
        label(146, 96, "18mm"), label(222, 142, "12mm"), label(180, 54, "初めは25mm"),
        path("M105 66H255", GRAY, 2, dashed=True),
    ),
    "planning-clearance": scene(
        "同じ高さの二つの端部", "片側の見込み120mmを2棟分確保する",
        frame(34, 68, 3, 32, 79), frame(247, 68, 3, 32, 79),
        label(73, 123, "12m"), label(286, 123, "12m"),
        arrow(113, 68, 177, 68, BLUE), arrow(247, 68, 183, 68, BLUE),
        label(136, 51, "120mm"), label(224, 51, "120mm"),
        path("M180 69V164", GRAY, 1, dashed=True), label(180, 143, "隙間を拡大"),
    ),
    "planning-base": scene(
        "逆向きに揺れる二棟と共通の地下階", "1階の床を途中で切ると、力の受渡しが見える",
        frame(61, 61, 2, 31, 70), frame(229, 61, 2, 31, 70), rect(26, 124, 308, 46),
        arrow(122, 46, 40, 46, BLUE), arrow(238, 46, 320, 46, BLUE),
        path("M131 125H229", ORANGE, 6), path("M180 97V148", RED, 2, dashed=True),
        label(180, 164, "共通の地下階"),
    ),
    "planning-long": scene(
        "平面図で床から壁への距離を比べる", "同じ壁量を分けると、力を運ぶ区間が短い",
        rect(36, 44, 288, 47), rect(36, 114, 288, 47),
        path("M36 44v47M324 44v47 M36 122v31M180 122v31M324 122v31", ORANGE, 6),
        arrow(180, 67, 42, 67), arrow(180, 67, 318, 67), arrow(108, 138, 42, 138),
        arrow(108, 138, 174, 138), arrow(252, 138, 186, 138), arrow(252, 138, 318, 138),
        arrow(18, 90, 18, 48, BLUE), arrow(18, 159, 18, 117, BLUE),
    ),
    "planning-escalator": scene(
        "上側の床が横に移動する例", "滑った後にも端部を支える長さを残す",
        rect(22, 147, 119, 18), rect(223, 77, 114, 18),
        path("M87 142h26l109 -71h59", INK, 9), arrow(223, 44, 299, 44, BLUE),
        path("M225 103v8h56v-8", ORANGE, 3), label(256, 135, "かかり代", ORANGE),
        label(102, 71, "斜めの本体"), arrow(107, 80, 147, 115),
    ),
    "planning-stairs": scene(
        "屋外階段から本体へ", "接合部、床、柱を経て地盤へ伝える",
        frame(198, 49, 2, 56, 117), path("M24 161l62 -56h90 M86 105l-62 -56h152", INK, 5),
        rect(176, 44, 22, 9, AMBER), rect(176, 100, 22, 9, AMBER),
        arrow(107, 89, 236, 89, BLUE), arrow(309, 149, 253, 149, BLUE), label(268, 134, "地盤の反力", BLUE),
        label(114, 135, "階段"), label(254, 74, "本体"), label(110, 39, "接合部", ORANGE),
    ),
    "planning-hybrid": scene(
        "柱を貫通する梁の端が回ろうとする", "フランジに接する狭い面に圧縮が集まる",
        rect(133, 40, 94, 132), rect(35, 80, 290, 42, "#ecf3fa"),
        path("M35 80H325M35 122H325", INK, 5), label(180, 60, "RC柱"), label(180, 106, "鉄骨梁"),
        arrow(145, 81, 145, 45, RED), arrow(216, 122, 216, 156, RED),
        label(72, 59, "局部圧縮", RED), label(283, 151, "局部圧縮", RED),
    ),
    "planning-chord": scene(
        "柱のない区間を上下の梁で渡す", "下にたわむ中央では上が圧縮、下が引張り",
        rect(54, 65, 252, 68, "white"), path("M54 65H306M54 133H306", INK, 5),
        path("M54 65v112M117 65v68M180 65v68M243 65v68M306 65v112", INK, 4),
        arrow(180, 34, 180, 62, INK), arrow(120, 55, 164, 55, RED), arrow(240, 55, 196, 55, RED),
        arrow(164, 151, 105, 151, BLUE), arrow(196, 151, 255, 151, BLUE),
        label(74, 49, "圧縮", RED), label(180, 173, "引張り", BLUE),
    ),
    "planning-history": scene(
        "左から右へ、各時刻の動きを追う", "縦の点線は同じ時刻。応答は前の動きにも依存",
        label(56, 74, "入力波"), label(56, 147, "床の応答"),
        wave(102, 70, 4, 17, 228, INK), wave(102, 141, 3.5, 27, 228, BLUE),
        path("M202 39v132", ORANGE, 2, dashed=True),
    ),
    "planning-site": comparison(
        "敷地A", "敷地B", "同じ入力でも表層で揺れが変わる",
        rect(21, 96, 138, 30), rect(201, 96, 138, 30, AMBER), label(90, 116, "表層"), label(270, 116, "表層"),
        wave(27, 153, 3, 11, 126, INK), wave(207, 153, 3, 11, 126, INK),
        wave(27, 63, 3, 13, 126, BLUE), wave(207, 63, 3, 25, 126, BLUE),
    ),
    "planning-period": scene(
        "同じ時間の中で周期を比べる", "上の二つは一往復の時間が近い",
        label(64, 59, "地震動"), wave(120, 54, 2, 16, 206, ORANGE),
        label(64, 111, "超高層棟"), wave(120, 106, 2.1, 16, 206, BLUE),
        label(64, 162, "低層棟"), wave(120, 157, 6, 16, 206, INK),
    ),
    "planning-wind": scene(
        "上から見た風と建物", "横向きの力の線が中心を外れると回転も起きる",
        rect(111, 62, 129, 102), dot(175, 113, 5), label(166, 155, "中心"),
        arrow(21, 112, 100, 112, BLUE), label(61, 93, "平均風向", BLUE),
        arrow(216, 106, 216, 36, ORANGE), label(285, 51, "横向きの力", ORANGE),
        path("M201 113a26 26 0 1 1 -26 -26", INK, 2), arrow(199, 126, 201, 112),
    ),
    "planning-model": comparison(
        "柱脚が固定", "柱脚が少し回る", "分割を増やしても支点の条件は変わらない",
        rect(46, 151, 88, 9), rect(224, 151, 88, 9), path("M90 151Q90 101 114 64", INK, 5),
        path("M268 151Q274 100 305 64", INK, 5), path("M258 151l4 -6 6 6 6 -6 4 6", ORANGE, 3),
        path("M90 150V61 M268 150V61", GRAY, 1, dashed=True),
        arrow(68, 49, 112, 49, BLUE), arrow(246, 49, 290, 49, BLUE),
    ),
    "planning-actual": comparison(
        "机を置く", "同じ位置に重い棚", "実際に何が載り、どこへ力が入るかを見る",
        rect(24, 144, 134, 19), rect(202, 144, 134, 19),
        path("M48 144V94H134V144", INK, 4), arrow(91, 105, 91, 141),
        rect(226, 48, 86, 95, AMBER), path("M226 80h86M226 112h86", INK),
        "".join(arrow(x, 53, x, 138, RED) for x in (243, 269, 295)),
    ),
    "planning-age": comparison(
        "築30年の柱A", "築30年の柱B", "同じ経過年数でも、傾きやひび割れは異なる",
        rect(60, 49, 60, 108), path("M242 157l15 -108h60l-15 108Z", INK, 2, PLATE),
        path("M254 71l22 16 -5 13 26 23 -3 9 11 6", RED, 3),
        path("M46 158h88M228 158h88"), path("M242 157V49", GRAY, 1, dashed=True),
    ),
    "planning-shape": comparison(
        "壁が下まで続く", "下階に壁がない", "赤い階に変形が偏りやすい形かを見る",
        grid(27, 49, 3), rect(69, 49, 42, 96, AMBER),
        grid(207, 49, 3), rect(249, 49, 42, 48, AMBER),
        path("M207 97v48M249 97v48M291 97v48M333 97v48", RED, 4),
    ),
    "planning-wrap": comparison(
        "斜めのひび割れ", "周囲に巻く繊維", "横向きの繊維がひび割れをまたぐ",
        rect(58, 45, 64, 112), rect(238, 45, 64, 112),
        path("M58 143l64 -83M238 143l64 -83", RED, 3),
        "".join(path(f"M234 {y}h72", BLUE, 5) for y in range(52, 154, 14)),
        arrow(48, 56, 15, 56), arrow(132, 145, 165, 145),
    ),
    "planning-retrofit": scene(
        "既存の梁から補強材まで", "接合部が力を渡して初めて斜材が働く",
        path("M80 161V59H280V161", INK, 10),
        rect(95, 77, 170, 81, "white"), path("M95 77L265 158M95 158L265 77", BLUE, 5),
        "".join(path(f"M{x} 54v27", ORANGE, 4) for x in (105, 135, 165, 195, 225, 255)),
        arrow(18, 60, 65, 60, BLUE), label(180, 45, "接合部", ORANGE),
    ),
    "planning-slit": comparison(
        "柱と壁が一体", "すき間を設ける", "平面図。右は柱と壁が別々に働く",
        rect(31, 72, 60, 60, AMBER), rect(91, 93, 62, 18), label(61, 107, "柱"), label(122, 82, "壁"),
        rect(204, 72, 60, 60, AMBER), rect(282, 93, 51, 18), label(234, 107, "柱"), label(307, 82, "壁"),
        arrow(273, 136, 273, 107, RED), label(273, 155, "スリット", RED),
    ),
    "planning-elastic": comparison(
        "E＝150GPa", "E＝225GPa", "同じ形に曲がり始める荷重は、右で1.5倍",
        bow(67, "pin"), bow(247, "pin"), label(132, 108, "1倍"), label(311, 108, "1.5倍"),
    ),
    "planning-square": comparison(
        "一辺 b", "一辺 √3 b", "面積が3倍なら、I は9倍",
        rect(60, 72, 60, 60, AMBER), rect(218, 50, 104, 104, AMBER),
        path("M37 102h106M196 102h148", GRAY, 1, dashed=True),
        label(90, 95, "面積 A"), label(270, 95, "面積 3A"),
    ),
    "planning-rotation": comparison(
        "両端ピン", "下端を固定", "右は根元で傾けず、曲がる向きが途中で変わる",
        bow(76, "pin"), bow(256, "fixed"),
    ),
    "planning-free": comparison(
        "両端ピン", "下端固定・上端自由", "片持ちの座屈長さは実長の2倍",
        bow(76, "pin"), bow(245, "free"),
    ),
    "planning-fire-end": scene(
        "耐火性能で想定する時間", "避難が済んだ後も、火災は続き得る",
        rect(45, 62, 108, 40, PLATE), rect(153, 62, 156, 40, AMBER),
        label(99, 87, "避難中"), label(231, 87, "避難後も加熱", ORANGE),
        arrow(45, 114, 333, 114), path("M45 56V122M153 56V122M309 56V122"),
        label(45, 141, "出火"), label(153, 141, "避難完了"), label(309, 141, "火災終了"),
        path("M45 151v10H309v-10", BLUE, 3),
    ),
    "planning-rc-shear": scene(
        "地震によるせん断力 120kN", "RC耐力壁の倍率を地震分に掛ける",
        rect(76, 61, 96, 88, AMBER), path("M57 58H191M57 153H191", INK, 7),
        arrow(24, 42, 120, 42, BLUE), arrow(120, 169, 24, 169, BLUE),
        label(124, 110, "耐力壁"),
        label(259, 80, "係数の下限 2.0"), label(259, 111, "120 × 2.0"),
        label(259, 142, "240kN", BLUE, 17),
    ),
    "planning-elastic-beam": comparison(
        "骨組での力", "板の局部座屈の例", "端の回転と、薄い板の波打ちは別に調べる",
        path("M36 154V65H146V154M36 154L146 65", INK, 4),
        path("M36 65H146", ORANGE, 5), dot(36, 65, 5, "white"), dot(146, 65, 5, "white"),
        arrow(18, 46, 76, 46, BLUE), label(110, 126, "筋かい"),
        path("M211 97Q234 97 247 81T272 97T297 109T327 97", ORANGE, 4),
        path("M211 97H327", GRAY, 1, dashed=True),
        arrow(192, 77, 220, 77, BLUE), arrow(346, 77, 318, 77, BLUE),
        label(269, 61, "圧縮"), label(269, 143, "板を横から見る"),
    ),
    "planning-wall-envelope": comparison(
        "外壁がある", "撤去したまま", "壁を減らすと、雨と音の通り道も変わる",
        rect(85, 45, 14, 119, AMBER), label(132, 58, "室内"), label(311, 58, "室内"),
        path("M270 45V164", GRAY, 1, dashed=True),
        label(43, 60, "雨", BLUE), label(220, 60, "雨", BLUE),
        arrow(22, 68, 81, 91, BLUE), arrow(199, 68, 321, 112, BLUE),
        label(43, 119, "音", ORANGE), label(220, 119, "音", ORANGE),
        arrow(18, 134, 80, 134, ORANGE), arrow(104, 134, 128, 134, ORANGE),
        arrow(196, 134, 322, 134, ORANGE),
    ),
    "planning-shared-basement": scene(
        "地上は別棟、地下は一体", "地下は一体で検討し、地上用の割増しと区別",
        grid(52, 77, 2, 42, 58), grid(224, 49, 2, 42, 86),
        label(73, 97, "A"), label(245, 75, "B"),
        rect(33, 135, 294, 33, AMBER), label(180, 157, "共通の地下階"),
        arrow(93, 64, 32, 64, BLUE), arrow(267, 38, 328, 38, BLUE),
        path("M10 135H33M327 135H350", GRAY),
    ),
    "planning-concrete-grade": scene(
        "同じ床が積み重なる場合の柱の負担", "下の階ほど多くの床から重さが集まる",
        frame(67, 50, 3, 38, 94), path("M67 126V164M161 126V164", ORANGE, 7),
        arrow(114, 31, 114, 47, BLUE), arrow(114, 64, 114, 85, BLUE),
        arrow(114, 101, 114, 123, BLUE),
        path("M173 69H199M173 145H199", GRAY),
        label(257, 74, "床 1 層分"), label(257, 150, "床 3 層分", ORANGE),
    ),
    "planning-road-access": comparison(
        "地震前の道路", "倒壊で塞がる例", "敷地の外にいる人の避難にも影響が及ぶ",
        rect(64, 42, 66, 128, "#e2e8ef"), rect(242, 42, 66, 128, "#e2e8ef"),
        rect(17, 72, 47, 61, AMBER), rect(195, 72, 47, 61, AMBER),
        path("M242 72L282 67L306 91L288 125L242 133Z", RED, 2, "#ffd6ce"),
        arrow(97, 156, 97, 65, BLUE), arrow(275, 156, 275, 129, BLUE),
        label(97, 55, "道路"), label(275, 55, "道路"),
    ),
    "compare-period": (
        "質量は同じ。免震層を柔らかくすると、同じ変位での復元力が小さく、往復に時間がかかる。",
        """<path d="M28 133H155M205 133H332" stroke="#435970" stroke-width="7"/>
        <path d="M45 24H124V92H45ZM222 24H301V92H222Z" fill="none" stroke="#8294a5" stroke-dasharray="4 3"/>
        <path d="M62 24H141V92H62ZM239 24H318V92H239Z" fill="#d2e6fa" stroke="#244d75" stroke-width="2"/>
        <path d="M52 130L69 93M122 130L139 93" stroke="#385978" stroke-width="12"/>
        <path d="M229 130L246 93M299 130L316 93" stroke="#385978" stroke-width="5"/>
        <path d="M130 59H75M307 59H285" stroke="#a34310" stroke-width="5"/>
        <path d="M76 51l-13 8 13 8M286 51l-13 8 13 8" fill="#a34310"/>
        <g text-anchor="middle"><text x="92" y="160">硬い免震層</text><text x="268" y="160">柔らかい免震層</text>
        <text x="92" y="185">戻す力が大きい</text><text x="268" y="185">戻す力が小さい</text></g>""",
    ),
    "compare-bond": (
        "緊張材の長さ方向の断面。グラウトで付着を取る場合と防錆被覆で相対移動を許す場合。",
        """<text x="18" y="24">付着を取る方式　すき間をグラウトで充填</text>
        <path d="M22 40H338V83H22Z" fill="#c8d9e7" stroke="#394d61" stroke-width="3"/>
        <path d="M8 61H352M8 154H352" stroke="#425b70" stroke-width="10"/>
        <path d="M67 40L87 56M125 40L145 56M183 40L203 56M241 40L261 56M76 83L96 66M134 83L154 66M192 83L212 66M250 83L270 66" stroke="#3373a5" stroke-width="3"/>
        <text x="18" y="119">アンボンド方式　被覆で鋼材を守る</text>
        <path d="M22 139H338M22 169H338" stroke="#a04b16" stroke-width="8"/>
        <path d="M78 190H282M92 183L78 190L92 197M268 183L282 190L268 197" fill="none" stroke="#11609e" stroke-width="2.5"/>""",
    ),
}
