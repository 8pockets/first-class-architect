"""Answer-only diagrams for reinforced concrete. Dimensions in the text govern."""

from principle_catalog.diagram_shapes import (
    AMBER, BLUE, CONCRETE, GRAY, INK, ORANGE, PAPER, PLATE, RED, arrow, dot, label, pair, path, rect,
)


def concrete(x, y, w, h):
    return rect(x, y, w, h, CONCRETE)


def dimension(x1, x2, y, text):
    return (path(f"M{x1} {y-6}v12m0 -6H{x2}m0 -6v12", ORANGE)
            + label((x1+x2)/2, y-9, text, ORANGE))


def axes(y_label="応力度", x_label="ひずみ"):
    return (path("M45 32V165H332") + label(47, 22, y_label)
            + label(293, 190, x_label) + label(32, 181, "0"))


def beam():
    return concrete(30, 52, 300, 90) + path("M38 66H322M38 128H322", BLUE, 5)


def window():
    return concrete(47, 20, 266, 149) + rect(130, 60, 100, 67, PAPER)


def column():
    return concrete(125, 33, 110, 135) + path("M143 35V166M217 35V166", BLUE, 4)


def external_joint():
    return path("M193 12H316V196H193V146H30V52H193Z", INK, 2, CONCRETE) + rect(193, 52, 123, 94, PLATE)


def bars(xs, y, radius=5):
    return "".join(dot(x, y, radius, BLUE, BLUE) for x in xs)


def stress_axes():
    return (path("M45 32V165H332") + label(47, 22, "圧縮応力度")
            + label(269, 190, "縮みひずみ") + label(32, 181, "0"))


def strain_comparison(stiff, soft):
    """Compare strains on one horizontal stress line in the elastic range."""
    return (
        stress_axes()
        + path("M45 165L129 39", RED, 3) + path("M45 165L255 39", BLUE, 3)
        + path("M45 75H306M105 75V165M195 75V165", GRAY, 1.5, dashed=True)
        + dot(105, 75, 4, RED, RED) + dot(195, 75, 4, BLUE, BLUE)
        + label(143, 28, stiff, RED) + label(266, 28, soft, BLUE)
        + label(276, 96, "同じ応力度") + label(105, 187, "小", RED) + label(195, 187, "大", BLUE)
    )


def force_couple(*, ultimate=False):
    """The lever arm starts at the resultant, the effective depth at the edge."""
    return (
        concrete(82, 29, 190, 149) + rect(82, 29, 190, 26, AMBER, ORANGE)
        + path("M82 159H272", GRAY, 1.5, dashed=True)
        + arrow(197, 42, 103, 42, RED) + arrow(103, 159, 254, 159, BLUE)
        + label(178, 76, "圧縮合力", RED) + label(178, 138, "鉄筋の引張力", BLUE)
        + path("M74 29H57V159H74M278 42H292V159H278", ORANGE)
        + label(32, 87, "有効") + label(32, 106, "せいd")
        + label(323, 96, "約0.9d" if ultimate else "応力", ORANGE)
        + label(323, 115, "と仮定" if ultimate else "中心距離", ORANGE)
    )


def limit_comparison(first, second, rows, *, column_load=False):
    """Two limit loads per model, in the same horizontal scale (kN)."""
    parts = [label(180, 20, "横力が小さい方の限界に先に届く（kN）")]
    for y, name, (flexure, shear) in zip((49, 126), (first, second), rows):
        parts.extend((
            label(46, y+15, name), path(f"M83 {y-15}v54", INK),
            rect(84, y-14, 1.85*flexure, 23, PLATE, INK),
            rect(84, y+14, 1.85*shear, 23, AMBER, ORANGE),
            label(137, y+3, "曲げ降伏"), label(149, y+31, "せん断の限界"),
            label(105+1.85*flexure, y+3, str(flexure)), label(105+1.85*shear, y+31, str(shear)),
        ))
    if column_load:
        parts.extend((arrow(21, 180, 70, 180), arrow(70, 199, 21, 199), concrete(39, 180, 12, 19),
                      label(196, 194, "横力 × 高さ ＝ 両端の曲げの大きさの和", INK, 13)))
    else:
        parts.append(label(180, 194, "棒が短い方から先に限界に達する例"))
    return "".join(parts)


def square_section(x, *, concentrated=False):
    outer = (x+10, x+26, x+42, x+58, x+74, x+90) if concentrated else (x+21, x+50, x+79)
    side = "" if concentrated else "".join(bars((x+10, x+90), y, 4) for y in (76, 105, 134))
    return concrete(x, 55, 100, 100) + side + bars(outer, 65, 4) + bars(outer, 145, 4)


