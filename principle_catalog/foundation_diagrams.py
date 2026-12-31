"""Soil profiles, stress paths and pile reactions for the foundation lessons."""

from math import cos, exp, pi, sin

from principle_catalog.diagram_shapes import (
    AMBER, BLUE, CONCRETE, GRAY, INK, ORANGE, PAPER, PLATE, RED,
    arrow, dot, label, pair, path, rect,
)

SAND = "#f5e5bf"
CLAY = "#eddad0"
WATER = "#c9e9fc"
GREEN = "#12775c"
SOFT = "#dbf2e9"


def band(y, height, fill):
    return rect(16, y, 328, height, fill, fill)


def pile(x, top=47, bottom=164, width=18):
    return rect(x - width / 2, top, width, bottom - top)


def note(text):
    return label(180, 198, text, BLUE)


def pad(x, y, width):
    return rect(x - width / 2, y, width, 14, CONCRETE)


def load(x, y):
    return arrow(x, y - 30, x, y, ORANGE)


def bulbs(x, y, w):
    return path(f"M{x-w} {y}q{w} {w*2.7} {w*2} 0Z", ORANGE, 2, SAND)


def grains(cx, small):
    radius, columns, rows = (5, 9, 7) if small else (15, 4, 3)
    step = 2 * radius + (4 if small else 2)
    return "".join(
        dot(cx + (i - (columns - 1) / 2) * step + (j % 2 - .5) * radius,
            95 + (j - (rows - 1) / 2) * step, radius, SAND, "#a07a48")
        for i in range(columns) for j in range(rows)
    )


def test(x, confined):
    body = rect(x - 24, 61, 48, 78, CLAY)
    body += pad(x, 48, 62) + pad(x, 139, 62) + arrow(x, 29, x, 47, ORANGE)
    if confined:
        return body + arrow(x - 70, 99, x - 26, 99, BLUE) + arrow(x + 70, 99, x + 26, 99, BLUE)
    return body + path(f"M{x-24} 124l48 -48", RED, 2, dashed=True)


def pressure(x, name, block, top=59):
    left = x - 24
    return (label(x, 27, name) + path(f"M{left} 44V159", INK, 5)
            + path(f"M{left} {top}H{left + (51 if block else 0)}L{left+51} 159H{left}Z",
                   BLUE, 1.8, WATER)
            + "".join(arrow(left + (51 if block else (y - top)*51/(159-top)), y, left, y, BLUE)
                      for y in (top + 19, top + (159-top)*0.59, 148)))


def ground_springs():
    return "".join(
        path(f"M71 {y}h13l6 -6l10 12l10 -12l10 12l6 -6H{x}", GREEN)
        for y, x in ((70, 195), (100, 175), (130, 166), (160, 164))
    )


def base_weights(net, column=800):
    labels = ("反力 200", "自重と土 40", "正味 160") if net else (f"柱 {column}", "土 80", "基礎 120")
    return (rect(158, 35, 44, 78) + pad(180, 113, 246)
            + rect(57, 73, 101, 40, SAND) + rect(202, 73, 101, 40, SAND)
            + label(180, 22, "底版の張出し部（kN/m²）" if net else "荷重の合計（kN）")
            + load(97, 110) + load(264, 110 if net else 125)
            + (label(93, 60, labels[1]) + label(268, 60, labels[1]) if net else
               label(265, 60, labels[2]) + label(93, 60, labels[1])
               + label(180, 55, labels[0], INK, 11) + load(180, 106))
            + "".join(arrow(x, 167, x, 129, BLUE) for x in range(76, 290, 42))
            + note("反力 200 − 下向き 40 ＝ 上向き 160" if net else f"地盤が支える力 ＝ {column + 200:,} kN"))


def group_section(up):
    return (band(63, 104, SAND)
            + "".join(pile(x, 50, 151) for x in (111, 180, 249))
            + pad(180, 36, 194)
            + path("M92 54V166H268V54", ORANGE, 2, dashed=True)
            + "".join(arrow(x, 135 if up else 75, x, 75 if up else 135, ORANGE) for x in (65, 295))
            + arrow(180, 33 if up else 6, 180, 6 if up else 33, RED))


def moment_curve(axis, pinned):
    # Along the depth z, use t = βz and scale M by H/(2β).
    def point(t):
        ratio = exp(-t) * (2 * sin(t) if pinned else sin(t) - cos(t))
        return axis + 76 * ratio, 42 + t * 32

    color, fill = (ORANGE, SAND) if pinned else (BLUE, WATER)
    peak = point(pi / 4 if pinned else pi / 2)
    curve = "".join(f"L{x:.1f} {y:.1f}" for x, y in (point(i / 20) for i in range(81)))
    return (path(f"M{axis} 42{curve}H{axis}Z", color, 2, fill)
            + dot(*peak, 4, color, color))


def head(x, pinned):
    dx = 49 if pinned else 25
    top = x + dx
    curve = f"M{top} 59Q{x} 100 {x} 154" if pinned else f"M{top} 59C{top} 99 {x} 90 {x} 154"
    return (path(f"M{x} 59V154", GRAY, 1.5, dashed=True) + path(curve, BLUE, 7)
            + arrow(x - 54, 52, top - 12, 52, ORANGE)
            + (dot(top, 57, 7, PAPER) if pinned else pad(top, 46, 40))
            + arrow(x, 35, top, 35, GREEN))


