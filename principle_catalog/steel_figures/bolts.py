"""Answer diagrams for steel bolts."""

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

from .common import axes, compare, dimension, guide, joint, pull, seam, wave


def bearing(sign):
    return (
        rect(14, 11, 132, 90)
        + dot(80, 56, 36, PAPER)
        + dot(80 + sign * 12, 56, 24, GRAY)
        + path(f"M{80 + sign * 28} 33q{sign * 16} 23 0 46", RED, 5)
        + arrow(80 - sign * 15, 56, 80 + sign * 32, 56, AMBER)
    )


def clamping(y):
    return joint() + "".join(arrow(x, y, x, 53, RED) + arrow(x, 110 - y, x, 57, RED) for x in [56, 104])


def bolt_tip(offset):
    return (
        rect(67, 13, 26, 64)
        + rect(50, 46, 60, 22)
        + rect(45, 37, 70, 9)
        + rect(73, 77, 14, 5, AMBER, ORANGE)
        + rect(69, 82 + offset, 22, 16, GRAY)
        + path(f"M74 {84 + offset}v12M80 {84 + offset}v12M86 {84 + offset}v12", PAPER, 1)
    )


def mark(x, turn, washer, shaft, title):
    # The reference stays on the member. Each concentric band can rotate independently.
    face = (
        rect(x - 39, 55, 78, 80, CONCRETE, GRAY)
        + dot(x, 95, 33, PLATE)
        + dot(x, 95, 24, PAPER)
        + dot(x, 95, 11, PLATE)
    )
    for a, b, angle in [(33, 39, 0), (24, 33, washer), (11, 24, turn), (0, 11, shaft)]:
        face += (
            f'<g transform="rotate({angle} {x} 95)">'
            + path(f"M{x + a} 95H{x + b}", RED if angle else BLUE, 3)
            + "</g>"
        )
    return face + label(x, 155, title, INK, 13)


def pattern(rows):
    return rect(80 - rows * 20, 12, 40 * rows, 85) + "".join(
        dot(100 - 20 * rows + 40 * i, y, 9, PAPER) for y in (34, 75) for i in range(rows)
    )


def crane_load(wheel, force):
    return (
        rect(9, 38, 142, 10)
        + dot(wheel, 24, 13, PLATE)
        + dot(wheel, 24, 3)
        + path("M5 54H39M121 54H155", INK, 5)
        + arrow(22, 58, 22, 58 + force, ORANGE)
        + arrow(138, 58, 138, 118 - force, GRAY)
    )


