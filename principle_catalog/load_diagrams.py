"""Schematics for loads, wind and seismic response. Dimensions are in the shared SVG view box."""

from math import cos, exp, pi, sin

from .diagram_shapes import AMBER, BLUE, GRAY, INK, ORANGE, PLATE, RED, arrow, dot, label, pair, path, rect


def scene(title, caption, *drawing):
    return (
        f"{title}。{caption}。",
        label(180, 22, title) + "".join(drawing) + label(180, 197, caption, BLUE),
    )


def comparison(left, right, caption, *drawing):
    return f"{left}と{right}。{caption}。", pair(left, right) + "".join(drawing) + label(180, 200, caption, BLUE)


def bars(title, caption, a, b, length_a, length_b, value_a, value_b):
    return scene(
        title, caption,
        label(49, 76, a), label(49, 142, b),
        rect(96, 53, length_a, 34, PLATE), rect(96, 119, length_b, 34, AMBER),
        label(303, 76, value_a), label(303, 142, value_b),
    )


def frame(x, y, floors, step=37, width=88):
    """Draw from the roof down, leaving space beside each floor for force arrows."""
    return (
        path(f"M{x} {y + floors * step}V{y}h{width}v{floors * step}", INK, 4)
        + "".join(path(f"M{x} {y + i * step}h{width}", INK, 3) for i in range(1, floors))
        + rect(x - 9, y + floors * step, width + 18, 7)
    )


def load(x, y, width, count, height, color=BLUE):
    return "".join(arrow(x + j * width / (count - 1), y, x + j * width / (count - 1), y + height, color)
                   for j in range(count))


def wave(x, y, periods, amplitude, width, color):
    points = [
        f"{x + width * i / 100:.1f},{y - amplitude * sin(i / 100 * 2 * pi * periods):.1f}"
        for i in range(101)
    ]
    return path(f"M{x} {y}h{width}", GRAY, 1, dashed=True) + path("M" + "L".join(points), color, 2.5)


def sway(x, offsets, hinges=()):
    guide = path(f"M{x} 163V49h72V163", GRAY, 1, dashed=True)
    body = rect(x - 9, 163, 90, 6)
    for i, (lo, hi) in enumerate(zip(offsets, offsets[1:])):
        y = 163 - 38 * i
        body += path(f"M{x+lo} {y}l{hi-lo} -38h72l{lo-hi} 38", INK, 3)
        if i in hinges:
            body += dot(x + hi, y - 38, 5, AMBER) + dot(x + hi + 72, y - 38, 5, AMBER)
    return guide + body


def wind_trace(y, rough):
    d = "l12 9 10 -25 14 32 12 -18 12 9 10 -30 12 38 17 -12 12 -11 13 8" if rough else (
        "l12 2 10 -6 14 8 12 -4 12 3 10 -7 12 7 17 -3 12 -3 13 3"
    )
    return path(f"M211 {y}h130", GRAY, 1, dashed=True) + path(f"M212 {y}{d}", BLUE, 2.5)


BASEMENT = (
    rect(18, 96, 324, 78, "#dceaf3", "#dceaf3")
    + path("M18 96H342", GRAY, dashed=True) + label(50, 87, "地面")
    + frame(127, 40, 2, 56, 106)
)


def decay_trace(x, damping, color):
    """Same initial displacement, plotted against cycles, not elapsed time."""
    points = []
    for step in range(161):
        phase = 2 * pi * step / 20
        value = 46 * exp(-damping * phase) * cos(phase)
        points.append(f"{x + step * 0.8:.1f},{96 - value:.1f}")
    return path(f"M{x} 96h128", GRAY, 1, dashed=True) + path("M" + "L".join(points), color, 2)


