"""Answer diagrams for steel stability."""

from principle_catalog.diagram_shapes import (
    AMBER,
    BLUE,
    GRAY,
    INK,
    ORANGE,
    PLATE,
    RED,
    arrow,
    dot,
    label,
    path,
    rect,
)

from .common import (
    axes,
    beam,
    column,
    compare,
    dimension,
    guide,
    pull,
    section,
    support,
    wave,
)


def tilt():
    return (
        guide("M38 14H122M80 14V93M38 93H122")
        + '<g transform="rotate(19 80 93)">'
        + section()
        + path("M38 16H122", RED, 8)
        + "</g>"
        + arrow(78, 6, 104, 6, RED)
    )


def braced(count):
    span = 140 / (count + 1)
    return (
        guide("M10 62H150")
        + "".join(
            path(f"M{10 + i * span} 62q{span / 2} {-span * 0.45 * (-1) ** i} {span} 0", RED, 4)
            for i in range(count + 1)
        )
        + "".join(
            dot(10 + i * span, 62, 4, AMBER, ORANGE) + path(f"M{10 + i * span} 67v18", INK, 3)
            for i in range(count + 2)
        )
        + path("M10 85H150", GRAY, 1)
    )


def web_colors(column):
    return (
        section()
        + path("M80 19V55", RED, 7)
        + path("M80 55V92", RED if column else BLUE, 7)
        + path("M38 16H122", RED, 9)
        + path("M38 94H122", RED if column else BLUE, 9)
        + path("M52 21H68M60 21V89M52 89H68", INK, 1.5)
        + label(44, 60, "d")
        + path("M76 38V70M84 38V70M84 55H109", INK, 1.5)
        + label(122, 60, "t")
    )


def cross_brace(offset):
    return (
        guide("M55 15V94")
        + path(f"M55 94L{55 + offset} 15", INK, 6)
        + path("M24 97H93", GRAY, 4)
        + arrow(9, 15, 50 + offset, 15, ORANGE)
        + path(f"M55 32h{offset}m0 -5v10M55 27v10", ORANGE, 2)
        + label(122, 58, f"{offset} mm", ORANGE)
    )


def side_plate():
    return (
        guide("M24 55H136")
        + path("M24 55C46 55 41 29 62 29S85 81 103 81S114 55 136 55", ORANGE, 6)
        + pull(55, 21, 139, inward=True)
    )


def flange_stop(top):
    y = 16 if top else 94
    return (
        section()
        + path(f"M38 {y}H122", RED, 10)
        + path(f"M38 {110 - y}H122", BLUE, 10)
        + arrow(6, y, 35, y, ORANGE)
        + arrow(154, y, 125, y, ORANGE)
    )


def flange_forces(gap, length):
    top, bottom = 55 - gap, 55 + gap
    return (
        path(f"M80 {top} V{bottom}", GRAY, 4)
        + path(f"M23 {top}H137M23 {bottom}H137", PLATE, 11)
        + arrow(80 + length / 2, top, 80 - length / 2, top, RED)
        + arrow(80 - length / 2, bottom, 80 + length / 2, bottom, BLUE)
        + path(f"M12 {top}h9m-5 0V{bottom}m-4 0h9", INK, 1.5)
    )


def sway_frame(rotation):
    # Draw the same storey drift, with vertical or inclined end tangents.
    offset = 12 if rotation else 0
    return (
        guide("M17 103V28H109V103")
        + path("M5 103H121", GRAY, 3)
        + path("M52 28H144", INK, 4)
        + arrow(8, 12, 42, 12, ORANGE)
        + "".join(
            path(f"M{x} 103C{x + offset} 65 {x + 35 - offset} 66 {x + 35} 28", INK, 4)
            + arrow(x + 35, 0, x + 35, 25, RED)
            for x in (17, 109)
        )
    )


