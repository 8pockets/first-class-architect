"""Original schematics for timber lessons, in the shared 360 × 210 view box."""

from html import escape

INK = "#314b63"
BLUE = "#08649c"
RUST = "#a8420b"
WOOD = "#ffe0ac"
FILL = "#bbdef5"
GRAY = "#d4dee7"


def label(x, y, value, color=INK):
    return f'<text x="{x}" y="{y}" fill="{color}" text-anchor="middle">{escape(value)}</text>'


def line(d, color=INK, width=2, fill="none", *, dashed=False):
    dash = ' stroke-dasharray="5 4"' if dashed else ""
    return (
        f'<path d="{d}" stroke="{color}" stroke-width="{width}" fill="{fill}"'
        f' stroke-linejoin="round"{dash}/>'
    )


def box(x, y, w, h, fill=WOOD):
    return line(f"M{x} {y}h{w}v{h}h-{w}Z", INK, 1.5, fill)


def dot(x, y, color=RUST):
    return f'<circle cx="{x}" cy="{y}" r="5" fill="{color}"/>'


def scene(title, caption, *body):
    return (
        f"{title}。{caption}。",
        label(180, 23, title) + "".join(body) + label(180, 195, caption, BLUE),
    )


def bars(title, caption, a, b, end_a, end_b, first, second):
    return scene(
        title, caption,
        label(49, 80, a), label(49, 143, b),
        box(91, 58, first, 32, FILL), box(91, 121, second, 32),
        label(302, 80, end_a), label(302, 143, end_b),
    )


FRAME = line("M68 152V53H292V152ZM68 152H292", INK, 7)
BAY = line("M121 158V47H239V158Z", INK, 7)
PLAN = box(72, 44, 216, 128, "white")
STRIPS = PLAN + box(72, 44, 216, 32, FILL) + box(72, 140, 216, 32, FILL)
WIND = line("M12 108H57m-12 -8l12 8 -12 8", RUST, 3)
GROUND = box(26, 132, 308, 36, GRAY)
PANEL = box(123, 49, 114, 107, FILL) + "".join(
    dot(x, y, BLUE) for x in (132, 180, 228) for y in (59, 146)
)


