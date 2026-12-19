"""Steel details drawn for the answer cards. All dimensions except labels are schematic."""

from html import escape
from math import atan2, degrees

INK = "#344e67"
GRAY = "#70859b"
PLATE = "#c9d8e7"
CONCRETE = "#e2e8ef"
BLUE = "#1263b5"
RED = "#b63133"
ORANGE = "#bd5707"
AMBER = "#ffdc98"
PAPER = "#f8fbff"


def path(d, color=INK, width=2, fill="none", *, dashed=False):
    dash = ' stroke-dasharray="5 4"' if dashed else ""
    return (f'<path d="{d}" fill="{fill}" stroke="{color}" stroke-width="{width}"'
            f' stroke-linejoin="round"{dash}/>')


def rect(x, y, w, h, fill=PLATE, color=INK):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" stroke="{color}" stroke-width="1.6"/>'


def dot(x, y, r, fill=INK, color=INK):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{color}" stroke-width="1.8"/>'


def label(x, y, text, color=INK, size=14):
    return f'<text x="{x}" y="{y}" text-anchor="middle" font-size="{size}" fill="{color}">{escape(text)}</text>'


def arrow(x, y, end_x, end_y, color=INK):
    angle = degrees(atan2(end_y - y, end_x - x))
    return (path(f"M{x} {y}L{end_x} {end_y}", color, 2.5)
            + f'<path transform="translate({end_x} {end_y}) rotate({angle:.2f})" d="M0 0L-9 -4V4Z" fill="{color}"/>')


def pair(left, right):
    return label(91, 24, left) + label(269, 24, right) + path("M180 12V185", PLATE, 1)


def h_section(x):
    return path(f"M{x-51} 45h102v12h-45v77h45v12h-102v-12h45V57h-45Z", INK, 1.6, PLATE)


def frame(x):
    return (path(f"M{x} 145V54h120v91", INK, 5)
            + path(f"M{x-13} 146h26m94 0h26", GRAY, 3))