FOUNDATION_DIAGRAMS = {
    "foundation-void-space": (
        "粒の体積をそろえて隙間を集め直した模式図。粘土の方が間隙比が大きい例。",
        pair("砂", "粘土") + "".join(
            rect(x, 105, 110, 55, SAND) + rect(x, 105 - gap, 110, gap, WATER)
            + label(x + 55, 137, "土粒子") + label(x + 55, 110 - gap / 2, "隙間", BLUE)
            for x, gap in [(36, 32), (214, 62)]
        ) + note("同じ量の粒で、隙間を集めて比べる"),
    ),
    "foundation-wet-clay": (
        "同じ粘土で水の量が異なる例。軟らかい試料は一定の荷重で大きく変形する。",
        pair("硬い状態", "水が多く軟らかい例") + "".join(
            path(f"M{x-51} 158V75h102v83Z", GRAY, 1.5, dashed=True)
            + rect(x - w, y, 2 * w, 158 - y, CLAY) + pad(x, y - 14, 102)
            + load(x, y - 14) for x, w, y in [(91, 53, 85), (269, 68, 114)]
        ) + note("点線は押す前の形。載せる力は同じ"),
    ),
    "foundation-strain-curve": (
        "横ずれが増えると応力の伸びが鈍り、原点と応力点を結ぶ線の傾きが小さくなる。",
        arrow(53, 160, 53, 34) + arrow(53, 160, 321, 160)
        + label(53, 21, "せん断応力") + label(289, 181, "ひずみ")
        + path("M53 160Q107 49 284 40", GRAY, 3)
        + path("M53 160L86 115", GREEN, 3) + dot(86, 115, 4, GREEN)
        + path("M53 160L254 42", ORANGE, 2) + dot(254, 42, 4, ORANGE)
        + label(110, 59, "急な傾き", GREEN) + arrow(98, 69, 79, 116, GREEN)
        + label(248, 107, "緩い傾き", ORANGE) + arrow(218, 95, 202, 75, ORANGE)
        + label(126, 188, "傾きがせん断剛性の目安"),
    ),
    "foundation-uplift-water": (
        "地下水位が高くなると底版に働く上向きの水圧が増す。",
        pair("低い地下水位", "高い地下水位") + "".join(
            rect(x - 77, y, 154, 183-y, WATER, WATER)
            + rect(x - 49, 38, 98, 87, PAPER) + pad(x, 125, 112)
            + path(f"M{x-77} {y}h28M{x+49} {y}h28", BLUE)
            + "".join(arrow(x + dx, 141 + size, x + dx, 140, BLUE) for dx in (-31, 0, 31))
            for x, y, size in [(91, 108, 18), (269, 56, 38)]
        ) + note("青い矢印は底版を押す水圧"),
    ),
    "foundation-drain-path": (
        "砕石の柱を通って地中の水を逃がす。",
        band(56, 114, SAND) + rect(157, 56, 46, 114, WATER, GRAY)
        + "".join(dot(x, y, 5, PLATE, GRAY) for x in (164, 195) for y in range(65, 165, 16))
        + "".join(arrow(x, y, end, y, BLUE) for x, end in [(94, 154), (266, 206)] for y in (86, 138))
        + arrow(180, 151, 180, 27, BLUE) + label(247, 30, "排水")
        + label(62, 116, "緩い砂") + label(280, 114, "緩い砂") + note("砕石の隙間が水の逃げ道になる"),
    ),
    "foundation-cement": (
        "地盤に固化材を混合し、土の変形を抑える。",
        pair("砂層", "深層混合処理の例") + band(57, 116, SAND)
        + "".join(rect(x, 57, 24, 110, SOFT, GREEN) for x in (201, 239, 277, 315))
        + path("M180 32V178", GRAY, 1.5, dashed=True)
        + label(90, 115, "未改良") + note("緑は固化材を混ぜて固めた部分"),
    ),
    "foundation-mat": (
        "一枚の底版が柱の荷重を広い範囲に分ける。",
        band(101, 77, SAND) + rect(167, 101, 92, 77, CLAY, CLAY) + pad(180, 87, 286)
        + "".join(rect(x-11, 49, 22, 38) + load(x, 49) for x in (75, 211, 294))
        + "".join(arrow(x, 155, x, 104, GREEN) for x in (57, 98, 140, 279, 310))
        + label(213, 149, "軟らかい層") + note("一体の底版で周りにも力を伝える"),
    ),
    "foundation-level-sink": (
        "一様な沈下では柱の高さの差が増えない。不同沈下では梁が傾く。",
        pair("一様な沈下", "不同沈下") + band(122, 56, SAND)
        + path("M26 119H335", GRAY, 1.5, dashed=True)
        + path("M47 136V66H135V136M224 124V54L312 86V156", INK, 8)
        + "".join(pad(x, y, 43) for x, y in [(47, 136), (135, 136), (224, 124), (312, 156)])
        + note("沈下量と柱ごとの沈下差を分ける"),
    ),
    "foundation-wide-pile": (
        "真上から見た杭と水平反力。一定の圧力で支持する幅が広がると、同じ長さ当たりの反力が増える。",
        pair("狭い幅", "広い幅") + "".join(
            rect(x, 42, w, 129, CONCRETE)
            + "".join(arrow(x + i, 149, x + i, 71, BLUE) for i in range(12, w, 22))
            for x, w in [(68, 46), (211, 116)]
        ) + note("平面図　青は水平反力の向き"),
    ),
    "foundation-phases": (
        "全体100cm³のうち空気10と水30が間隙をつくり、粒が60を占める。",
        label(180, 22, "全体 100 cm³")
        + rect(57, 37, 144, 22, PAPER) + rect(57, 59, 144, 42, WATER)
        + rect(57, 101, 144, 80, SAND) + label(129, 53, "空気 10")
        + label(129, 85, "水 30", BLUE) + label(129, 145, "土粒子 60")
        + path("M210 37h10v64h-10", GREEN) + label(274, 61, "間隙 40", GREEN)
        + label(274, 84, "水は75％", BLUE),
    ),
    "foundation-pores": (
        "砂の粗い粒の間には広い流路がある。粘土の細い隙間には水が残りやすい。",
        pair("砂の粒と水", "粘土の粒と水")
        + rect(18, 38, 146, 114, WATER, WATER) + rect(196, 38, 146, 114, WATER, WATER)
        + grains(91, False) + grains(269, True)
        + label(91, 178, "流れやすい", BLUE) + label(269, 178, "流れにくい", BLUE),
    ),
    "foundation-stress": (
        "全応力120が一定なら、水圧が45から60に増すと粒の負担は75から60に減る。",
        label(180, 24, "上からの重さは一定（kN/m²）")
        + rect(30, 46, 187.5, 39, SAND) + rect(217.5, 46, 112.5, 39, WATER)
        + rect(30, 116, 150, 39, SAND) + rect(180, 116, 150, 39, WATER)
        + label(124, 71, "粒 75") + label(274, 71, "水 45", BLUE)
        + label(105, 141, "粒 60") + label(255, 141, "水 60", BLUE)
        + arrow(216, 100, 182, 100, BLUE) + note("粒が支える分 ＋ 水圧 ＝ 全応力 120"),
    ),
    "foundation-shear": (
        "上面が横にずれると土の形が変わる。ずれが大きいほど粒同士が滑る。",
        pair("小さなずれ", "大きなずれ")
        + rect(37, 65, 95, 83, PAPER, GRAY) + rect(200, 65, 95, 83, PAPER, GRAY)
        + path("M37 148l9 -83h95l-9 83Z", GREEN, 2, SOFT)
        + path("M200 148l39 -83h95l-39 83Z", ORANGE, 2, SAND)
        + arrow(37, 47, 54, 47, GREEN) + arrow(200, 47, 239, 47, ORANGE)
        + label(91, 174, "硬さを保つ") + label(269, 174, "滑りで減衰が増す"),
    ),
    "foundation-valley": (
        "同じ地表高さでも谷の中央では軟弱層が厚く、地層を調べる位置が重要。",
        band(58, 112, CLAY) + path("M16 86Q66 67 136 128T275 121L344 92V170H16Z", INK, 1.5, PLATE)
        + pad(65, 45, 72) + pad(193, 45, 72) + pad(300, 45, 72)
        + path("M65 45H300", INK, 5) + label(180, 25, "平らに見える地表")
        + arrow(65, 63, 65, 78, ORANGE) + arrow(193, 63, 193, 144, ORANGE)
        + arrow(300, 63, 300, 106, ORANGE) + label(129, 92, "軟弱層")
        + label(78, 154, "硬い地層") + note("谷の中央では軟弱層が厚い"),
    ),
    "foundation-tip-layer": (
        "硬い層が薄ければ杭の下の粘土にも圧力が届く。調査は先端下まで続ける。",
        band(39, 66, SAND) + band(105, 29, PLATE) + band(134, 43, CLAY)
        + pile(100, 23, 114, 33) + label(100, 15, "杭")
        + path("M84 114L53 167M116 114L147 167", ORANGE, 2, dashed=True)
        + arrow(100, 117, 100, 161, ORANGE) + label(222, 123, "硬い砂礫層")
        + label(222, 161, "軟らかい粘土") + arrow(308, 25, 308, 171, BLUE)
        + label(255, 66, "調査深さ", BLUE) + note("杭先端より下の土を確かめる"),
    ),
    "foundation-compression": (
        "一軸試験は側圧なし、三軸試験は周囲からの圧力を変えられる。",
        pair("一軸圧縮", "三軸圧縮") + test(91, False) + test(269, True)
        + label(91, 178, "側圧なし") + label(269, 178, "側圧を設定", BLUE),
    ),
    "foundation-drain": (
        "一定の荷重のもと、粘土から排水されるにつれて高さが減る。",
        pair("載荷直後", "排水が進んだ後")
        + rect(47, 66, 88, 93, WATER) + rect(225, 99, 88, 60, CLAY)
        + pad(91, 52, 96) + pad(269, 85, 96) + load(91, 52) + load(269, 85)
        + label(91, 108, "水が負担") + label(269, 135, "粒が負担")
        + path("M203 52H333", GRAY, 1.5, dashed=True)
        + arrow(241, 104, 241, 58, BLUE) + arrow(297, 104, 297, 58, BLUE)
        + label(91, 180, "水圧が高い") + label(269, 180, "隙間が縮む"),
    ),
    "foundation-spt": (
        "質量63.5kgのおもりを76cm落とす。予備15cmの後の30cmの打撃回数がＮ値。",
        rect(83, 14, 8, 160) + rect(62, 16, 50, 25, AMBER)
        + arrow(125, 28, 125, 78, ORANGE) + label(198, 30, "質量 63.5 kg")
        + label(198, 61, "落下 76 cm") + rect(24, 88, 130, 32, SAND)
        + rect(24, 120, 130, 64, SOFT) + rect(77, 88, 20, 96, CONCRETE)
        + label(240, 110, "予備打ち 15 cm") + label(240, 146, "本打ち 30 cm", GREEN)
        + label(240, 171, "この回数がＮ値", GREEN),
    ),
    "foundation-bore": (
        "ボーリング孔の筒を膨らませ、横方向の圧力と孔の広がりを測定する。",
        band(45, 124, SAND) + rect(156, 45, 48, 125, PAPER)
        + path("M163 67C121 85 121 137 163 154H197C239 137 239 85 197 67Z", BLUE, 2, WATER)
        + arrow(154, 111, 83, 111, BLUE) + arrow(206, 111, 277, 111, BLUE)
        + label(180, 26, "孔の内側から押す") + label(71, 88, "孔壁") + label(289, 88, "孔壁")
        + note("押す圧力と横の変位を測る"),
    ),
    "foundation-spring": (
        "杭頭を横に押すと上部の土が大きく変形し、深部の変位は小さくなる。",
        band(56, 122, SAND) + path("M71 64V167", GRAY, 5) + ground_springs()
        + path("M165 178V42", GRAY, 1.5, dashed=True)
        + path("M165 178C165 85 205 98 205 45", BLUE, 8)
        + arrow(110, 40, 200, 40, ORANGE) + label(148, 23, "水平力")
        + label(274, 88, "浅い所で") + label(274, 110, "大きく動く")
        + note("杭の曲がりを地盤ばねで支える"),
    ),
    "foundation-settlement": (
        "即時には土の形が変わり、圧密では水が抜けて地層が薄くなる。",
        pair("即時沈下", "圧密沈下")
        + path("M24 76Q36 48 58 80H124Q146 48 158 76V156H24Z", INK, 1.5, CLAY)
        + pad(91, 65, 68) + load(91, 65) + arrow(81, 112, 38, 112, ORANGE)
        + arrow(101, 112, 144, 112, ORANGE) + rect(201, 98, 136, 58, CLAY)
        + path("M201 66H337", GRAY, 1.5, dashed=True) + pad(269, 83, 68) + load(269, 83)
        + arrow(216, 122, 216, 55, BLUE) + arrow(322, 122, 322, 55, BLUE)
        + label(91, 180, "形が変わる") + label(269, 180, "排水で縮む"),
    ),
    "foundation-yield": (
        "同じ80から110への増加で、甲は降伏点80を超え、乙は降伏点140まで余裕がある。",
        label(180, 23, "鉛直有効応力（kN/m²）")
        + label(52, 79, "甲") + label(52, 140, "乙")
        + "".join(path(f"M86 {y}H321", GRAY) + arrow(86, y, 193, y, ORANGE)
                  for y in (74, 135))
        + path("M86 58V90M300 119V151", BLUE, 4) + label(86, 49, "降伏 80", BLUE)
        + label(300, 110, "降伏 140", BLUE) + label(193, 49, "110")
        + label(86, 161, "80") + label(193, 161, "110")
        + note("甲は境を超え、乙は境の手前"),
    ),
    "foundation-heave": (
        "掘削して残った粘土層に、下の被圧砂層から上向きの水圧が作用する。",
        band(39, 82, SAND) + rect(88, 35, 184, 51, PAPER, PAPER)
        + band(86, 37, CLAY) + band(123, 55, WATER)
        + label(180, 26, "掘削で重さが減る") + label(180, 109, "残った粘土")
        + "".join(arrow(x, 151, x, 123, BLUE) for x in (78, 146, 214, 282))
        + label(180, 171, "被圧水のある砂層", BLUE) + label(180, 65, "掘削した空間")
        + note("下からの水圧が掘削底を押す"),
    ),
    "foundation-width": (
        "同じ接地圧なら幅の大きい基礎ほど圧力の及ぶ範囲が深い。下の粘土にも注意。",
        pair("狭い載荷面", "広い載荷面")
        + band(133, 46, CLAY) + bulbs(91, 62, 29) + bulbs(269, 62, 67)
        + pad(91, 48, 58) + pad(269, 48, 134)
        + label(90, 161, "下の粘土層") + label(268, 99, "圧力の範囲")
        + note("同じ接地圧で幅を変えた例"),
    ),
    "foundation-preload": (
        "鉛直ドレーンの間を水が横に移動し、透水性の高い柱を通って外へ出る。",
        band(64, 111, CLAY) + path("M36 64L75 32H285L324 64Z", INK, 1.5, SAND)
        + label(180, 22, "上からの荷重")
        + "".join(rect(x-8, 60, 16, 107, WATER, BLUE) + arrow(x, 150, x, 44, BLUE)
                  + arrow(x-43, 102, x-11, 102, BLUE) + arrow(x+43, 127, x+11, 127, BLUE)
                  for x in (73, 180, 287))
        + note("水は近くの排水路まで横に移動"),
    ),
    "foundation-movement": (
        "壁の右側の土に対し左へ離れると主働、右へ押し込むと受働。",
        pair("主働土圧", "受働土圧")
        + rect(69, 68, 93, 83, SAND, SAND) + rect(250, 68, 92, 83, SAND, SAND)
        + path("M65 55V157M246 55V157", INK, 8)
        + arrow(66, 44, 24, 44, ORANGE) + arrow(246, 44, 302, 44, ORANGE)
        + arrow(100, 110, 73, 110, BLUE) + arrow(329, 110, 254, 110, BLUE)
        + label(91, 175, "離れると小さい") + label(269, 175, "押すと大きい")
        + note("青は土から壁に働く圧力"),
    ),
    "foundation-axial-modulus": (
        "一軸圧縮試験の縦軸は圧縮応力、横軸は軸ひずみ。原点と曲線上の点を結ぶ直線の傾きが変形係数。",
        arrow(42, 155, 42, 32) + arrow(42, 155, 323, 155)
        + label(64, 22, "圧縮応力") + label(291, 174, "軸ひずみ")
        + path("M42 155Q119 23 229 38Q258 40 293 71", GRAY, 3)
        + path("M42 155L91.17 89.03", GREEN, 3) + dot(91.17, 89.03, 4, GREEN)
        + path("M42 89.03H91.17V155", GREEN, 1, dashed=True)
        + label(198, 104, "直線の傾き", GREEN) + label(198, 123, "＝ 変形係数", GREEN)
        + note("応力の読み取り位置もそろえる"),
    ),
    "foundation-load-direction": (
        "擁壁背面の地表に加えた下向きの荷重で、壁に働く水平方向の圧力も増す。",
        rect(126, 78, 216, 87, SAND, SAND) + rect(107, 65, 19, 100)
        + pad(134, 164, 163) + label(227, 27, "資材の重さ", ORANGE)
        + "".join(load(x, 77) for x in (156, 202, 248, 294))
        + label(242, 127, "背面の土") + label(61, 107, "土圧が", BLUE)
        + label(61, 127, "増す", BLUE) + arrow(182, 114, 127, 114, BLUE),
    ),
    "foundation-adjacent-cut": (
        "基礎のすぐ横を掘り下げると、掘削側で根入れ部分にかかる土の押さえが小さくなる。",
        band(61, 108, SAND) + rect(224, 60, 122, 61, PAPER, PAPER)
        + path("M224 61H344", GRAY, 1, dashed=True)
        + rect(87, 35, 38, 100) + pad(106, 135, 112)
        + label(105, 25, "基礎") + label(281, 49, "元の地表")
        + label(278, 108, "掘削後") + arrow(279, 64, 279, 88, ORANGE)
        + path("M162 149H224M195 121H224", BLUE, 1, dashed=True)
        + arrow(202, 121, 202, 149, BLUE) + note("低い側で有効な土の厚さを確認"),
    ),
    "foundation-plan-eccentricity": (
        "北を上にした平面。重心より東にある抵抗中心と重心の東西方向のずれがねじれの原因。",
        rect(41, 38, 278, 126, CONCRETE)
        + "".join(dot(x, y, 7, PAPER) for x in (61, 299) for y in (58, 146))
        + label(180, 22, "北") + label(21, 108, "西") + label(339, 108, "東")
        + dot(143, 101, 5, ORANGE) + arrow(143, 101, 143, 43, ORANGE)
        + label(102, 83, "地震力", ORANGE) + label(113, 120, "重心")
        + path("M149 101H209", INK, 2, dashed=True)
        + dot(215, 101, 5, GREEN) + arrow(215, 101, 215, 157, GREEN)
        + label(246, 85, "抵抗中心") + label(248, 134, "抵抗", GREEN)
        + note("二つの力の作用線が東西にずれる"),
    ),
    "foundation-surcharge": (
        "均質な土の自重による土圧は三角形、地表の広い一様荷重による増分は長方形。",
        pressure(90, "土の自重", False) + pressure(270, "一様載荷の増分", True)
        + note("同じ深さで二つの土圧を足す"),
    ),
    "foundation-pressure": (
        "土の自重による圧力は三角形、広い一様荷重の増分は長方形、水圧は水面から三角形。",
        pressure(64, "土の自重", False) + pressure(180, "一様載荷", True)
        + pressure(296, "水圧", False, 90)
        + path("M271 90H340", BLUE, 1.5, dashed=True) + label(310, 78, "水面", BLUE)
        + note("壁の同じ深さに働く圧力を足す"),
    ),
    "foundation-wall": (
        "Ｌ型擁壁の前端が転倒の支点。背面の土の重さは底版の持ち上がりを抑える。",
        rect(99, 58, 208, 89, SAND, SAND) + rect(82, 34, 17, 113)
        + pad(194, 147, 226) + dot(81, 161, 5, RED, RED)
        + arrow(157, 88, 100, 88, BLUE) + label(139, 75, "土圧", BLUE)
        + arrow(233, 79, 233, 141, ORANGE) + label(233, 47, "土の重さ", ORANGE)
        + arrow(302, 171, 302, 117, GREEN)
        + label(61, 186, "前端が支点", RED) + label(246, 187, "浮こうとする端", GREEN),
    ),
    "foundation-slip": (
        "左へ滑ろうとする基礎に、底面の摩擦と突起の側面に対する反力が右向きに働く。",
        band(109, 69, SAND) + rect(94, 31, 18, 60) + pad(180, 91, 228)
        + rect(166, 105, 25, 53) + arrow(206, 61, 46, 61, ORANGE)
        + label(215, 34, "滑ろうとする向き", ORANGE)
        + arrow(211, 111, 287, 111, GREEN) + label(257, 135, "底面摩擦", GREEN)
        + arrow(107, 141, 165, 141, GREEN) + label(90, 164, "土の反力", GREEN)
        + note("摩擦や突起で滑動に抵抗"),
    ),
    "foundation-circle": (
        "地盤を含む円弧すべりでは、底版の前端から離れた円の中心回りに土と壁が動く。",
        path("M19 124H122V72H341V182H19Z", INK, 1, SAND)
        + rect(112, 54, 14, 70) + pad(158, 124, 93)
        + path("M47 124A156 156 0 0 0 314 72", RED, 3)
        + path("M47 124L167 24L314 72", GRAY, 1.5, dashed=True)
        + dot(167, 24, 4, INK) + label(245, 23, "円の中心")
        + arrow(260, 106, 227, 139, ORANGE) + label(177, 109, "背面土")
        + note("壁の下を通るすべり面"),
    ),
    "foundation-joint": (
        "長い壁を区切った例。右側の地盤が沈むと、継手で変位差を受けられる。",
        rect(21, 56, 153, 82) + rect(186, 75, 153, 82)
        + rect(21, 138, 153, 35, SAND) + rect(186, 157, 153, 16, SAND)
        + label(180, 21, "伸縮継手") + arrow(180, 29, 180, 68, BLUE)
        + arrow(272, 32, 272, 70, ORANGE) + label(94, 104, "壁")
        + label(257, 124, "沈む側") + note("境目で変位差を受ける"),
    ),
    "foundation-bearing": (
        "直接基礎の下の土が両側へ逃げると、脇にある土の重さが動きを抑える。",
        band(67, 110, SAND) + pad(180, 86, 118) + rect(165, 31, 30, 55)
        + path("M24 68Q72 237 180 100Q288 237 336 68", ORANGE, 2, dashed=True)
        + arrow(180, 42, 180, 80, RED)
        + arrow(125, 135, 57, 92, ORANGE) + arrow(235, 135, 303, 92, ORANGE)
        + load(68, 80) + load(292, 80)
        + label(68, 34, "押さえ") + label(292, 34, "押さえ")
        + note("荷重を受ける土が脇へ滑り出す"),
    ),
    "foundation-shape": (
        "同じ面積4平方メートルでも短辺と縦横比が変わる。",
        pair("2 m × 2 m", "1 m × 4 m")
        + rect(56, 68, 70, 70, WATER, BLUE) + rect(199, 86, 140, 35, WATER, BLUE)
        + label(91, 108, "4 m²") + label(269, 108, "4 m²")
        + label(91, 171, "短辺 2 m") + label(269, 171, "短辺 1 m"),
    ),
    "foundation-slope": (
        "斜面の肩近くでは斜面側に土が少なく、すべりが地表へ抜けやすい。",
        path("M17 57H209L338 166H17Z", INK, 1, SAND)
        + pad(153, 44, 84) + load(153, 44)
        + path("M114 58Q165 194 289 124", RED, 3, dashed=True)
        + arrow(185, 75, 253, 123, ORANGE)
        + label(267, 45, "斜面の肩") + label(94, 125, "地盤")
        + note("斜面側へのすべりにも注意"),
    ),
    "foundation-gross": (
        "地盤の接地圧には柱の荷重、基礎自重、埋戻し土の重さが含まれる。",
        base_weights(False),
    ),
    "foundation-gross-design": (
        "柱900kNに基礎自重120kNと埋戻し土80kNを足して1,100kNを地盤が支える。",
        base_weights(False, column=900),
    ),
    "foundation-net": (
        "上向きの地盤反力から、下向きの底版自重と埋戻し土を差し引く。",
        base_weights(True),
    ),
    "foundation-basement": (
        "地下室下の独立基礎では地下床の下、べた基礎では外の地表が根入れの起点。",
        pair("独立基礎", "べた基礎") + band(52, 110, SAND)
        + rect(38, 47, 91, 59, PAPER) + pad(83, 106, 91)
        + rect(76, 120, 14, 22) + pad(83, 142, 52)
        + rect(209, 47, 95, 95, PAPER) + pad(256, 142, 95)
        + arrow(146, 120, 146, 156, BLUE) + arrow(322, 52, 322, 156, BLUE)
        + path("M126 120H158M109 156H158M302 52H337M302 156H337", BLUE, 1)
        + label(82, 81, "地下室") + label(257, 90, "地下室")
        + label(91, 185, "地下床下面から") + label(269, 185, "外部地表から"),
    ),
    "foundation-float": (
        "底面全体を水が押す。浮力は上向きに1500kN、重さは下向きに1200kN。",
        band(70, 88, WATER) + rect(69, 37, 222, 75, PAPER)
        + pad(180, 110, 228) + label(180, 62, "重さ 1,200 kN")
        + arrow(180, 69, 180, 108, ORANGE)
        + "".join(arrow(x, 155, x, 125, BLUE) for x in range(90, 271, 45))
        + label(180, 183, "水が押し上げる力 1,500 kN", BLUE),
    ),
    "foundation-pile": (
        "杭の押込みに対して周囲の土と先端下の土がともに上向きに抵抗する。",
        band(53, 92, SAND) + band(145, 41, PLATE) + pile(158, 39, 145, 36)
        + load(158, 39) + label(98, 28, "荷重", ORANGE)
        + arrow(130, 125, 130, 72, GREEN) + arrow(186, 125, 186, 72, GREEN)
        + label(256, 101, "周面の摩擦", GREEN)
        + arrow(158, 183, 158, 146, BLUE) + label(249, 171, "先端の抵抗", BLUE),
    ),
    "foundation-pull": (
        "杭を上に引く力に浮力が加わり、杭の自重と土の摩擦が下向きに抵抗する。",
        band(61, 119, WATER) + pile(180, 46, 145, 44)
        + arrow(180, 46, 180, 10, ORANGE) + label(244, 25, "引抜き")
        + arrow(180, 68, 180, 128, INK) + label(86, 99, "杭の自重")
        + arrow(212, 68, 212, 128, GREEN) + label(275, 99, "摩擦", GREEN)
        + arrow(180, 178, 180, 146, BLUE) + label(250, 168, "浮力", BLUE),
    ),
    "foundation-downward-friction": (
        "杭より粘土の沈下量が大きいため、粘土が杭の側面を下へ引く。",
        band(90, 67, CLAY) + band(157, 22, SAND) + pile(180, 52, 174, 34)
        + path("M16 37H344", GRAY, 1, dashed=True)
        + label(83, 22, "粘土の沈下", ORANGE) + arrow(83, 38, 83, 88, ORANGE)
        + label(243, 22, "杭の沈下", BLUE) + arrow(180, 38, 180, 52, BLUE)
        + arrow(151, 100, 151, 148, RED) + arrow(209, 100, 209, 148, RED)
        + label(79, 127, "負の摩擦", RED) + label(278, 127, "負の摩擦", RED)
        + note("粘土に引かれて杭の圧縮力が増す"),
    ),
    "foundation-head-drift": (
        "同じ水平力なら回転を固定した杭のほうが横移動は小さい。",
        pair("回転自由", "回転固定") + head(70, True) + head(264, False)
        + label(91, 178, "横移動が大きい") + label(269, 178, "横移動が小さい"),
    ),
    "foundation-drag": (
        "杭より土が下がる上部では負の摩擦。中立点より下では上向きの摩擦。軸力の山は中立点。",
        band(46, 67, CLAY) + band(113, 66, SAND) + pile(118, 30, 177, 27)
        + label(99, 19, "杭と周面摩擦") + label(267, 19, "圧縮軸力 →")
        + arrow(94, 56, 94, 99, RED) + arrow(142, 56, 142, 99, RED)
        + arrow(94, 165, 94, 127, GREEN) + arrow(142, 165, 142, 127, GREEN)
        + path("M212 33V178M212 46H243L317 113L251 178H212Z", BLUE, 2, WATER)
        + path("M16 113H344", ORANGE, 2, dashed=True)
        + label(54, 101, "下向き", RED) + label(54, 138, "上向き", GREEN)
        + label(260, 107, "最大", BLUE) + note("中立点で摩擦の向きが変わる"),
    ),
    "foundation-fix": (
        "同じ水平力でピンの杭頭は傾いて大きく動き、固定の杭頭は傾かず移動が小さい。",
        pair("回転自由", "回転固定") + head(70, True) + head(264, False)
        + label(91, 178, "杭頭曲げはゼロ") + label(269, 178, "杭頭曲げが生じる"),
    ),
    "foundation-moment": (
        "左側が杭頭固定の端部と同じ向き。地中で逆向きになる曲げの山はピンのほうが大きい。",
        pair("固定", "ピン")
        + path("M107 41V175M253 41V175", GRAY, 1.5, dashed=True)
        + moment_curve(107, False) + moment_curve(253, True)
        + label(60, 101, "端部") + label(320, 73, "山")
        + note("縦は深さ、横は曲げの大きさと向き"),
    ),
    "foundation-lever": (
        "同じ荷重で杭の曲げ剛性を大きくすると、土の反力を受け渡す深さと曲げの腕が増す。",
        pair("細い杭", "太い杭") + pile(84, 57, 160, 12) + pile(260, 57, 160, 24)
        + arrow(28, 48, 85, 48, ORANGE) + arrow(204, 48, 261, 48, ORANGE)
        + arrow(146, 87, 92, 87, GREEN) + arrow(327, 126, 273, 126, GREEN)
        + path("M57 48V87M233 48V126", BLUE, 2, dashed=True)
        + label(91, 180, "腕が短い") + label(269, 180, "腕が長い"),
    ),
    "foundation-share": (
        "基礎梁が同じだけ移動するとき、水平力の分担は太い杭のほうが大きい。",
        band(78, 101, SAND) + pad(180, 47, 280) + arrow(114, 26, 240, 26, ORANGE)
        + path("M83 60V171M241 60V171", GRAY, 2, dashed=True)
        + path("M83 170C83 121 111 121 111 61", BLUE, 9)
        + path("M241 170C241 121 269 121 269 61", BLUE, 21)
        + arrow(68, 68, 106, 68, RED) + arrow(169, 68, 255, 68, RED)
        + label(53, 151, "小", INK, 15)
        + label(301, 151, "大") + note("同じ移動量で水平力を比べる"),
    ),
    "foundation-quake": (
        "杭頭は建物から水平力を受ける。深さによって違う地盤の動きも杭を曲げる。",
        band(57, 65, CLAY) + band(122, 57, PLATE)
        + path("M162 48V174", GRAY, 2, dashed=True)
        + path("M162 174C162 110 231 130 220 45", INK, 14)
        + arrow(115, 34, 222, 34, ORANGE) + label(85, 20, "建物の慣性力")
        + arrow(115, 82, 207, 82, BLUE) + arrow(115, 104, 192, 104, BLUE)
        + arrow(115, 144, 150, 144, BLUE) + label(62, 99, "地盤変位", BLUE)
        + label(287, 90, "軟らかい") + label(287, 151, "硬い")
        + note("層の境目でも杭が曲がる"),
    ),
    "foundation-exposure": (
        "杭だけが元の高さを保つと、地表の沈下量の分だけ横からの支えがなくなる。",
        pair("沈下前", "沈下後") + rect(20, 60, 141, 109, SAND, SAND)
        + rect(199, 100, 141, 69, SAND, SAND) + pile(91, 46) + pile(269, 46)
        + path("M195 60H342", GRAY, 1.5, dashed=True)
        + arrow(227, 61, 227, 98, ORANGE) + label(306, 86, "1 m")
        + arrow(43, 80, 79, 80, GREEN) + arrow(43, 128, 79, 128, GREEN)
        + arrow(221, 128, 257, 128, GREEN) + note("地面から出た区間は横支えがない"),
    ),
    "foundation-slope-pile": (
        "斜面側へ押すと、前の土が少ない斜面近くの杭は負担水平力が小さい。",
        path("M16 68H245L344 175H16Z", INK, 1.5, SAND)
        + pile(99, 56) + pile(226, 56) + pad(162, 42, 185)
        + arrow(115, 25, 219, 25, ORANGE)
        + arrow(186, 102, 111, 102, GREEN) + arrow(262, 102, 238, 102, GREEN)
        + label(149, 138, "大") + label(265, 138, "小")
        + note("同じ変位での地盤の押し返し"),
    ),
    "foundation-embed": (
        "地下外壁を押し返す土と、杭の周りで横から支える土の二つの伝達経路。",
        band(57, 118, SAND) + rect(78, 32, 146, 73, PAPER)
        + pad(151, 105, 154) + pile(104, 119) + pile(199, 119)
        + arrow(98, 18, 208, 18, ORANGE) + label(152, 75, "地下室")
        + arrow(310, 77, 227, 77, GREEN) + arrow(276, 146, 210, 146, GREEN)
        + label(278, 51, "外壁へ") + label(304, 151, "杭へ")
        + note("地盤から水平抵抗を受ける位置"),
    ),
    "foundation-block": (
        "押込みでは枠内の土と杭が一緒に下へ動く破壊も確認する。",
        group_section(False) + note("点線の外周と底で抵抗を調べる"),
    ),
    "foundation-pull-block": (
        "杭間の土が杭とともに持ち上がる場合と、個々の杭が抜ける場合の抵抗を比較する。",
        group_section(True) + note("杭と土を一緒に引き上げる場合"),
    ),
    "foundation-group": (
        "単杭と比べ、杭が近接すると杭の下の圧力が重なって深く届く。",
        pair("単杭", "群杭") + bulbs(91, 98, 26) + bulbs(269, 98, 60)
        + pile(91, 48, 98) + "".join(pile(x, 48, 98) + load(x, 53) for x in (230, 269, 308))
        + load(91, 53) + note("杭1本に働く力は同じ"),
    ),
    "foundation-group-h": (
        "平面で見ると杭が押す土の範囲が重なる。前後に並ぶ杭の抵抗は独立しない。",
        label(180, 24, "杭を上から見た図") + arrow(74, 45, 282, 45, ORANGE)
        + path("M80 106L216 60V152Z", GREEN, 2, SOFT)
        + path("M165 106L301 60V152Z", BLUE, 2, WATER)
        + path("M165 106L216 89V123Z", GREEN, 1.5, AMBER)
        + dot(80, 106, 17, PLATE) + dot(165, 106, 17, PLATE)
        + label(66, 152, "後列") + label(171, 166, "前列")
        + note("押す方向の土が一部重なる"),
    ),
    "foundation-length": (
        "同じ圧縮軸力なら10mで2mm縮む例では20mで4mm縮む。",
        pair("杭長 10 m", "杭長 20 m")
        + pile(91, 58, 111, 25) + pile(269, 58, 164, 25)
        + load(91, 58) + load(269, 58) + path("M42 96.4L78.5 111H103.5L256.5 164H281.5L309 175", GRAY, 3)
        + label(91, 155, "縮み 2 mm") + label(269, 188, "縮み 4 mm"),
    ),
    "foundation-raft": (
        "支持杭では底が離れる可能性がある。パイルド・ラフトでは底版と杭で共同支持する。",
        pair("支持杭基礎", "パイルド・ラフト")
        + rect(20, 87, 142, 85, SAND, SAND) + rect(198, 73, 142, 99, SAND, SAND)
        + "".join(pile(x, 73, 142) + arrow(x, 170, x, 144, GREEN)
                  for x in (51, 131, 229, 309))
        + pad(91, 59, 141) + pad(269, 59, 141) + load(91, 59) + load(269, 59)
        + arrow(269, 125, 269, 76, BLUE) + label(91, 110, "隙間")
        + label(91, 191, "杭が支える") + label(269, 191, "底版と杭が支える"),
    ),
    "foundation-tower": (
        "右向きの水平力を受けると、左の杭に引抜き、右の杭に押込みが生じる。",
        rect(134, 21, 92, 111, CONCRETE)
        + path("M134 57H226M134 93H226", INK) + pad(180, 132, 126)
        + arrow(38, 40, 129, 40, ORANGE) + label(81, 24, "地震力")
        + pile(141, 146, 190) + pile(219, 146, 190)
        + arrow(113, 190, 113, 148, BLUE) + arrow(247, 148, 247, 190, RED)
        + label(67, 175, "引抜き", BLUE) + label(291, 175, "押込み", RED),
    ),
    "foundation-uneven": (
        "平面で地震力の作用線と抵抗の中心がずれると、基礎をねじる作用が生じる。",
        rect(67, 33, 230, 129, CONCRETE)
        + "".join(dot(x, y, 9, PAPER) for x in (99, 261) for y in (56, 139))
        + label(179, 24, "短い杭の側") + dot(180, 64, 5, GREEN)
        + arrow(180, 64, 122, 64, GREEN) + label(214, 51, "抵抗", GREEN)
        + dot(180, 105, 5, ORANGE) + arrow(180, 105, 315, 105, ORANGE)
        + label(143, 110, "重心") + label(253, 94, "地震力", ORANGE)
        + path("M180 64V105", BLUE, 2, dashed=True)
        + note("上から見た力の作用線のずれ"),
    ),
    "foundation-dense": (
        "同じ砂でも密な並びでは粒が隣を乗り越えて動く。緩い並びには移動先がある。",
        pair("緩い砂", "密な砂")
        + "".join(dot(x, 135, 16, SAND) for x in (42, 105, 150, 216, 248, 280, 312))
        + dot(61, 94, 16, AMBER) + dot(232, 107, 16, AMBER)
        + arrow(80, 90, 120, 90, ORANGE)
        + path("M246 89Q256 69 272 87", ORANGE, 2)
        + arrow(259, 78, 274, 90, ORANGE) + arrow(232, 54, 232, 86, BLUE)
        + arrow(61, 42, 61, 74, BLUE) + label(91, 177, "動く余地がある")
        + label(269, 177, "隣の粒を乗り越える"),
    ),
    "foundation-particle-water": (
        "同じ量の粒を細かく分けると表面が広くなり、水が触れる場所が多くなる。",
        pair("粗い粒", "細かい粒")
        + dot(91, 100, 45, SAND, BLUE)
        + "".join(dot(x, y, 15, SAND, BLUE)
                  for x in (229, 269, 309) for y in (60, 100, 140))
        + label(91, 174, "粒の表面は青線")
        + label(269, 174, "表面が増える", BLUE)
        + note("同じ面積を分けた模式図"),
    ),
    "foundation-drawdown": (
        "鉛直全応力120が一定で水圧が60から40に下がると、粒の負担が60から80へ増す。",
        label(180, 22, "鉛直全応力は120のまま（kN/m²）")
        + rect(30, 39, 150, 40, SAND) + rect(180, 39, 150, 40, WATER)
        + label(105, 64, "粒 60") + label(255, 64, "水 60", BLUE)
        + arrow(180, 95, 230, 95, ORANGE) + label(115, 100, "くみ上げ")
        + rect(30, 111, 200, 40, SAND) + rect(230, 111, 100, 40, WATER)
        + label(130, 137, "粒 80") + label(280, 137, "水 40", BLUE)
        + note("水圧が20減り、粒の負担が20増す"),
    ),
    "foundation-equal-pressure": (
        "同じ地盤で接地圧を一定にするには幅の広い基礎ほど多くの荷重を載せる。",
        pair("幅 2 m", "幅 4 m") + band(76, 102, "#f2eee6")
        + bulbs(91, 76, 32) + bulbs(269, 76, 64)
        + pad(91, 62, 64) + pad(269, 62, 128)
        + "".join(load(x, 62) for x in (75, 107, 221, 253, 285, 317))
        + label(91, 151, "浅い") + label(269, 130, "深い")
        + note("一様な地盤で圧力の届く深さを比較"),
    ),
    "foundation-deep-sand": (
        "直接基礎の下で液状化した砂層が排水後に薄くなり、その上の地盤も下がる。",
        pair("地震前", "排水後")
        + rect(19, 64, 144, 51, PLATE) + rect(197, 88, 144, 51, PLATE)
        + pad(91, 50, 95) + pad(269, 74, 95)
        + rect(19, 115, 144, 57, SAND) + rect(197, 139, 144, 33, SAND)
        + label(91, 93, "上の地層") + label(269, 117, "上の地層")
        + label(91, 149, "緩い飽和砂") + label(269, 161, "締まった砂")
        + path("M198 50H341", GRAY, 2, dashed=True) + arrow(210, 50, 210, 85, ORANGE)
        + note("下の層が縮むと上の地層も沈む"),
    ),
    "foundation-same": (
        "杭と地盤の下がり方が同じなら相対変位はない。土のほうが沈めば杭を下へ引く。",
        pair("同じだけ沈む", "土が多く沈む")
        + "".join(rect(x-68, 99 if x == 90 else 130, 136, 44, CLAY, CLAY)
                  + pile(x+16, 99, 154, 30) + path(f"M{x-68} 57h136", GRAY, 1, dashed=True)
                  + arrow(x+16, 59, x+16, 98, BLUE)
                  + arrow(x-36, 59, x-36, 98 if x == 90 else 129, ORANGE)
                  + label(x-36, 48, "土") + label(x+16, 48, "杭") for x in (90, 269))
        + label(91, 180, "ずれはゼロ") + label(269, 180, "負の摩擦が生じる"),
    ),
    "foundation-bridge": (
        "一方が沈みやすい場合、曲がりにくい基礎梁を介して反対側の基礎も荷重を受ける。",
        pair("柔らかい梁", "剛強な梁")
        + "".join(rect(x-67, 118, 67, 45, PLATE) + rect(x, 118, 67, 45, CLAY)
                  + pad(x-46, 104, 43) + load(x+46, 74) for x in (91, 269))
        + pad(137, 133, 43) + pad(315, 109, 43)
        + path("M45 104C95 104 92 133 137 133", INK, 5)
        + path("M223 104L315 109", INK, 11) + arrow(302, 84, 226, 84, BLUE)
        + label(91, 183, "沈下差が大きい") + label(269, 183, "隣でも支える"),
    ),
    "foundation-rest": (
        "床に支えられた地下外壁は横に動かない。擁壁は背面の土から離れると主働側に移る。",
        pair("地下外壁", "動ける擁壁")
        + rect(101, 66, 62, 89, SAND) + rect(255, 66, 84, 89, SAND)
        + path("M24 49H97V156H24", INK, 8)
        + path("M251 49V156H335", INK, 8) + arrow(249, 52, 204, 52, ORANGE)
        + arrow(150, 105, 104, 105, BLUE) + arrow(284, 105, 258, 105, BLUE)
        + label(58, 88, "床で") + label(58, 108, "支える") + label(91, 181, "静止土圧")
        + label(269, 181, "主働土圧"),
    ),
    "foundation-cut": (
        "擁壁前面の土が工事でなくなると、前面の受働抵抗を期待できない。",
        pair("掘る前", "掘った後")
        + "".join(rect(x, 61, 63, 85, SAND) + rect(x-16, 42, 16, 99) + pad(x+10, 139, 106)
                  + arrow(x+37, 86, x+3, 86, ORANGE) for x in (97, 275))
        + rect(21, 109, 60, 30, CLAY) + arrow(31, 124, 78, 124, GREEN)
        + path("M199 139V109H259", GRAY, 2, dashed=True)
        + label(91, 180, "前の土が抵抗") + label(269, 180, "前面の土がない"),
    ),
    "foundation-boundary": (
        "隣地境界の擁壁が前にずれると、立ったままでも底版が隣地に入る。",
        rect(18, 69, 112, 104, CLAY, CLAY) + rect(130, 69, 208, 104, SAND, SAND)
        + path("M130 28V177", RED, 2, dashed=True) + label(130, 19, "隣地境界", RED)
        + path("M141 52V139H282", GRAY, 8)
        + path("M88 52V139H229", INK, 8) + arrow(245, 47, 158, 47, ORANGE)
        + label(51, 102, "隣地") + label(248, 103, "敷地")
        + note("倒れずに滑っても境界を越える"),
    ),
    "foundation-friction": (
        "砂は押さえると横に滑りにくい。飽和粘土を急に押すと隙間の水が荷重を受け持つ。",
        pair("排水する砂", "非排水の飽和粘土")
        + rect(24, 90, 134, 63, SAND) + rect(202, 90, 134, 63, WATER)
        + pad(91, 76, 134) + pad(269, 76, 134) + load(91, 76) + load(269, 76)
        + arrow(44, 66, 70, 66, ORANGE) + arrow(112, 96, 61, 96, GREEN)
        + arrow(233, 145, 233, 95, BLUE) + arrow(305, 145, 305, 95, BLUE)
        + label(91, 135, "粒のかみ合い") + label(269, 128, "水圧")
        + label(91, 180, "横の抵抗が増す") + label(269, 180, "水が負担する"),
    ),
    "foundation-mobilize": (
        "押込みが小さいうちに周面の抵抗は上限に近づき、先端はさらに押し込むことで抵抗が育つ。",
        label(180, 19, "各部で発揮した抵抗の割合")
        + path("M33 38V162H326") + path("M33 45H324", GRAY, 1, dashed=True)
        + path("M33 162Q45 45 108 45H320", GREEN, 3)
        + path("M33 162C163 148 193 45 320 45", BLUE, 3)
        + label(107, 77, "周面", GREEN) + label(242, 106, "先端", BLUE)
        + label(180, 188, "杭を押し込んだ量 →"),
    ),
    "foundation-improve": (
        "締固めで砂粒の間を詰める方法と、砂利の柱から水を逃がす方法を比べる。",
        pair("締固め", "グラベルドレーン")
        + rect(22, 53, 138, 108, WATER, WATER) + rect(198, 53, 138, 108, SAND, SAND)
        + "".join(dot(47 + x*26 + (y%2)*13, 74 + y*23, 12, SAND, "#a07a48")
                  for x in range(4) for y in range(4))
        + rect(257, 53, 22, 108, WATER, BLUE)
        + arrow(218, 99, 255, 99, BLUE) + arrow(318, 124, 281, 124, BLUE)
        + arrow(268, 146, 268, 33, BLUE)
        + label(91, 182, "砂を密にする") + label(269, 182, "水を逃がす"),
    ),
    "foundation-phi": (
        "主働状態で砂の内部摩擦角が大きいほど同じ深さでの土圧が小さい。",
        pair("摩擦角が小さい砂", "摩擦角が大きい砂")
        + "".join(rect(x, 53, 108, 96, SAND, SAND) + path(f"M{x} 43V158", INK, 7)
                  + arrow(x+4, 39, x-20, 39, ORANGE) for x in (40, 218))
        + arrow(130, 99, 45, 99, BLUE) + arrow(263, 99, 223, 99, BLUE)
        + label(91, 177, "主働土圧が大きい") + label(269, 177, "主働土圧が小さい"),
    ),
    "foundation-pile-limit": (
        "柱から杭材へ、杭材から地盤へと伝わる力には、途中の二つの上限がある。",
        band(81, 88, SAND) + band(169, 29, PLATE)
        + pile(101, 35, 169, 37) + load(101, 35) + arrow(101, 50, 101, 151, ORANGE)
        + label(195, 22, "柱からの荷重") + label(223, 71, "杭材は950 kNまで")
        + arrow(101, 195, 101, 171, GREEN) + label(231, 189, "地盤は1,200 kNまで"),
    ),
    "foundation-coat": (
        "負の摩擦が生じる範囲に滑りやすい層を挟み、土が下へ動く力を杭に伝えにくくする。",
        band(43, 82, CLAY) + band(125, 53, SAND)
        + pile(154, 24, 167, 30) + path("M135 43V123M173 43V123", BLUE, 5)
        + arrow(110, 55, 110, 106, ORANGE) + label(63, 79, "土が沈む")
        + label(253, 80, "滑りやすい層", BLUE) + path("M175 96L303 96", BLUE, 1)
        + arrow(179, 167, 179, 136, GREEN) + label(259, 156, "下の抵抗は残す"),
    ),
    "foundation-loss": (
        "同じ横移動に対し、液状化層の押し返しは小さくなる。",
        pair("液状化前", "液状化時")
        + "".join(rect(x-26, 52, 140, 110, fill, fill)
                  + pile(x, 46, 168) + arrow(x-17, 37, x+22, 37, ORANGE)
                  for x, fill in ((47, SAND), (225, WATER)))
        + "".join(arrow(x+w, y, x+12, y, GREEN) for x, w in ((47, 89), (225, 40)) for y in (75, 106, 137))
        + label(91, 184, "抵抗が大きい") + label(269, 184, "抵抗が小さい"),
    ),
    "foundation-building-height": (
        "同じ根入れ深さに対し、地上高さが大きいと相対的に地中の割合が減る。",
        pair("低い建物", "高い建物") + band(127, 45, SAND)
        + rect(57, 84, 68, 77, CONCRETE) + rect(235, 38, 68, 123, CONCRETE)
        + path("M16 127H344", GREEN, 2)
        + arrow(137, 128, 137, 161, BLUE) + arrow(315, 128, 315, 161, BLUE)
        + label(179, 114, "地表") + note("地下の深さは同じ"),
    ),
}
