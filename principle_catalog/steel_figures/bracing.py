"""Answer diagrams for steel bracing."""

from principle_catalog.diagram_shapes import (
    AMBER,
    BLUE,
    INK,
    ORANGE,
    PAPER,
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
    move,
    portal,
    pull,
    section,
)


def floor_plan(offset):
    return (
        guide("M17 26H127V90H17Z")
        + path(
            f"M27 26L137 {26 - offset * 5 // 3}L{137 + offset} {90 - offset * 5 // 3}L{27 + offset} 90Z", INK
        )
        + path("M39 24L103 12M43 39L107 27" if offset else "M39 26H103M39 90H103", ORANGE, 6)
        + arrow(17, 4, 27, 4, BLUE)
        + arrow(17, 101, 27 + offset, 101, BLUE)
    )


def angle(bolts, loss):
    return (
        rect(3, 32, 81, 40)
        + "".join(dot(20 + 25 * i, 52, 6, PAPER) for i in range(bolts))
        + guide("M20 11V91")
        + arrow(39, 15, 87, 15, BLUE)
        + path("M108 24V84H155", INK, 8)
        + path(f"M108 24v{60 * loss}", RED, 8)
        + path("M127 84h12", PAPER, 10)
        + label(138, 42, str(loss) + "倍", RED, 12)
        + path("M144 100H104Q95 100 95 91", BLUE, 2.5)
        + arrow(95, 91, 95, 24 + 60 * loss, BLUE)
    )


def connection_plate():
    return rect(72, 9, 16, 90, AMBER, ORANGE) + guide("M80 0V109")