STEEL_DIAGRAMS = {
    "frames": (
        "架構の正面。強軸方向は柱と梁を剛接合し、弱軸方向は斜めの筋かいを入れる組合せの例。",
        pair("強軸方向", "弱軸方向") + frame(30) + frame(210)
        + path("M30 81V54H57M123 54H150V81", ORANGE, 7)
        + path("M210 144L330 54M210 54L330 144", ORANGE, 4)
        + label(90, 172, "柱と梁の曲げ") + label(270, 172, "筋かいの軸力")
        + label(90, 195, "ラーメン構造", ORANGE) + label(270, 195, "ブレース構造", ORANGE),
    ),
    "sections": (
        "H形鋼では縦板の両側に、溝形鋼では縦板の片側だけに上下の板が張り出す。",
        pair("H形鋼", "溝形鋼") + h_section(90)
        + path("M225 45h88v12h-76v77h76v12h-88Z", INK, 1.6, PLATE)
        + path("M90 57V134M231 57V134", ORANGE, 10)
        + arrow(80, 94, 39, 94) + arrow(100, 94, 141, 94) + arrow(243, 94, 309, 94)
        + label(90, 176, "縦板の両側に出る") + label(270, 176, "片側だけに出る"),
    ),
    "axes": (
        "同じH形断面を比較。強軸はフランジと平行、弱軸はウェブに沿う。点線が曲げの軸。",
        pair("強軸まわり", "弱軸まわり") + h_section(90) + h_section(270)
        + path("M18 95H162M270 33V159", ORANGE, 2.8, dashed=True)
        + arrow(62, 92, 62, 56, GRAY) + arrow(62, 98, 62, 134, GRAY)
        + label(90, 179, "曲がりにくい") + label(270, 179, "曲がりやすい")
        + label(180, 201, "点線は曲げの軸", ORANGE, 13),
    ),
    "through": (
        "鋼板の断面。板厚方向の引張力は板の表と裏を引き離す向きに働く。",
        label(180, 21, "板厚方向の引張") + rect(43, 82, 274, 51)
        + path("M48 106H312", GRAY, 1.6, dashed=True)
        + "".join(arrow(x, 81, x, 40, BLUE) + arrow(x, 134, x, 175, BLUE) for x in (101, 180, 259))
        + label(62, 73, "表") + label(62, 154, "裏") + label(180, 198, "面に垂直に引く", BLUE),
    ),
    "buckling": (
        "左は板の一部だけが波打つ局部座屈。右は部材の中心線が全体に曲がる曲げ座屈。",
        pair("局部座屈", "曲げ座屈")
        + path("M74 60V150H106V118Q132 105 106 92V60Z", INK, 2, PLATE)
        + path("M106 118Q132 105 106 92", RED, 4)
        + path("M90 60V150M270 60V150", GRAY, 1.6, dashed=True)
        + path("M260 60Q309 105 260 150H280Q329 105 280 60Z", INK, 2, PLATE)
        + path("M270 60Q319 105 270 150", RED, 3)
        + "".join(arrow(x, 32, x, 58, RED) + arrow(x, 178, x, 152, RED) for x in (90, 270))
        + label(90, 198, "板の一部が膨らむ") + label(270, 198, "全体が弓なりに曲がる"),
    ),
    "twist": (
        "梁の端から見た模式図。圧縮側が横へ動き、下側より大きく移動して断面全体が傾く。",
        label(180, 23, "梁を長手方向に見る")
        + path("M65 56H173M119 56V160M65 160H173", GRAY, 3, dashed=True)
        + '<g transform="rotate(23 119 160)">'
        + path("M65 160H173M119 160V56", INK, 9) + path("M65 56H173", RED, 10) + "</g>"
        + arrow(118, 38, 159, 38, RED) + label(277, 66, "圧縮側が横へ", RED)
        + path("M146 108H223", ORANGE) + label(276, 113, "断面の傾き")
        + label(180, 197, "点線は変形前の断面", GRAY),
    ),
    "closed": (
        "H形断面のフランジには開いた縁がある。箱形では四辺がつながり、ねじりに抵抗する。",
        pair("H形鋼", "箱形鋼") + h_section(90)
        + rect(219, 45, 102, 101) + rect(231, 57, 78, 77, PAPER)
        + path("M39 45V57M141 45V57M39 134V146M141 134V146", ORANGE, 5)
        + path("M225 51H315V140H225Z", ORANGE, 3)
        + label(90, 178, "縁が開いている") + label(270, 178, "一周つながる"),
    ),
    "restraints": (
        "上から見た梁の横補剛位置の比較。均等配置では全長を分け、集中配置では梁端の近くを重点的に支える。個数は例。",
        label(180, 21, "均等配置") + rect(30, 44, 300, 16)
        + label(180, 103, "端部集中配置") + rect(30, 126, 300, 16)
        + "".join(path(f"M{x} 34V70", ORANGE, 6) for x in (90, 150, 210, 270))
        + "".join(path(f"M{x} 116V152", ORANGE, 6) for x in (54, 78, 282, 306))
        + label(180, 182, "橙の線が横から支える位置", ORANGE)
        + label(180, 201, "平面図・位置と本数は例", INK, 12),
    ),
    "stiffener": (
        "梁の側面。縦の中間スチフナがウェブを小区画に分け、水平スチフナは曲げ圧縮側に沿う。",
        pair("中間スチフナ", "水平スチフナ")
        + "".join(rect(x, 54, 140, 82, CONCRETE) + path(f"M{x} 54h140m0 82h-140", INK, 8)
                  for x in (20, 200))
        + path("M90 58V132M201 79H339", ORANGE, 6)
        + path("M25 128L84 65M96 128L155 65", GRAY, 2, dashed=True)
        + path("M200 54H340", RED, 6)
        + label(90, 165, "せん断座屈を抑える") + label(270, 165, "圧縮側の板を支える")
        + label(270, 187, "上が圧縮の例", RED, 12),
    ),
    "bearing": (
        "接合部の断面。すべり前は鋼板同士の面で力を渡す。すべって孔と軸が接触した後は孔の縁が軸を押す。",
        pair("摩擦で伝える", "支圧で伝える")
        + "".join(rect(x-9, 58, 18, 85) + rect(x-24, 46, 48, 12) + rect(x-24, 143, 48, 12)
                  for x in (90, 270))
        + rect(27, 58, 46, 42) + rect(107, 58, 46, 42) + rect(27, 100, 46, 43) + rect(107, 100, 46, 43)
        + path("M27 100H73M107 100H153", ORANGE, 5)
        + rect(215, 58, 46, 42) + rect(295, 58, 46, 42) + rect(199, 100, 46, 43) + rect(279, 100, 46, 43)
        + path("M261 60V99M279 102V141", ORANGE, 5)
        + "".join(arrow(x-74, 79, x-31, 79, BLUE) + arrow(x+74, 122, x+31, 122, BLUE)
                  for x in (90, 270))
        + label(90, 184, "板同士の接触面", ORANGE) + label(270, 184, "孔と軸の接触部", ORANGE),
    ),
    "edge": (
        "平面図。孔の中心から右の材端までがはしあき、上の側縁までがへりあき。荷重は右向き。",
        rect(24, 36, 244, 134, CONCRETE) + dot(149, 106, 16, PAPER)
        + arrow(276, 106, 340, 106, BLUE) + label(306, 93, "荷重", BLUE)
        + path("M149 106H268m0 -7v14M149 106V36m-7 0h14", ORANGE, 2.6)
        + dot(149, 106, 3) + label(213, 98, "はしあき", ORANGE) + label(102, 65, "へりあき", ORANGE)
        + label(180, 197, "どちらも孔の中心から測る"),
    ),
    "weld-zone": (
        "溶接部断面。溶けて固まった中央の両側に、固体のまま熱で性質が変わった熱影響部がある。",
        rect(18, 80, 324, 65)
        + path("M98 80H262L211 145H149Z", ORANGE, 1.6, AMBER)
        + path("M123 80Q180 59 237 80L193 145H167Z", BLUE, 2, "#b4dcff")
        + label(180, 35, "溶接金属", BLUE) + path("M180 42V94", BLUE)
        + label(54, 116, "母材") + label(306, 116, "母材")
        + path("M136 114L107 163H79M224 114L253 163H281", ORANGE)
        + label(180, 189, "熱影響部（溶けていない領域）", ORANGE),
    ),
    "joint": (
        "左はT継手の隅を直角三角形に埋めるすみ肉溶接。右は二枚の端を削ってV形の開先を作った突合せ継手。",
        pair("T継手のすみ肉", "突合せのV形開先") + rect(20, 126, 140, 18) + rect(81, 50, 18, 76)
        + path("M81 83V126H38ZM99 83V126H142Z", ORANGE, 2, AMBER)
        + path("M197 80H234L267 135V144H197ZM343 80H306L273 135V144H343Z", INK, 2, PLATE)
        + path("M234 80L270 140L306 80", ORANGE, 3)
        + label(90, 180, "隅を埋める三角形") + label(270, 180, "板端の間のV字"),
    ),
    "end-tabs": (
        "平面図。継ぎ目の両端にエンドタブを付け、溶接を始める位置と終える位置を本体の外へ移す。",
        rect(74, 40, 212, 120) + rect(16, 72, 58, 56, AMBER, ORANGE)
        + rect(286, 72, 58, 56, AMBER, ORANGE) + path("M18 100H342", INK, 3)
        + label(180, 63, "母材") + label(180, 147, "母材") + arrow(42, 100, 318, 100, BLUE)
        + dot(42, 100, 4, BLUE, BLUE) + label(44, 56, "開始", BLUE) + label(318, 56, "終了", BLUE)
        + path("M44 130V171H116M316 130V171H244", ORANGE) + label(180, 177, "エンドタブ", ORANGE),
    ),
    "root-gap": (
        "V形開先の断面。左右の板端の平らな部分がルート面。その間の空間の幅がルート間隔。",
        path("M30 43H105L159 113V147H30ZM330 43H255L201 113V147H330Z", INK, 2, PLATE)
        + path("M159 113V147M201 113V147", ORANGE, 5)
        + label(180, 39, "開先") + label(95, 129, "ルート面", ORANGE)
        + path("M130 125H156M159 150V179M201 150V179", GRAY, 1.5)
        + arrow(112, 167, 159, 167) + arrow(248, 167, 201, 167)
        + label(180, 197, "ルート間隔"),
    ),
    "pores": (
        "溶接金属の断面。内部で気泡が閉じていればブローホール、表面に開いていればピット。",
        pair("ブローホール", "ピット") + rect(22, 82, 136, 63) + dot(90, 111, 13, PAPER, ORANGE)
        + path("M202 82H257C257 118 283 118 283 82H338V145H202Z", INK, 1.8, PLATE)
        + path("M257 82C257 118 283 118 283 82", ORANGE, 3)
        + arrow(90, 44, 90, 94, ORANGE) + arrow(270, 44, 270, 95, ORANGE)
        + label(90, 172, "内部に閉じた空洞") + label(270, 172, "表面に開いた穴"),
    ),
    "toe": (
        "左は溶接金属が母材に融合せず乗り上げたオーバーラップ。右は母材の縁に溝が残るアンダーカット。",
        pair("オーバーラップ", "アンダーカット")
        + rect(18, 116, 144, 35)
        + path("M30 116V73Q95 53 136 112Q139 116 115 116Z", GRAY, 1.5, CONCRETE)
        + path("M102 116H131", RED, 4)
        + path("M198 116H282Q297 147 307 116H342V151H198Z", INK, 1.7, PLATE)
        + path("M210 116V73Q252 59 282 116Z", GRAY, 1.5, CONCRETE)
        + path("M282 116Q297 147 307 116", RED, 3)
        + arrow(143, 74, 128, 108, RED) + arrow(310, 71, 295, 121, RED)
        + label(90, 182, "融合しない重なり", RED) + label(270, 182, "母材側に残った溝", RED),
    ),
    "scallop": (
        "梁端を横から見た図。フランジとウェブの隅に円弧状の切欠きを設ける方法と切欠きを設けない方法。",
        pair("スカラップあり", "ノンスカラップ")
        + "".join(rect(x, 42, 15, 116) + rect(x+15, 51, 115, 13) for x in (22, 202))
        + path("M37 100Q73 100 73 64H152V151H37Z", INK, 2, CONCRETE)
        + rect(217, 64, 115, 87, CONCRETE) + path("M37 100Q73 100 73 64", ORANGE, 4)
        + label(95, 129, "ウェブ") + label(275, 129, "ウェブ")
        + label(90, 181, "隅を切り欠く", ORANGE) + label(270, 181, "隅を残す"),
    ),
    "symbol": (
        "単一の基準線を使うすみ肉溶接記号の例。記号が基準線の下なら矢の側、上なら反対側。",
        pair("矢の側", "反対側")
        + "".join(path(f"M{x} 95h111") + arrow(x, 95, x-30, 143) for x in (54, 234))
        + path("M90 95V130L129 95ZM270 95V60L309 95Z", ORANGE, 3)
        + label(90, 178, "基準線の下に描く") + label(270, 178, "基準線の上に描く"),
    ),
    "brace-force": (
        "上の階が右へ動くと、左下から右上の斜材は伸び、右下から左上の斜材は縮む。点線は変形前。",
        path("M54 167V55H272V167", GRAY, 1.6, dashed=True)
        + arrow(157, 26, 258, 26) + label(109, 31, "上階の動き")
        + path("M54 167L88 55H306L272 167Z", INK, 4)
        + path("M54 167L306 55", BLUE, 5) + path("M88 55L272 167", RED, 5)
        + label(103, 111, "縮む", RED) + label(240, 111, "伸びる", BLUE)
        + label(92, 196, "左上へは圧縮", RED) + label(264, 196, "右上へは引張", BLUE),
    ),
    "angle": (
        "山形鋼の断面。ガセットプレートに片脚だけを留めると、直角に突き出た脚の先まで力が届きにくい。",
        label(180, 22, "片側だけを接合した断面")
        + rect(51, 43, 23, 123) + path("M74 43H94V146H198V166H74Z", INK, 2, PLATE)
        + rect(94, 146, 104, 20, AMBER, ORANGE) + rect(30, 81, 98, 12, GRAY)
        + rect(34, 72, 17, 30) + rect(94, 73, 18, 28)
        + label(221, 68, "接合した脚") + path("M95 63H170")
        + path("M144 156L191 120H228", ORANGE) + label(274, 125, "突出脚", ORANGE)
        + path("M51 132H31V181H52", GRAY) + label(123, 186, "ガセットプレート"),
    ),
    "eccentric": (
        "力の作用線と柱の中心が離れた例。中心から作用線までの直角距離eを力Nに掛けると曲げモーメントになる。",
        rect(99, 29, 77, 155, CONCRETE) + dot(138, 104, 5)
        + label(137, 81, "柱中心") + path("M138 104H250M239 104V93H250", ORANGE)
        + label(204, 124, "e", ORANGE, 17) + arrow(250, 179, 250, 31, BLUE)
        + label(301, 47, "力 N", BLUE, 16) + label(301, 86, "作用線")
        + label(180, 202, "直角距離 e を使う", ORANGE),
    ),
    "loop": (
        "荷重と変形の履歴の模式図。塗りつぶされた往復の経路の内側の面積が一往復の吸収エネルギー。",
        path("M50 158L129 58L309 40L230 140Z", ORANGE, 2.4, AMBER)
        + arrow(20, 99, 340, 99) + arrow(180, 180, 180, 15)
        + label(148, 24, "荷重") + label(325, 121, "変形")
        + arrow(200, 51, 264, 44, ORANGE) + arrow(160, 147, 96, 154, ORANGE)
        + label(180, 201, "囲んだ面積 ＝ 1往復の吸収エネルギー", ORANGE),
    ),
    "core": (
        "座屈拘束ブレースの縦断面。中央の芯材が軸力を負担し、外側の拘束材は横へのはらみを抑える。",
        label(180, 20, "拘束材が横への動きを抑える") + rect(72, 58, 216, 28)
        + rect(72, 112, 216, 28) + rect(46, 92, 268, 14, AMBER, ORANGE)
        + arrow(9, 99, 45, 99, RED) + arrow(351, 99, 315, 99, RED)
        + "".join(arrow(x, 29, x, 56) + arrow(x, 169, x, 142) for x in (112, 180, 248))
        + label(180, 194, "軸力を受ける芯材（圧縮時）", ORANGE),
    ),
    "link": (
        "二本の筋かいの上端を離して取り付けた例。二点の間にある短い梁の部分がリンク。",
        path("M39 164V67H321V164M24 164H56M304 164H336", INK, 6)
        + path("M39 164L145 67M321 164L215 67", GRAY, 7)
        + path("M145 67H215", ORANGE, 10)
        + path("M145 48V36H215V48", ORANGE)
        + label(180, 24, "リンク", ORANGE, 16)
        + label(180, 144, "筋かい") + label(180, 193, "上の梁の短い区間を先に塑性化", ORANGE),
    ),
    "haunch": (
        "梁を上から見た平面図。柱に近づくほどフランジが両側に広がる水平ハンチ。",
        label(180, 23, "梁を上から見たところ")
        + rect(26, 36, 73, 132) + label(62, 106, "柱")
        + path("M99 46L213 79H332V125H213L99 158Z", INK, 2, CONCRETE)
        + path("M99 46L213 79H99ZM99 158L213 125H99Z", ORANGE, 1.8, AMBER)
        + label(229, 107, "梁フランジ") + label(180, 191, "柱に近いところで幅を広げる", ORANGE),
    ),
    "diaphragm": (
        "柱と梁の仕口の縦断面。柱を貫く二枚の補強板が梁の上下のフランジと同じ高さにある。",
        rect(42, 14, 113, 180, CONCRETE) + rect(55, 14, 87, 180, PAPER)
        + rect(155, 56, 180, 99, CONCRETE)
        + path("M155 56H335M155 155H335", INK, 9)
        + rect(26, 49, 147, 14, AMBER, ORANGE) + rect(26, 148, 147, 14, AMBER, ORANGE)
        + label(98, 109, "鋼管柱") + label(248, 110, "ウェブ")
        + label(259, 38, "上フランジ") + label(259, 181, "下フランジ")
        + label(98, 207, "通しダイアフラム", ORANGE, 12),
    ),
    "alignment": (
        "板厚25mmのダイアフラムに19mmの梁フランジを接合。左は上に1mm突出して下に7mm残る。右は中心を合わせ上下3mmずつ残る。",
        pair("上に1mm突出", "中心を合わせた例")
        + rect(22, 60, 63, 100) + rect(85, 56, 76, 76, AMBER, ORANGE)
        + rect(200, 60, 63, 100) + rect(263, 72, 76, 76, AMBER, ORANGE)
        + path("M85 60H165M85 160H165M263 60H343M263 160H343", GRAY, 1.6, dashed=True)
        + path("M86 56H161", RED, 4) + label(54, 112, "25mm") + label(122, 102, "19mm")
        + label(232, 112, "25mm") + label(302, 115, "19mm")
        + label(90, 188, "下に7mm残る", RED) + label(270, 188, "上下とも3mm", BLUE),
    ),
    "filler": (
        "正面から見た板厚の異なる二枚の継手。継ぎ目をまたぐのが添え板。薄い側に挟むのがフィラー。",
        rect(19, 98, 155, 44) + rect(186, 115, 155, 27)
        + rect(59, 71, 242, 27, "#b9dcfd", BLUE) + rect(186, 98, 115, 17, AMBER, ORANGE)
        + path("M129 43V70", BLUE) + path("M251 105L284 164", ORANGE)
        + label(127, 31, "スプライスプレート", BLUE) + label(273, 186, "フィラー", ORANGE)
        + label(90, 126, "厚い板") + label(124, 179, "中央が継ぎ目"),
    ),
    "bases": (
        "左から埋込み、根巻き、露出柱脚。基礎や根巻きが柱の側面を押さえる範囲を比較。",
        "".join(rect(x-52, 114, 104, 54, CONCRETE, GRAY) for x in (62, 180, 298))
        + rect(143, 72, 74, 42, CONCRETE, GRAY)
        + "".join(rect(x-12, 34, 24, end-34) + rect(x-31, end, 62, 7, AMBER, ORANGE)
                  for x, end in ((62, 147), (180, 107), (298, 107)))
        + path("M274 99V146M322 99V146", INK, 4)
        + label(62, 23, "埋込み") + label(180, 23, "根巻き") + label(298, 23, "露出")
        + label(180, 194, "橙は柱底のベースプレート", ORANGE),
    ),
    "base-force": (
        "露出柱脚を傾ける力の例。浮く側でアンカーボルトが引張を受け、反対側で底板が基礎を押す。",
        rect(21, 114, 318, 73, CONCRETE, GRAY)
        + rect(158, 17, 44, 84) + rect(64, 101, 232, 13)
        + path("M99 91V162H116M261 91V162H244", INK, 6)
        + arrow(99, 87, 99, 46, BLUE) + arrow(284, 116, 284, 151, RED)
        + label(80, 28, "浮く側", BLUE) + label(279, 28, "押す側", RED)
        + label(61, 150, "引張", BLUE) + label(313, 150, "支圧", RED)
        + label(180, 175, "基礎"),
    ),
    "encased": (
        "鉄骨の曲げを横幅で示す例。反曲点でゼロ、根巻き頂部で最大、半分の高さの根巻き区間で底板までにゼロに戻る。",
        label(83, 22, "根巻き柱脚") + label(265, 22, "鉄骨の曲げの大きさ")
        + rect(33, 133, 98, 47, CONCRETE) + rect(70, 39, 23, 134)
        + rect(55, 173, 54, 7, AMBER, ORANGE)
        + path("M21 181H143M200 36V181H340")
        + path("M17 133H337", GRAY, 1.6, dashed=True) + label(153, 125, "頂部")
        + path("M200 39L317 133L200 180", ORANGE, 4)
        + label(155, 44, "反曲点") + label(219, 115, "Q1") + label(219, 153, "Q2")
        + dot(317, 133, 4, RED, RED) + label(319, 114, "最大", RED)
        + label(82, 202, "底板") + label(261, 200, "分布の例・右ほど大"),
    ),
    "stud": (
        "合成梁の縦断面。床と梁の境目に沿う水平のずれに対して、境目をまたいだスタッドが抵抗する。",
        rect(17, 48, 326, 68, CONCRETE) + rect(17, 116, 326, 15) + rect(25, 131, 310, 53)
        + "".join(path(f"M{x} 116V73m-9 0h18", ORANGE, 6) for x in (65, 175, 285))
        + label(175, 25, "スタッド") + path("M175 32V67", ORANGE)
        + label(120, 76, "床") + label(180, 178, "鉄骨梁") + arrow(92, 104, 152, 104, BLUE)
        + arrow(152, 146, 92, 146, BLUE) + label(180, 201, "矢印はずれようとする向き", BLUE, 13),
    ),
    "composite": (
        "同じ上面スラブをもつ梁の断面。正曲げでは上フランジ、負曲げでは下フランジが圧縮される例。",
        pair("正曲げ", "負曲げ") + h_section(90) + h_section(270)
        + rect(19, 30, 142, 15, CONCRETE) + rect(199, 30, 142, 15, CONCRETE)
        + path("M40 51H140M220 140H320", RED, 10)
        + label(90, 174, "上が圧縮", RED) + label(270, 174, "下が圧縮", RED)
        + label(90, 196, "床が押さえる") + label(270, 196, "床から離れる"),
    ),
    "cft": (
        "角形鋼管の断面例。中空の壁は内側にへこめる。コンクリートを充填すると内側への変形が抑えられる。",
        pair("中空鋼管", "CFT柱") + rect(36, 43, 108, 104, PAPER, GRAY)
        + path("M36 43Q79 95 36 147H144V43Z", INK, 6)
        + arrow(17, 95, 53, 95, RED)
        + rect(216, 43, 108, 104, CONCRETE) + path("M216 43V147H324V43Z", INK, 6)
        + arrow(255, 95, 221, 95, BLUE) + label(271, 77, "充填材")
        + label(90, 174, "内側へへこむ", RED) + label(270, 174, "内側から支える", BLUE)
        + label(180, 200, "断面の例（変形を強調）", GRAY, 12),
    ),
    "confinement": (
        "CFT柱の断面。横に膨らもうとする中身を円形では周囲から均等に拘束しやすい。角形では辺の中央がたわむ。",
        pair("円形鋼管", "角形鋼管") + dot(90, 96, 56, CONCRETE)
        + path("M223 49Q270 30 317 49Q336 96 317 143Q270 162 223 143Q204 96 223 49Z",
               INK, 3, CONCRETE)
        + path("M223 49H317V143H223Z", GRAY, 1.5, dashed=True)
        + "".join(arrow(x, 96, x+dx, 96+dy, ORANGE) for x in (90, 270)
                  for dx, dy in [(0, -50), (0, 50), (-50, 0), (50, 0)])
        + label(90, 180, "輪で均等に拘束") + label(270, 180, "辺の中央が膨らむ")
        + label(180, 201, "矢印は中身の膨張方向", ORANGE, 12),
    ),
    "imbalance": (
        "剛性率は立面で特定階への変形集中を見る。偏心率は平面で重心と剛心のずれに着目する。",
        pair("立面で剛性率", "平面で偏心率")
        + path("M47 154V46H144V154M47 118H144M47 82H144", GRAY, 2, dashed=True)
        + path("M47 154L77 118V46H174V118L144 154M77 118H174M77 82H174", INK, 3)
        + path("M47 154L77 118M144 154L174 118", RED, 5)
        + rect(199, 46, 140, 108, CONCRETE)
        + dot(242, 100, 5, BLUE, BLUE) + dot(298, 100, 5, ORANGE, ORANGE)
        + path("M248 100H292", INK, 2, dashed=True)
        + label(242, 84, "重心", BLUE) + label(298, 84, "剛心", ORANGE)
        + label(90, 184, "1階に変形が集中") + label(270, 184, "二つの中心にずれ"),
    ),
}
