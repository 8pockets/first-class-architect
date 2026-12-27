"""Answer diagrams for steel bases."""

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

from .common import axes, compare, guide, support


def frame_model(pinned):
    top, bottom = (39, 0) if pinned else (22, 17)
    moments = "".join(path(f"M{x} 25h{top}L{x - bottom} 95H{x}Z", ORANGE, 1.6, AMBER) for x in (24, 104))
    supports = "".join(support(x, 94) if pinned else path(f"M{x - 13} 97h26", INK, 6) for x in (24, 104))
    return moments + path("M24 94V25H104V94", INK, 4) + supports + arrow(2, 9, 65, 9, RED)


def jacket():
    return (
        rect(9, 91, 142, 18, CONCRETE)
        + rect(31, 38, 98, 53, CONCRETE)
        + rect(68, 2, 24, 84)
        + path("M43 44V102M117 44V102", GRAY, 4)
        + dot(80, 87, 5, PAPER)
    )


def lever():
    return (
        path("M85 35V155", INK, 5)
        + support(85, 155)
        + arrow(58, 35, 79, 35, BLUE)
        + arrow(153, 115, 90, 115, RED)
        + arrow(36, 155, 78, 155, INK)
        + label(29, 140, "40 kN", INK, 12)
        + label(33, 172, "底板反力", INK, 12)
        + path("M48 35H57M52 35V155M48 155H57M110 115H120M115 115V155M110 155H120", GRAY, 1.5)
        + label(28, 94, "4.5 m", GRAY, 13)
        + label(141, 141, "1.5 m", GRAY, 13)
        + label(113, 22, "Q1  20 kN", BLUE)
        + label(121, 101, "Q2  60 kN", RED)
    )