TIMBER_DIAGRAMS = {
    "timber-base": scene(
        "建物の下を支える底盤の平面", "帯で支える布基礎、面で支えるべた基礎",
        box(21, 50, 142, 94, FILL), box(36, 65, 46, 64, "white"),
        box(101, 65, 47, 64, "white"), box(197, 50, 142, 94, FILL),
        label(92, 166, "布基礎"), label(268, 166, "べた基礎"),
    ),
    "timber-depth": scene(
        "基礎の断面と三つの寸法", "地盤面から上が立上りの地上高さ、下が根入れ",
        box(165, 40, 28, 104, GRAY), box(116, 144, 128, 26, FILL),
        line("M20 103H340", INK, 1.5, dashed=True), label(49, 92, "地盤面"),
        line("M137 40H153M145 40V103M137 103H153", RUST),
        label(88, 65, "地上高さ", RUST),
        line("M97 103h14m-7 0v67m-7 0h14M252 144h14m-7 0v26m-7 0h14", BLUE),
        label(59, 141, "根入れ", BLUE), label(306, 161, "底盤厚", BLUE),
    ),
    "timber-frost": scene(
        "地盤面から見た凍結の範囲", "底の下にも凍る範囲が15cm残る",
        box(28, 48, 179, 117, FILL), box(103, 37, 24, 71, GRAY),
        box(63, 107, 104, 19, GRAY), line("M27 126H225", RUST, dashed=True),
        label(277, 53, "地盤面 0"), label(284, 129, "底 30cm", RUST),
        label(277, 169, "凍結深度 45cm"), label(117, 151, "15cm", BLUE),
    ),
    "timber-bolt": scene(
        "土台を基礎に固定した断面", "木の孔からボルトの軸を介して基礎へ",
        GROUND, box(48, 73, 264, 59), label(83, 110, "土台"),
        line("M169 55H191V73H169Z M180 73V155H199", BLUE, 6),
        line("M62 56H133m-12 -7l12 7 -12 7", RUST, 4),
        label(274, 62, "アンカー", BLUE), label(267, 156, "RC基礎"),
    ),
    "timber-hold": scene(
        "壁が右へ倒れようとするとき", "浮き上がる側の柱と基礎を金物でつなぐ",
        GROUND, box(68, 63, 24, 69), box(268, 63, 24, 69), box(68, 48, 224, 15),
        line("M111 38H237m-12 -6l12 6 -12 6M43 115V74m-6 10l6 -10 6 10", RUST, 3),
        line("M95 81V116H121M112 116V155", BLUE, 5),
        label(181, 95, "柱脚の金物", BLUE), label(264, 155, "基礎"),
    ),
    "timber-post": scene(
        "階の境を横から見る", "柱を分けると、階の境に接合部ができる",
        box(30, 87, 300, 19), box(76, 41, 26, 118),
        box(257, 41, 26, 46), box(257, 106, 26, 53),
        line("M249 67V126M291 67V126", BLUE, 5),
        label(89, 176, "通し柱"), label(270, 176, "管柱"), label(180, 77, "補強 →", BLUE),
    ),
    "timber-cut": scene(
        "欠き取る面積と比較する分母", "所要144cm²の3分の1は48cm²",
        box(118, 48, 168, 42), box(118, 116, 210, 42),
        box(118, 48, 56, 42, FILL), box(118, 116, 56, 42, FILL),
        label(63, 75, "所要 144cm²"), label(63, 143, "実際 180cm²"),
        label(146, 75, "48"), label(146, 143, "48"),
        label(229, 75, "残り 96"), label(251, 143, "残り 132"),
    ),
    "timber-buckling": scene(
        "同じ断面で支えの間を比べる", "長いほど横にはらみ出しやすい",
        line("M81 154V92M245 154V45", INK, 3, dashed=True),
        line("M81 154Q97 123 81 92M245 154Q310 99 245 45", BLUE, 5),
        line("M50 154H112M50 92H112M214 154H276M214 45H276", INK, 6),
        label(81, 72, "短い柱"), label(174, 97, "長い柱 →"),
    ),
    "timber-section": scene(
        "柱の断面を真上から見る", "二方向の小径をそれぞれ135mmと照合",
        box(140, 47, 135, 120), label(205, 101, "張り間方向"), label(205, 122, "135mm"),
        line("M123 47H134M128 47V167M123 167H134", RUST),
        label(72, 97, "桁行方向", RUST), label(72, 120, "120mm", RUST),
        line("M145 67H270m-9 -6l9 6 -9 6M154 61l-9 6 9 6"),
    ),
    "timber-kerf": scene(
        "角柱の木口と背割り", "中心へ切れ目を入れ、乾燥時の開きを集める",
        box(112, 39, 136, 136),
        *(f'<circle cx="180" cy="107" r="{r}" fill="none" stroke="#926435"/>' for r in (14, 31, 49, 62)),
        line("M249 98L180 107L249 116", BLUE, 2, "white"),
        dot(180, 107), label(68, 112, "中心 →"), label(295, 111, "背割り", BLUE),
    ),
    "timber-lateral": scene(
        "梁の断面を左右に曲げる", "左右の縁までの距離を増やすのが梁幅",
        box(146, 68, 68, 99), line("M180 67V169", BLUE, dashed=True),
        line("M147 52H213m-9 -6l9 6 -9 6M156 46l-9 6 9 6M227 114H305m-12 -7l12 7 -12 7", RUST, 3),
        label(112, 57, "幅 b", RUST), label(99, 122, "せい h"),
        label(271, 96, "横曲げ", RUST),
    ),
    "timber-beam": scene(
        "等分布荷重でたわんだ梁", "下縁が伸びる。繊維を切ると力が集中する",
        *(line(f"M{x} 35v30m-7 -9l7 9 7 -9", RUST, 2) for x in range(50, 311, 52)),
        line("M37 68Q180 142 323 68V95Q180 169 37 95Z", INK, 2, WOOD),
        line("M37 95Q180 169 323 95", RUST, 5),
        label(180, 91, "圧縮"), label(180, 158, "引張り", RUST),
        line("M36 96l-12 22h24ZM324 96l-12 22h24Z", BLUE),
    ),
    "timber-net": scene(
        "例　欠き取った位置の断面", "残る高さは300−30＝270mm",
        box(134, 48, 48, 120), box(134, 48, 48, 12, GRAY),
        line("M182 54H239", RUST), label(291, 59, "除く30mm", RUST),
        label(158, 41, "120mm"), label(266, 119, "残り270mm"),
        label(61, 104, "300mm"),
    ),
    "timber-moment": scene(
        "二本の小屋束で支える母屋", "曲げの大きさは束間中央で最大になる",
        box(48, 63, 264, 14), box(50, 77, 15, 80), box(295, 77, 15, 80),
        line("M58 92Q180 224 302 92", RUST, 3),
        label(181, 119, "曲げの大きさ", RUST), label(181, 50, "母屋"),
        label(105, 169, "小屋束"),
    ),
    "timber-brace": scene(
        "薄い木材を引くときと押すとき", "押すと横へ逃げて曲がることがある",
        line("M93 71V136M246 71Q300 104 246 136", BLUE, 7),
        line("M93 67V39m-6 9l6 -9 6 9M93 140V168m-6 -9l6 9 6 -9", RUST, 3),
        line("M246 38V65m-6 -9l6 9 6 -9M246 168V141m-6 9l6 -9 6 9", RUST, 3),
        label(48, 109, "引く"), label(199, 109, "押す"), label(311, 109, "座屈"),
    ),
    "timber-end": scene(
        "筋かいを留める二つの位置", "柱と梁の仕口に一端、柱の途中に他端",
        FRAME, line("M68 53L292 120", BLUE, 5),
        dot(68, 53), dot(292, 120), label(95, 42, "仕口"), label(230, 141, "柱の途中"),
    ),
    "timber-cross": scene(
        "筋かいと下地の交点", "斜めの材を通し、間柱側を調整する",
        FRAME, box(169, 57, 22, 91), line("M68 152L292 53", BLUE, 10),
        label(118, 88, "筋かい", BLUE), label(235, 130, "間柱"),
    ),
    "timber-knee": scene(
        "方づえの力を柱に伝える", "柱の途中を押す横向きの力にも注意",
        box(101, 48, 23, 117), box(101, 39, 181, 17),
        line("M124 128L215 56", BLUE, 9), label(239, 95, "方づえ", BLUE),
        line("M124 128H40m10 -7l-10 7 10 7M124 128V169m-7 -10l7 10 7 -10", RUST, 3),
        dot(124, 128), label(63, 112, "横力", RUST),
    ),
    "timber-joint": scene(
        "材の向きを比べる", "継手は直線、仕口は交差",
        box(18, 90, 75, 22), box(93, 90, 75, 22), box(228, 49, 22, 103),
        box(250, 90, 85, 22), line("M93 85V117M250 85V117", RUST, 4),
        label(93, 147, "継手"), label(292, 147, "仕口"),
    ),
    "timber-corner": scene(
        "出隅の通し柱を上から見る", "かね折り金物の両端は二方向の胴差へ",
        box(95, 52, 44, 44, GRAY), box(139, 58, 155, 32), box(101, 96, 32, 73),
        line("M94 153V49H251", BLUE, 6), label(117, 79, "柱"), label(217, 80, "胴差"),
        label(172, 143, "胴差"), label(57, 100, "金物", BLUE),
    ),
    "timber-slip": scene(
        "釘とボルトの効き始めの例", "同じずれでも二つの抵抗は違う",
        line("M64 44V150H313"), label(38, 75, "力"), label(279, 170, "ずれ"),
        line("M64 150L149 67L292 51", BLUE, 4),
        line("M64 150H126L277 83", RUST, 4),
        line("M183 43V155", INK, dashed=True), label(119, 54, "釘", BLUE),
        label(286, 116, "ボルト", RUST),
    ),
    "timber-wall": scene(
        "柱と仕上げを水平に切った図", "下の室内側から見ると真壁では柱が見える",
        box(23, 72, 42, 58), box(124, 72, 42, 58),
        box(199, 72, 42, 58), box(300, 72, 42, 58),
        line("M65 111H124M199 136H342", BLUE, 8),
        label(94, 56, "真壁"), label(270, 56, "大壁"),
        label(94, 158, "柱の間", BLUE), label(270, 158, "柱を覆う", BLUE),
    ),
    "timber-window": scene(
        "窓まわりの横材", "開口を挟んで上がまぐさ、下が窓台",
        box(78, 41, 18, 129), box(229, 41, 18, 129), box(96, 58, 133, 16),
        box(96, 136, 133, 16), label(162, 110, "開口"),
        line("M209 66H270M209 144H270", BLUE), label(306, 71, "まぐさ"), label(306, 149, "窓台"),
    ),
    "timber-xbrace": scene(
        "90mm角の木筋かい", "高さ補正のない軸組での規定倍率",
        box(39, 44, 100, 100, "white"), box(221, 44, 100, 100, "white"),
        line("M39 144L139 44M221 144L321 44M221 44L321 144", BLUE, 6),
        label(89, 166, "片掛け 3"), label(271, 166, "たすき掛け 5"),
    ),
    "timber-panel": scene(
        "同じ枠の筋かいと面材", "斜材と面材を留める釘が変形に抵抗する",
        BAY, PANEL, line("M121 158L239 47", RUST, 6),
        label(61, 106, "合板 2.5", BLUE), label(299, 106, "筋かい 2", RUST),
    ),
    "timber-stack": scene(
        "合板と軸組の水平断面", "同じ2枚でも枠に留める面が違う",
        box(31, 72, 37, 52), box(116, 72, 37, 52),
        box(207, 72, 37, 52), box(292, 72, 37, 52),
        line("M29 65H155M29 131H155M205 131H331", BLUE, 7),
        line("M205 141H331", RUST, 7), label(92, 166, "両面に1枚ずつ"), label(268, 166, "片面に2枚"),
    ),
    "timber-hanging": scene(
        "開口の上に残る垂れ壁", "開口の両側に続く壁を確かめる",
        box(31, 49, 80, 108, FILL), box(249, 49, 80, 108, FILL),
        box(111, 49, 138, 36), label(180, 72, "垂れ壁"), label(180, 131, "開口"),
        label(71, 105, "準耐力壁"), label(289, 105, "準耐力壁"),
    ),
    "timber-direction": scene(
        "上から見る東西方向の水平力", "横向きの力には横に延びた青い壁が抵抗",
        PLAN, WIND, line("M72 44H163M192 172H288", BLUE, 8),
        line("M72 100V164M288 56V120", INK, 6), label(180, 113, "西 → 東"),
    ),
    "timber-equivalent": scene(
        "実長を倍率1の壁に置き換える", "違う長さでも換算すると同じ3m分",
        label(89, 52, "1.2m × 2.5"), label(271, 52, "2.0m × 1.5"),
        box(59, 66, 60, 19), box(221, 66, 100, 19),
        label(89, 107, "↓"), label(271, 107, "↓"),
        box(14, 120, 150, 23, FILL), box(196, 120, 150, 23, FILL),
        label(89, 163, "3.0m"), label(271, 163, "3.0m"),
    ),
    "timber-plan": scene(
        "地震で揺れる床を上から見る", "揺れる向きが変わっても面積は共通",
        box(72, 54, 216, 108, FILL), WIND, label(180, 112, "床 72m²"),
        label(180, 46, "12m"), label(318, 111, "6m"),
        line("M230 144V78m-7 11l7 -11 7 11", RUST, 3),
    ),
    "timber-wind": scene(
        "西からの風を上から見る", "風と直交する西面の幅は南北7m",
        PLAN, WIND, line("M72 44V172", RUST, 7), label(37, 81, "西"),
        label(109, 113, "7m", RUST), label(204, 113, "奥行き12m"), label(319, 113, "東"),
    ),
    "timber-height": scene(
        "1階から見上げる見付面積", "青い部分には上階も含む",
        box(100, 44, 174, 120, FILL), box(100, 137, 174, 27, GRAY),
        line("M100 104H274", INK, dashed=True), label(186, 78, "2階"),
        label(185, 125, "1階"), label(184, 156, "除く"),
        label(58, 49, "6.00m"), label(58, 141, "1.35m"), label(58, 168, "0m"),
        label(311, 99, "4.65m"),
    ),
    "timber-attic": scene(
        "同じ容積を高さ2.1mに換算", "同じ容積を高さ2.1mに直すと底面は8m²",
        box(29, 83, 126, 60), box(226, 38, 72, 105, FILL),
        label(92, 119, "1.2m"), label(262, 97, "2.1m"),
        label(92, 164, "14m²"), label(262, 164, "8m²"), label(189, 114, "→"),
    ),
    "timber-torsion": scene(
        "重心に働く力と北寄りの剛心", "点線で示す距離がねじりの腕になる",
        PLAN, dot(180, 68, BLUE), label(218, 72, "剛心", BLUE),
        line("M180 72V108", INK, dashed=True),
        line("M90 108H265m-10 -6l10 6 -10 6", RUST, 3),
        dot(180, 108), label(180, 135, "重心", RUST),
        line("M153 55Q110 57 131 92m-11 -7l11 7 1 -13", BLUE),
    ),
    "timber-strip": scene(
        "東西方向の検討で取る二つの帯", "南北8mの両端から2mずつ",
        STRIPS, label(180, 65, "北側 2m"), label(180, 161, "南側 2m"),
        label(180, 113, "西 ← 12m → 東"), label(321, 113, "8m"),
    ),
    "timber-irregular": scene(
        "北から2mの帯と欠けた隅", "帯と床が重なるのは幅8mの部分",
        line("M72 44H288V92H216", RUST, dashed=True),
        line("M72 44H216V92H288V172H72Z", INK, 2, "white"),
        box(72, 44, 144, 32, FILL), label(144, 65, "8m × 2m"),
        label(253, 65, "欠け", RUST), label(184, 137, "全幅 12m"),
    ),
    "timber-edge": scene(
        "帯と中央の境界に沿う壁", "壁の中心線が境界に重なっている",
        STRIPS, line("M60 76H300", BLUE, 2, dashed=True),
        line("M121 76H244", RUST, 7), label(180, 63, "北側の帯"),
        label(180, 107, "↑ 壁の中心線", RUST),
    ),
    "timber-fill": bars(
        "片側の壁量を比べる", "必要な長さの8割まで届いている",
        "必要", "存在", "4.0m", "3.2m", 160, 128,
    ),
    "timber-ratio": bars(
        "同じ方向の二つの充足率", "短い側は長い側の4割",
        "大", "小", "1.5", "0.6", 160, 64,
    ),
    "timber-floor": scene(
        "吹抜けを真上から見る", "火打梁を斜めに渡し隅を三角形にする",
        box(40, 40, 280, 129, FILL), box(70, 56, 220, 97, "white"),
        line("M70 100L114 56M246 56L290 100M70 109L114 153M246 153L290 109", RUST, 5),
        label(180, 109, "吹抜け"), label(177, 77, "← 火打梁", RUST),
    ),
    "timber-transfer": scene(
        "上下の壁がずれた建物の断面", "2階床が水平力を下の壁へ渡す",
        box(40, 158, 280, 15, GRAY), box(62, 42, 61, 56, FILL),
        box(236, 112, 61, 46, FILL), box(40, 98, 280, 14),
        label(92, 76, "上の壁"), label(267, 141, "下の壁"), label(177, 147, "2階床"),
        line("M177 130V113m-5 7l5 -7 5 7", BLUE),
        line("M92 83V105H267V122m-6 -7l6 7 6 -7", RUST, 3),
    ),
    "timber-roof": scene(
        "小屋組を横から支える振れ止め", "柱状の小屋束が横へ倒れるのを抑える",
        FRAME, line("M180 53V152", INK, 7), line("M68 152L180 53L292 152", BLUE, 5),
        label(235, 42, "振れ止め", BLUE), label(138, 141, "小屋束"),
    ),
    "timber-retrofit": scene(
        "新旧の基礎を切った断面", "差し筋が新旧の境をまたぐ",
        box(80, 41, 100, 121, GRAY), box(180, 41, 100, 121, FILL),
        line("M241 52V153M129 91H247M129 132H247", RUST, 4),
        label(129, 71, "既存"), label(210, 71, "増設"),
        label(125, 116, "差し筋", RUST), label(315, 107, "鉄筋", RUST),
    ),
    "timber-settle": scene(
        "片側の地盤が沈むとき", "火打ちは床を固め、沈下は地盤で起こる",
        line("M44 110H316", BLUE, dashed=True),
        line("M44 111L316 143V170H44Z", INK, 2, GRAY),
        line("M66 113L75 43L293 70L284 139Z", INK, 6),
        line("M319 111V142m-6 -9l6 9 6 -9", RUST, 3),
        label(181, 94, "床の下"), label(185, 157, "地盤"),
    ),
    "timber-light": bars(
        "加速度を固定した屋根の慣性力", "短くなった分が30％、残る分が70％",
        "変更前", "変更後", "100％", "70％", 160, 112,
    ),
    "timber-stagger": scene(
        "上の右端と下の左端が重なる", "同じ柱筋に逆向きの軸力が加わる",
        box(68, 44, 112, 61, FILL), box(180, 105, 112, 61, FILL),
        line("M180 39V170", INK, 4), line("M160 54V94m-6 -10l6 10 6 -10", RUST, 3),
        line("M201 156V115m-6 10l6 -10 6 10", BLUE, 3),
        label(113, 81, "圧縮", RUST), label(253, 142, "引張り", BLUE),
        line("M203 54H268m-10 -6l10 6 -10 6M90 120H155m-10 -6l10 6 -10 6", INK, 2),
    ),
    "timber-recess": scene(
        "北端から同じ位置に境界線を通す", "青い帯の床面積は24−4＝20m²",
        line("M60 44H300V160H60Z", GRAY, 2, "white", dashed=True),
        line("M60 44H220V59H300V160H60Z", INK, 2, "white"),
        line("M60 44H220V59H300V74H60Z", BLUE, 1.5, FILL),
        line("M220 59V44H300V59", RUST, 1.5, dashed=True),
        line("M43 74H315", BLUE, 2, dashed=True),
        label(137, 65, "北側の帯"), label(32, 63, "2m"),
        line("M260 50H321V86", RUST), label(255, 104, "欠け 4m×1m", RUST),
        label(107, 124, "南北8m"), label(180, 150, "東西12m"),
    ),
    "timber-lower-roof": scene(
        "南北に切った断面で境界を比べる", "北の帯に2階がかかるかを見る",
        *(box(x, 100, 136, 44, "white") + box(x, 100, 34, 44, FILL) for x in (22, 202)),
        box(56, 52, 102, 48), box(220, 52, 118, 48),
        line("M56 36V150M236 36V150", BLUE, 2, dashed=True),
        line("M56 52V100M220 52V100", RUST, 4),
        label(108, 81, "2階"), label(282, 81, "2階"),
        label(39, 128, "北"), label(219, 128, "北"),
        label(106, 128, "1階"), label(286, 128, "1階"),
        label(90, 166, "線上で止まる", BLUE), label(270, 166, "帯にかかる", RUST),
    ),
    "timber-edge-west": scene(
        "南北に延びる壁を上から見る", "中心線が境界にあれば全長を算入",
        PLAN, box(72, 44, 54, 128, FILL), box(234, 44, 54, 128, FILL),
        line("M126 34V180", BLUE, 2, dashed=True),
        line("M126 81V141", RUST, 7),
        label(99, 112, "西"), label(261, 112, "東"),
        label(181, 62, "北 ↑"), label(179, 112, "← 壁", RUST),
    ),
    "timber-ratio-side": bars(
        "各側で存在壁量を必要壁量で割る", "分子には小さい南側の0.8を使う",
        "北", "南", "3÷2＝1.5", "4÷5＝0.8", 150, 80,
    ),
    "compare-water": (
        "木材の細胞の模式図。乾燥すると空洞の自由水が先に減る。その後に壁の結合水が減り、寸法が縮む。",
        """<g text-anchor="middle"><text x="180" y="25">木材の乾燥が進む向き　→</text>
        <g fill="#c5e2f5" stroke="#835a36" stroke-width="2">
        <rect x="14" y="46" width="92" height="92" rx="17"/><rect x="134" y="46" width="92" height="92" rx="17"/>
        <rect x="261" y="53" width="78" height="78" rx="15" fill="#ffe0aa"/></g>
        <g fill="#fff" stroke="#80512f" stroke-width="1.5">
        <circle cx="60" cy="92" r="28" fill="#519cd4"/><circle cx="180" cy="92" r="28"/><circle cx="300" cy="92" r="25"/></g>
        <text x="60" y="165">空洞にも水</text><text x="180" y="165">壁は飽和</text><text x="300" y="165">壁からも脱水</text>
        <text x="60" y="189">自由水あり</text><text x="180" y="189">繊維飽和点</text><text x="300" y="189">寸法が縮む</text></g>""",
    ),
    "compare-rings": (
        "左は木口。年輪の接線方向に最も縮み、次いで半径方向。右の幹に沿う繊維方向ではごくわずか。",
        """<g stroke="#9c6739" fill="#ffe5b8" stroke-width="1.5">
        <circle cx="91" cy="99" r="70"/><circle cx="91" cy="99" r="52"/><circle cx="91" cy="99" r="33"/><circle cx="91" cy="99" r="15"/>
        <path d="M221 40V155Q264 179 307 155V40Z"/><ellipse cx="264" cy="40" rx="43" ry="12"/>
        <path d="M231 55V154M241 58V157M291 56V156" fill="none"/></g>
        <path d="M91 99H157L147 92M157 99L147 106" stroke="#1264a0" stroke-width="3" fill="none"/>
        <path d="M35 47H147L137 40M147 47L137 54" stroke="#a23f0b" stroke-width="3" fill="none"/>
        <path d="M265 148V62L258 72M265 62L272 72" stroke="#3e566c" stroke-width="3" fill="none"/>
        <text x="49" y="20" fill="#a23f0b">接線方向</text><text x="103" y="124" fill="#145384">半径方向</text>
        <text x="53" y="193">木口から</text><text x="220" y="193">繊維方向</text>""",
    ),
    "compare-lamina": (
        "集成材の梁が下にたわむと上縁に圧縮、下縁に引張り。中央から離れるほど曲げ応力度の絶対値が大きい。",
        """<path d="M20 51H226V155H20Z" fill="#ffe5ba"/>
        <path d="M20 51H226V72H20ZM20 134H226V155H20Z" fill="#f4b870"/>
        <path d="M20 51H226V155H20ZM20 72H226M20 93H226M20 113H226M20 134H226" fill="none" stroke="#8c5f35" stroke-width="1.5"/>
        <path d="M245 51H307V103Z" fill="#99c6ed"/><path d="M307 103V155H245Z" fill="#f1b67c"/>
        <path d="M245 51L307 103L245 155" fill="none" stroke="#424f6b" stroke-width="2"/>
        <path d="M15 103H333" stroke="#44546a" stroke-dasharray="5 3"/>
        <text x="20" y="30">上面の外層</text><text x="246" y="30">圧縮</text><text x="20" y="184">下面の外層</text><text x="246" y="184">引張り</text>
        <text x="98" y="90">内層</text><text x="98" y="130">内層</text>""",
    ),
}