RC_DIAGRAMS = {
    "rc-bond-capacity": (
        "同じ力を渡す二本の鉄筋。短い区間ごとに伝えられる力を矢印で示す。単位長さの付着抵抗が大きいほど短い区間で足りる。",
        label(180, 24, "同じ引張力を柱へ伝える")
        + concrete(115, 36, 225, 143)
        + path("M55 68H315M55 141H215", INK, 6)
        + arrow(83, 68, 18, 68, ORANGE) + arrow(83, 141, 18, 141, ORANGE)
        + "".join(arrow(x, 87, x+30, 87, BLUE) for x in (120, 170, 220, 270))
        + "".join(arrow(x, 160, x+30, 160, BLUE) for x in (120, 170))
        + label(57, 48, "付着が弱い") + label(57, 121, "付着が強い")
        + label(271, 146, "短くて足りる", BLUE)
        + label(180, 198, "矢印は力を伝える区間を示す"),
    ),
    "rc-beam-splice-hook": (
        "基礎梁の片側のあばら筋を拡大。水平の打継ぎ面をまたいで上下の端を重ね、内側にフックを設ける。曲げ角度と寸法は模式的に示す。",
        concrete(36, 16, 286, 176) + path("M17 103H340", GRAY, 2, dashed=True)
        + path("M87 23V142Q87 162 107 162H137", BLUE, 5)
        + path("M104 183V64Q104 44 124 44H154", ORANGE, 5)
        + label(233, 49, "下からの端部", ORANGE)
        + label(234, 94, "水平打継ぎ面")
        + label(217, 166, "上からの端部", BLUE),
    ),
    "rc-weld-hoop": (
        "柱を上から見た帯筋。輪の端同士を重ねた位置を示す。右はその重なりを横から拡大して、片面の溶接箇所を示す模式図。",
        pair("帯筋の輪", "継ぎ目の拡大")
        + concrete(23, 48, 136, 132)
        + path("M118 67H40V161H142V75H67", BLUE, 5)
        + path("M69 71H116", ORANGE, 4) + label(91, 121, "柱の芯")
        + path("M194 106H315M222 115H344", BLUE, 7)
        + path("M225 110H312", ORANGE, 7)
        + arrow(269, 68, 269, 100, ORANGE)
        + label(269, 57, "溶接する部分", ORANGE) + label(269, 160, "必要な長さを確保"),
    ),
    "rc-design-n": (
        "鉄筋一本と同じ縮みで同じ力を負担するコンクリートの断面。硬い方が小さな面積で済む。面積は模式的に示す。",
        pair("低い強度区分", "高い強度区分")
        + dot(91, 51, 10, BLUE) + dot(269, 51, 10, BLUE)
        + arrow(91, 67, 91, 92) + arrow(269, 67, 269, 92)
        + concrete(38, 99, 106, 64) + concrete(229, 99, 80, 64)
        + label(91, 136, "換算断面") + label(269, 136, "換算断面")
        + label(91, 189, "必要な面積が大きい") + label(269, 189, "小さくて済む", BLUE),
    ),
    "rc-cover-ratio": (
        "鉄筋を輪切りに見る。径が同じなら、鉄筋の外側から表面までの距離が短いほど割れが貫通しやすい。",
        pair("かぶり 1.5径", "かぶり 1.2径")
        + concrete(15, 43, 152, 115) + concrete(193, 43, 152, 115)
        + dot(91, 123, 20, BLUE) + dot(269, 111, 20, BLUE)
        + path("M65 43V103M58 43h14M58 103h14M243 43V91M236 43h14M236 91h14", ORANGE)
        + path("M269 91l6 -16l-7 -14l8 -18", RED, 3)
        + label(113, 77, "かぶり", ORANGE) + label(91, 187, "通常値")
        + label(269, 187, "通常値の80％", RED),
    ),
    "rc-width-share": (
        "梁の断面。せん断力と有効せいを固定して幅を広げる。力を受ける面積は1.25倍、平均せん断応力度は0.8倍。",
        pair("幅 400mm", "幅 500mm")
        + concrete(39, 65, 104, 97) + concrete(204, 65, 130, 97)
        + rect(39, 65, 104, 78, PLATE, BLUE) + rect(204, 65, 130, 78, PLATE, BLUE)
        + "".join(arrow(x, 36, x, 87, ORANGE) for x in (91, 269))
        + label(91, 119, "面積 1", BLUE) + label(269, 119, "面積 1.25", BLUE)
        + label(91, 188, "応力度 1") + label(269, 188, "応力度 0.8"),
    ),
    "rc-axial-share": (
        "同じ断面の柱にかかる平均軸圧縮応力度を強度に対する割合で比較。これは圧縮の程度を示す目安で、曲げ耐力の残りを示す図ではない。",
        label(180, 25, "平均軸圧縮応力度と設計基準強度の比")
        + rect(65, 55, 260, 28, CONCRETE) + rect(65, 55, 39, 28, AMBER, ORANGE)
        + rect(65, 108, 260, 28, CONCRETE) + rect(65, 108, 91, 28, AMBER, ORANGE)
        + label(32, 74, "0.15") + label(32, 127, "0.35")
        + label(146, 74, "15％") + label(197, 127, "35％")
        + path("M325 41V151", GRAY, 1, dashed=True) + label(281, 170, "設計基準強度")
        + label(156, 192, "色の部分が現在の平均圧縮", ORANGE),
    ),
    "rc-joint-band": (
        "柱梁接合部の側面。左上と右下から押す斜め圧縮を接合部内のコンクリートが伝える模式図。地震の向きが逆なら斜めの向きも変わる。",
        concrete(132, 8, 96, 190) + concrete(20, 56, 320, 94)
        + rect(132, 56, 96, 94, PLATE, BLUE)
        + path("M144 68L216 138", AMBER, 22) + arrow(106, 30, 168, 91, ORANGE)
        + arrow(254, 176, 192, 115, ORANGE)
        + label(180, 34, "柱") + label(180, 181, "柱")
        + label(74, 108, "梁") + label(284, 108, "梁")
        + label(65, 179, "斜めの圧縮", ORANGE),
    ),
    "rc-shear-close": (
        "柱の一部を切り出した側面。軸方向の圧縮が斜めのひび割れの開きを抑える。過大な圧縮で押し潰される場合は別途確認する。",
        pair("軸圧縮が小さい", "軸圧縮を増やす")
        + concrete(44, 53, 94, 105) + concrete(222, 53, 94, 105)
        + path("M44 136L74 102L98 98L138 67", RED, 7)
        + path("M222 136L252 102L276 98L316 67", RED, 2)
        + "".join(arrow(x, 34, x, 75, BLUE) + arrow(x, 178, x, 137, BLUE) for x in (245, 293))
        + label(91, 196, "斜めひび割れ") + label(269, 196, "開きを抑える", BLUE),
    ),
    "rc-wall-opening-stiffness": (
        "同じ外形の無開口壁と有開口壁に同じ横ずれを与えた例。開口を設けると力を伝える部分が減り、同じずれに必要な水平力も小さくなる。",
        pair("窓のない壁", "窓を設けた壁")
        + path("M25 160V63H140V160M203 160V63H318V160", GRAY, 1.5, dashed=True)
        + path("M25 160L40 63H155L140 160Z M203 160L218 63H333L318 160Z", INK, 2, CONCRETE)
        + path("M238 133L245 84H303L296 133Z", INK, 2, PAPER)
        + arrow(17, 45, 117, 45, ORANGE) + arrow(195, 45, 255, 45, ORANGE)
        + label(91, 189, "同じ横ずれ") + label(269, 189, "小さい力でずれる", ORANGE),
    ),
    "rc-end-shear": (
        "梁に働く逆向きのせん断力の間隔は4m。曲げモーメントは左端の＋400から右端の−400まで800kN・m変化する。",
        label(180, 21, "曲げモーメントの変化（kN・m）")
        + path("M53 79H307M53 37V79M307 79V121", GRAY, 1.5, dashed=True)
        + path("M53 37L307 121", ORANGE, 3) + dot(180, 79, 3, ORANGE, ORANGE)
        + label(99, 40, "＋400") + label(256, 122, "−400") + label(189, 69, "0")
        + concrete(53, 140, 254, 19) + arrow(53, 130, 53, 176) + arrow(307, 176, 307, 130)
        + label(103, 154, "200 kN") + label(257, 154, "200 kN") + dimension(53, 307, 193, "4 m"),
    ),
    "rc-bond": (
        "同径の鉄筋を柱に埋め込む。大きな引張力を渡すには、長い付着区間が必要。",
        concrete(108, 10, 230, 186)
        + path("M56 55H222M56 141H302", BLUE, 7)
        + arrow(72, 55, 24, 55, RED) + arrow(72, 141, 8, 141, RED)
        + label(57, 35, "引張力") + label(57, 121, "より大きい")
        + dimension(108, 222, 88, "定着長さ") + dimension(108, 302, 178, "長く確保"),
    ),
    "rc-openings": (
        "同じ面積の開口。横長では幅比が、縦長では高さ比が大きくなる。",
        pair("横長の窓", "縦長の窓") + concrete(17, 39, 147, 125) + concrete(196, 39, 147, 125)
        + rect(40, 81, 100, 40, PAPER) + rect(249, 51, 40, 100, PAPER)
        + path("M40 82H140M249 51V151", ORANGE, 5)
        + label(90, 191, "幅に注目", ORANGE) + label(270, 191, "高さに注目", ORANGE),
    ),
    "rc-hoop-crack": (
        "上辺を右へずらすと左上から右下にひび割れが走る。長期ではその発生を抑え、割れた後は割れ目を横切る帯筋が引っ張られる。",
        pair("長期に防ぎたい割れ", "割れた後の帯筋")
        + concrete(47, 59, 87, 111) + concrete(226, 59, 87, 111)
        + path("M58 59V170M123 59V170M237 59V170M302 59V170", GRAY, 3)
        + "".join(path(f"M52 {y}h77", GRAY) + path(f"M231 {y}h77", BLUE, 3) for y in (78, 103, 128, 153))
        + path("M50 66L131 155", RED, dashed=True) + path("M229 66L246 87L263 99L287 133L311 155", RED, 3)
        + arrow(47, 45, 134, 45) + arrow(226, 45, 313, 45)
        + label(91, 193, "割れ始めを照査") + label(269, 193, "割れをまたぐ", BLUE),
    ),
    "rc-floor": (
        "建物を上から見た図。地震の力を床の面内で離れた耐力壁へ渡す。",
        label(180, 22, "床を上から見る") + concrete(62, 43, 246, 120)
        + rect(230, 93, 78, 20, AMBER) + label(269, 140, "耐力壁")
        + "".join(arrow(18, y, 89, y, RED) for y in (70, 103, 136))
        + path("M92 67L228 98M92 139L228 108", BLUE, 2, dashed=True)
        + arrow(113, 103, 235, 103, BLUE) + label(188, 66, "床から壁へ", BLUE)
        + label(48, 190, "水平力", RED),
    ),
    "rc-cantilever": (
        "片持ちスラブの断面。支える面から先端まで1,800mm。根元の厚さは180mm以上。",
        concrete(59, 29, 43, 164) + concrete(102, 87, 232, 39)
        + dimension(102, 334, 62, "持出し 1,800mm")
        + path("M102 87V126", ORANGE, 6) + arrow(139, 154, 106, 127, ORANGE)
        + label(203, 176, "支持端で180mm以上", ORANGE),
    ),
    "rc-moving-support": (
        "大梁間の小梁がたわむと載っている床も下がる。破線は変形前で、中央での沈み込みを拡大した側面図。",
        label(180, 22, "小梁に沿って見た床の沈み込み")
        + concrete(20, 99, 49, 67) + concrete(291, 99, 49, 67)
        + path("M43 59H317M43 99H317", GRAY, 2, dashed=True)
        + path("M43 59Q180 153 317 59V99Q180 193 43 99Z", INK, 2, CONCRETE)
        + path("M43 59Q180 153 317 59", BLUE, 6) + arrow(180, 60, 180, 100, ORANGE)
        + label(180, 48, "変形前") + label(78, 58, "床", BLUE) + label(180, 133, "小梁")
        + label(45, 189, "大梁") + label(309, 186, "大梁") + label(180, 189, "変形を誇張", ORANGE),
    ),
    "rc-slab-inertia": (
        "同じ幅の床の断面。厚くすると中立軸から遠い位置で圧縮と引張りに抵抗する材料が増える。",
        pair("元の厚さ", "厚さを増やす")
        + concrete(36, 72, 110, 70) + concrete(214, 51, 110, 112)
        + rect(214, 51, 110, 21, AMBER, ORANGE) + rect(214, 142, 110, 21, AMBER, ORANGE)
        + path("M16 107H164M195 107H343", GRAY, dashed=True)
        + arrow(119, 83, 61, 83, RED) + arrow(61, 131, 119, 131, BLUE)
        + arrow(298, 61, 240, 61, RED) + arrow(240, 153, 298, 153, BLUE)
        + label(91, 191, "破線は中立軸") + label(252, 184, "軸から遠い所に追加", ORANGE),
    ),
    "rc-balcony": (
        "片持ち床の支持部が上に加速すると慣性力は下向きで自重と重なる。下に加速すると上向きになる。",
        pair("支持部が上向き加速", "支持部が下向き加速")
        + concrete(34, 55, 21, 112) + concrete(213, 55, 21, 112)
        + concrete(55, 98, 105, 15) + concrete(234, 98, 105, 15)
        + arrow(19, 140, 19, 76, ORANGE) + arrow(198, 76, 198, 140, ORANGE)
        + arrow(85, 106, 85, 154) + arrow(264, 106, 264, 154)
        + arrow(138, 106, 138, 154, RED) + arrow(317, 106, 317, 58, RED)
        + label(85, 176, "自重") + label(264, 176, "自重")
        + label(138, 176, "慣性力", RED) + label(317, 50, "慣性力", RED),
    ),
    "rc-thermal": (
        "同じ長さの鉄筋と普通コンクリート。加熱前の右端を破線で示す。自由に伸ばすとどちらの先もほぼそろう。",
        label(169, 22, "同じ温度差で加熱") + label(271, 49, "元の端")
        + concrete(45, 116, 226, 35) + rect(45, 65, 226, 16) + path("M45 40V163", GRAY)
        + rect(271, 116, 39, 35, AMBER, ORANGE) + rect(271, 65, 40, 16, AMBER, ORANGE)
        + path("M271 53V164", INK, 2, dashed=True) + label(152, 78, "鉄筋") + label(152, 139, "普通コンクリート")
        + label(180, 189, "橙の伸びを誇張。右端はほぼ同じ", ORANGE),
    ),
    "rc-secant": (
        "圧縮の応力度とひずみ。原点と、上昇中に最大応力度の3分の1に達する点を直線で結ぶ。",
        axes() + path("M45 165Q166 -20 254 33Q286 52 309 114", INK, 3)
        + path("M45 165L148 21", BLUE, 3)
        + path("M45 118H79M68 21H210", GRAY, 1.5, dashed=True)
        + dot(79, 118, 4, BLUE) + label(151, 122, "最大の約1/3", BLUE)
        + label(178, 68, "割線", BLUE),
    ),
    "rc-strength-slope": (
        "気乾単位体積重量と骨材が同じ場合の弾性域。圧縮強度が高い方は同じ応力度で縮みひずみが小さい。",
        strain_comparison("強度が高い", "強度が低い"),
    ),
    "rc-weight-slope": (
        "同じ設計基準強度なら推定した傾きは軽量1種の方が緩く、同じ応力度で大きく縮む。",
        strain_comparison("普通", "軽量1種"),
    ),
    "rc-aggregate": (
        "粗骨材が異なる二つのコンクリート。最高点の高さは同じでも、最初の傾きは異なり得る。",
        stress_axes() + path("M45 53H315", GRAY, dashed=True)
        + path("M45 165C84 62 106 53 142 53Q169 53 180 103", RED, 3)
        + path("M45 165C128 93 206 53 260 53Q299 53 317 100", BLUE, 3)
        + label(212, 36, "圧縮強度は同じ") + label(219, 145, "初めの傾きに差")
        + arrow(155, 135, 103, 117),
    ),
    "rc-poisson": (
        "破線は圧縮前。変形方向を誇張しており、図の寸法比は使わない。縦の縮みひずみ0.001に対して横の伸びひずみは0.0002。",
        concrete(118, 60, 124, 80) + path("M129 38H231V162H129Z", GRAY, 2, dashed=True)
        + arrow(180, 15, 180, 60, RED) + arrow(180, 183, 180, 140, RED)
        + arrow(118, 100, 76, 100, BLUE) + arrow(242, 100, 284, 100, BLUE)
        + label(181, 94, "縦に縮む", RED) + label(181, 117, "0.001", RED)
        + label(61, 84, "横に伸びる", BLUE) + label(303, 85, "0.0002", BLUE)
        + label(180, 201, "変形を誇張。数値はひずみの大きさ"),
    ),
    "rc-sag": (
        "下向きの曲げで梁の中央は上側が縮み、下側が伸びる。無筋では下側の引張強度が効く。",
        path("M24 49Q180 120 336 49V105Q180 182 24 105Z", INK, 2, CONCRETE)
        + arrow(180, 14, 180, 75, RED) + path("M89 72Q180 97 271 72", RED, 4)
        + arrow(180, 145, 110, 139, BLUE) + arrow(180, 145, 250, 139, BLUE)
        + label(180, 110, "上は圧縮", RED) + label(180, 180, "下は引張り", BLUE),
    ),
    "rc-light-shear": (
        "上辺を右へずらすと赤い割れ目が左上から右下へ走り、青い矢印の左下と右上へ開く。圧縮強度をそろえても割れへの抵抗は別に確かめる。",
        pair("圧縮強度をそろえる", "せん断ではどうか")
        + concrete(54, 68, 74, 78) + arrow(91, 36, 91, 68, RED) + arrow(91, 178, 91, 146, RED)
        + concrete(233, 52, 73, 104) + arrow(224, 40, 315, 40) + arrow(315, 168, 224, 168)
        + path("M233 63L254 89L266 94L277 116L306 145", RED, 3)
        + arrow(261, 112, 239, 134, BLUE) + arrow(281, 92, 303, 70, BLUE)
        + label(91, 198, "押しつぶす") + label(255, 193, "斜めの割れが開く"),
    ),
    "rc-peaks": (
        "コンクリートの圧縮試験の模式図。高強度の曲線の頂点は通常強度より高く右にある。",
        axes("圧縮応力度", "縮みひずみ") + path("M45 165Q118 81 158 81Q221 81 284 132", GRAY, 3)
        + path("M45 165Q156 34 236 34Q260 34 281 96", BLUE, 3)
        + path("M158 81V165M236 34V165", GRAY, 1.5, dashed=True)
        + dot(158, 81, 4) + dot(236, 34, 4, BLUE) + label(294, 29, "高強度", BLUE)
        + label(118, 67, "通常強度") + arrow(162, 154, 231, 154, ORANGE),
    ),
    "rc-aggregate-crack": (
        "同じ引張力を受ける二つの試料。左は骨材の周りで割れがつながり、右は小さい割れにとどまる例。",
        pair("圧縮強度が低い例", "圧縮強度が高い例")
        + concrete(36, 51, 110, 106) + concrete(214, 51, 110, 106)
        + "".join(dot(x+dx, y, r, PLATE, GRAY) for dx in (0, 178)
                  for x, y, r in ((64, 79, 16), (108, 100, 19), (76, 131, 15), (124, 64, 7)))
        + path("M79 51L75 67Q88 80 75 91L90 96Q87 111 97 117L89 125Q95 137 84 145L95 157", RED, 3)
        + path("M253 68Q262 77 257 86M266 99L269 111", RED, 2)
        + "".join(arrow(x, 104, x+d, 104, BLUE) for x, d in ((40, -30), (142, 30), (218, -30), (320, 30)))
        + label(180, 187, "同じ力で引いたときの骨材まわりの割れ"),
    ),
    "rc-yield-ultimate": (
        "降伏が明瞭な鉄筋を引く例。降伏後も伸ばすと応力度が再び上がり、最高点が引張強さになる。",
        axes() + path("M45 165L91 89H141C200 88 203 49 264 49Q298 49 320 103", INK, 3)
        + dot(91, 89, 5, ORANGE, ORANGE) + dot(264, 49, 5, BLUE, BLUE)
        + label(100, 71, "降伏点", ORANGE) + label(264, 30, "引張強さ", BLUE)
        + label(218, 130, "降伏後も引き続ける") + arrow(134, 142, 302, 142),
    ),
    "rc-moment-arm": (
        "圧縮合力と鉄筋の引張力の作用線の間隔が応力中心距離。上縁から鉄筋の中心までは有効せい。",
        force_couple(),
    ),
    "rc-steel-strain": (
        "下にたわむ梁の下端筋は軸方向に伸びる。正方形の直角が変わるせん断変形とは使う係数が違う。",
        pair("鉄筋に沿った伸び", "せん断で角度が変化")
        + path("M16 56Q90 93 164 56V99Q90 136 16 99Z", INK, 2, CONCRETE)
        + path("M21 92Q90 126 159 92", BLUE, 4) + path("M64 96V118M116 96V118", INK, 3)
        + arrow(64, 133, 32, 133, BLUE) + arrow(116, 133, 148, 133, BLUE)
        + path("M204 143V65H282V143Z", GRAY, dashed=True)
        + path("M204 143L239 65H317L282 143Z", ORANGE, 3) + arrow(224, 48, 316, 48, ORANGE)
        + label(91, 183, "ヤング係数 Es", BLUE) + label(269, 183, "せん断弾性係数 G", ORANGE),
    ),
    "rc-cracked": (
        "曲げを受ける部材の例。下側が引張側のとき、鉄筋が開いた割れ目をつなぎ引張力を負担する。",
        concrete(28, 40, 304, 123) + path("M28 44H332", RED, 5)
        + "".join(path(f"M{x} 163l-5 -24 8 -23 -5 -27", INK, 3) for x in (114, 180, 246))
        + path("M41 139H319", BLUE, 6) + arrow(76, 139, 15, 139, BLUE) + arrow(282, 139, 345, 139, BLUE)
        + label(180, 25, "コンクリートが圧縮を負担", RED) + label(180, 189, "鉄筋が引張りを負担", BLUE),
    ),
    "rc-section-model": (
        "柱の断面の輪郭を保ち、鉄筋の位置もコンクリートに置き換える。全断面で形の効果を数える。",
        pair("実際の断面", "ひび割れ前の近似")
        + concrete(39, 48, 104, 111) + concrete(217, 48, 104, 111)
        + bars((54, 91, 128), 65) + bars((54, 91, 128), 142)
        + path("M23 103H158M202 103H337", GRAY, dashed=True)
        + label(269, 84, "全体を") + label(269, 130, "コンクリート")
        + label(91, 185, "青い点は主筋", BLUE) + label(258, 186, "全断面の I × Ec"),
    ),
    "rc-yield": (
        "降伏強度の違う鉄筋の模式図。初期の傾きはほぼ同じで、直線から離れる高さが違う。",
        axes() + path("M45 165L162 36H313", ORANGE, 4)
        + path("M45 165L124 78H313", BLUE, 4)
        + label(243, 24, "降伏強度が高い", ORANGE) + label(243, 68, "低い", BLUE)
        + label(200, 132, "初期の傾きは同じ") + arrow(132, 128, 90, 118),
    ),
    "rc-short": (
        "腰壁が付くと、階高が同じでも柱が自由に曲がれる範囲が短くなる。",
        pair("壁なし", "腰壁あり") + concrete(67, 46, 33, 124) + concrete(247, 46, 33, 124)
        + concrete(280, 96, 64, 74) + label(312, 137, "腰壁")
        + path("M50 46V170M230 46V96", ORANGE, 5)
        + path("M30 46H159M210 46H339M30 170H159M210 170H339", INK, 6)
        + label(91, 196, "動ける高さ", ORANGE) + label(269, 196, "短くなる", ORANGE),
    ),
    "rc-window-column": (
        "垂れ壁の下端から腰壁の上端までが柱の内法高さ。窓の脇の短い区間に斜めの割れが生じる。",
        concrete(101, 14, 220, 181) + rect(158, 66, 163, 79, PAPER)
        + path("M158 14V195") + rect(101, 66, 57, 79, AMBER, ORANGE)
        + path("M102 141L118 122L126 102L140 96L157 69", RED, 3)
        + path("M94 66H76V145H94", ORANGE) + label(42, 101, "内法", ORANGE) + label(42, 120, "高さ", ORANGE)
        + label(129, 42, "柱") + label(239, 45, "垂れ壁")
        + label(239, 110, "窓") + label(239, 176, "腰壁"),
    ),
    "rc-column-ratio": (
        "同じ縮尺で柱せいDをそろえた柱の側面。内法高さが2Dの柱は5Dの柱より短柱に近い。",
        pair("内法高さが2D", "内法高さが5D")
        + concrete(78, 119, 26, 52) + concrete(256, 41, 26, 130)
        + path("M57 119H125M57 171H125M235 41H303M235 171H303", INK, 4)
        + path("M68 119H56V171H68M246 41H234V171H246", ORANGE)
        + label(36, 150, "2D", ORANGE) + label(214, 111, "5D", ORANGE)
        + dimension(78, 104, 200, "D") + dimension(256, 282, 200, "D"),
    ),
    "rc-slit": (
        "柱と腰壁の間に縦の隙間があり、腰壁の下辺だけは梁と一体。",
        concrete(38, 15, 50, 150) + concrete(110, 78, 212, 87) + concrete(38, 165, 284, 27)
        + path("M110 164H322", BLUE, 5) + label(63, 100, "柱") + label(210, 120, "腰壁")
        + label(190, 185, "梁と一体", BLUE) + label(199, 37, "完全スリット", ORANGE)
        + arrow(151, 44, 99, 90, ORANGE),
    ),
    "rc-flange": (
        "外周梁の断面。床と一体の側だけが梁と一緒に働く。丸は梁と平行に通る上端筋。",
        path("M37 62H329V104H121V183H37Z", INK, 2, CONCRETE)
        + rect(121, 62, 142, 42, AMBER, ORANGE) + dimension(121, 263, 46, "床の協力幅")
        + bars((56, 101, 149, 194, 239, 287, 313), 79)
        + label(79, 145, "梁") + label(231, 153, "● は梁に平行な鉄筋", BLUE),
    ),
    "rc-face": (
        "曲げモーメントの大きさ。柱心から柱面を経て反曲点でゼロになる。",
        rect(25, 22, 100, 134, CONCRETE, GRAY) + path("M18 156H339")
        + path("M75 24V156M125 51V156", GRAY, 2, dashed=True)
        + path("M75 24L319 156", BLUE, 4) + dot(75, 24, 4) + dot(125, 51, 4) + dot(319, 156, 4)
        + label(67, 182, "柱心") + label(130, 182, "柱面") + label(310, 182, "反曲点")
        + label(237, 54, "曲げの大きさ", BLUE),
    ),
    "rc-rigid-zone": (
        "太さのある柱と梁に中心線を重ねた例。柱梁が重なる付近をほぼ曲がらない剛域、中央側を曲がる区間とする。",
        concrete(43, 40, 65, 125) + concrete(252, 40, 65, 125) + concrete(43, 75, 274, 55)
        + path("M75 23V182M285 23V182M20 103H340", GRAY, dashed=True)
        + path("M75 78V128M285 78V128M75 103H104M256 103H285", ORANGE, 7)
        + path("M104 103H256", BLUE, 4) + label(180, 65, "曲がる区間", BLUE)
        + label(132, 160, "剛域", ORANGE) + arrow(121, 141, 91, 111, ORANGE)
        + label(180, 201, "破線は柱心・梁心。剛域の長さは模式例"),
    ),
    "rc-plan": (
        "細長い床を上から見た図。両端の壁の間で床がたわみ、中間の架構にも力を渡す。",
        path("M33 42H327V107H33Z", GRAY, 2, dashed=True)
        + path("M33 42Q180 140 327 42V107Q180 205 33 107Z", INK, 2, CONCRETE)
        + path("M33 42V107M327 42V107", BLUE, 10) + path("M180 92V156", ORANGE, 7)
        + "".join(arrow(x, 12, x, 61, RED) for x in (92, 180, 268))
        + label(39, 135, "壁", BLUE) + label(320, 135, "壁", BLUE) + label(180, 188, "中間の架構", ORANGE),
    ),
    "rc-split": (
        "主筋に直角な断面。かぶりが薄い所や隣の鉄筋までのあきが狭い所では、割裂の経路が短い。",
        concrete(43, 33, 274, 128) + bars((78, 178, 276), 122, 12)
        + path("M67 122L43 122M78 133V160M90 122L124 117L166 122", RED, 3)
        + dimension(190, 264, 98, "あき") + label(100, 69, "隅の主筋")
        + arrow(95, 76, 81, 106) + label(130, 189, "割裂の経路", RED)
        + path("M276 135V161", ORANGE, 4) + label(276, 189, "かぶり", ORANGE),
    ),
    "rc-topbar": (
        "梁断面。上端筋の下は打込み時のコンクリートが深く、沈降で鉄筋の下に隙間が生じやすい。",
        concrete(98, 19, 139, 174) + bars((125, 210), 45, 8) + bars((125, 210), 172, 8)
        + path("M117 56Q125 65 133 56M202 56Q210 65 218 56", ORANGE, 4)
        + "".join(arrow(x, 81, x, 132, GRAY) for x in (124, 168, 211))
        + label(49, 49, "上端筋", BLUE) + label(49, 179, "下端筋", BLUE)
        + path("M252 45V193", ORANGE, 3) + label(296, 110, "下に") + label(296, 131, "400mm"),
    ),
    "rc-transfer": (
        "梁端の斜め割れをまたぐ主筋の引張力を最初の500mmは一定とみなし、残る1,900mmで力を渡す。",
        concrete(68, 15, 264, 50) + path("M68 17L123 57", RED, 3) + path("M68 57H332", BLUE, 4)
        + label(223, 40, "斜めひび割れ", RED) + arrow(163, 34, 100, 39, RED)
        + path("M68 78V156H332") + path("M123 56V156", GRAY, dashed=True)
        + path("M68 91H123L332 156", BLUE, 3)
        + label(35, 98, "主筋の") + label(35, 117, "引張力")
        + label(95, 119, "一定") + label(253, 98, "力が減る", BLUE)
        + dimension(68, 123, 191, "500") + dimension(123, 332, 191, "1,900 mm"),
    ),
    "rc-split-spacing": (
        "同じ幅に並ぶ同径の主筋の断面。1本の降伏力をFとすると本数が増すほど合計が増え、鉄筋表面間のあきは減る。",
        pair("3本が降伏", "5本が降伏") + concrete(15, 68, 152, 78) + concrete(193, 68, 152, 78)
        + bars((35, 91, 147), 101, 8) + bars((213, 241, 269, 297, 325), 101, 8)
        + path("M43 81V93M43 87H83M83 81V93M221 81V93M221 87H233M233 81V93", ORANGE)
        + label(63, 58, "あき", ORANGE) + label(227, 58, "あき", ORANGE)
        + "".join(label(x, 132, "F", BLUE) for x in (35, 91, 147, 213, 241, 269, 297, 325))
        + label(91, 178, "合計 3F") + label(269, 178, "合計 5F"),
    ),
    "rc-cross-ties": (
        "柱の輪切りで主筋を通る割裂面に直交する中子筋。柱の長さ方向を横にして見た同じ区間で、間隔が狭いほど割れをまたぐ本数が増える。",
        pair("柱を輪切りにする", "柱の長さ方向 →")
        + concrete(36, 56, 110, 103) + bars((52, 91, 130), 78) + bars((52, 91, 130), 137)
        + path("M36 78H146", RED, 3, dashed=True) + path("M79 78Q91 53 103 78V137Q91 162 79 137", BLUE, 3)
        + label(91, 182, "赤い線が割裂面", RED) + label(91, 202, "青い線が中子筋", BLUE)
        + "".join(concrete(203, y, 132, 44) + path(f"M203 {y+22}h132", RED, 3)
                  for y in (56, 135))
        + "".join(path(f"M{x} {y}v44", BLUE, 3) for y, step in ((56, 54), (135, 27)) for x in range(215, 326, step))
        + label(269, 49, "間隔が広い") + label(269, 128, "間隔が狭い"),
    ),
    "rc-gradient": (
        "同じ長さの中で鉄筋の力が急に減る方が、付着で渡す力は大きい。",
        axes("鉄筋の力", "位置") + path("M45 45L305 82", GRAY, 3) + path("M45 45L305 152", BLUE, 4)
        + label(225, 48, "変化が小さい") + label(147, 144, "変化が大きい", BLUE)
        + arrow(321, 45, 321, 152, BLUE),
    ),
    "rc-depth": (
        "全せい600mmの梁で、上縁から引張筋の重心までは500mm。引張鉄筋比の計算はこの高さを使う。",
        concrete(123, 19, 115, 168) + bars((143, 181, 218), 159, 8)
        + path("M115 19H248M90 187H123M238 159H269", GRAY, 1)
        + path("M87 19V187", GRAY, 3) + path("M264 19V159", ORANGE, 4)
        + label(46, 93, "全せい") + label(46, 113, "600mm")
        + label(308, 85, "有効せい", ORANGE) + label(308, 105, "500mm", ORANGE),
    ),
    "rc-lever": (
        "梁断面の圧縮力と引張力の間隔は0.5m。400kNにこの距離を掛ける。",
        concrete(52, 23, 161, 164) + path("M60 156H222", BLUE, 6)
        + arrow(319, 54, 168, 54, RED) + arrow(168, 156, 319, 156, BLUE)
        + label(268, 41, "圧縮 400kN", RED) + label(269, 182, "引張 400kN", BLUE)
        + path("M149 54H162M149 156H162M155 54V156", ORANGE, 3)
        + label(104, 108, "0.5m", ORANGE),
    ),
    "rc-creep-share": (
        "同じ曲げの載荷直後と長期。圧縮側の縮みが進むにつれて鉄筋の圧縮力の分担が増える模式図。",
        pair("載荷直後", "時間がたった後")
        + concrete(23, 65, 128, 40) + concrete(201, 65, 106, 40)
        + path("M23 86H151M201 86H307", RED, 5)
        + path("M161 46V113M339 46V113", GRAY, dashed=True)
        + arrow(161, 54, 151, 54, ORANGE) + arrow(339, 54, 307, 54, ORANGE)
        + rect(23, 132, 105, 26) + rect(128, 132, 33, 26, AMBER, ORANGE)
        + rect(201, 132, 78, 26) + rect(279, 132, 60, 26, AMBER, ORANGE)
        + label(75, 150, "コンクリート") + label(144, 150, "鉄筋", ORANGE)
        + label(240, 150, "コンクリート", INK, 12) + label(309, 150, "鉄筋", ORANGE)
        + label(180, 188, "上は縮みの誇張図、下は圧縮力の分担例"),
    ),
    "rc-creep-sag": (
        "各梁の載荷直後を破線にそろえて比較。圧縮鉄筋が多い梁は時間経過で追加されるたわみが小さい。",
        label(180, 24, "載荷直後からのたわみの増加分")
        + path("M31 64Q180 104 329 64", GRAY, 2, dashed=True)
        + path("M31 64Q180 163 329 64", BLUE, 3) + path("M31 64Q180 261 329 64", ORANGE, 3)
        + path("M18 78L31 64L44 78ZM316 78L329 64L342 78Z", INK, 2, PLATE)
        + label(180, 62, "それぞれの載荷直後")
        + arrow(140, 85, 140, 110, BLUE) + arrow(233, 85, 233, 149, ORANGE)
        + label(175, 138, "圧縮筋が多い", BLUE) + label(213, 187, "圧縮筋が少ない", ORANGE),
    ),
    "rc-compression-share": (
        "引張力が等しい二案で曲げに抵抗する圧縮力を比較。圧縮鉄筋が多く分担するとコンクリートの負担は減る。",
        label(180, 22, "上下の力が釣り合う断面の例")
        + arrow(301, 48, 59, 48, RED) + label(180, 42, "圧縮力の合計", RED)
        + rect(59, 61, 193, 31) + rect(252, 61, 49, 31, AMBER, ORANGE)
        + rect(59, 104, 126, 31) + rect(185, 104, 116, 31, AMBER, ORANGE)
        + label(155, 82, "コンクリート") + label(276, 82, "鉄筋", ORANGE)
        + label(122, 125, "コンクリート") + label(243, 125, "鉄筋", ORANGE)
        + label(31, 82, "元") + label(31, 125, "増筋")
        + arrow(59, 156, 301, 156, BLUE) + label(180, 182, "同じ引張力", BLUE),
    ),
    "rc-ultimate-arm": (
        "コンクリートの圧縮合力と鉄筋の引張力の間隔を有効せいdの約0.9倍と仮定して曲げ終局強度を求める。",
        force_couple(ultimate=True),
    ),
    "rc-stirrups": (
        "梁側面。青い縦のあばら筋が赤い斜めひび割れを横切り、開きを抑える。",
        beam() + path("M38 66H322M38 128H322", INK, 5)
        + "".join(path(f"M{x} 57V137", BLUE, 4) for x in range(50, 321, 30))
        + path("M105 142L131 120L151 118L190 82L216 77L250 52", RED, 4)
        + label(180, 28, "縦のあばら筋", BLUE) + label(180, 172, "斜めひび割れ", RED)
        + label(180, 194, "梁の長さ方向に通るのが主筋"),
    ),
    "rc-hole-location": (
        "同径の孔の位置を比較。梁端では大きなせん断力と塑性ヒンジの回転が重なるため、せん断の小さい中央部を優先する。",
        label(180, 22, "梁の側面。同じ径の孔の候補")
        + concrete(12, 46, 31, 117) + concrete(317, 46, 31, 117) + concrete(43, 65, 274, 78)
        + rect(43, 65, 75, 78, AMBER, ORANGE) + rect(242, 65, 75, 78, AMBER, ORANGE)
        + dot(80, 104, 16, PAPER, INK) + dot(180, 104, 16, PAPER, INK)
        + arrow(54, 53, 54, 153, RED) + arrow(207, 87, 207, 121, INK)
        + label(88, 55, "端部") + label(180, 55, "中央部")
        + label(180, 174, "橙は塑性ヒンジとなる区間", ORANGE)
        + label(180, 196, "せん断力は端で大きく、中央で小さい"),
    ),
    "rc-hole": (
        "梁中央に設けた貫通孔の例。孔が大きいほど上下に残る断面は小さい。",
        beam() + dot(180, 97, 13, PAPER) + dot(180, 97, 24, "none", ORANGE)
        + label(180, 29, "貫通孔を中央で比較") + label(180, 177, "孔を広げると上下の余裕が減る", ORANGE),
    ),
    "rc-compression-band": (
        "柱頭を右へ押し、柱脚が抵抗する。左上と右下の間のコンクリートが斜めに圧縮される。",
        concrete(113, 40, 134, 128) + path("M98 40H262M98 168H262", INK, 6)
        + arrow(89, 23, 224, 23) + arrow(271, 185, 136, 185)
        + path("M121 49L239 159", AMBER, 20) + arrow(123, 51, 168, 93, RED) + arrow(237, 157, 192, 115, RED)
        + label(65, 28, "横力") + label(300, 190, "反力")
        + label(295, 78, "斜めの") + label(295, 99, "圧縮", RED) + arrow(258, 96, 196, 103, RED),
    ),
    "rc-axial-reversal": (
        "同じ骨組の右柱に注目する。上部が右へ押されると右柱の圧縮は増え、逆向きでは減る。",
        pair("右に押す", "左に押す")
        + "".join(concrete(x, 72, 22, 81) + concrete(x+89, 72, 22, 81)
                  + concrete(x, 57, 111, 15) + path(f"M{x-12} 154h135", INK, 4) for x in (35, 213))
        + arrow(40, 42, 142, 42) + arrow(320, 42, 218, 42)
        + rect(124, 72, 22, 81, AMBER, ORANGE) + rect(302, 72, 22, 81, AMBER, ORANGE)
        + arrow(135, 75, 135, 140, RED) + arrow(313, 75, 313, 99, RED)
        + label(91, 185, "右柱の圧縮が増す", RED) + label(255, 184, "右柱の圧縮が減る", RED),
    ),
    "rc-span-depth": (
        "梁側面。支点から載荷点までの水平距離を、上縁から主筋重心までの有効せいで割る。",
        concrete(31, 68, 257, 92) + path("M37 140H282", BLUE, 4)
        + path("M58 160l-13 20h26ZM267 160l-13 20h26Z", INK, 2, PLATE)
        + arrow(202, 12, 202, 68, RED) + label(255, 33, "載荷点")
        + dimension(58, 202, 49, "水平距離") + path("M58 52V160", GRAY, 1, dashed=True)
        + path("M299 68V140", ORANGE, 4) + label(328, 99, "有効") + label(328, 117, "せい")
        + label(58, 200, "支点"),
    ),
    "rc-shear-arch": (
        "梁の有効せいと支点を固定して荷重点を支点に寄せる。斜め圧縮の経路が立ち、下向きの力を伝えやすい。",
        pair("荷重点が遠い", "荷重点が近い")
        + concrete(18, 82, 145, 64) + concrete(196, 82, 145, 64)
        + path("M21 166L35 146L49 166ZM199 166L213 146L227 166Z", INK, 2, PLATE)
        + arrow(146, 38, 146, 82) + arrow(252, 38, 252, 82)
        + path("M146 85L35 143M252 85L213 143", AMBER, 12)
        + arrow(146, 85, 35, 143, RED) + arrow(252, 85, 213, 143, RED)
        + path("M35 76V62H146M213 76V62H252", ORANGE)
        + label(80, 54, "長い", ORANGE) + label(293, 61, "短い", ORANGE)
        + label(91, 192, "緩い傾き", RED) + label(269, 192, "急な傾き", RED),
    ),
    "rc-column-limits": (
        "主筋を増やす前は曲げ降伏の80kNが先。増やした後はせん断の限界105kNが曲げ降伏の120kNより先に来る例。",
        limit_comparison("増筋前", "増筋後", ((80, 100), (120, 105)), column_load=True),
    ),
    "rc-shear-ductility": (
        "曲げ降伏後の梁端。せん断の負担が軽い場合は回転を続けやすく、重い場合は斜め割れが進んで力を失いやすい。",
        pair("せん断の負担が軽い", "せん断の負担が重い")
        + concrete(14, 46, 25, 111) + concrete(192, 46, 25, 111)
        + path("M39 65H160V112H39M217 65H338V112H217", GRAY, dashed=True)
        + path("M39 65L160 109V156L39 112ZM217 65L338 79V126L217 112Z", INK, 2, CONCRETE)
        + path("M46 115L60 97M64 121L78 106", RED)
        + path("M223 113L238 100L244 88L267 71M257 117L278 93L289 89L297 74", RED, 4)
        + path("M118 65Q118 79 114 92", ORANGE, 3) + arrow(118, 77, 114, 92, ORANGE)
        + label(91, 184, "回転を続けやすい") + label(269, 184, "斜め割れが進む", RED),
    ),
    "rc-confine": (
        "押された柱の芯が横に広がるのを、閉じた帯筋が囲って押さえる。",
        concrete(81, 38, 198, 134) + rect(105, 57, 150, 96, AMBER, BLUE)
        + path("M105 57H255V153H105Z", BLUE, 5)
        + bars((119, 241), 71, 7) + bars((119, 241), 139, 7)
        + arrow(47, 105, 104, 105, BLUE) + arrow(314, 105, 256, 105, BLUE)
        + label(180, 24, "柱を上から見る") + label(180, 110, "柱の芯")
        + label(180, 194, "閉じた帯筋が横から支える", BLUE),
    ),
    "rc-minor": (
        "長方形柱の断面。長い辺600mmと短い辺350mmのうち、350mmが小径。",
        concrete(55, 55, 204, 119) + dimension(55, 259, 44, "600mm")
        + path("M259 55V174", BLUE, 6) + label(303, 106, "小径", BLUE)
        + label(303, 129, "350mm", BLUE) + label(151, 119, "柱の断面"),
    ),
    "rc-legs": (
        "梁の断面であばら筋の左右の縦の脚を数える。片脚80mm²、合計160mm²。",
        concrete(100, 37, 160, 155) + rect(119, 53, 122, 123, "none")
        + bars((133, 227), 67, 7) + bars((133, 227), 162, 7)
        + path("M119 53V176M241 53V176", BLUE, 6) + dimension(100, 260, 26, "梁幅400mm")
        + label(52, 107, "左の脚", BLUE) + label(52, 129, "80mm²", BLUE)
        + label(306, 107, "右の脚", BLUE) + label(306, 129, "80mm²", BLUE)
        + label(180, 121, "一組"),
    ),
    "rc-boundary": (
        "中央の壁板を上下の梁と左右の柱が囲む。梁には梁のあばら筋を入れる。",
        concrete(51, 34, 258, 144) + rect(51, 34, 258, 27, AMBER) + rect(51, 151, 258, 27, AMBER)
        + rect(51, 34, 31, 144) + rect(278, 34, 31, 144)
        + label(180, 53, "梁") + label(180, 170, "梁") + label(180, 111, "壁板")
        + label(67, 111, "柱") + label(294, 111, "柱"),
    ),
    "rc-ties": (
        "柱の立面。帯筋の間隔が狭いと、圧縮される主筋が横にたわめる区間が短い。",
        pair("帯筋が粗い", "帯筋が密")
        + "".join(concrete(x, 42, 77, 133) + path(f"M{x+59} 44V173", INK, 4)
                  + "".join(path(f"M{x+6} {y}h65", BLUE, 4) for y in range(51, 165, step))
                  for x, step in ((51, 56), (230, 28)))
        + path("M68 44V51Q35 78 68 107Q35 135 68 163V173M247 44V173", RED, 4)
        + label(90, 198, "主筋が横にたわむ", RED) + label(270, 198, "短い間隔で支える", BLUE),
    ),
    "rc-hook": (
        "独立柱の隅の135度フック。折り曲げた先の直線部分は柱の内側を向く。",
        concrete(68, 24, 222, 164) + dot(115, 72, 14)
        + path("M115 48H264M91 171V72A24 24 0 0 1 132 55L195 118", BLUE, 5)
        + path("M132 55L195 118", ORANGE, 5) + label(215, 81, "135度")
        + label(212, 151, "内側に余長", ORANGE) + arrow(148, 136, 171, 99, ORANGE),
    ),
    "rc-circle": (
        "円形の主筋12本を等面積の正方形へ。四辺に分けると破線の中立軸に近い筋も残るが、上下二辺に寄せると全部が遠くなる。",
        label(63, 26, "円形・12本") + label(182, 26, "四辺に分散") + label(299, 26, "二辺に集中")
        + dot(63, 105, 56.4, CONCRETE, INK)
        + "".join(dot(63+dx, 105+dy, 4, BLUE, BLUE) for dx, dy in (
            (0, -46), (23, -40), (40, -23), (46, 0), (40, 23), (23, 40),
            (0, 46), (-23, 40), (-40, 23), (-46, 0), (-40, -23), (-23, -40)))
        + square_section(132) + square_section(249, concentrated=True)
        + path("M5 105H355", ORANGE, 1.5, dashed=True)
        + label(180, 190, "破線は曲げの中立軸の例", ORANGE),
    ),
    "rc-inflect": (
        "柱頭と柱脚の引張側は互い違い。曲げがゼロになる中央が反曲点。",
        column() + path("M125 50H165M125 63H155M235 138H205M235 152H195", RED, 4)
        + path("M97 101H263", GRAY, 2, dashed=True) + dot(180, 101, 5)
        + label(69, 58, "柱頭で引張り", RED) + label(293, 152, "柱脚で引張り", RED)
        + label(293, 104, "反曲点") + label(180, 193, "上下で曲げの向きが逆"),
    ),
    "rc-joint-area": (
        "柱梁接合部を真上から見る。柱せいは左右方向。有効幅が上下に広がると、色で示した有効面積が増える。",
        pair("梁幅が狭い", "梁幅が広い")
        + concrete(32, 53, 118, 118) + concrete(210, 53, 118, 118)
        + concrete(11, 98, 160, 28) + concrete(189, 80, 160, 64)
        + rect(32, 75.5, 118, 73, AMBER, ORANGE) + rect(210, 66.5, 118, 91, AMBER, ORANGE)
        + path("M32 98H150M32 126H150M210 80H328M210 144H328", GRAY, 1.5, dashed=True)
        + label(91, 117, "有効面積") + label(269, 117, "有効面積")
        + dimension(32, 150, 200, "柱せい") + dimension(210, 328, 200, "柱せい"),
    ),
    "rc-joint-pull": (
        "梁からの引張力が接合部の上側を左に、下側を右に引く。柱から伝わるせん断力はそのずれを抑える向き。",
        concrete(124, 10, 112, 190) + concrete(19, 58, 322, 94) + rect(124, 58, 112, 94, AMBER, ORANGE)
        + arrow(155, 77, 43, 77, BLUE) + arrow(205, 133, 317, 133, BLUE)
        + arrow(142, 38, 218, 38) + arrow(218, 172, 142, 172)
        + label(64, 49, "上端が引く", BLUE) + label(297, 175, "下端が引く", BLUE)
        + label(180, 110, "接合部") + label(294, 37, "柱からの力") + label(66, 177, "柱からの力"),
    ),
    "rc-eccentric": (
        "平面で柱の中心と力の作用線が離れている。直角に測る間隔が偏心距離。",
        concrete(51, 22, 160, 160) + rect(133, 31, 194, 46)
        + arrow(333, 54, 19, 54, BLUE) + dot(131, 102, 5)
        + path("M131 54V102H235", ORANGE, 2, dashed=True)
        + path("M131 65H142V54", ORANGE) + label(264, 24, "梁からの力", BLUE)
        + label(126, 126, "柱心") + label(282, 106, "偏心距離", ORANGE)
        + path("M100 74A42 42 0 1 0 150 65", RED, 3) + arrow(159, 71, 149, 64, RED)
        + label(131, 171, "ねじり", RED),
    ),
    "rc-wall-thickness": (
        "平面図で両側の鉄筋の間に残る通り道を比べる。側面図では壁を厚くすると曲げに抵抗する力の間隔が広がる。",
        pair("上から見た通り道", "面外に曲がる断面")
        + concrete(24, 41, 134, 44) + concrete(24, 106, 134, 74)
        + "".join(bars((38, 64, 90, 116, 142), y, 4) for y in (51, 75, 116, 170))
        + rect(29, 59, 124, 8, AMBER, ORANGE) + rect(29, 125, 124, 36, AMBER, ORANGE)
        + label(91, 148, "広くなる", ORANGE)
        + concrete(208, 45, 31, 119) + concrete(269, 45, 64, 119)
        + "".join(arrow(x, 61, x, 145, RED) + arrow(z, 145, z, 61, BLUE) for x, z in ((214, 233), (275, 327)))
        + label(259, 188, "力の間隔が広がる"),
    ),
    "rc-distribute": (
        "同じ壁筋比の横筋を比較。太い2本と径が半分の8本を示す。縦の割れが複数に分散すると1か所の開きが小さくなる。",
        pair("太い横筋を広く", "細い横筋を密に")
        + concrete(17, 48, 148, 113) + concrete(195, 48, 148, 113)
        + path("M87 48L100 78L85 104L95 134L91 161", RED, 6)
        + "".join(path(f"M{x} 48l7 30-10 27 8 29-2 27", RED, 2) for x in (224, 266, 308))
        + path("M18 76H164M18 133H164", BLUE, 5)
        + "".join(path(f"M196 {y}H342", BLUE, 2.5) for y in range(56, 155, 14))
        + label(91, 189, "開きが集中", RED) + label(269, 189, "開きが分散", RED),
    ),
    "rc-plane": (
        "壁の上から見た力の向き。壁の長さに沿う方向が面内、厚さに沿う方向が面外。",
        label(180, 22, "平面図") + concrete(48, 85, 264, 41)
        + arrow(77, 105, 288, 105, BLUE) + label(108, 73, "面内にずらす", BLUE)
        + arrow(240, 131, 240, 189, RED) + label(163, 174, "面外に押す", RED)
        + path("M327 85V126", ORANGE, 4) + label(317, 147, "厚さ", ORANGE),
    ),
    "rc-strut": (
        "壁の上端を右へ押すと、左上と右下を結ぶ対角線が短くなる。",
        concrete(67, 41, 226, 126) + arrow(66, 25, 211, 25, RED)
        + path("M75 46L285 162", AMBER, 15) + arrow(75, 46, 165, 96, RED)
        + arrow(285, 162, 194, 112, RED) + label(237, 74, "斜め圧縮", RED)
        + label(180, 192, "押し合う側の対角線"),
    ),
    "rc-wall-ratio": (
        "壁の上部を右に押す。引張側の左柱の主筋面積が比の分子に入り、壁の形で決まる分母は変わらない。",
        concrete(26, 60, 114, 103) + concrete(20, 48, 28, 115) + concrete(118, 48, 28, 115)
        + path("M10 164H156", INK, 5) + path("M29 51V161M39 51V161", BLUE, 4)
        + arrow(29, 29, 139, 29) + arrow(62, 130, 62, 86, BLUE) + arrow(104, 86, 104, 130, RED)
        + label(35, 188, "引張側", BLUE) + label(132, 188, "圧縮側", RED)
        + label(257, 51, "等価引張鉄筋比（％）")
        + label(257, 91, "100 × 左柱の主筋面積", BLUE) + path("M175 102H340")
        + label(257, 128, "等価壁厚 × 有効せい") + label(257, 158, "分母は同じ", ORANGE),
    ),
    "rc-uplift": (
        "壁の上端を右へ押すと、左の基礎が浮き、右の基礎が押される。変形を強調した図。",
        path("M28 173H336", INK, 4) + arrow(79, 17, 255, 17, RED)
        + '<g transform="rotate(8 250 172)">' + concrete(113, 43, 137, 106)
        + rect(91, 149, 48, 23) + rect(224, 149, 48, 23) + '</g>'
        + arrow(68, 172, 68, 119, BLUE) + arrow(303, 112, 303, 172, RED)
        + label(84, 196, "浮上り", BLUE) + label(278, 196, "圧縮", RED),
    ),
    "rc-window": (
        "耐力壁の開口周囲を縦横の補強筋で囲む。壁板の一般の鉄筋と区別する。",
        window() + path("M71 23V164M91 23V164M269 23V164M289 23V164M50 35H310M50 152H310", GRAY, 2)
        + path("M83 50H277M83 137H277M119 26V160M241 26V160", BLUE, 4)
        + label(180, 100, "開口") + label(180, 192, "令の仕様　開口補強筋は径12mm以上", BLUE),
    ),
    "rc-core": (
        "床が伝える地震時の水平力は主に硬いRCコアが負担する。床の重さを支える鉄骨梁はコアと外周柱の間に架ける。",
        concrete(32, 16, 74, 166) + rect(290, 87, 24, 95) + rect(106, 87, 184, 16, AMBER)
        + concrete(106, 70, 208, 17)
        + label(194, 23, "床の重さ", RED)
        + "".join(arrow(x, 31, x, 65, RED) for x in (137, 194, 251))
        + arrow(304, 78, 91, 78, BLUE)
        + label(69, 111, "硬い") + label(69, 132, "RCコア") + label(198, 125, "鉄骨梁", ORANGE)
        + label(301, 200, "外周柱") + label(197, 157, "柱のない空間")
        + label(135, 200, "水平力は床から主にコアへ", BLUE),
    ),
    "rc-wall-end": (
        "右へ押した耐力壁の脚部で圧縮が集中する端を比較する。側柱の帯筋は端の横への膨らみを抑える。",
        pair("側柱なし", "拘束した側柱あり")
        + concrete(33, 62, 116, 99) + concrete(211, 62, 116, 99)
        + concrete(200, 62, 27, 99) + concrete(311, 62, 27, 99)
        + arrow(39, 46, 142, 46) + arrow(217, 46, 320, 46)
        + path("M113 161L149 112V161ZM299 161L338 112V161Z", RED, 1, AMBER)
        + arrow(137, 78, 137, 138, RED) + arrow(325, 78, 325, 138, RED)
        + "".join(path(f"M202 {y}h23M313 {y}h23", BLUE, 2.5) for y in range(73, 161, 12))
        + label(91, 185, "右下に圧縮が集中", RED) + label(256, 185, "帯筋で端を拘束", BLUE),
    ),
    "rc-cover": (
        "外気から中性化が進む。かぶりが厚く、鉄筋が表面から遠ければ到達まで長くかかる。",
        pair("かぶりが薄い", "かぶりが厚い")
        + "".join(concrete(x, 55, 136, 115) + rect(x, 55, 136, 33, AMBER)
                  + arrow(x+68, 34, x+68, 84, ORANGE) for x in (22, 202))
        + bars((54, 90, 126), 104, 8) + bars((234, 270, 306), 145, 8)
        + label(180, 196, "同じ深さまで中性化した例", ORANGE),
    ),
    "rc-heat-path": (
        "同じ加熱時間の梁下部断面。下面から主筋までが遠いと、熱の伝わりに時間がかかる。かぶりは外側のあばら筋まで。",
        pair("かぶりが薄い", "かぶりが厚い")
        + concrete(27, 46, 128, 102) + concrete(205, 46, 128, 102)
        + path("M42 46V132H140V46M220 46V96H318V46", INK, 4)
        + dot(67, 121, 8, RED, RED) + dot(115, 121, 8, RED, RED) + bars((245, 293), 85, 8)
        + path("M27 148H155M205 148H333", RED, 4)
        + arrow(91, 169, 91, 119, ORANGE) + arrow(269, 169, 269, 83, ORANGE)
        + label(91, 76, "主筋は高温", RED) + label(269, 67, "より低温", BLUE)
        + label(180, 192, "下面から同じ時間だけ加熱した例"),
    ),
    "rc-coupler": (
        "柱の一部を拡大。コンクリート表面から最も近い帯筋の外面までがかぶり。",
        concrete(36, 23, 288, 155) + dot(93, 114, 36, PLATE) + dot(93, 114, 18)
        + path("M48 72H308", BLUE, 10) + path("M93 23V67", ORANGE, 4)
        + label(153, 52, "かぶり", ORANGE) + label(230, 95, "帯筋の外面", BLUE)
        + label(208, 141, "継手金物") + arrow(171, 136, 129, 122),
    ),
    "rc-lap-area": (
        "径が2倍だと端の断面積は4倍、力を渡す円周は2倍。同じ長さで比べると側面の付着面積も2倍にとどまる。",
        label(77, 24, "端面") + label(241, 24, "側面（同じ長さ）")
        + dot(70, 69, 13, PLATE, INK) + dot(70, 147, 26, PLATE, INK)
        + rect(143, 56, 190, 26, AMBER, ORANGE) + rect(143, 121, 190, 52, AMBER, ORANGE)
        + label(26, 74, "d") + label(23, 152, "2d") + label(70, 152, "4倍")
        + label(239, 74, "付着で力を渡す面") + label(239, 152, "側面積は2倍")
        + label(180, 199, "同じ応力度なら、渡す力は4倍"),
    ),
    "rc-lap": (
        "900mmの重ね区間が二つ。隣の始点は450mm横にずれる。区間の長さは同じ。",
        dimension(44, 224, 43, "900mm") + dimension(134, 314, 151, "900mm")
        + path("M14 60H224M44 70H344M14 109H314M134 119H344", INK, 5)
        + path("M44 65H224M134 114H314", BLUE, 14)
        + path("M44 65V182M134 115V182", GRAY, 1.5, dashed=True)
        + dimension(44, 134, 184, "450mm") + label(232, 186, "始点のずれ", ORANGE),
    ),
    "rc-splice-zone": (
        "柱面から梁せい600mmまでが想定した塑性ヒンジの範囲。300mmの位置は内側。継手は外側で応力も小さい位置へ。",
        concrete(17, 21, 40, 166) + concrete(57, 57, 285, 109)
        + rect(57, 57, 109, 109, AMBER, ORANGE) + dimension(57, 166, 46, "600 mm")
        + path("M57 79H342", BLUE, 4) + path("M111.5 60V95", RED, 3)
        + label(111, 115, "300 mm", RED) + label(111, 142, "降伏域内", ORANGE)
        + dot(269, 79, 6, BLUE, BLUE) + label(254, 116, "降伏域の外で")
        + label(254, 138, "応力が小さい所") + label(54, 204, "柱面が起点"),
    ),
    "rc-project-bottom": (
        "中間階で梁下端筋を上に折り曲げる。柱面から水平に600mm、上に曲げた250mmは別に測る。",
        concrete(73, 51, 218, 130) + path("M18 149H212Q236 149 236 125V80", BLUE, 6)
        + dimension(73, 236, 41, "水平 600mm") + path("M247 80V149", ORANGE, 3)
        + label(316, 108, "鉛直", ORANGE) + label(316, 130, "250mm", ORANGE)
        + label(146, 95, "柱せい800mm") + label(95, 202, "梁下端筋を曲げ上げる", BLUE),
    ),
    "rc-project": (
        "柱の断面で鉄筋の曲げ下げを見る。水平に600mm、鉛直方向の250mmは別に測る。",
        concrete(73, 51, 218, 130) + path("M18 80H212Q236 80 236 104V149", BLUE, 6)
        + dimension(73, 236, 41, "水平 600mm") + path("M247 80V149", ORANGE, 3)
        + label(325, 110, "鉛直", ORANGE) + label(325, 130, "250mm", ORANGE)
        + label(141, 152, "柱せい800mm"),
    ),
    "rc-anchor": (
        "中間階の外柱。梁の下から柱梁接合部に入る主筋の先を上向きに曲げる。",
        external_joint() + path("M33 131H271Q290 131 290 112V63", BLUE, 6)
        + arrow(260, 115, 260, 74, BLUE) + label(116, 113, "下端筋", BLUE)
        + label(224, 93, "上へ", BLUE) + label(255, 43, "外柱"),
    ),
    "rc-through": (
        "柱内の主筋に左端では引張り、右端では圧縮がともに左向きに作用する。柱内の付着力は右向きで両者の和と釣り合う。",
        label(180, 23, "柱の中の主筋に働く力の例") + concrete(98, 44, 164, 116)
        + path("M98 101H262", INK, 6)
        + arrow(87, 101, 15, 101, BLUE) + arrow(345, 101, 273, 101, RED)
        + label(50, 63, "外へ引く", BLUE) + label(50, 83, "100 kN", BLUE)
        + label(310, 63, "内へ押す", RED) + label(310, 83, "100 kN", RED)
        + "".join(arrow(x, y, x+35, y, ORANGE) for x in (109, 162, 215) for y in (85, 117))
        + label(180, 68, "付着力は右向き", ORANGE) + label(180, 143, "合計 200 kN", ORANGE)
        + dimension(98, 262, 192, "力を渡せる柱せい"),
    ),
    "rc-tails": (
        "180度と90度の標準フック。色を変えた曲げ終わりから先が余長で、90度の方が長い。",
        pair("180度", "90度") + path("M22 60H121A23 23 0 0 1 121 106M201 60H308Q331 60 331 83", BLUE, 6)
        + path("M121 106H78M331 83V169", ORANGE, 6) + dot(121, 106, 4, ORANGE) + dot(331, 83, 4, ORANGE)
        + label(98, 134, "余長", ORANGE) + label(293, 132, "余長", ORANGE)
        + label(91, 191, "短い") + label(269, 191, "長い"),
    ),
    "rc-u": (
        "上下の鉄筋が外柱でU字につながる。上と下それぞれで同じ水平長さを確保。",
        external_joint() + path("M36 69H268Q290 69 290 91V107Q290 129 268 129H36", BLUE, 5)
        + dimension(193, 290, 44, "上の長さ") + dimension(193, 290, 184, "下の長さ")
        + label(103, 104, "上下それぞれ"),
    ),
    "rc-confined-core": (
        "柱の帯筋の輪の外と内で、鉄筋の節に押し広げられる部分を比べる。コア内では輪が割裂を抑える。",
        pair("横拘束のない部分", "帯筋の内側のコア")
        + concrete(21, 43, 140, 130) + concrete(199, 43, 140, 130)
        + rect(40, 91, 102, 66, "none", INK) + rect(218, 59, 102, 98, "none", INK)
        + path("M91 43V69", RED, 3) + dot(91, 69, 10, BLUE, BLUE) + dot(269, 108, 10, BLUE, BLUE)
        + arrow(79, 69, 51, 69, RED) + arrow(103, 69, 131, 69, RED)
        + arrow(257, 108, 224, 108, RED) + arrow(281, 108, 314, 108, RED)
        + label(91, 131, "帯筋の輪") + label(269, 145, "帯筋の輪")
        + label(91, 195, "表面まで裂けやすい") + label(255, 193, "輪が開きを抑える"),
    ),
    "rc-diagonal": (
        "上辺を右へ動かすと左下から右上に伸びる。割れ目はそれとほぼ直角の左上から右下へ走る。",
        path("M102 40H254L233 174H81Z", INK, 2, CONCRETE) + arrow(100, 21, 250, 21, INK)
        + arrow(166, 107, 253, 41, BLUE) + arrow(166, 107, 82, 173, BLUE)
        + path("M102 40L135 80L146 82L185 128L200 135L233 174", RED, 4)
        + label(53, 60, "割れ目", RED) + label(299, 66, "伸びる", BLUE)
        + path("M61 176H268", INK, 5) + label(165, 199, "下辺を固定"),
    ),
    "rc-fixed": (
        "両端固定で下向きに荷重がかかる梁の側面。端は上から、中央は下から曲げひび割れが入る。",
        concrete(21, 36, 25, 130) + concrete(314, 36, 25, 130)
        + path("M46 60C113 60 113 86 180 86S247 60 314 60V128C247 128 247 154 180 154S113 128 46 128Z",
               INK, 2, CONCRETE)
        + "".join(arrow(x, 17, x, 55, INK) for x in range(69, 301, 37))
        + path("M60 60l5 15 -3 14M300 60l-5 15 3 14M165 153l5 -11 -4 -22M195 153l-4 -20 3 -16", RED, 4)
        + label(94, 112, "端は上", RED) + label(180, 188, "中央は下", RED),
    ),
    "rc-footing": (
        "柱から両側へ張り出す基礎の断面。地盤から上向きの力を受け、柱面の下で下面が伸びる。",
        path("M135 18V81H30V131H330V81H225V18Z", INK, 2, CONCRETE)
        + "".join(arrow(x, 173, x, 136, BLUE) for x in range(45, 330, 45))
        + path("M130 131l-3 -12 7 -19M230 131l3 -12 -7 -19", RED, 4)
        + label(180, 199, "上向きの地盤反力", BLUE) + label(180, 55, "柱")
        + label(68, 54, "下面の割れ", RED) + arrow(78, 62, 123, 120, RED),
    ),
    "rc-edge": (
        "床の平面で辺の中央は支持梁のすぐそば。そこを横切る断面では、梁の際の上面が伸びる。",
        pair("床を上から", "端部の断面") + concrete(26, 46, 128, 124)
        + path("M26 46H154V170H26Z", INK, 9) + dot(36, 108, 7, RED)
        + dot(90, 108, 5, BLUE) + label(93, 137, "床中央", BLUE)
        + path("M201 58H249Q277 58 343 106V137Q277 89 249 89V168H201Z", INK, 2, CONCRETE)
        + path("M251 58l6 13 -3 15", RED, 4) + arrow(295, 42, 259, 61, RED)
        + label(223, 133, "梁") + label(91, 197, "赤が辺の中央", RED) + label(269, 197, "上から割れる", RED),
    ),
    "rc-shrinkage": (
        "乾燥後、自由なら999mmの壁を柱間1,000mmにつなぐと1mm引き伸ばすことになる。差を誇張した比較。",
        label(180, 21, "乾燥後の幅。1 mmの差を誇張")
        + concrete(67, 38, 200, 43) + label(164, 64, "自由なら 999 mm")
        + concrete(67, 112, 230, 45) + rect(47, 96, 20, 77) + rect(297, 96, 20, 77)
        + path("M267 31V79M267 108V165", ORANGE, dashed=True) + dimension(267, 297, 103, "1 mm")
        + arrow(100, 134, 18, 134, BLUE) + arrow(264, 134, 346, 134, BLUE)
        + label(179, 140, "柱が引き止める", BLUE) + dimension(67, 297, 196, "柱間 1,000 mm"),
    ),
    "rc-crack": (
        "梁の側面で、下端の主筋に沿う水平方向の付着割裂と、下縁から上に伸びる曲げひび割れの比較。",
        pair("付着割裂", "曲げひび割れ")
        + "".join(concrete(x, 56, 145, 93) + path(f"M{x+5} 126h135", BLUE, 4, dashed=True) for x in (17, 197))
        + path("M28 120l26 4 31 -8 31 8 34 -3M270 149l4 -28 -8 -17 5 -26", RED, 4)
        + label(90, 177, "主筋に沿う", RED) + label(270, 177, "主筋を横切る", RED)
        + label(180, 201, "青い破線は下端筋", BLUE),
    ),
    "rc-cone": (
        "柱に曲げ下げた主筋を梁側へ引くと、奥の折曲げ部から柱面へ広がる破壊面ができる。",
        concrete(126, 19, 187, 171) + path("M126 32L262 99L126 178Z", RED, 2, AMBER, dashed=True)
        + path("M39 95H245Q264 95 264 114V164", BLUE, 5) + arrow(101, 95, 17, 95, BLUE)
        + label(70, 77, "梁側へ", BLUE) + label(230, 49, "破壊面", RED)
        + arrow(220, 53, 203, 69, RED) + label(76, 158, "柱面"),
    ),
    "rc-corner": (
        "窓の隅から外へ伸びる斜めひび割れ。力が逆向きに働くときも含めた候補位置。",
        window() + path("M130 60L94 25M230 60L266 25M130 127L94 162M230 127L266 162", RED, 4)
        + "".join(dot(x, y, 5, RED, RED) for x in (130, 230) for y in (60, 127))
        + label(180, 100, "窓") + label(180, 192, "ひび割れの起点になりやすい隅", RED),
    ),
    "rc-hook-bearing": (
        "左へ引かれる鉄筋。定着の起点をそろえた模式図。直線は付着で受け、90度フックは曲げの内側でコンクリートを押す。",
        label(84, 21, "起点") + path("M84 28V195", GRAY, dashed=True)
        + concrete(84, 36, 255, 53) + concrete(84, 104, 255, 88)
        + path("M84 60H313M84 129H216Q241 129 241 154V184", BLUE, 5)
        + arrow(77, 60, 17, 60, BLUE) + arrow(77, 129, 17, 129, BLUE)
        + label(47, 47, "直線") + label(45, 117, "90度")
        + path("M93 67H313M93 136H214", ORANGE, 3, dashed=True)
        + label(194, 84, "側面の付着", ORANGE) + arrow(236, 143, 198, 164, RED)
        + label(146, 174, "内側を押す", RED) + label(290, 169, "余長"),
    ),
    "rc-cross": (
        "短い梁の両端をつなぐX形の鉄筋。四隅の主筋を残し、斜めに交差させる。",
        beam() + concrete(23, 23, 42, 146) + concrete(295, 23, 42, 146)
        + path("M46 62H314M46 132H314", INK, 4) + path("M46 62L314 132M46 132L314 62", ORANGE, 5)
        + label(180, 33, "梁を横から見る") + label(180, 188, "斜めの鉄筋が伸び縮みする", ORANGE),
    ),
    "rc-roof": (
        "上に柱のない最上階の外柱。梁の上端一段目の主筋は曲げ下げた縦の部分で定着長さを取る。",
        path("M27 40H288V188H171V119H27Z", INK, 2, CONCRETE)
        + path("M36 58H236Q265 58 265 87", BLUE, 6) + path("M265 87V176", ORANGE, 6)
        + path("M275 87H298V176H275", ORANGE, 2) + label(324, 119, "定着", ORANGE)
        + label(324, 138, "長さ", ORANGE) + label(121, 25, "柱はここで終わる")
        + label(109, 87, "上端一段目", BLUE) + label(207, 161, "柱"),
    ),
    "rc-side": (
        "床の付く右上の同じ隅であばら筋を閉じる。上辺から下へ曲げた橙の端が90度、右辺から斜め内側へ戻る青い端が135度。",
        path("M33 26H338V93H186V194H33Z", INK, 2, CONCRETE)
        + path("M119 49H68Q56 49 56 61V161Q56 173 68 173H147Q159 173 159 161V91", INK, 4)
        + path("M118 49H154Q166 49 166 61V107", ORANGE, 4)
        + path("M159 92V61Q159 44 147 55L116 86", BLUE, 4)
        + dot(146, 67, 5) + dot(71, 64, 5) + dot(71, 158, 5) + dot(144, 158, 5)
        + label(262, 58, "一体の床スラブ")
        + label(273, 119, "90度フック", ORANGE) + arrow(220, 114, 170, 100, ORANGE)
        + label(269, 142, "135度フック", BLUE) + path("M213 137H128L116 91", BLUE, 1.5)
        + label(88, 125, "梁"),
    ),
    "rc-two": (
        "壁を縦に切った断面。厚さ200mm、高さ一間隔200mmに、横筋が両面に一本ずつある。",
        concrete(105, 44, 150, 152) + dimension(105, 255, 34, "壁厚200mm")
        + rect(105, 60, 150, 128, AMBER, ORANGE) + bars((127, 233), 120, 8)
        + path("M94 60V188", ORANGE, 3) + label(51, 108, "一間隔") + label(51, 132, "200mm")
        + label(179, 100, "横筋", BLUE) + label(179, 148, "2本", BLUE),
    ),
    "rc-wall-rotation": (
        "直交梁の拘束を省けば曲げ降伏が80kNで先。拘束を含めると曲げ降伏に110kN必要になり、100kNのせん断破壊が先になる例。",
        limit_comparison("直交梁なし", "直交梁あり", ((80, 100), (110, 100))),
    ),
    "rc-linked": (
        "上下に連続する開口がある壁の正面。左右の壁を各階の境界梁でつなぐ。",
        concrete(63, 19, 78, 161) + concrete(219, 19, 78, 161)
        + "".join(rect(141, y, 78, 16, AMBER) for y in (19, 72, 125))
        + label(103, 101, "左の壁") + label(257, 101, "右の壁") + label(180, 60, "開口")
        + label(180, 169, "境界梁", ORANGE) + arrow(180, 153, 180, 134, ORANGE),
    ),
    "rc-plateau": (
        "鉄筋の応力度とひずみの関係。下降伏点からは応力度をほぼ保って伸び、その後ひずみ硬化に入る。",
        axes() + path("M45 165L90 48L98 74M203 74Q246 36 309 33", INK, 3)
        + path("M98 74H203", BLUE, 5) + dot(98, 74, 4, BLUE) + label(154, 58, "降伏棚", BLUE)
        + arrow(134, 120, 104, 79) + label(165, 136, "下降伏点") + label(285, 85, "ひずみ硬化"),
    ),
    "rc-test": (
        "呈色試験の断面。表面から約15mmは無色、その先は赤紫色。無色の層を測る。",
        rect(60, 52, 255, 116, "#af487d") + rect(60, 52, 91, 116, "#fafafa")
        + dimension(60, 151, 39, "約15mm") + label(105, 114, "無色")
        + label(231, 105, "赤紫色", "white") + label(231, 126, "アルカリ性", "white")
        + label(60, 191, "表面") + label(309, 191, "内部") + arrow(93, 186, 272, 186),
    ),
    "rc-rust-split": (
        "同じ縦筋を上から切った断面と正面で見る。さびた鉄筋の近くで割れが左右に開き、その箇所が縦につながる。",
        pair("上から見た壁の断面", "外から見た壁の正面")
        + concrete(17, 54, 148, 88) + dot(91, 104, 20, AMBER, ORANGE) + dot(91, 104, 13)
        + path("M91 125L87 132L92 142", RED, 3) + label(91, 78, "縦筋")
        + arrow(77, 133, 47, 133, ORANGE) + arrow(103, 133, 133, 133, ORANGE)
        + label(91, 168, "外側の表面")
        + concrete(208, 42, 122, 122) + path("M269 43V164", PLATE, 14)
        + path("M270 44L265 69L274 93L266 121L272 138L269 162", RED, 3)
        + "".join(arrow(257, y, 226, y, ORANGE) + arrow(281, y, 312, y, ORANGE) for y in (66, 103, 140))
        + label(255, 191, "左右に開く縦割れ", RED),
    ),
    "rc-frost": (
        "凍結前後の模式図。氷が成長して未凍結の水を押し出す。近くの気泡に水が入ると空気が縮み圧力の上昇を抑える。",
        pair("凍る前", "一部が凍った後")
        + concrete(14, 48, 154, 113) + concrete(192, 48, 154, 113)
        + rect(25, 89, 103, 32, PLATE) + dot(131, 105, 30, PAPER)
        + rect(203, 89, 103, 32, PLATE) + dot(309, 105, 30, PLATE)
        + dot(315, 105, 22, PAPER) + rect(203, 89, 46, 32, AMBER, ORANGE)
        + label(62, 110, "水", BLUE) + label(131, 110, "空気") + label(226, 110, "氷", ORANGE)
        + arrow(253, 105, 291, 105, BLUE) + label(315, 110, "空気")
        + label(256, 69, "未凍結の水", BLUE)
        + label(91, 186, "近くに小さな気泡") + label(253, 186, "気泡へ水が移る"),
    ),
    "rc-bridge": (
        "床開口の右上の隅。外へ伸びる想定ひび割れと直角に補強筋を配置して両側をつなぐ。",
        concrete(27, 15, 306, 161) + rect(45, 84, 112, 92, PAPER)
        + path("M157 84L174 70L181 56L224 21", RED, 4)
        + path("M136 23L248 135M155 21L267 133", BLUE, 5)
        + label(101, 133, "開口") + label(274, 53, "割れ目", RED)
        + label(227, 159, "斜め補強筋", BLUE),
    ),
    "compare-spans": (
        "RC柱は横支点間の距離、RC耐力壁は上下の梁の間の内法高さを基に寸法を調べる。例はともに4500mm。",
        """<g text-anchor="middle"><text x="87" y="22">柱の支点間距離</text><text x="265" y="22">壁の内法高さ</text>
        <path d="M47 40H63V160H47ZM204 44H260V156H204Z" fill="#b0cde6" stroke="#35516f" stroke-width="2"/>
        <path d="M23 40H90M23 160H90M190 38H275M190 162H275" stroke="#495f74" stroke-width="12"/>
        <path d="M55 40H106V160H55M260 44H290V156H260" stroke="#a54b0d" fill="none" stroke-width="2"/>
        <g fill="#a54b0d"><circle cx="55" cy="40" r="5"/><circle cx="55" cy="160" r="5"/></g>
        <text x="139" y="105">4500</text><text x="323" y="105">4500</text>
        <text x="88" y="194">小径 300 mm以上</text><text x="265" y="194">厚さ 150 mm以上</text></g>""",
    ),
    "compare-offset": (
        "応力度とひずみ。初期直線に平行な直線を0.2％から引く。曲線との交点が0.2％耐力を示す。",
        """<path d="M46 21V164H337" fill="none" stroke="#425970" stroke-width="2"/>
        <text x="14" y="16">応力度</text><text x="282" y="190">ひずみ</text>
        <path d="M46 164L91 89C111 56 150 51 194 49C239 47 296 45 331 34" stroke="#1065aa" stroke-width="4" fill="none"/>
        <path d="M125 164L209 24" stroke="#a34310" stroke-width="2.8"/>
        <path d="M46 49H194V164" fill="none" stroke="#455d74" stroke-dasharray="4 3"/>
        <circle cx="194" cy="49" r="5" fill="#a34310"/>
        <text x="58" y="40">0.2％耐力</text><text x="35" y="184">0</text><text x="103" y="184" fill="#a34310">0.2％</text>
        <text x="208" y="100">載荷中の</text><text x="208" y="120">全ひずみ</text>
        <path d="M247 128L196 159" stroke="#455d74" stroke-width="1.5"/>""",
    ),
    "compare-tests": (
        "直径と高さを両方2倍にした相似な供試体では断面積は4倍。最大荷重を断面積で割って比べる。",
        """<g fill="#dbe4eb" stroke="#445f77" stroke-width="2">
        <path d="M59 113V166Q78 177 97 166V113Z"/><path d="M208 57V163Q246 185 284 163V57Z"/>
        <ellipse cx="78" cy="113" rx="19" ry="6" fill="#a8cde9"/><ellipse cx="246" cy="57" rx="38" ry="12" fill="#a8cde9"/></g>
        <path d="M78 57V95M69 84L78 95L87 84M246 7V34M237 23L246 34L255 23" stroke="#a34310" stroke-width="4" fill="none"/>
        <g text-anchor="middle"><text x="78" y="141">直径</text><text x="78" y="158">d</text>
        <text x="246" y="118">直径 2d</text><text x="78" y="196">断面積 1</text><text x="246" y="196">断面積 4</text></g>""",
    ),
}