FIGURES = {
    "loaded-beam": (
        "中央を押す単純梁。左支点と荷重の間で切ると左側には上向きの反力、切り口には下向きのせん断力と曲げが働く。",
        (
            compare(
                "中央に荷重",
                "左側を切り出す",
                beam(8)
                + arrow(14, 99, 14, 57, BLUE)
                + arrow(146, 99, 146, 57, BLUE)
                + path("M55 15V79", ORANGE, 2, dashed=True),
                rect(16, 32, 82, 25)
                + support(24, 58)
                + arrow(24, 104, 24, 76, BLUE)
                + arrow(99, 28, 99, 78, ORANGE)
                + path("M123 22A29 29 0 0 1 123 78", RED, 2)
                + arrow(136, 26, 121, 21, RED),
                "両端が押し返す",
                "切り口の力と曲げ",
                "支点と荷重の間。回転を止める力も必要",
            )
        ),
    ),
    "beam-limit": (
        "同じ梁の中央で下がりを比べる。許容の例15mmに対し実際のたわみ18mmで3mm超過。",
        (
            label(180, 21, "中央の下がりを測る例")
            + guide("M23 51H335")
            + support(23, 53)
            + support(335, 53)
            + path("M23 51Q179 231 335 51", INK, 5)
            + path("M20 126H340", ORANGE, 2, dashed=True)
            + label(74, 149, "上限 15 mm", ORANGE)
            + arrow(180, 52, 180, 139, RED)
            + label(220, 89, "18 mm", RED)
            + label(180, 178, "3 mm 超過", RED)
            + label(180, 200, "変形を拡大。基準は荷重をかける前の高さ", GRAY, 13)
        ),
    ),
    "beam-force-arm": (
        "上下のフランジだけで同じ60kN·mの曲げを受ける例。力の間隔が0.6mなら各100kN、0.4mに詰めると各150kNの押し引きが必要。",
        (
            compare(
                "力の間隔 0.6 m",
                "力の間隔 0.4 m",
                flange_forces(36, 60),
                flange_forces(24, 90),
                "上下に各 100 kN",
                "上下に各 150 kN",
                "同じ曲げ 60 kN·m。赤は圧縮、青は引張",
            )
        ),
    ),
    "beam-stiffness": (
        "左右で長さ、支点、荷重、ヤング係数は同じ。断面二次モーメントIが半分の例では、中央の弾性たわみは2倍。",
        (
            compare(
                "元の断面　I",
                "小さい断面　I / 2",
                beam(20, 10) + arrow(80, 38, 80, 55, ORANGE),
                beam(40, 6) + arrow(80, 38, 80, 74, ORANGE),
                "たわみ 1",
                "たわみ 2",
                "同じ荷重・同じ長さ・同じE。変形を拡大",
            )
        ),
    ),
    "floor-period": (
        "同じ0.4秒に10Hzなら4往復、5Hzなら2往復。下の床は一往復の時間が2倍。",
        (
            label(180, 21, "床の上下の動き　同じ 0.4 秒間")
            + guide("M75 66H334M75 141H334")
            + wave(75, 66, 258, 25, 4, INK)
            + wave(75, 141, 258, 25, 2, ORANGE)
            + label(37, 60, "10 Hz")
            + label(37, 79, "4往復")
            + label(37, 136, "5 Hz", ORANGE)
            + label(37, 155, "2往復", ORANGE)
            + label(180, 197, "同じ質量なら、下の方が梁の剛性が小さい", INK, 13)
        ),
    ),
    "sway-frame": (
        "両方とも上の床は横に動ける。上下の柱端が回転しない理想条件では座屈長さは階高と等しい。端が回れば階高より長い。",
        (
            compare(
                "端の回転を止める",
                "端に回転の余地あり",
                sway_frame(False),
                sway_frame(True),
                "座屈長さ＝階高",
                "座屈長さ＞階高",
                "どちらも横移動できる。破線は元の位置",
            )
        ),
    ),
    "critical-slenderness": (
        "弾性座屈応力度は細長比の二乗に反比例。高い0.6Fの横線は左で交わるので限界細長比は小さくなる。",
        (
            axes("応力度", "細長比 λ")
            + path(
                "M" + "L".join(f"{x} {162 - 1050000 / (x - 32) ** 2:.2f}" for x in range(124, 337, 4)), INK, 3
            )
            + path("M32 69H138V162", RED, 2, dashed=True)
            + path("M32 120H190V162", BLUE, 2, dashed=True)
            + dot(138, 69, 4, RED, RED)
            + dot(190, 120, 4, BLUE, BLUE)
            + label(78, 59, "0.6F 大", RED)
            + label(78, 110, "0.6F 小", BLUE)
            + label(138, 181, "Λ 小", RED)
            + label(190, 181, "Λ 大", BLUE)
            + label(252, 60, "弾性座屈応力度")
            + label(252, 84, "E は一定", GRAY)
        ),
    ),
    "elastic-buckling": (
        "細長い柱で弾性座屈が先行する領域は、ヤング係数と細長比が同じなら鋼種を替えても両曲線が重なる。",
        (
            axes("許容圧縮応力度", "細長比 λ")
            + path("M32 38Q108 41 158 103Q187 136 329 151", BLUE, 4)
            + path("M32 75Q108 78 158 103Q187 136 329 151", ORANGE, 2.5, dashed=True)
            + label(179, 45, "高いF", BLUE)
            + label(83, 99, "低いF", ORANGE)
            + label(267, 70, "弾性座屈域")
            + arrow(270, 79, 270, 143)
            + dot(270, 144, 4)
            + label(118, 192, "右側で重なる模式図", GRAY, 13)
        ),
    ),
    "buckling-pull": (
        "細い棒の両端を引くと初めの曲がりが減る。押すと初めの曲がりが大きくなり、断面が降伏する前に座屈することがある。",
        (
            compare(
                "引張",
                "圧縮",
                guide("M80 25Q99 56 80 87")
                + path("M80 25V87", BLUE, 5)
                + arrow(80, 25, 80, 1, BLUE)
                + arrow(80, 87, 80, 110, BLUE),
                guide("M80 25Q99 56 80 87") + column(30),
                "まっすぐになる",
                "横にはらむ",
                "破線は初めの小さな曲がり。変形を拡大",
            )
        ),
    ),
    "built-up": (
        "二本の主材を離してつないだ柱。断面図の軸まわりに曲がると、つなぎ材にせん断変形が生じる。",
        (
            compare(
                "上から見た断面",
                "横から見た変形",
                section(32, 56, 39, 58)
                + section(128, 56, 39, 58)
                + guide("M49 25H108M49 84H108")
                + path("M80 1V109", ORANGE, 2, dashed=True)
                + label(125, 13, "軸", ORANGE)
                + arrow(61, 52, 99, 52, BLUE),
                guide("M35 8V104M114 8V104M35 39H114M35 74H114")
                + path("M35 104L49 8M114 104L128 8", INK, 7)
                + path("M45 35L124 45M39 70L119 80", ORANGE, 7)
                + arrow(140, 29, 140, 58, RED)
                + arrow(25, 58, 25, 29, RED),
                "中央が非充腹軸",
                "つなぎ材が傾く",
                "軸に直角な方向へたわむ例。ずれを拡大",
            )
        ),
    ),
    "lateral-local": (
        "横座屈は梁が横へ曲がりながらねじれる。局部座屈では、圧縮された板の一部が波打つ。",
        (
            compare(
                "横座屈",
                "局部座屈",
                tilt(),
                side_plate(),
                "梁端から見る",
                "板を横から見る",
                "左は断面と支持、右は幅厚比などを確認",
            )
        ),
    ),
    "brace-spacing": (
        "圧縮フランジを上から見る。中央の横支点を増やすと、横に逃げられる長さは半分になる。板は中央で折れず、反対向きに滑らかに曲がる。",
        (
            compare(
                "両端だけで支える",
                "中間にも支えを追加",
                braced(0) + dimension(10, 18, 150, "全長"),
                braced(1) + dimension(10, 18, 80, "半分"),
                "長い一区間",
                "短い二区間",
                "圧縮側を上から見た変形例。丸が横支点",
            )
        ),
    ),
    "bend-twist": (
        "下向きの力で強軸まわりに曲げたH形鋼。上の圧縮側が横に逃げながら断面がねじれる。",
        (
            compare(
                "強軸まわりの曲げ",
                "横座屈が生じた例",
                section(y=65, height=72)
                + path("M38 29H122", RED, 10)
                + arrow(80, 0, 80, 23, RED)
                + guide("M12 65H148")
                + label(21, 56, "強軸", GRAY, 13),
                tilt(),
                "上縁が圧縮",
                "横ずれとねじれ",
                "同じ梁を端から見る。右の変形は誇張",
            )
        ),
    ),
    "moment-shape": (
        "同じ最大曲げでも、横支点の間で圧縮の大きい範囲が広い場合と狭い場合がある。",
        (
            compare(
                "一定の曲げ",
                "片端で大きい曲げ",
                rect(12, 24, 136, 62, AMBER, ORANGE) + dot(12, 86, 4) + dot(148, 86, 4),
                path("M12 24L148 86H12Z", ORANGE, 2, AMBER) + dot(12, 86, 4) + dot(148, 86, 4),
                "全区間で大きい",
                "端から次第に減る",
                "丸は横支点。塗った高さは曲げの大きさ",
            )
        ),
    ),
    "brace-stiffness": (
        "同じ横力20kNでも変位20mmなら剛性1kN/mm、40mmなら0.5kN/mm。強度だけでは支えの動きは決まらない。",
        (
            compare(
                "横力 20 kN",
                "同じ横力 20 kN",
                cross_brace(20),
                cross_brace(40),
                "剛性 1 kN/mm",
                "剛性 0.5 kN/mm",
                "同じ力で移動量が2倍なら、剛性は半分",
            )
        ),
    ),
    "brace-sign": (
        "梁が下にたわむ正曲げで上側、負曲げで下側を圧縮。圧縮は梁の長さ方向。橙の矢印で圧縮側を横から支える。",
        (
            compare(
                "梁端から・正曲げ",
                "梁端から・負曲げ",
                flange_stop(True),
                flange_stop(False),
                "上側を横から支える",
                "下側を横から支える",
                "橙は横からの支え。赤は圧縮、青は引張",
            )
        ),
    ),
    "plastic-bracing": (
        "曲げに対する抵抗と梁端の回転の関係。早く横座屈する梁と、横補剛によって十分な回転まで力を保つ梁の例。",
        (
            axes("曲げモーメント", "梁端の回転")
            + path("M32 162L115 54Q135 46 319 48", BLUE, 4)
            + path("M32 162L97 78Q112 66 152 104T291 138", RED, 3, dashed=True)
            + label(232, 32, "横補剛で耐力を保つ", BLUE)
            + label(237, 90, "横座屈が先行", RED)
            + guide("M115 56V162M301 49V162")
            + label(109, 181, "塑性化")
            + label(268, 181, "必要な回転")
            + label(107, 199, "模式図", GRAY, 13)
        ),
    ),
    "steel-brace-count": (
        "弱軸まわりの細長比190の例。SN400Bの均等配置1箇所、SN490Bは3箇所にすると両方の上限が190になる。板は支点の前後で滑らかに曲がる。",
        (
            compare(
                "SN400B",
                "SN490B",
                braced(1) + label(80, 14, "170＋20×1"),
                braced(3) + label(80, 14, "130＋20×3"),
                "1箇所で2区間",
                "3箇所で4区間",
                "同じ長さ・断面で細長比190の例。丸が支点",
            )
        ),
    ),
    "wide-flange": (
        "同じ面積でも幅が広いほど弱軸から離れた所まで鋼材が分布する。細長比200と220で必要箇所数が変わる例。",
        (
            compare(
                "幅の広い梁",
                "幅の狭い梁",
                section(width=126)
                + guide("M80 0V110")
                + arrow(74, 57, 14, 57, ORANGE)
                + arrow(86, 57, 146, 57, ORANGE),
                section(width=84)
                + path("M38 16H122M38 94H122", INK, 15)
                + guide("M80 0V110")
                + arrow(74, 57, 38, 57, ORANGE)
                + arrow(86, 57, 122, 57, ORANGE),
                "λ＝200　2箇所",
                "λ＝220　3箇所",
                "破線は弱軸。厚さの違いを強調した模式図",
            )
        ),
    ),
    "concentrated-buckle": (
        "横に曲がったフランジの内側で圧縮が強くなる。さらにその縁で局所的な波が現れる。",
        (
            compare(
                "上から見た横曲がり",
                "内側の縁を横から",
                guide("M10 53H150")
                + path("M10 53Q80 0 150 53V79Q80 26 10 79Z", INK, 2, PLATE)
                + path("M10 79Q80 26 150 79", RED, 5)
                + arrow(80, 100, 80, 57, RED),
                side_plate(),
                "内側に圧縮が集中",
                "局部座屈",
                "梁全体の横曲がりが一枚の板に及ぼす影響",
            )
        ),
    ),
    "web-compression": (
        "柱の軸圧縮ではウェブ全体、梁の純曲げではウェブの片側が圧縮される例。dはフランジ内側の間隔、tはウェブの板厚。",
        (
            compare(
                "柱の軸圧縮",
                "梁の曲げ",
                web_colors(True),
                web_colors(False),
                "ウェブ全体が圧縮",
                "片側が圧縮",
                "dは内のり、tは板厚。赤は圧縮、青は引張",
            )
        ),
    ),
    "buckling-order": (
        "同じ板の弾性座屈応力度を固定した比較例。高い強度を生かすには降伏前の波打ちを防ぐ。",
        (
            label(180, 20, "同じ形の板を圧縮する例")
            + arrow(29, 150, 29, 34)
            + label(102, 44, "圧縮応力度")
            + path("M48 85H336", ORANGE, 2, dashed=True)
            + label(247, 104, "弾性座屈の目安", ORANGE)
            + path("M78 118H160M215 56H297", BLUE, 5)
            + label(119, 141, "降伏が先")
            + label(256, 44, "降伏の目安", BLUE)
            + label(256, 141, "座屈が先", RED)
            + label(119, 166, "F が小さい")
            + label(256, 166, "F が大きい")
            + label(180, 199, "先後を示す模式図。破線を高めるには板を厚く")
        ),
    ),
}