LOAD_DIAGRAMS = {
    "loads-rc-unit-weight": comparison(
        "無筋・1m³", "鉄筋入り・1m³", "同じ体積で比べる例（鉄筋は模式図）",
        rect(40, 50, 102, 88), rect(218, 50, 102, 88),
        *(dot(x, y, 5, ORANGE) for x in (232, 257, 281, 306) for y in (64, 124)),
        label(91, 162, "23kN"), label(269, 162, "24kN", BLUE),
        label(269, 99, "＋1kN", INK),
    ),
    "loads-roof-wind-direction": comparison(
        "風向①", "風向②", "同じ隅の吸上げを比べる（模式例）",
        *(rect(x, 60, 96, 69) + rect(x, 60, 22, 19, AMBER) for x in (55, 233)),
        arrow(15, 70, 50, 70, BLUE), arrow(208, 34, 232, 58, BLUE),
        label(91, 156, "吸上げ 1.2", INK), label(269, 156, "吸上げ 2.0", RED),
        label(180, 181, "係数の絶対値", GRAY, 12),
    ),
    "loads-period-by-frame": comparison(
        "全階RC造", "全階鉄骨造・木造", "同じ高さ20mでの略算値",
        frame(53, 40, 4, 25, 76), frame(231, 40, 4, 25, 76),
        label(91, 169, "0.02 × 20 ＝ 0.4秒"),
        label(269, 169, "0.03 × 20 ＝ 0.6秒", BLUE),
    ),
    "loads-internal-damping": comparison(
        "RC造・3％の例", "鉄骨造・2％の例", "同じ振幅からの自由振動（模式図）",
        decay_trace(27, 0.03, BLUE), decay_trace(205, 0.02, ORANGE),
        label(91, 164, "8往復後の振幅 約22％", BLUE, 13),
        label(269, 164, "8往復後の振幅 約37％", ORANGE, 13),
    ),
    "loads-permanent": scene(
        "商品を運び出した後の床断面", "仕上げの重さは床版にかかり続ける",
        rect(33, 124, 294, 38), label(180, 149, "床版"),
        rect(33, 103, 294, 21, AMBER), label(180, 119, "仕上げ"),
        path("M59 97V51H119V97Z", GRAY, dashed=True), arrow(130, 70, 211, 70, ORANGE),
        label(262, 75, "商品を搬出"), load(51, 108, 41, 2, 26), load(268, 108, 41, 2, 26),
    ),
    "loads-surface": scene(
        "床の1m四方を切り出す", "1m² × 0.15m ＝ 0.15m³",
        path("M38 100L102 53H269L205 100Z", INK, 2, "#d8eafa"),
        rect(38, 100, 167, 24), path("M205 100L269 53V77L205 124Z", INK, 2, AMBER),
        label(121, 149, "1m"), label(48, 68, "1m"), path("M221 115H267V143", ORANGE),
        label(280, 163, "厚さ150mm", ORANGE),
    ),
    "loads-live-columns": scene(
        "荷物の真下と柱が支える範囲", "床は局所の集中、柱は広い範囲の負担を見る",
        frame(60, 94, 1, 68, 240), rect(85, 48, 60, 28, AMBER), label(115, 67, "書類"),
        load(92, 77, 46, 3, 16, ORANGE), label(247, 80, "床"), path("M60 114H300", BLUE),
        arrow(60, 119, 60, 151, BLUE), arrow(300, 119, 300, 151, BLUE), label(180, 144, "柱へ伝わる", BLUE),
    ),
    "loads-storeys": scene(
        "支える床の枚数を上から数える", "一番下の柱には5層分が集まる",
        frame(119, 43, 5, 25, 122),
        "".join(label(80, 48 + 25 * i, f"{i+1}層分") for i in range(5)),
        "".join(arrow(248, 43 + 25*i, 248, 64 + 25*i, BLUE) for i in range(5)),
        path("M119 143v25M241 143v25", ORANGE, 6), label(304, 162, "柱脚"),
    ),
    "loads-separate": comparison(
        "暴風時", "地震時", "風が壁を押す場合と地面が動く場合を分ける",
        frame(67, 66, 2, 43, 70), frame(234, 66, 2, 43, 70),
        "".join(arrow(14, y, 60, y, BLUE) for y in (71, 103, 135)),
        arrow(220, 171, 320, 171, ORANGE), arrow(232, 66, 195, 66, BLUE), arrow(232, 109, 195, 109, BLUE),
        label(90, 49, "壁に風圧", BLUE), label(270, 49, "床に慣性力", BLUE),
    ),
    "loads-long-snow": bars("雪による曲げだけを比較", "固定荷重や積載荷重の分は減らさない",
                           "短期", "長期", 150, 105, "100kN·m", "70kN·m"),
    "loads-quake-snow": bars("雪による軸力のうち加える分", "地震時は200kNの35％を組み合わせる",
                            "短期の雪", "地震時", 160, 56, "200kN", "70kN"),
    "loads-wind-snow": comparison(
        "雪なし", "雪あり", "同じ上向き100kNでも雪があると引抜きは減る",
        frame(44, 92, 1, 47, 92), frame(224, 92, 1, 47, 92),
        rect(224, 81, 92, 10, PLATE),
        arrow(65, 90, 65, 38, ORANGE), arrow(245, 80, 245, 28, ORANGE),
        arrow(115, 63, 115, 90, BLUE), arrow(295, 48, 295, 84, BLUE),
        label(129, 55, "60", BLUE), label(307, 43, "80", BLUE),
        label(90, 174, "上へ40kN"), label(270, 174, "上へ20kN"),
    ),
    "loads-snow-unit": scene(
        "同じ1m²に積み重なる雪", "厚さ30cmなら20N × 30層 ＝ 600N",
        rect(50, 148, 89, 6, AMBER), label(94, 133, "1cm"),
        "".join(rect(213, 154 - j * 4, 92, 4, PLATE) for j in range(1, 31)),
        label(173, 91, "30cm"), label(94, 174, "20N"), label(259, 174, "600N"),
    ),
    "loads-projection": scene(
        "片流れ屋根を真横から見る", "鉛直の雪の柱を水平面に並べる",
        path("M47 110L273 44V87L47 153Z", BLUE, 2, "#deeffc"),
        path("M47 153L273 87", INK, 5),
        "".join(path(f"M{47+dx} {110-dx*66/226}v43", BLUE, 1) for dx in range(12,226,18)),
        path("M47 153V158H273V87", ORANGE, dashed=True), label(312, 70, "50cm"),
        label(129, 61, "斜面50m²"), label(180, 176, "水平40m²", ORANGE),
    ),
    "loads-pitch": comparison(
        "雪止めなし", "雪止めあり", "同じ急勾配でも雪を止めると荷重が残る",
        path("M58 165L116 40M238 165L296 40", INK, 5), arrow(81, 48, 38, 141, BLUE),
        path("M247 139L276 76L257 68L228 130Z", BLUE, 2, PLATE),
        path("M249 143l-36 -16", ORANGE, 6), label(118, 152, "滑る"), label(298, 152, "残る"),
    ),
    "loads-removal": scene(
        "雪下ろしの前後で深さを読む", "取り除くのは上の0.6m、残すのは1.0m",
        rect(53, 40, 90, 128), rect(53, 40, 90, 48, AMBER), rect(216, 88, 90, 80),
        label(98, 69, "0.6m"), label(98, 134, "1.0m"), label(261, 134, "1.0m"),
        arrow(154, 126, 206, 126, BLUE), path("M160 88H320", GRAY, dashed=True), label(261, 69, "軽減後"),
    ),
    "loads-drift": comparison(
        "均等な雪", "右に吹きだまり", "全重量が同じでも右の支点に力が集まる",
        rect(22, 70, 136, 32), path("M202 102L338 38V102Z", INK, 2, PLATE),
        path("M15 104H165M195 104H345", INK, 5),
        arrow(90, 36, 90, 95, BLUE), arrow(293, 36, 293, 95, BLUE),
        arrow(22, 151, 22, 110, ORANGE), arrow(158, 151, 158, 110, ORANGE),
        arrow(202, 137, 202, 110, ORANGE), arrow(338, 165, 338, 110, ORANGE),
        label(90, 144, "反力は同じ"), label(270, 144, "右が大きい"),
    ),
    "loads-rain": scene(
        "雨水が雪の中に残る間を考える", "長く緩い屋根では軒まで排水に時間がかかる",
        path("M31 101L325 127V153L31 127Z", BLUE, 2, "#d4edff"),
        path("M31 127L325 153", INK, 5), load(45, 63, 263, 8, 36),
        label(180, 47, "雨"), arrow(166, 126, 297, 138, ORANGE),
        label(48, 152, "棟"), label(325, 173, "軒"), label(176, 168, "水が移動"),
    ),
    "loads-pressure": scene(
        "1m四方の12区画に同じ圧力", "600N × 12 ＝ 7,200N",
        "".join(rect(42 + i*42, 42 + j*42, 42, 42) + dot(63 + i*42, 63 + j*42, 4, BLUE, BLUE)
                for i in range(4) for j in range(3)),
        label(281, 76, "● 各区画に", BLUE), label(281, 102, "600N", BLUE), label(281, 130, "手前向き"),
    ),
    "loads-profile": scene(
        "同じ高さの平均風速を比較", "開けた区分Ⅰに比べ、密集したⅣでは平均が低い",
        path("M14 158H346M180 39V158", INK), rect(198, 102, 38, 56), rect(244, 80, 40, 78), rect(292, 124, 41, 34),
        path("M16 61H343", GRAY, dashed=True), arrow(29, 61, 156, 61, BLUE), arrow(211, 61, 276, 61, BLUE),
        label(90, 110, "遮る物が少ない"), label(90, 179, "区分Ⅰ"), label(269, 179, "区分Ⅳ"),
    ),
    "loads-gust": scene(
        "風の強さの時間変化（模式）", "平均が同じでも瞬間の山は異なる",
        path("M40 43V151H330"), path("M40 105H327", GRAY, dashed=True),
        path("M40 105l26 -6 20 10 28 -8 25 8 40 -6 29 7 36 -10 41 6 39 -4", BLUE),
        path("M40 105L63 78L87 132L126 98L140 123L165 51L195 129L220 114L252 79L290 132L325 101", ORANGE, 3),
        label(165, 43, "突風", ORANGE), label(89, 172, "変動が小さい", BLUE), label(263, 172, "変動が大きい", ORANGE),
        arrow(250, 143, 279, 143), label(307, 143, "時間"),
    ),
    "loads-gust-roughness": scene(
        "それぞれの平均に対する風の変動", "破線は各地点の平均、乱れが大きいのはⅣ",
        label(35, 69, "Ⅰ"), label(35, 141, "Ⅳ"), path("M57 80H171M57 156H171"),
        rect(61, 128, 30, 28), rect(99, 108, 24, 48), rect(130, 121, 24, 35),
        arrow(62, 58, 164, 58, BLUE), wind_trace(61, False), wind_trace(137, True),
    ),
    "loads-gust-height": scene(
        "粗度区分ⅢでのGf", "10〜40mは直線、両端の外側は一定",
        path("M60 42V151H330"), path("M60 58H105L273 124H330", BLUE, 4),
        label(35, 64, "2.5"), label(35, 129, "2.1"),
        path("M105 58V151M273 124V151M60 124H273", GRAY, 1, dashed=True),
        label(105, 171, "10m"), label(273, 171, "40m"), label(196, 171, "高さH"),
    ),
    "loads-net-pressure": scene(
        "壁を外から内へ押す向きを正とする", "外圧 ＋0.8 から内圧 −0.2 を引く",
        rect(166, 41, 28, 125), label(85, 74, "屋外 ＋0.8"), label(269, 74, "室内 −0.2"),
        arrow(28, 101, 162, 101, BLUE), arrow(199, 101, 235, 101, ORANGE),
        label(92, 141, "押す", BLUE), label(266, 141, "引く", ORANGE),
    ),
    "loads-shape": comparison(
        "陸屋根", "切妻屋根", "同じ風向でも屋根の形で流れ方が違う",
        frame(48, 92, 1, 65), frame(227, 105, 1, 52), path("M227 105L271 68L315 105", INK, 4),
        path("M9 81Q50 54 95 68T170 81M190 90L260 43Q296 33 343 75", BLUE, 3),
        arrow(10, 121, 41, 121, BLUE), arrow(190, 121, 221, 121, BLUE),
    ),
    "loads-local": scene(
        "屋根全体と端の一枚を上から見る", "一部の強い吸上げは全面で同時には起こらない",
        "".join(rect(19+36*i, 52+36*j, 36, 36, AMBER if i == j == 0 else PLATE)
                for i in range(5) for j in range(3)),
        path("M37 65V39H246V51", ORANGE), label(278, 72, "局部のピーク", ORANGE),
        arrow(201, 133, 248, 133, BLUE), label(291, 137, "全体で平均", BLUE),
    ),
    "loads-eaves": scene(
        "軒先を横から見る", "上の吸引と下からの押上げはどちらも上向き",
        path("M44 100L270 80V162M165 90V162", INK, 6),
        arrow(83, 89, 83, 39, ORANGE), arrow(83, 157, 83, 108, BLUE),
        label(160, 54, "負圧で吸う", ORANGE), label(161, 179, "正圧で押す", BLUE),
        arrow(10, 118, 53, 118), label(33, 144, "風"),
    ),

    "loads-period": scene(
        "同じ時間に何回往復できるか", "質量を固定し、硬さを4倍にすると周期は半分",
        label(55, 73, "剛性 k"), wave(105, 68, 1, 26, 222, BLUE),
        label(55, 143, "剛性 4k"), wave(105, 138, 2, 26, 222, ORANGE),
        path("M105 37V169M216 37V169M327 37V169", GRAY, 1, dashed=True),
    ),
    "loads-modes": comparison(
        "一次・長い周期", "二次・短い周期", "二次では上下の床が逆向きに動く",
        path("M65 47V159M274 47V159", GRAY, dashed=True),
        path("M65 159L82 104L105 49M274 159L249 104L301 49", INK, 3),
        rect(36, 159, 58, 8), rect(245, 159, 58, 8),
        dot(82, 104, 8, AMBER), dot(105, 49, 8, AMBER), dot(249, 104, 8, AMBER), dot(301, 49, 8, AMBER),
        arrow(94, 104, 128, 104, BLUE), arrow(117, 49, 160, 49, BLUE),
        arrow(236, 104, 197, 104, ORANGE), arrow(314, 49, 348, 49, ORANGE),
    ),
    "loads-damping": scene(
        "同じ周期で押し続けた後の揺れ", "時間の幅は同じ。減衰が大きい方が振幅は小さい",
        label(60, 74, "減衰が小"), wave(115, 70, 3, 30, 215, ORANGE),
        label(60, 146, "減衰が大"), wave(115, 142, 3, 12, 215, BLUE),
        path("M115 110H330", PLATE),
    ),
    "loads-spectrum": comparison(
        "変位 Sd", "擬似加速度 Sa", "擬似速度が一定の区間で周期を2倍にする",
        path("M35 44V145H153M213 44V145H335"),
        path("M61 101L133 57M238 57Q261 85 310 101", BLUE, 3),
        dot(61, 101, 4, AMBER), dot(133, 57, 4, AMBER), dot(238, 57, 4, AMBER), dot(310, 101, 4, AMBER),
        label(61, 166, "T"), label(133, 166, "2T"), label(238, 166, "T"), label(310, 166, "2T"),
        label(88, 55, "2倍"), label(306, 72, "半分"),
    ),
    "loads-inertia": comparison(
        "改修前", "質量を2割減らす", "同じ加速度なら慣性力も8割になる",
        rect(32, 96, 118, 60), rect(211, 108, 118, 48),
        arrow(31, 64, 151, 64, ORANGE), arrow(211, 64, 307, 64, ORANGE),
        label(91, 131, "質量 100％"), label(270, 138, "質量 80％"),
        label(91, 50, "力 100％", ORANGE), label(270, 50, "力 80％", ORANGE),
    ),
    "loads-weight": scene(
        "2層の途中で横に切る", "切り口の上は400＋300＝700kN",
        rect(67, 39, 143, 64, "#deedf8", "#deedf8"), frame(82, 48, 3, 39, 113),
        path("M30 105H226", ORANGE, 3, dashed=True), label(265, 110, "切り口", ORANGE),
        label(261, 53, "300kN"), label(261, 89, "400kN"), label(261, 137, "500kN"),
        label(47, 71, "3層"), label(47, 121, "2層"), label(47, 155, "1層"),
    ),
    "loads-shear": scene(
        "床に加える力と下へ渡す力（kN）", "上から加えると50、80、100と増える",
        frame(133, 48, 3, 39, 87),
        "".join(arrow(118 - f, y, 118, y, ORANGE) + label(42, y + 5, str(f), ORANGE)
                for f, y in [(50, 48), (30, 87), (20, 126)]),
        "".join(arrow(235, y, 235 + f * .66, y, BLUE) + label(324, y + 5, str(f), BLUE)
                for f, y in [(50, 68), (80, 107), (100, 146)]),
    ),
    "loads-mixed": scene(
        "周期の略算に使う高さの割合", "鉄骨の高さ18mを全高30mで割る",
        rect(102, 40, 138, 36, AMBER), rect(102, 76, 138, 36, AMBER), rect(102, 112, 138, 48),
        label(171, 63, "鉄骨"), label(171, 99, "鉄骨"), label(171, 141, "RC"),
        path("M86 40H72V160H86M253 40H264V112H253M253 112H264V160H253"),
        label(39, 105, "30m"), label(300, 80, "18m", ORANGE), label(300, 141, "12m"),
    ),
    "loads-precision": comparison(
        "告示の精算", "支持部も動く例", "左は基礎と杭を変形させず上部の揺れを調べる",
        path("M55 54V137M230 54V137", GRAY, dashed=True),
        path("M55 137Q55 80 89 54H143M230 137Q245 80 296 54H333", INK, 4),
        rect(25, 138, 128, 12), path("M208 133L317 155M218 135l-6 25M301 152l-5 24", ORANGE, 5),
        path("M42 150V171M132 150V171", INK, 5), label(90, 174, "固定", BLUE), label(271, 122, "回転", ORANGE),
        arrow(52, 43, 96, 43, BLUE), arrow(227, 43, 299, 43, BLUE),
    ),
    "loads-ground": scene(
        "Rtが1に保たれる範囲", "地盤ごとに水平区間の右端がTc",
        "".join(label(55, y+5, name) + path(f"M105 {y}h{w}", BLUE, 5)
                + dot(105+w, y, 5, AMBER) + label(145+w, y+5, sec)
                for y, name, w, sec in [(54, "第一種", 80, "0.4秒"), (100, "第二種", 120, "0.6秒"),
                                       (146, "第三種", 160, "0.8秒")]),
        label(103, 174, "0"), arrow(119, 169, 274, 169), label(307, 174, "周期"),
    ),
    "loads-soil-force": bars("T＝2秒でのRt", "同じ地震用重量なら力の比も2倍",
                             "第一種", "第三種", 79, 158, "0.32", "0.64"),
    "loads-distribution": scene(
        "上層へ行くほど支える重量比は小さい", "最下層はAi＝1。上の層では1を超える",
        frame(38, 51, 3, 38, 84), path("M38 165Q42 90 84 51", BLUE, 3),
        label(79, 44, "しなり", BLUE),
        "".join(arrow(151, y, end, y, ORANGE) for y, end in [(65, 268), (103, 232), (141, 205)]),
        label(310, 70, "Ai 大"), label(268, 146, "Ai＝1"), label(234, 174, "分布係数の模式図"),
    ),
    "loads-ai-period": bars("重量比0.25の上層で比べる", "周期の項が0.4から0.5へ増える",
                            "0.5秒", "1秒", 136, 150, "1.70", "1.875"),
    "loads-common-period": scene(
        "一方向の同じ一次の揺れ方", "一つの周期を全体と高さ方向の両方に使う",
        rect(19, 75, 117, 57), label(77, 109, "T＝0.9秒"),
        arrow(139, 94, 202, 57, BLUE), arrow(139, 113, 202, 149, BLUE),
        rect(206, 33, 138, 50, AMBER), rect(206, 125, 138, 50, AMBER),
        label(275, 63, "振動特性 Rt"), label(275, 155, "高さ分布 Ai"),
    ),
    "loads-product": bars("標準値を出発点に係数を掛ける", "地域0.8 × 振動特性0.9 × 分布1",
                          "C₀", "Ci", 150, 108, "0.200", "0.144"),
    "loads-basement": scene(
        "地盤面で上下を分ける", "地下用の水平震度を掛けるのは地下の重量",
        BASEMENT, label(180, 71, "8,000kN"), label(180, 128, "2,000kN"),
        arrow(239, 124, 313, 124, ORANGE), label(289, 150, "160kN", ORANGE),
    ),
    "loads-transfer": scene(
        "地下の柱・壁を通る水平力", "上からの900と地下の120を足して1,020kN",
        BASEMENT, arrow(27, 54, 122, 54, BLUE), label(183, 70, "900kN", BLUE),
        arrow(76, 125, 122, 125, ORANGE), label(183, 129, "120kN", ORANGE),
        path("M94 141H255", INK, 2, dashed=True), label(60, 158, "底で切る"),
    ),
    "loads-cantilever": scene(
        "片持ち床の先が上下に動く", "根元を回そうとする作用は本体へ伝わる",
        rect(59, 43, 37, 130), rect(96, 87, 182, 14),
        path("M96 94Q194 93 278 55M96 94Q194 95 278 133", BLUE, 2, dashed=True),
        arrow(296, 92, 296, 49, ORANGE), arrow(296, 96, 296, 140, ORANGE),
        rect(89, 81, 12, 26, AMBER), label(126, 70, "根元"), label(193, 159, "張出し2.6m"),
    ),
    "loads-tank": scene(
        "屋根上で水槽を支える", "危害防止の措置があっても地震力は残る",
        frame(60, 133, 1, 32, 239), rect(111, 60, 138, 54), rect(111, 83, 138, 31, "#91c9f2"),
        path("M116 114V133M244 114V133M116 114L244 133M244 114L116 133", INK, 3),
        arrow(180, 44, 291, 44, ORANGE), label(302, 83, "地震力", ORANGE),
        label(180, 104, "水"), label(78, 109, "支持部"),
    ),
    "loads-capacity": scene(
        "階ごとに必要耐力との差を見る", "2階の余裕で1階の不足は消えない",
        frame(44, 50, 2, 57, 85), label(86, 83, "2階"), label(86, 141, "1階"),
        path("M211 47V169", INK), rect(211, 59, 105, 27), rect(151, 116, 60, 27, AMBER),
        label(262, 78, "＋70kN"), label(278, 135, "−40kN", RED), label(225, 168, "0"),
    ),
    "loads-collapse": scene(
        "同じ層間変位での力を読む", "壁600kNと柱250kNを同じ位置で足す",
        path("M43 40V156H334"), path("M43 156L168 50V146H315", BLUE, 3),
        path("M43 156L168 112L277 86H320", ORANGE, 3), path("M168 34V156", INK, 1, dashed=True),
        dot(168, 50, 5, AMBER), dot(168, 112, 5, AMBER), label(220, 51, "壁 600", BLUE),
        label(217, 137, "柱 250", ORANGE), label(292, 76, "柱 400", ORANGE),
        label(43, 32, "力"), label(282, 175, "層間変位"),
    ),
    "loads-required": scene(
        "地震による力から目標を決める", "2,000 × 0.4 × 1.25 ＝ 1,000kN",
        rect(19, 70, 88, 69), rect(136, 70, 88, 69, AMBER), rect(253, 70, 88, 69),
        label(63, 97, "Qud"), label(63, 121, "2,000"), label(180, 109, "800"),
        label(297, 97, "Qun"), label(297, 121, "1,000"),
        arrow(108, 104, 133, 104), arrow(225, 104, 250, 104),
        label(119, 56, "Ds 0.4"), label(239, 56, "Fes 1.25"), label(180, 163, "単位 kN"),
    ),
    "loads-ductile": scene(
        "降伏した後にも水平力を保てるか", "粘る架構は大きな変形まで抵抗できる",
        path("M48 45V150H333"), path("M48 150L108 57L120 141H175", ORANGE, 4),
        path("M48 150L133 91L318 81", BLUE, 4), label(194, 56, "急な耐力低下", ORANGE),
        label(249, 109, "降伏後も抵抗", BLUE), label(23, 56, "力"), label(301, 172, "変形"),
    ),
    "loads-irregular": comparison(
        "上下の偏りと剛性率", "平面の偏りと偏心率", "階の硬さとねじれやすさを別に評価する",
        sway(34, (0, 33, 37, 41)), rect(205, 49, 128, 108), rect(213, 54, 12, 97, INK),
        dot(269, 103, 5, AMBER), dot(226, 103, 5, BLUE), arrow(272, 98, 272, 61, ORANGE),
        label(274, 132, "中心のずれ"),
    ),
    "loads-per-floor": scene(
        "柔らかい2階にずれが集中する例", "その階の剛性率を使って割り増す",
        rect(40, 119, 280, 25, "#ffe4ad", "#ffe4ad"),
        path("M68 168V43H161V168", GRAY, dashed=True),
        path("M68 168L72 143L105 118L109 93L113 68L117 43H210L206 68L202 93L198 118L165 143L161 168", INK, 3),
        "".join(path(f"M{x} {y}h93", INK, 3) for x, y in [(72,143), (105,118), (109,93), (113,68)]),
        label(255, 137, "2階・割増し"), label(255, 67, "5階"),
    ),
    "loads-wall-share": scene(
        "保有水平耐力のうち壁が占める割合", "橙が耐力壁、青灰が柱と梁の架構",
        label(57, 75, "壁20％"), label(57, 142, "壁80％"),
        rect(104, 52, 34, 34, AMBER), rect(138, 52, 136, 34), rect(104, 119, 136, 34, AMBER), rect(240, 119, 34, 34),
        label(312, 73, "0.30"), label(312, 141, "0.40"), label(312, 48, "Ds"),
    ),
    "loads-brittle": comparison(
        "付着で力を渡す", "主筋に沿う割裂", "割れが広がると鉄筋の力を渡しにくくなる",
        rect(33, 56, 116, 107), rect(211, 56, 116, 107),
        path("M91 39V167M269 39V167", INK, 10),
        "".join(path(f"M{x-10} {y}h20", INK, 4) for x in (91,269) for y in (66,86,106,126,146)),
        arrow(78, 84, 49, 67, BLUE), arrow(104, 110, 136, 91, BLUE),
        path("M255 56L246 80L257 99L245 120L257 145L249 163", RED, 3),
        arrow(240, 119, 216, 119, RED), arrow(283, 119, 318, 119, RED),
    ),
    "loads-push": scene(
        "層に伝わる力から床への追加分を読む", "下層500kN − 上層300kN ＝ 追加200kN",
        frame(144, 43, 2, 59, 100), arrow(156, 71, 214, 71, BLUE), label(291, 76, "300kN", BLUE),
        arrow(156, 130, 251, 130, BLUE), label(291, 135, "500kN", BLUE),
        arrow(65, 102, 142, 102, ORANGE), label(79, 85, "床で加える", ORANGE),
    ),
    "loads-mechanism": comparison(
        "各層30mm", "1層で90mm", "破線は変形前。屋上のずれは同じ（変形を誇張）",
        sway(32, (0, 16, 32, 48)), sway(209, (0, 48, 48, 48)),
        arrow(32, 38, 80, 38, ORANGE), arrow(209, 38, 257, 38, ORANGE),
    ),
    "loads-timing": comparison(
        "一か所が降伏", "全体崩壊形の例", "丸は回転が進む箇所。右の状態でDsを判定",
        sway(47, (0, 4, 8, 12)), dot(55, 87, 5, AMBER),
        sway(213, (0, 14, 28, 42), (0,1,2)), dot(213, 163, 5, AMBER), dot(285, 163, 5, AMBER),
    ),
    "loads-deformation": comparison(
        "押して測る", "地震で揺れる", "耐力時の変位と時間中の最大変位は別の量",
        path("M28 41V145H163"), path("M28 145L99 65H157", BLUE, 3),
        path("M99 65V145", GRAY, dashed=True), dot(99, 65, 6, AMBER), label(99, 165, "変位35mm"),
        label(54, 51, "力"), path("M203 47V149M203 98H343"),
        path("M204 98l17 -12 18 38 20 -69 21 85 18 -61 18 31 23 -16", ORANGE, 3),
        label(290, 48, "変位の山"), label(301, 165, "時間"),
    ),
    "loads-limits": comparison(
        "損傷限界", "安全限界", "破線は変形前。右では大変形時の抵抗を確かめる",
        sway(44, (0, 4, 8, 12)), sway(212, (0, 14, 28, 42)),
        arrow(22, 48, 49, 48, BLUE), arrow(193, 48, 244, 48, ORANGE),
    ),
    "loads-safe-period": scene(
        "力と変形の関係を模式化", "安全限界の変形で周期を調べる",
        path("M39 40V150H331"), path("M39 150L116 86L270 52", INK, 4),
        path("M116 86V150M270 52V150", GRAY, dashed=True),
        dot(116, 86, 6, AMBER), dot(270, 52, 6, AMBER), label(105, 69, "損傷限界"),
        label(261, 39, "安全限界"), label(25, 53, "力"), label(266, 171, "層間変位"),
    ),
    "loads-plastic": comparison(
        "塑性化が小さい", "塑性化が大きい", "横軸は変形、縦軸は力。輪の面積が吸収量",
        path("M22 101H159M90 35V171M200 101H336M268 35V171", GRAY, 1),
        path("M49 139L103 63H131L77 139Z", BLUE, 3, PLATE),
        path("M202 152L242 50H334L294 152Z", ORANGE, 3, AMBER),
    ),
    "loads-office-weight": scene(
        "事務所の一層分に含める重さの例", "床版以外の部材と人や家具も数える",
        rect(81, 123, 190, 16, AMBER), rect(96, 45, 14, 78), rect(245, 45, 14, 78),
        rect(93, 139, 53, 20), rect(207, 139, 53, 20), rect(146, 91, 56, 6),
        path("M152 98V123M196 98V123"), arrow(174, 53, 174, 85, BLUE),
        label(175, 44, "机"), label(53, 88, "柱"), path("M68 84H95"),
        label(308, 135, "床版"), label(300, 159, "梁"), path("M260 151H285"),
    ),
    "loads-snow-terrain": scene(
        "標高が同じ二地点と、間にある山", "山と風向で降り方が変わる例",
        path("M18 153H106L182 62L246 153H342", INK, 3, PLATE),
        path("M18 153H342", GRAY, 1, dashed=True), arrow(28, 52, 122, 52, BLUE),
        label(76, 42, "風"), label(69, 174, "風上側"), label(293, 174, "風下側"),
        "".join(dot(40 + i * 22, 78 + j * 23, 3, BLUE, BLUE) for i in range(4) for j in range(3)),
        dot(269, 110, 3, BLUE, BLUE), dot(299, 126, 3, BLUE, BLUE),
        rect(32, 132, 72, 21, "#f2f8ff"), rect(257, 147, 69, 6, "#f2f8ff"),
    ),
    "loads-soil-period": scene(
        "一層の地盤が横に揺れる形（模式図）", "地表が振れの最大、基盤との境が最小",
        rect(64, 57, 230, 94, "#eaf2fb"), rect(64, 151, 230, 23),
        label(180, 168, "硬い基盤"), label(94, 47, "地表"),
        path("M175 57V151", GRAY, 1, dashed=True),
        path("M175 151C209 116 232 101 232 57M175 151C141 116 118 101 118 57", BLUE, 3),
        arrow(175, 48, 232, 48, BLUE), arrow(175, 48, 118, 48, BLUE),
        label(175, 99, "¼波長"), path("M300 57h10m-5 0v94m-5 0h10"), label(329, 109, "30m"),
    ),
    "loads-effective-height": scene(
        "略算周期の高さを測る位置", "屋上床版までの24mを採用",
        path("M18 164H342", GRAY), frame(122, 65, 3, 33, 112),
        rect(116, 65, 124, 7, AMBER), path("M122 65V44M234 65V44", INK, 5),
        label(178, 54, "立上り"), path("M66 65H115M241 44H289", GRAY, dashed=True),
        arrow(67, 164, 67, 65, ORANGE), arrow(289, 164, 289, 44, GRAY),
        label(38, 117, "24m", ORANGE), label(318, 109, "25m", GRAY), label(177, 89, "屋上床版"),
    ),
    "loads-overturning": scene(
        "右へ倒そうとする力と基礎の自重", "右端が支点。増えた重さは左側を下げる",
        frame(139, 46, 3, 27, 76), rect(91, 127, 172, 18), path("M65 145H296", GRAY),
        arrow(216, 46, 306, 46, RED), label(273, 69, "地震力", RED),
        arrow(177, 87, 177, 136, BLUE), label(43, 110, "＋100kN", BLUE), path("M81 105H171", BLUE, 1),
        arrow(91, 97, 91, 66, ORANGE), label(86, 58, "浮上り", ORANGE),
        dot(263, 145, 5, AMBER), label(309, 134, "支点"), path("M177 153V171M263 153V171M177 163H201M239 163H263"),
        label(220, 168, "3m"),
    ),
    "loads-equipment": scene(
        "同じ重さの機器を床に直接固定", "クラスSの例。上層の水平力が大きい",
        frame(60, 43, 4, 31, 108), rect(94, 53, 38, 20, AMBER), rect(94, 115, 38, 20, AMBER),
        arrow(132, 63, 228, 63, BLUE), arrow(132, 125, 204, 125, BLUE),
        label(286, 68, "上層階 2.0"), label(286, 130, "中間階 1.5"),
    ),
    "loads-escalator-kv": scene(
        "一端固定のエスカレーター", "下端の押付け力で摩擦が変わる",
        rect(21, 142, 87, 11), rect(247, 67, 91, 11),
        path("M48 127H90L244 52H290V66H248L94 141H48Z", INK, 2, PLATE),
        dot(274, 66, 6, ORANGE), label(274, 44, "上層階・固定"),
        label(73, 173, "中間階・滑る"), arrow(72, 75, 72, 124, BLUE), label(72, 62, "鉛直 Kv", BLUE),
        arrow(69, 141, 23, 141, RED), label(151, 138, "摩擦", RED),
        path("M63 143L122 134H134", RED, 1),
    ),
    "loads-fence-base": scene(
        "ブロック塀の地上と地下", "地盤面から下へ、深さHを測る",
        rect(22, 105, 316, 68, "#eaf2fb", "#eaf2fb"), rect(135, 39, 32, 66),
        path("M135 61H167M135 83H167"), rect(135, 105, 32, 46, AMBER), rect(99, 151, 104, 15, AMBER),
        path("M22 105H338"), label(64, 96, "地盤面"), label(225, 56, "地上の壁"),
        arrow(168, 69, 231, 69, BLUE), arrow(168, 134, 209, 134, ORANGE),
        path("M218 134H259", GRAY, dashed=True), arrow(259, 105, 259, 134), label(299, 126, "深さH"),
    ),
    "loads-penthouse": scene(
        "通常の階に含めない屋上の昇降機塔", "塔の水平力が屋上の取付け部分へ伝わる",
        frame(90, 112, 2, 27, 168), rect(147, 56, 54, 56, AMBER),
        arrow(203, 78, 286, 78, BLUE), label(261, 61, "水平震度"),
        label(55, 116, "屋上"), path("M107 56H142M107 56V112M102 112H112"), label(80, 87, "3m"),
        dot(147, 112, 5, ORANGE), dot(201, 112, 5, ORANGE), label(174, 132, "取付け部分"),
    ),
    "loads-brace-rocking": comparison(
        "筋かいが力を伝える", "基礎ごと回転", "浮き側と押す側が対になる（回転を誇張）",
        path("M17 165H165M198 165H345", GRAY),
        frame(47, 54, 3, 35, 78), path("M47 159L125 124L47 89L125 54", BLUE, 3),
        arrow(57, 42, 120, 42, RED), arrow(227, 34, 290, 34, RED),
        '<g transform="rotate(7 311 166)">', frame(224, 54, 3, 35, 78),
        path("M224 159L302 124L224 89L302 54", BLUE, 3), "</g>",
        arrow(211, 163, 211, 120, ORANGE), dot(311, 165, 5, AMBER),
    ),
    "loads-damage-margin": comparison(
        "設計で比べる力", "揺れの後に残る損傷", "力の差で残留変形は決まらない",
        rect(28, 68, 110, 22), rect(28, 122, 121, 22, AMBER),
        label(88, 58, "必要 1,000kN"), label(88, 113, "保有 1,100kN"),
        sway(218, (0, 18, 19, 20)), path("M210 148l11 -6 -6 -3 12 -4M285 153l13 -6 -7 -6 11 -4", RED, 3),
    ),
    "loads-column-bars": comparison(
        "柱の断面と主筋", "主筋に沿う割れの例", "主筋の力を周りのコンクリートが受け取る",
        rect(37, 51, 107, 107), rect(215, 51, 107, 107),
        "".join(dot(x, y, 6) for x in (57, 91, 125, 235, 269, 303) for y in (70, 139)),
        path("M215 72L235 70L251 66L269 70L290 74L303 70L322 66", RED, 3),
        path("M269 70L273 62L267 51", RED, 3), arrow(269, 47, 269, 32, RED),
        label(91, 110, "柱を上から"), label(269, 110, "付着割裂", RED),
    ),
    "loads-column-stress": scene(
        "曲げ降伏時のせん断の負担を比較", "負担が小さいほど、余裕を残せる",
        rect(42, 58, 275, 24), rect(42, 121, 275, 24), rect(42, 58, 120, 24, AMBER),
        rect(42, 121, 200, 24, AMBER), label(101, 75, "1.5N/mm²"), label(142, 138, "2.5N/mm²"),
        label(240, 75, "余裕が大きい"), label(280, 138, "余裕"),
        label(180, 169, "同じせん断耐力を仮定した模式図"),
    ),
    "loads-wall-stress": comparison(
        "横力を受ける壁", "せん断変形が進むと", "壁脚が曲がり、斜めの割れが進む例",
        rect(30, 153, 120, 12), rect(206, 153, 120, 12), rect(44, 63, 92, 90),
        path("M220 153V63H312V153", GRAY, dashed=True), path("M220 153L241 63H333L312 153Z", INK, 2, PLATE),
        path("M237 136L252 119L250 111L276 85M258 143L272 118L269 112L309 75", RED, 3),
        arrow(52, 45, 125, 45, BLUE), arrow(244, 45, 317, 45, BLUE), dot(222, 151, 5, AMBER),
    ),
    "loads-src-wall": comparison(
        "せん断破壊の例", "曲げ破壊の例", "SRC耐力壁は破壊形式で判定",
        rect(44, 59, 92, 86), rect(220, 59, 92, 86),
        path("M46 141L75 111L73 104L124 64M71 142L98 117L96 111L135 77", RED, 3),
        path("M220 121H253M220 132L249 130L261 132M220 140H244", RED, 3),
        arrow(50, 44, 124, 44, BLUE), arrow(227, 44, 301, 44, BLUE), label(90, 167, "WC"), label(266, 167, "WA"),
    ),
    "loads-wall-failure": scene(
        "壁がせん断破壊し、階の抵抗が低下する例", "破線は、壁の耐力低下を無視した場合",
        path("M50 40V155H324"), label(26, 56, "力"), label(286, 174, "層の変形"),
        path("M50 155L163 70L181 129L291 137", BLUE, 3),
        path("M163 70L287 58", GRAY, 2, dashed=True), dot(163, 70, 5, AMBER),
        label(127, 55, "840kN"), label(276, 47, "960kN"), label(229, 108, "壁が破壊", RED),
    ),
    "loads-column-failure": comparison(
        "中央の柱が支える", "破壊で支えを失う例", "上の床の重さを隣へ渡せるかが分かれ目",
        frame(35, 91, 1, 69, 110), path("M90 91V160", INK, 6),
        load(44, 49, 92, 4, 36), load(222, 49, 92, 4, 36),
        rect(204, 160, 128, 7), path("M213 160V91L268 112L323 91V160", INK, 4),
        path("M268 112V125M268 142V160", INK, 6),
        path("M255 145L281 121M255 121L281 145", RED, 3), arrow(268, 83, 268, 106, RED),
    ),
    "loads-car-stop": comparison(
        "衝突前の平面図", "装置がたわんで停止", "たわみを誇張。変形しながら止める",
        path("M144 47V163M313 47V163", GRAY, 2, dashed=True),
        path("M144 47V163M313 47Q351 105 313 163", INK, 5),
        rect(21, 80, 72, 50, PLATE), rect(260, 80, 69, 50, PLATE),
        arrow(94, 105, 135, 105, BLUE), arrow(326, 105, 290, 105, RED),
        label(55, 110, "車"), label(119, 59, "装置"), label(254, 61, "反力", RED),
        "".join(dot(x, y, 5, AMBER) for x in (144, 313) for y in (47, 163)),
    ),
    "compare-basement": (
        "地上からの800kNと地下の120kNが同じ向きに働くと、切断位置を通るせん断力は920kN。",
        """<path d="M0 92H360V210H0Z" fill="#e5ecf1"/>
        <path d="M65 168V25H155V168M65 58H155M65 91H155M43 168H177" stroke="#455d74" stroke-width="7" fill="none"/>
        <text x="10" y="86">地面</text>
        <path d="M162 57H270M162 117H210" stroke="#1166aa" stroke-width="5"/>
        <path d="M268 49l14 8-14 8M209 109l14 8-14 8" fill="#1166aa"/>
        <text x="178" y="42">地上から 800 kN</text><text x="230" y="122">地下 120 kN</text>
        <path d="M20 145H188" stroke="#a0420f" stroke-width="2.5" stroke-dasharray="6 3"/>
        <text x="198" y="151" fill="#a0420f">ここで切る</text>
        <text x="180" y="194" text-anchor="middle">この階が支える力　800 ＋ 120 ＝ 920 kN</text>""",
    ),
}