FIGURES = {
    "clearance-diameter": (
        "穴と軸の中心をそろえた断面。直径17mmの孔に16mmの普通ボルトを通すと、両側のすき間は0.5mmずつ。",
        (
            compare(
                "正面から見る",
                "直径に沿って切る",
                dot(80, 55, 49, PAPER) + dot(80, 55, 35, PLATE) + guide("M7 55H153") + label(80, 45, "軸"),
                rect(5, 35, 18, 48)
                + rect(137, 35, 18, 48)
                + rect(40, 35, 80, 48, GRAY)
                + dimension(40, 29, 120, "16 mm")
                + dimension(23, 108, 137, "17 mm")
                + arrow(3, 60, 36, 60, ORANGE)
                + arrow(157, 60, 124, 60, ORANGE),
                "白い輪がすき間",
                "左右に0.5 mmずつ",
                "中心をそろえた例。すき間を拡大して表示",
            )
        ),
    ),
    "crane-passage": (
        "走行桁を横から見る。同じ車輪が左の接合部に近いと、そこを下へ押す力は大きい。車輪が右へ遠ざかると、向きは下のまま小さくなる。",
        (
            compare(
                "車輪が近い",
                "通過して遠ざかる",
                crane_load(51, 45),
                crane_load(109, 15),
                "左に大きな力",
                "左に小さな力",
                "橙は桁が左の接合部を下へ押す力",
            )
        ),
    ),
    "ordinary-contact": (
        "同じ孔を正面から見た例。軸と孔のすき間があると、力が反転するたびに当たる側が入れ替わる。",
        (
            compare(
                "一方に力がかかる",
                "力の向きが逆転",
                bearing(1),
                bearing(-1),
                "右の孔壁に当たる",
                "左の孔壁に当たる",
                "普通ボルトを軸方向から見る。すき間を拡大",
            )
        ),
    ),
    "surface-treatment": (
        "油や浮きさびが間に残った面と、所定の処理を施してから重ねた面。上下から同じように締め付ける。",
        (
            compare(
                "油などが残る",
                "所定の処理後",
                rect(15, 24, 130, 25)
                + rect(15, 60, 130, 25)
                + rect(15, 50, 130, 9, AMBER, RED)
                + arrow(80, 0, 80, 22, RED)
                + arrow(80, 110, 80, 87, RED),
                rect(15, 24, 130, 31)
                + rect(15, 55, 130, 31)
                + path("M15 55" + "l5 -3 5 3" * 13, ORANGE, 3)
                + arrow(80, 0, 80, 22, RED)
                + arrow(80, 110, 80, 88, RED),
                "間の層で滑りやすい",
                "面を密着させる",
                "高力ボルトで鋼板を押し付けた断面の拡大図",
            )
        ),
    ),
    "friction-bearing": (
        "摩擦接合はすべる前から接触面に力が分散する。支圧で伝えるときは孔壁の一部に力が集中する。",
        (
            compare(
                "高力ボルトの摩擦",
                "孔の縁で支圧",
                clamping(24)
                + path("M52 55H73M87 55H108", ORANGE, 5)
                + arrow(36, 45, 1, 45, BLUE)
                + arrow(124, 65, 159, 65, BLUE),
                bearing(1),
                "面で伝え、ずれが小",
                "すき間を詰めて接触",
                "左は重ねた板の側面、右は孔を正面から見た例",
            )
        ),
    ),
    "axial-bolt": (
        "板に沿ってずらす外力を受ける摩擦接合と、軸に沿って板を引き離す外力を受ける引張接合。",
        (
            compare(
                "摩擦接合",
                "引張接合",
                joint()
                + arrow(40, 45, 1, 45, BLUE)
                + arrow(120, 65, 159, 65, BLUE)
                + path("M52 55H73M87 55H108", ORANGE, 4),
                joint()
                + arrow(58, 34, 58, 0, BLUE)
                + arrow(102, 76, 102, 110, BLUE)
                + path("M80 35V75", BLUE, 5),
                "板に沿ってずらす",
                "板を引き離す",
                "青い矢印は外力。最初の締付けとは区別する",
            )
        ),
    ),
    "clamp-loss": (
        "板を引き離す外力が増えると、接触面に垂直な押付けが弱まり、すべりに抵抗する力が小さくなる。",
        (
            compare(
                "締付け直後",
                "引張力が加わる",
                clamping(11),
                clamping(36) + arrow(29, 36, 29, 1, BLUE) + arrow(131, 74, 131, 109, BLUE),
                "押付けが大きい",
                "押付けが減る",
                "赤は面を押す力。青は板を引き離す外力",
            )
        ),
    ),
    "filler-two-faces": (
        "母材と添え板の間のすき間にフィラーを挟むと力を渡す面が表裏に生まれる。両方を摩擦面処理する。",
        (
            label(180, 21, "厚さ 1.5 mm のフィラーを挟んだ例")
            + rect(21, 39, 201, 36)
            + rect(21, 105, 201, 42)
            + rect(21, 75, 201, 30, AMBER)
            + path("M21 75H228M21 105H228", ORANGE, 4)
            + label(117, 62, "添え板")
            + label(117, 96, "フィラー")
            + label(117, 132, "母材")
            + arrow(263, 62, 230, 75, ORANGE)
            + arrow(263, 118, 230, 105, ORANGE)
            + label(295, 96, "両面を処理", ORANGE)
            + label(180, 190, "厚さ方向を拡大。力は両方の境目を通る", INK, 13)
        ),
    ),
    "shear-tip": (
        "トルシア形の軸の先端にあるピンテールがくびれで破断する。六角ナットとボルト本体は残る。",
        (
            compare(
                "本締め前",
                "本締め後",
                bolt_tip(0) + arrow(132, 83, 89, 80, ORANGE),
                bolt_tip(11) + arrow(132, 94, 95, 99, ORANGE),
                "くびれ",
                "外れたピンテール",
                "トルシア形。外れるのはナットから先の部分",
            )
        ),
    ),
    "bolt-marks": (
        "外側から部材、座金、ナット、軸端。一次締め後の一本線と、本締め後にナットだけ、座金も、軸も回った状態を比べる。",
        (
            label(180, 21, "外から　部材 → 座金 → ナット → 軸端")
            + label(46, 46, "一次締め")
            + label(222, 46, "本締め後に回った部分")
            + mark(46, 0, 0, 0, "基準の線")
            + mark(135, 65, 0, 0, "ナットのみ")
            + mark(224, 65, 40, 0, "座金も回転")
            + mark(313, 65, 0, 35, "軸も回転")
            + label(180, 191, "部材の線を基準に各部のずれを読む。角度は例", INK, 13)
        ),
    ),
    "zinc-layer": (
        "濡れた接触部を拡大。めっきなしでは鋼がアルミに直接触れる。亜鉛で覆うと接する金属が変わる。",
        (
            compare(
                "めっきなし",
                "溶融亜鉛めっき",
                rect(15, 60, 130, 38)
                + rect(40, 11, 80, 49, GRAY)
                + path("M40 60H120", RED, 4)
                + label(80, 42, "鋼", PAPER)
                + label(80, 85, "アルミ"),
                rect(15, 60, 130, 38)
                + rect(34, 8, 92, 52, AMBER, ORANGE)
                + rect(40, 8, 80, 44, GRAY)
                + label(80, 39, "鋼", PAPER)
                + label(80, 85, "アルミ")
                + arrow(153, 35, 128, 56, ORANGE),
                "鋼が直接触れる",
                "亜鉛の層が介在",
                "水分がある接触部を想定。めっき厚は拡大",
            )
        ),
    ),
    "bolt-count": (
        "青の矢印は同じ外力。一組に任せられる力を大きくできれば、列数を減らせる場合がある。",
        (
            compare(
                "F10T の配置例",
                "F14T級の配置例",
                pattern(3) + pull(56, 19, 141),
                pattern(2) + arrow(39, 56, 23, 56, BLUE) + arrow(121, 56, 137, 56, BLUE),
                "3 列",
                "2 列にできた場合",
                "同じ荷重。図の本数は規定値ではありません",
            )
        ),
    ),
    "fatigue-range": (
        "応力度が30から80N/mm²の間を繰り返し変化する。山から谷までの応力範囲は50N/mm²で、一山と次の山の間が1回。",
        (
            axes("応力度（N/mm²）", "時間")
            + wave(71, 93, 249, 39, 3, BLUE)
            + guide("M32 54H329M32 132H329")
            + label(48, 47, "80", BLUE)
            + label(48, 126, "30", BLUE)
            + dimension(154, 37, 237, "1回")
            + path("M329 54h9m-4 0v78m-5 0h9", ORANGE, 2)
            + label(131, 195, "応力範囲は 80 − 30 ＝ 50 N/mm²", INK, 13)
        ),
    ),
    "fatigue-detail": (
        "200万回の代表区分。摩擦面で力を渡す場合と突合せ溶接で止端に応力が集中する場合を比較。数値は指定の代表値。",
        (
            compare(
                "高力ボルト摩擦接合",
                "完全溶込み突合せ",
                joint()
                + path("M52 55H73M87 55H108", ORANGE, 5)
                + arrow(37, 45, 1, 45, BLUE)
                + arrow(123, 65, 159, 65, BLUE),
                seam()
                + pull(58)
                + dot(59, 39, 4, RED, RED)
                + arrow(40, 15, 56, 36, RED)
                + label(84, 18, "止端", RED),
                "140 N/mm²",
                "100 N/mm²",
                "200万回の代表値。仕上げによって区分が変わる",
            )
        ),
    ),
    "repeated-force": (
        "すべり耐力以下の繰返しでは接触面が力を受け続ける。すべって軸が孔壁に当たる場合との違い。",
        (
            compare(
                "すべり耐力以下",
                "大きくすべった例",
                joint()
                + arrow(35, 41, 2, 41, BLUE)
                + arrow(2, 50, 35, 50, BLUE)
                + path("M52 55H73M87 55H108", ORANGE, 5),
                bearing(1),
                "力が反転しても密着",
                "軸と孔壁が接触",
                "左の範囲と、すべりが生じた後の挙動を区別",
            )
        ),
    ),
    "fatigue-curve": (
        "同一の継手区分で繰返し数をそろえると、SN400BとSN490Bは同じ疲労曲線上の一点を読む。",
        (
            axes("許容応力範囲", "繰返し数")
            + path("M44 44L264 126H330", INK, 3)
            + guide("M32 95H181V162")
            + dot(181, 95, 5, AMBER, ORANGE)
            + label(240, 34, "SN400B と SN490B")
            + arrow(235, 42, 185, 88, ORANGE)
            + label(153, 183, "同じ回数", ORANGE)
            + label(93, 128, "同じ高さ", ORANGE)
            + label(105, 200, "模式図・同じ継手区分", GRAY, 12)
        ),
    ),
}