FIGURES = {
    "base-rotation": (
        "同じ水平力を受ける骨組。柱脚ピンでは柱の下端の曲げはゼロで上端が大きい。回転を抑えると下端も曲げを受ける。",
        (
            compare(
                "下端をピンと仮定",
                "下端にも回転抵抗",
                frame_model(True),
                frame_model(False),
                "上端の曲げが大きい",
                "下端にも曲げが出る",
                "同じ横力を受ける例。橙の横幅が曲げの大きさ",
            )
        ),
    ),
    "anchor-depth": (
        "径24mmのアンカーボルトで、基礎の上面から先端の定着板までを測る。20径は480mm。地上に出たねじ部を含めない。",
        (
            rect(12, 69, 336, 109, CONCRETE, GRAY)
            + rect(30, 56, 126, 13)
            + rect(94, 18, 12, 141, GRAY)
            + rect(84, 39, 32, 17)
            + rect(71, 159, 58, 10, AMBER, ORANGE)
            + path("M164 69H185M175 69V159M132 159H185", ORANGE, 2)
            + label(243, 57, "基礎上面")
            + label(265, 107, "径 24 mm × 20")
            + label(265, 135, "480 mm 以上", ORANGE)
            + label(175, 200, "上に出たねじ部は定着長さに含めない", INK, 13)
            + arrow(41, 127, 75, 157, ORANGE)
        ),
    ),
    "base-slip": (
        "横軸は底板のすべり。小さなずれで摩擦が抵抗し、孔のすき間が詰まった後でボルトが抵抗する例。80kNと50kNの大きい側を採用。",
        (
            axes("抵抗力（kN）", "底板のずれ")
            + path("M32 162L63 50Q88 97 160 97H329", BLUE, 3)
            + path("M32 161H176Q226 161 268 92H329", ORANGE, 3)
            + label(73, 41, "摩擦 80", BLUE)
            + label(274, 79, "ボルト 50", ORANGE)
            + guide("M176 110V162")
            + label(130, 127, "孔壁に接触", INK, 12)
            + label(116, 195, "効き始める順序の例", GRAY, 13)
        ),
    ),
    "anchor-yield": (
        "底板が浮いたとき、ボルトの長い軸部が伸びる場合と、ねじの細いところが先に切れる場合を対比する。",
        (
            compare(
                "軸部が先に降伏",
                "ねじ部が先に破断",
                rect(15, 47, 130, 62, CONCRETE)
                + rect(22, 27, 116, 11)
                + rect(73, 9, 14, 88, AMBER, ORANGE)
                + rect(62, 15, 36, 12)
                + path("M58 97H102", INK, 6)
                + arrow(42, 44, 42, 5, BLUE)
                + guide("M21 47H139"),
                rect(15, 47, 130, 62, CONCRETE)
                + rect(22, 20, 116, 11)
                + rect(73, 1, 14, 25)
                + rect(73, 39, 14, 58)
                + rect(62, 8, 36, 12)
                + path("M58 97H102", INK, 6)
                + path("M73 39l7 -7 7 7", RED, 3)
                + arrow(126, 5, 91, 31, RED),
                "底板が浮き軸が伸びる",
                "力が途切れる",
                "上がねじ部。変形と破断の位置を強調",
            )
        ),
    ),
    "anchor-transfer": (
        "ボルトが引かれると、支圧抵抗型では先端の板が上のコンクリートを押す。付着抵抗型では孔の壁の接着剤が力を伝える。",
        (
            compare(
                "支圧抵抗型",
                "付着抵抗型",
                rect(8, 33, 144, 75, CONCRETE)
                + rect(73, 18, 14, 73)
                + rect(42, 91, 76, 8, AMBER, ORANGE)
                + arrow(80, 29, 80, 0, BLUE)
                + arrow(53, 90, 53, 58, RED)
                + arrow(107, 90, 107, 58, RED),
                rect(8, 33, 144, 75, CONCRETE)
                + rect(63, 33, 34, 65, AMBER, ORANGE)
                + rect(73, 18, 14, 77)
                + arrow(80, 29, 80, 0, BLUE)
                + arrow(60, 87, 60, 40, ORANGE)
                + arrow(100, 87, 100, 40, ORANGE),
                "先端の定着板に注目",
                "孔壁との接着に注目",
                "左では軸表面の付着も引抜きに抵抗する",
            )
        ),
    ),
    "base-demand": (
        "他の要因を一定にした場合、1階のDsが0.30から0.35になると必要保有水平耐力は300kNから350kNに増える。",
        (
            label(180, 22, "1階に必要な水平耐力")
            + label(56, 64, "Ds 0.30")
            + label(56, 119, "Ds 0.35")
            + rect(101, 42, 192, 32)
            + rect(101, 97, 192, 32)
            + rect(293, 97, 32, 32, AMBER, ORANGE)
            + label(193, 64, "300 kN")
            + label(193, 119, "350 kN")
            + arrow(309, 164, 309, 134, ORANGE)
            + label(237, 163, "50 kN 増", ORANGE)
            + label(180, 195, "他の要因を合わせて1,000 kNとした例", INK, 13)
        ),
    ),
    "jacket-transfer": (
        "鉄骨の底板がピンでも、鉄骨は根巻きの上部を横に押す。根巻きの根元には一方の主筋に引張、反対側のコンクリートに圧縮が生じる。",
        (
            compare(
                "鉄骨の下端に注目",
                "周囲のRCに注目",
                jacket() + arrow(17, 13, 65, 13, RED) + arrow(92, 49, 141, 49, RED) + arrow(20, 70, 73, 87),
                jacket()
                + arrow(92, 49, 141, 49, RED)
                + arrow(43, 95, 43, 50, BLUE)
                + arrow(111, 58, 111, 103, RED),
                "丸印で曲げはゼロ",
                "左が引張、右が圧縮",
                "鉄骨が根巻きを横に押す高さに注目",
            )
        ),
    ),
    "base-heights": (
        "基礎上面から上を根巻き高さ、下を埋込み深さとして測る。柱幅400mmで2.5倍は1000mm、2倍は800mm。",
        (
            compare(
                "根巻き高さ",
                "埋込み深さ",
                rect(8, 61, 144, 48, CONCRETE)
                + rect(26, 11, 64, 50, PLATE)
                + rect(48, 0, 20, 61)
                + path("M28 17H88M28 23H88", ORANGE, 3)
                + arrow(109, 61, 109, 11, BLUE)
                + label(136, 43, "2.5倍", BLUE, 13),
                rect(8, 61, 144, 48, CONCRETE)
                + rect(48, 0, 20, 101)
                + arrow(109, 61, 109, 101, BLUE)
                + label(136, 86, "2倍", BLUE, 13),
                "1,000 mm以上",
                "800 mmに相当",
                "柱幅400 mmの例。基礎上面から測る",
            )
        ),
    ),
    "jacket-crack": (
        "根巻きの引張側にひびが入っても、ひびをまたぐ主筋が力を伝える。主筋が降伏して伸びる前に支圧破壊でつぶれるのを避ける。",
        (
            compare(
                "ひび割れが入る",
                "押された所がつぶれる",
                jacket()
                + path("M29 77l11 -4 10 4 15 -6", RED, 2)
                + path("M43 45V103", BLUE, 4)
                + arrow(43, 40, 43, 11, BLUE),
                jacket() + path("M92 38h30l-12 7 13 8 -31 7Z", RED, 2, AMBER) + arrow(71, 47, 103, 47, RED),
                "主筋が力を伝える",
                "破壊が先だと脆い",
                "青の主筋が伸びて降伏できる順序を目指す",
            )
        ),
    ),
    "jacket-shear": (
        "鉄骨を取り出し底板のピン回りで考える。20kNに4.5mを掛けた曲げに、根巻きからの60kNに1.5mを掛けた曲げが釣り合う。底板には水平反力40kN。鉄骨の曲げは頂部で60、下端でゼロ、RCは逆に下端で90kN·m。",
        (
            lever()
            + label(31, 15, "鉄骨", INK, 12)
            + path("M173 8V175", PLATE, 1)
            + label(265, 20, "曲げ（kN·m）")
            + path("M206 35V155L254 115Z", BLUE, 2, PLATE)
            + path("M278 35V155", GRAY, 1.5)
            + path("M278 115V155H350Z", ORANGE, 2, AMBER)
            + guide("M177 115H350")
            + label(244, 55, "鉄骨", BLUE, 12)
            + label(304, 55, "RC", ORANGE, 12)
            + label(256, 107, "60", BLUE, 13)
            + label(338, 172, "90", ORANGE, 13)
            + label(210, 172, "0", BLUE, 13)
            + label(180, 198, "底板回りで 20 × 4.5 ＝ 60 × 1.5", INK, 13)
        ),
    ),
    "embed-bearing": (
        "傾こうとする柱は埋込み部の上と下で反対側の側面を押す。柱の軸方向の圧縮は底板から下のコンクリートへ伝わる。",
        (
            compare(
                "横に倒そうとする",
                "真下に押す",
                rect(8, 32, 144, 77, CONCRETE)
                + path("M82 4H109L87 92H60Z", INK, 2, PLATE)
                + arrow(35, 12, 80, 12, RED)
                + arrow(100, 42, 143, 42, ORANGE)
                + arrow(62, 84, 17, 84, ORANGE),
                rect(8, 32, 144, 77, CONCRETE)
                + rect(66, 10, 28, 63)
                + rect(46, 73, 68, 7)
                + arrow(80, 0, 80, 40, RED)
                + arrow(52, 81, 52, 108, ORANGE)
                + arrow(108, 81, 108, 108, ORANGE),
                "側面で押し合う",
                "底板の下で支える",
                "橙は鉄骨からコンクリートに渡る力",
            )
        ),
    ),
}
