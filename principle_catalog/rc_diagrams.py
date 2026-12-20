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


RC_DIAGRAMS = {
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
    "rc-secant": (
        "圧縮の応力度とひずみ。原点と、上昇中に最大応力度の3分の1に達する点を直線で結ぶ。",
        axes() + path("M45 165Q166 -20 254 33Q286 52 309 114", INK, 3)
        + path("M45 165L148 21", BLUE, 3)
        + path("M45 118H79M68 21H210", GRAY, 1.5, dashed=True)
        + dot(79, 118, 4, BLUE) + label(151, 122, "最大の約1/3", BLUE)
        + label(178, 68, "割線", BLUE),
    ),
    "rc-poisson": (
        "上下から圧縮すると横に膨らむ。縦の縮みひずみ0.001に対し、横の伸びひずみは0.0002。",
        concrete(112, 48, 136, 112) + path("M125 33H235V175H125Z", GRAY, 2, dashed=True)
        + arrow(180, 12, 180, 62, RED) + arrow(180, 195, 180, 145, RED)
        + arrow(112, 104, 41, 104, BLUE) + arrow(248, 104, 319, 104, BLUE)
        + label(180, 96, "縦に縮む", RED) + label(180, 118, "0.001", RED)
        + label(59, 91, "横に伸びる", BLUE) + label(299, 91, "0.0002", BLUE),
    ),
    "rc-sag": (
        "下向きの曲げで梁の中央は上側が縮み、下側が伸びる。無筋では下側の引張強度が効く。",
        path("M24 49Q180 120 336 49V105Q180 182 24 105Z", INK, 2, CONCRETE)
        + arrow(180, 14, 180, 75, RED) + path("M89 72Q180 97 271 72", RED, 4)
        + arrow(180, 145, 110, 139, BLUE) + arrow(180, 145, 250, 139, BLUE)
        + label(180, 110, "上は圧縮", RED) + label(180, 180, "下は引張り", BLUE),
    ),
    "rc-peaks": (
        "コンクリートの圧縮試験の模式図。高強度の曲線の頂点は通常強度より高く右にある。",
        axes("圧縮応力度", "縮みひずみ") + path("M45 165Q118 81 158 81Q221 81 284 132", GRAY, 3)
        + path("M45 165Q156 34 236 34Q260 34 281 96", BLUE, 3)
        + path("M158 81V165M236 34V165", GRAY, 1.5, dashed=True)
        + dot(158, 81, 4) + dot(236, 34, 4, BLUE) + label(294, 29, "高強度", BLUE)
        + label(118, 67, "通常強度") + arrow(162, 154, 231, 154, ORANGE),
    ),
    "rc-yield": (
        "降伏強度の違う鉄筋の模式図。初期の傾きはほぼ同じで、直線から離れる高さが違う。",
        axes() + path("M45 165L162 36H313", ORANGE, 4)
        + path("M45 165L124 78H313", BLUE, 4)
        + label(243, 24, "降伏強度が高い", ORANGE) + label(243, 68, "低い", BLUE)
        + label(200, 132, "初期の傾きは同じ") + arrow(132, 128, 90, 118),
    ),
    "rc-cracked": (
        "曲げを受ける部材の例。下側が引張側のとき、鉄筋が開いた割れ目をつなぎ引張力を負担する。",
        concrete(28, 40, 304, 123) + path("M28 44H332", RED, 5)
        + "".join(path(f"M{x} 163l-5 -24 8 -23 -5 -27", INK, 3) for x in (114, 180, 246))
        + path("M41 139H319", BLUE, 6) + arrow(76, 139, 15, 139, BLUE) + arrow(282, 139, 345, 139, BLUE)
        + label(180, 25, "コンクリートが圧縮を負担", RED) + label(180, 189, "鉄筋が引張りを負担", BLUE),
    ),
    "rc-short": (
        "腰壁が付くと、階高が同じでも柱が自由に曲がれる範囲が短くなる。",
        pair("壁なし", "腰壁あり") + concrete(67, 46, 33, 124) + concrete(247, 46, 33, 124)
        + concrete(280, 96, 64, 74) + label(312, 137, "腰壁")
        + path("M50 46V170M230 46V96", ORANGE, 5)
        + path("M30 46H159M210 46H339M30 170H159M210 170H339", INK, 6)
        + label(91, 196, "動ける高さ", ORANGE) + label(269, 196, "短くなる", ORANGE),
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
        "梁端から500mmは引張力一定とみなし、その先の1,900mmで力を渡す。",
        axes("引張力", "梁端からの距離") + rect(45, 53, 58, 111, AMBER, ORANGE)
        + path("M45 53H103L323 165", BLUE, 4) + label(78, 40, "一定")
        + label(75, 112, "500", INK, 13) + label(75, 130, "mm", INK, 13)
        + dimension(103, 323, 155, "有効 1,900mm"),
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
    "rc-stirrups": (
        "梁側面。青い縦のあばら筋が赤い斜めひび割れを横切り、開きを抑える。",
        beam() + path("M38 66H322M38 128H322", INK, 5)
        + "".join(path(f"M{x} 57V137", BLUE, 4) for x in range(50, 321, 30))
        + path("M105 142L131 120L151 118L190 82L216 77L250 52", RED, 4)
        + label(180, 28, "縦のあばら筋", BLUE) + label(180, 172, "斜めひび割れ", RED)
        + label(180, 194, "梁の長さ方向に通るのが主筋"),
    ),
    "rc-hole": (
        "梁中央に設けた貫通孔の例。孔が大きいほど上下に残る断面は小さい。",
        beam() + dot(180, 97, 13, PAPER) + dot(180, 97, 24, "none", ORANGE)
        + label(180, 29, "貫通孔を中央で比較") + label(180, 177, "孔を広げると上下の余裕が減る", ORANGE),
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
        "円形断面の等間隔の主筋を、同じ面積の正方形断面の四辺に振り分ける例。",
        pair("円形柱", "等面積の正方形柱")
        + dot(90, 109, 70, CONCRETE) + concrete(207, 47, 124, 124)
        + "".join(bars(xs, y) for xs, y in [
            ((75, 105), 55), ((50, 130), 69), ((36, 144), 94), ((36, 144), 124),
            ((50, 130), 149), ((75, 105), 163), ((242, 269, 296), 59), ((242, 269, 296), 159),
            ((219, 319), 82), ((219, 319), 109), ((219, 319), 136)])
        + label(90, 200, "円周に12本") + label(269, 200, "各辺に3本"),
    ),
    "rc-inflect": (
        "柱頭と柱脚の引張側は互い違い。曲げがゼロになる中央が反曲点。",
        column() + path("M125 50H165M125 63H155M235 138H205M235 152H195", RED, 4)
        + path("M97 101H263", GRAY, 2, dashed=True) + dot(180, 101, 5)
        + label(69, 58, "柱頭で引張り", RED) + label(293, 152, "柱脚で引張り", RED)
        + label(293, 104, "反曲点") + label(180, 193, "上下で曲げの向きが逆"),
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
    "rc-distribute": (
        "壁の同じ幅に同じ鉄筋量を配る例。太い鉄筋3本と、断面積が半分の鉄筋6本。",
        pair("太く、間隔が広い", "細く、間隔が狭い")
        + concrete(18, 46, 143, 108) + concrete(198, 46, 143, 108)
        + "".join(path(f"M{x} 51V149", BLUE, w) for w, xs in ((8, range(42, 152, 48)), (5.65, range(210, 340, 24))) for x in xs)
        + label(90, 183, "3本に分ける") + label(270, 183, "6本に分散", BLUE),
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
        + label(180, 100, "開口") + label(180, 192, "青い開口補強筋は径12mm以上", BLUE),
    ),
    "rc-core": (
        "建物の断面。床を支える鉄骨梁をRCコアと外周柱の間に架ける。",
        concrete(50, 18, 63, 167) + rect(289, 73, 24, 112) + rect(113, 73, 176, 17, AMBER)
        + "".join(arrow(x, 26, x, 69, RED) for x in (142, 199, 258))
        + label(82, 98, "RC") + label(82, 120, "コア") + label(198, 115, "鉄骨梁", ORANGE)
        + label(301, 201, "外周柱") + label(199, 156, "柱のない空間"),
    ),
    "rc-cover": (
        "外気から中性化が進む。かぶりが厚く、鉄筋が表面から遠ければ到達まで長くかかる。",
        pair("かぶりが薄い", "かぶりが厚い")
        + "".join(concrete(x, 55, 136, 115) + rect(x, 55, 136, 33, AMBER)
                  + arrow(x+68, 34, x+68, 84, ORANGE) for x in (22, 202))
        + bars((54, 90, 126), 104, 8) + bars((234, 270, 306), 145, 8)
        + label(180, 196, "同じ深さまで中性化した例", ORANGE),
    ),
    "rc-coupler": (
        "柱の一部を拡大。コンクリート表面から最も近い帯筋の外面までがかぶり。",
        concrete(36, 23, 288, 155) + dot(93, 114, 36, PLATE) + dot(93, 114, 18)
        + path("M48 72H308", BLUE, 10) + path("M93 23V67", ORANGE, 4)
        + label(153, 52, "かぶり", ORANGE) + label(230, 95, "帯筋の外面", BLUE)
        + label(208, 141, "継手金物") + arrow(171, 136, 129, 122),
    ),
    "rc-lap": (
        "900mmの重ね区間が二つ。隣の始点は450mm横にずれる。区間の長さは同じ。",
        dimension(44, 224, 43, "900mm") + dimension(134, 314, 151, "900mm")
        + path("M14 60H224M44 70H344M14 109H314M134 119H344", INK, 5)
        + path("M44 65H224M134 114H314", BLUE, 14)
        + path("M44 65V182M134 115V182", GRAY, 1.5, dashed=True)
        + dimension(44, 134, 184, "450mm") + label(232, 186, "始点のずれ", ORANGE),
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
        "柱を貫く一本の梁主筋。柱の両面で引張りと圧縮が逆になり、その間で力を渡す。",
        concrete(94, 16, 172, 178) + path("M17 95H342", BLUE, 6)
        + arrow(79, 95, 15, 95, INK) + arrow(342, 95, 277, 95, RED)
        + label(45, 76, "引張り") + label(314, 76, "圧縮", RED)
        + dimension(94, 266, 152, "力を渡す柱せい") + label(180, 48, "中柱"),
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
        "片側に床が付く外周梁の断面。90度フックを使える一端を、床のコンクリートが押さえる側に納める。",
        path("M32 41H335V93H181V185H32Z", INK, 2, CONCRETE)
        + bars((74, 143), 79, 10) + bars((74, 143), 145, 10)
        + path("M55 79V148Q55 165 72 165H141Q158 165 158 148V79Q158 60 139 60H75", BLUE, 4)
        + path("M55 79Q55 57 77 57L114 94", INK, 4) + path("M158 92V79Q158 60 139 60H101", ORANGE, 5)
        + label(257, 71, "床スラブ") + label(231, 22, "床側の90度", ORANGE)
        + arrow(192, 25, 156, 60, ORANGE) + label(106, 129, "梁"),
    ),
    "rc-two": (
        "壁を縦に切った断面。厚さ200mm、高さ一間隔200mmに、横筋が両面に一本ずつある。",
        concrete(105, 44, 150, 152) + dimension(105, 255, 34, "壁厚200mm")
        + rect(105, 60, 150, 128, AMBER, ORANGE) + bars((127, 233), 120, 8)
        + path("M94 60V188", ORANGE, 3) + label(51, 108, "一間隔") + label(51, 132, "200mm")
        + label(179, 100, "横筋", BLUE) + label(179, 148, "2本", BLUE),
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
    "rc-bridge": (
        "床開口の右上の隅。外へ伸びる想定ひび割れと直角に補強筋を配置して両側をつなぐ。",
        concrete(27, 15, 306, 161) + rect(45, 84, 112, 92, PAPER)
        + path("M157 84L174 70L181 56L224 21", RED, 4)
        + path("M136 23L248 135M155 21L267 133", BLUE, 5)
        + label(101, 133, "開口") + label(274, 53, "割れ目", RED)
        + label(227, 159, "斜め補強筋", BLUE),
    ),
}
