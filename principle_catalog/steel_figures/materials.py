"""Answer diagrams for steel materials."""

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

from .common import axes, compare, guide, joint, portal, pull, seam, support


def grains(step):
    # Stagger the grain boundaries to contrast two microstructures at the same magnification.
    area = rect(8, 72, 144, 36, CONCRETE, GRAY)
    for i in range(36 // step):
        y = 72 + i * step
        if i:
            area += path(f"M8 {y}h144", GRAY, 1)
        for x in range(8 + (step if i % 2 else step // 2), 150, step):
            area += path(f"M{x} {y}l{(-1) ** i * 3} {step}", GRAY, 1)
    return area


def cooling(half):
    return (
        rect(14, 33 - half, 132, 2 * half, AMBER, INK)
        + rect(18, 33 - half / 2, 124, half, "#f8af63", "#f8af63")
        + guide("M14 33H146")
        + path(f"M26 33V{33 - half}m-4 0h8M22 33h8", INK)
        + arrow(80, 33, 80, -2, ORANGE)
        + label(88, 68, f"中心まで {half * 1.25:g} mm", INK, 13)
        + grains(9 if half == 10 else 18)
    )


def heat_bars(material, length, first, second):
    return (
        label(180, 21, "同じ長さ・同じ温度上昇")
        + guide("M208 34V160")
        + path("M79 34V160", INK, 2)
        + label(43, 69, "鋼")
        + label(43, 134, material, INK, 13)
        + rect(80, 51, 128, 25)
        + rect(80, 116, 128, 25)
        + rect(208, 51, 32, 25, AMBER, ORANGE)
        + rect(208, 116, length, 25, AMBER, ORANGE)
        + label(302, 69, first, ORANGE)
        + label(315, 134, second, ORANGE)
        + label(180, 190, "破線は加熱前の端。伸びだけを拡大", GRAY, 13)
    )


def pendulum(x, y):
    return (
        guide("M14 36Q80 144 146 36")
        + path("M14 36L80 8V80", GRAY, 2)
        + dot(80, 8, 4)
        + dot(14, 36, 7, PLATE)
        + dot(80, 80, 7, PLATE)
        + path(f"M80 8L{x} {y}", ORANGE, 3)
        + dot(x, y, 7, AMBER, ORANGE)
        + path("M55 91H74L77 97M105 91H86L83 97", INK, 5)
        + guide("M21 36H152")
        + arrow(153, 36, 153, y, ORANGE)
    )


FIGURES = {
    "web-transfer": (
        "左は梁を横から見た短い区間。右に行くほど上下の板の力が大きい。右は中央の縦板を拡大。左右の辺を上下にずらす力と、上下の辺を左右にずらす力が対になって働く。",
        (
            compare(
                "梁の短い区間",
                "ウェブの一部を拡大",
                rect(17, 26, 126, 59, CONCRETE)
                + path("M15 24H145", RED, 7)
                + path("M15 87H145", BLUE, 7)
                + arrow(16, 13, 41, 13, RED)
                + arrow(144, 13, 94, 13, RED)
                + arrow(41, 99, 16, 99, BLUE)
                + arrow(94, 99, 144, 99, BLUE)
                + arrow(7, 73, 7, 37, ORANGE)
                + arrow(153, 37, 153, 73, ORANGE)
                + guide("M63 38H97V72H63Z"),
                rect(46, 21, 68, 68, CONCRETE)
                + arrow(36, 79, 36, 31, ORANGE)
                + arrow(124, 31, 124, 79, ORANGE)
                + arrow(104, 11, 56, 11, ORANGE)
                + arrow(56, 99, 104, 99, ORANGE),
                "上下の板に力の差",
                "縦と横に働くせん断",
                "赤は圧縮、青は引張。橙は縦板に働く力",
            )
        ),
    ),
    "fracture-energy": (
        "最初の傾きと最大応力度が同じでも、破断までの面積が大きい方が、より多くのエネルギーを吸収できる。",
        (
            axes("応力度", "ひずみ")
            + path("M32 162L72 65Q79 47 115 47H234Q282 47 302 77V162Z", "none", 0, "#dcebf9")
            + path("M32 162L72 65Q79 47 115 47H234Q282 47 302 77", BLUE, 3)
            + path("M32 162L72 65Q79 47 115 47L122 55", RED, 3, dashed=True)
            + dot(122, 55, 4, RED, RED)
            + dot(302, 77, 4, BLUE, BLUE)
            + label(173, 26, "早い破断", RED)
            + path("M143 30L123 48", RED)
            + label(260, 104, "粘って破断", BLUE)
            + label(167, 139, "吸収した分", BLUE)
            + label(101, 196, "引張試験の模式図", GRAY, 13)
        ),
    ),
    "joint-paths": (
        "重ね板を押し付けるボルトと、板の端を溶かして一体にする溶接。力の通り道を横から比べる。",
        (
            compare(
                "高力ボルトの例",
                "突合せ溶接",
                joint()
                + path("M52 55H73M87 55H108", ORANGE, 4)
                + arrow(35, 45, 3, 45, BLUE)
                + arrow(125, 65, 157, 65, BLUE),
                seam() + pull(60, 36, 124),
                "重ねた面の摩擦",
                "溶けてつながる",
                "鋼板を左右に引いたときの力の経路",
            )
        ),
    ),
    "rolled-directions": (
        "板面で圧延方向がL、板幅がC。Zは板の表裏を引き離す方向。圧延で延びた介在物は板面に沿う。",
        (
            path("M36 84L96 43H310L250 84Z", INK, 2, CONCRETE)
            + rect(36, 84, 214, 48)
            + path("M250 84L310 43V91L250 132Z", INK, 2, PLATE)
            + arrow(110, 71, 222, 71)
            + arrow(110, 71, 164, 34)
            + label(238, 69, "L")
            + label(179, 31, "C")
            + path("M61 98h56m52 2h56M80 117h74m28 2h35", ORANGE, 3)
            + arrow(109, 55, 109, 10, BLUE)
            + arrow(109, 133, 109, 172, BLUE)
            + label(79, 25, "Z", BLUE)
            + label(80, 166, "Z", BLUE)
            + label(237, 157, "延びた介在物", ORANGE)
            + path("M206 142L192 119", ORANGE)
            + label(180, 197, "L は圧延方向、C は板幅、Z は板厚方向")
        ),
    ),
    "modulus-ratio": (
        "同じ応力度まで押したときのひずみの大きさの比を横軸で比較。鋼材のひずみを1とすれば、普通コンクリートでは約10の目安。",
        (
            axes("圧縮応力度", "ひずみの比")
            + path("M32 162L68 36", BLUE, 3)
            + path("M32 162L332 57", INK, 3)
            + guide("M32 78H272V162M56 78V162")
            + dot(56, 78, 4, BLUE)
            + dot(272, 78, 4)
            + label(102, 46, "鋼材", BLUE)
            + label(229, 54, "普通コンクリート")
            + label(155, 100, "同じ応力度", GRAY)
            + label(56, 180, "1", BLUE)
            + label(272, 180, "約10")
            + label(114, 200, "鋼材を1とした弾性域の例", GRAY, 13)
        ),
    ),
    "charpy-rise": (
        "同じ高さから振り下ろした振り子。戻りが低いほど破断時に多くのエネルギーが試験片へ渡った。",
        (
            compare(
                "高く上がる",
                "少ししか上がらない",
                pendulum(140, 48),
                pendulum(114, 72),
                "吸収は小さい",
                "吸収は大きい",
                "破線は出発時の高さ。損失を省いた模式図",
            )
        ),
    ),
    "charpy-transition": (
        "横軸は右ほど高温。右から左へ冷やすと、遷移域で吸収エネルギーが大きく下がる。低温側では変形が小さいうちに割れる。",
        (
            axes("吸収エネルギー", "試験温度")
            + rect(143, 45, 76, 116, "#ffedc6", "#ffedc6")
            + path("M32 141H110C169 141 166 60 226 60H336", BLUE, 4)
            + label(181, 142, "遷移域", ORANGE)
            + arrow(304, 34, 93, 34, BLUE)
            + label(257, 23, "冷やす", BLUE)
            + label(83, 116, "すぐ割れる", RED)
            + label(278, 84, "曲がって割れる")
            + label(53, 182, "低温")
            + label(319, 181, "高温")
        ),
    ),
    "weld-hardening": (
        "溶接金属のすぐ外にある熱影響部を比較。冷却条件が同じなら、炭素量の多い側は硬化し、割れが生じやすい。",
        (
            compare(
                "炭素が少ない",
                "炭素が多い",
                seam() + path("M54 39L69 80M106 39L91 80", GRAY, 5),
                seam()
                + path("M54 39L69 80M106 39L91 80", RED, 7)
                + path("M50 39l11 9 -5 8 13 11", INK, 3)
                + label(49, 17, "割れの例", RED)
                + arrow(50, 20, 50, 37, RED),
                "熱影響部",
                "硬くなりやすい",
                "溶接の直後、同じ条件で冷やした断面の例",
            )
        ),
    ),
    "thickness-reduction": (
        "板面に沿って延びる硫化物と板厚方向の引張り。絞りは破断位置の最小面積が元の面積から減った割合。",
        (
            compare(
                "板厚方向に引く",
                "断面を上から見る",
                rect(18, 26, 124, 60)
                + path("M28 43h46M55 69h62m-26 -21h38", ORANGE, 4)
                + arrow(80, 25, 80, 0, BLUE)
                + arrow(80, 87, 80, 110, BLUE),
                dot(39, 54, 34, CONCRETE) + dot(122, 54, 29.44, AMBER, ORANGE) + arrow(76, 54, 90, 54),
                "横に延びた硫化物",
                "100 → 75 mm²",
                "破断前の面積に対して、減った分が絞り",
            )
        ),
    ),
    "boundary-crack": (
        "鋼の粒の境界にリンが偏って集まった例。結び付きが弱まると、引張力で境界に沿って割れが進む。",
        (
            compare(
                "粒の境界にリン",
                "衝撃を受ける",
                rect(14, 9, 132, 92, CONCRETE)
                + path("M14 46L70 36L100 9M70 36L87 70L62 101M87 70L146 54", GRAY)
                + "".join(
                    dot(x, y, 3, ORANGE, ORANGE)
                    for x, y in [(85, 22), (70, 36), (74, 44), (82, 59), (87, 70), (77, 82), (68, 94)]
                ),
                rect(14, 9, 132, 92, CONCRETE)
                + path("M14 46L70 36L100 9M70 36L87 70L62 101M87 70L146 54", GRAY)
                + path("M100 9L70 36L87 70L72 89", RED, 5)
                + pull(52, 45, 115),
                "境界が弱まる例",
                "境界に沿って割れる",
                "鋼の中を拡大した模式図。点はリンの偏り",
            )
        ),
    ),
    "expansion-ratio": (
        "左端をそろえた同じ長さの棒。温度上昇が等しければアルミ合金の伸びは炭素鋼の約2.1倍。",
        (heat_bars("アルミ合金", 67, "1", "約 2.1")),
    ),
    "expansion-equal": (
        "元の長さ1,000mm、温度差10℃。軽量コンクリート1種と鋼の右端の移動量は、ともに0.1mmの例。",
        (heat_bars("軽量 1種", 32, "0.1 mm", "0.1 mm")),
    ),
    "bearing-hole": (
        "ボルト軸の側面が孔の縁を押す支圧と、孔を除く板の断面が引張りを受ける場合を比較。",
        (
            compare(
                "孔の縁が押される",
                "板が引かれる",
                rect(15, 12, 130, 86)
                + dot(80, 55, 30, PAPER)
                + dot(87, 55, 23)
                + path("M102 35Q118 55 102 75", RED, 5)
                + arrow(65, 55, 107, 55, RED),
                rect(15, 12, 130, 86)
                + dot(80, 55, 30, PAPER)
                + path("M80 12V25M80 85V98", BLUE, 6)
                + pull(55),
                "接触部で支圧",
                "孔を除いた断面",
                "長期　支圧は F÷1.1　引張りは F÷1.5",
            )
        ),
    ),
    "plate-cooling": (
        "同じ幅の板を両面から冷却。中心から表面まで25mm板では12.5mm、50mm板では25mm。中心が冷めにくいと結晶が粗くなりやすい。",
        (
            compare(
                "板厚 25 mm",
                "板厚 50 mm",
                cooling(10),
                cooling(20),
                "細かい粒",
                "粗い粒",
                "中心の冷え方と粒の例。粒は同じ倍率で比較",
            )
        ),
    ),
    "elastic-return": (
        "両端を支えた梁の除荷前後。弾性範囲では元の形に戻る。降伏後には永久変形が残る。SN400Aは左の使い方が基本。",
        (
            compare(
                "弾性範囲で使う",
                "塑性化を見込む",
                guide("M12 27Q80 108 148 27")
                + path("M12 27H148", BLUE, 5)
                + support(13, 30)
                + support(147, 30)
                + arrow(80, 63, 80, 31, BLUE),
                guide("M12 27Q80 150 148 27")
                + path("M12 27Q80 92 148 27", ORANGE, 5)
                + support(13, 30)
                + support(147, 30)
                + arrow(80, 85, 80, 63, ORANGE),
                "荷重を除くと戻る",
                "変形が残る",
                "破線は載荷中。SN400Aは左の使い方が基本",
            )
        ),
    ),
    "hinge-order": (
        "同じ架構で梁端が先に降伏する場合と、梁が想定より強く柱側が先に降伏する場合。丸は降伏する位置の例。",
        (
            compare(
                "梁が先に降伏",
                "梁が強すぎる例",
                portal()
                + dot(34, 25, 6, AMBER, ORANGE)
                + dot(126, 25, 6, AMBER, ORANGE)
                + arrow(44, 7, 116, 7),
                portal()
                + path("M20 25H140", INK, 10)
                + dot(20, 39, 6, AMBER, RED)
                + dot(140, 39, 6, AMBER, RED)
                + arrow(44, 7, 116, 7),
                "梁端が曲がる",
                "柱端が先に曲がる",
                "丸は降伏する位置の例。柱の強さは同じ",
            )
        ),
    ),
    "cold-bend": (
        "板を曲げると外側は伸びて内側は縮む。加工した外側は転位が増え、互いに動きを妨げる。",
        (
            compare(
                "曲げる前",
                "小半径で曲げた後",
                rect(13, 32, 134, 26)
                + path("M13 31H147", BLUE, 3)
                + path("M13 58H147", RED, 3)
                + path("M33 77l7 11h-8m58 -15v14h10", GRAY, 2),
                path("M14 74V48Q14 7 55 7H143V33H55Q40 33 40 48V74Z", INK, 1.5, PLATE)
                + path("M14 74V48Q14 7 55 7H143", BLUE, 4)
                + path("M40 74V48Q40 33 55 33H143", RED, 4)
                + "".join(path(f"M{x} {y}l8 10h-9", GRAY) for x in range(63, 140, 14) for y in (68, 78, 88))
                + path("M35 14L61 66", ORANGE),
                "結晶のずれが少ない",
                "転位が密に絡み合う",
                "青は外側の伸び、赤は内側の縮み。下は拡大図",
            )
        ),
    ),
    "controlled-rolling": (
        "同じ板厚で比較。圧延の温度と圧下量、冷却を制御した場合には結晶粒を細かくできる。認定範囲を確認する。",
        (
            compare(
                "自然に冷却する例",
                "TMCPの例",
                rect(12, 17, 136, 33, AMBER) + arrow(80, 15, 80, 0, ORANGE) + grains(18),
                rect(12, 17, 136, 33, PLATE)
                + "".join(arrow(x, 0, x, 16, BLUE) + arrow(x, 68, x, 51, BLUE) for x in (25, 60, 95, 130))
                + grains(9),
                "粗くなる場合がある",
                "細かい粒を保つ",
                "同じ厚板での組織の例。Fは認定条件で確認",
            )
        ),
    ),
}