FIGURES = {
    "brace-plan": (
        "床を上から見た模式図。水平に抵抗する構面を片方に寄せると、離れた端が大きく動き、床が回転する。",
        (
            compare(
                "両側に配置",
                "片側に集中",
                floor_plan(0),
                floor_plan(12),
                "両端が同じだけ動く",
                "下側が大きく動く",
                "橙は筋かいの位置。青は床の両端の移動",
            )
        ),
    ),
    "brace-profile": (
        "長さと端の条件が同じ筋かいを押したとき、細棒は横にはらみ、十分な大きさのH形鋼はまっすぐに保つ例。",
        (
            compare(
                "細い鉄筋バー",
                "十分な断面のH形鋼",
                column(27, 3) + dot(28, 54, 4),
                column(0, 11) + section(28, 54, 35, 38),
                "横にはらむ",
                "圧縮を伝える",
                "各図の左は断面。長さと圧縮力をそろえた例",
            )
        ),
    ),
    "floor-chord": (
        "小梁を横から見ると床の荷重でたわむ。上から見ると水平ブレースと三角形をつくり小梁の長手に力が流れる。",
        (
            compare(
                "横から見る",
                "上から見る",
                beam(21) + path("M14 37Q80 79 146 37", ORANGE, 5),
                path("M24 91V26H136V91H24L136 26", INK, 3)
                + path("M24 91H136", ORANGE, 6)
                + arrow(48, 106, 8, 106, BLUE)
                + arrow(112, 106, 152, 106, BLUE)
                + arrow(12, 11, 68, 11, RED),
                "床を受けて曲がる",
                "長手にも力が働く",
                "橙は同じ小梁。右の斜線は水平ブレース",
            )
        ),
    ),
    "brace-end": (
        "軸部の降伏耐力を100kNとする。炭素鋼の例で端部と接合部の破断耐力は120kN以上が必要。端が先に切れると軸部の伸びを使えない。",
        (
            compare(
                "軸部が先に降伏",
                "端が先に破断",
                rect(14, 37, 132, 26)
                + rect(42, 37, 76, 26, AMBER, ORANGE)
                + pull(50, 36, 124)
                + label(80, 19, "軸部 100 kN")
                + label(80, 94, "端は120 kN以上", ORANGE, 13),
                rect(8, 37, 20, 26)
                + rect(41, 37, 110, 26)
                + path("M29 35l6 10 -4 8 6 12", RED, 3)
                + arrow(42, 14, 33, 34, RED)
                + label(81, 94, "端が100 kN未満", RED, 13),
                "本体が伸びる",
                "力が途切れる",
                "炭素鋼の例。100 × 1.2 ＝ 120 kN",
            )
        ),
    ),
    "brace-gusset": (
        "柱と梁の角にガセットプレートを取り付け、斜材からの力を板の二辺から柱と梁へ渡す。",
        (
            compare(
                "骨組の中の位置",
                "右上の角を拡大",
                portal() + path("M20 97L140 25", BLUE, 5) + path("M106 25H140V58Z", ORANGE, 2, AMBER),
                path("M10 15H145V104", INK, 8)
                + path("M48 19H141V95H112L48 41Z", ORANGE, 2, AMBER)
                + path("M9 105L90 42", INK, 14)
                + dot(84, 47, 3, PAPER)
                + dot(71, 57, 3, PAPER)
                + arrow(5, 84, 50, 48, BLUE)
                + arrow(100, 37, 100, 8, ORANGE)
                + arrow(114, 59, 158, 59, ORANGE),
                "青が筋かい",
                "橙が取付け板",
                "斜材端の力を板から柱と梁へ渡す例",
            )
        ),
    ),
    "tube-distribution": (
        "角形鋼管を上から見る。左は一面が押されてへこむ。右は力の入る高さに入れた水平板が両側の壁にも力を渡す。",
        (
            compare(
                "鋼管の一面で受ける",
                "水平の板を入れる",
                guide("M31 28H129") + path("M31 28Q80 85 129 28V102H31Z", INK, 5) + arrow(80, 0, 80, 51, RED),
                rect(31, 28, 98, 74, AMBER)
                + arrow(80, 0, 80, 25, RED)
                + arrow(80, 34, 35, 73, ORANGE)
                + arrow(80, 34, 125, 73, ORANGE),
                "面の中央がへこむ",
                "他の壁へ力が広がる",
                "柱を上から見た断面。赤は同じ大きさの力",
            )
        ),
    ),
    "brace-fillet": (
        "ガセット上の筋かいを上に引く。左右のすみ肉溶接は筋かいのずれを止めるため、線と平行にせん断力を伝える。",
        (
            compare(
                "ガセットに重ねる",
                "筋かいだけ取り出す",
                rect(16, 31, 128, 74)
                + rect(55, 11, 50, 81, PAPER)
                + path("M53 34V92M107 34V92", ORANGE, 6)
                + arrow(80, 48, 80, 0, BLUE),
                rect(55, 29, 50, 66, PAPER)
                + arrow(80, 45, 80, 0, BLUE)
                + arrow(47, 34, 47, 87, ORANGE)
                + arrow(113, 34, 113, 87, ORANGE),
                "青は軸部の引張",
                "橙はずれを止める力",
                "左右の溶接線に沿ってせん断力が働く",
            )
        ),
    ),
    "angle-holes": (
        "青は接合した脚から角を回って突出脚に力が広がる道筋。長手方向にボルトを増やしても、材軸に直角な断面を通る孔は一つ。突出脚の無効長さは高さの0.7倍から0.5倍に減る。",
        (
            compare(
                "長手に2本",
                "長手に3本",
                angle(2, 0.7),
                angle(3, 0.5),
                "無効部分が長い",
                "無効部分が短い",
                "青は角を回る伝達経路。断面の赤は無効部分",
            )
        ),
    ),
    "angle-symmetry": (
        "ガセットの片側に山形鋼があると引張力は中心面を外れる。両側で等しく引くと合力は中心面を通る。",
        (
            compare(
                "片側に1本",
                "対称に同じ力で引く",
                connection_plate()
                + path("M67 75H29M67 75V43", INK, 8)
                + dot(49, 55, 9, PAPER, BLUE)
                + dot(49, 55, 3, BLUE, BLUE)
                + dimension(49, 99, 80, "")
                + label(118, 104, "ずれ", ORANGE),
                connection_plate()
                + path("M67 75H29M67 75V43M93 75H131M93 75V43", INK, 8)
                + dot(49, 55, 9, PAPER, BLUE)
                + dot(49, 55, 3, BLUE, BLUE)
                + dot(111, 55, 9, PAPER, BLUE)
                + dot(111, 55, 3, BLUE, BLUE)
                + dot(80, 55, 10, PAPER, ORANGE)
                + dot(80, 55, 4, ORANGE, ORANGE),
                "中心から外れる",
                "合力が中心を通る",
                "端から見た図。青の丸は手前へ引く力、橙は合力",
            )
        ),
    ),
    "brace-length": (
        "断面と両端の支持をそろえた2本を同じ力で押す。長い方が途中で横にたわみやすい。",
        (
            compare(
                "長い筋かい",
                "短い筋かい",
                column(31),
                move(
                    0,
                    17,
                    arrow(80, 0, 80, 23, RED)
                    + path("M80 24V54", INK, 6)
                    + dot(80, 24, 3, PAPER)
                    + dot(80, 54, 3, PAPER)
                    + arrow(80, 78, 80, 55, RED),
                ),
                "横にはらみやすい",
                "軸力を保ちやすい",
                "断面、両端の支持と押す力をそろえた例",
            )
        ),
    ),
    "brace-sum": (
        "変形が進むと圧縮側は40kNから20kNに下がる。引張側が80kNになる時点の圧縮側20kNを足す。",
        (
            axes("水平力（kN）", "横ずれ")
            + guide("M226 30V162")
            + path("M32 162L226 42H335", BLUE, 3)
            + path("M32 162L86 102Q117 132 162 132H335", RED, 3)
            + label(285, 31, "引張 80", BLUE)
            + label(285, 120, "圧縮 20", RED)
            + dot(226, 42, 4, BLUE, BLUE)
            + dot(226, 132, 4, RED, RED)
            + dot(86, 102, 3, RED, RED)
            + label(86, 89, "40", RED)
            + label(136, 194, "降伏時に 80＋20 ＝ 100 kN")
        ),
    ),
    "eccentric-link": (
        "2本の筋かい上端の間の短い梁がリンク。片端を下に、他端を上に押す力が作用し、短い区間がせん断変形する。",
        (
            compare(
                "偏心K形の筋かい",
                "リンクを拡大",
                portal()
                + path("M20 97L60 25M100 25L140 97", INK, 5)
                + path("M60 25H100", ORANGE, 9)
                + arrow(60, 2, 60, 54, BLUE)
                + arrow(100, 53, 100, 1, RED),
                guide("M29 34H131V72H29Z")
                + path("M29 55L131 13V51L29 93Z", ORANGE, 2, AMBER)
                + arrow(16, 51, 16, 102, BLUE)
                + arrow(144, 53, 144, 3, RED),
                "橙の短い区間",
                "両端が上下にずれる",
                "リンクのせん断降伏でエネルギーを吸収",
            )
        ),
    ),
}
