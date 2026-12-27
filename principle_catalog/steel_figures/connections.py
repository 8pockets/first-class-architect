"""Answer diagrams for steel connections."""

from principle_catalog.diagram_shapes import (
    AMBER,
    BLUE,
    CONCRETE,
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

from .common import anchors, compare, guide, move, portal, seam, support


def beam_end(notch=True):
    web = "M43 29H145V82H43Q80 54 43 48Z" if notch else "M43 29H145V82H43Z"
    return rect(10, 4, 31, 102) + path(web, INK, 1.6, PLATE) + path("M41 25H145M41 86H145", INK, 8)


def splice(plates):
    return (
        rect(8, 43, 71, 24)
        + rect(81, 43, 71, 24)
        + rect(32, 27, 96, 16)
        + path("M32 43H128", ORANGE, 4)
        + (rect(32, 67, 96, 16) + path("M32 67H128", ORANGE, 4) if plates == 2 else "")
        + "".join(
            rect(x, 14, 12, 39 + plates * 16, GRAY)
            + rect(x - 6, 15, 24, 12)
            + rect(x - 6, 51 + 16 * plates, 24, 13)
            for x in (48, 99)
        )
        + rect(8, 75, 30, 29, AMBER, RED)
    )


def column_joint():
    return rect(32, 11, 96, 43) + rect(32, 54, 96, 45)


FIGURES = {
    "web-moment": (
        "梁端の側面を見る。曲げによる引張と圧縮はフランジだけでなくウェブの上下にも生じる。各部分の曲げ耐力を足す。",
        (
            compare(
                "フランジの寄与",
                "ウェブの寄与",
                beam_end(False) + arrow(151, 11, 65, 11, RED) + arrow(65, 100, 151, 100, BLUE),
                beam_end(False) + arrow(134, 41, 89, 41, RED) + arrow(89, 70, 134, 70, BLUE),
                "180 kN·m",
                "40 kN·m",
                "同じ向きの曲げを合計すると 220 kN·m",
            )
        ),
    ),
    "joint-weak-spots": (
        "上から見た鋼管の面はウェブに押されてへこむ。横から見ると、同じウェブの隅には断面を減らす切欠きがある。",
        (
            compare(
                "柱を上から見る",
                "梁を横から見る",
                guide("M96 12V98")
                + path("M96 12H11V98H96Q55 55 96 12Z", INK, 5)
                + path("M76 55H152", INK, 6)
                + arrow(150, 43, 82, 43, RED),
                beam_end() + arrow(92, 51, 54, 64, RED) + path("M43 82Q80 54 43 48", ORANGE, 4),
                "柱の面がたわむ",
                "ウェブの切欠き",
                "力が伝わる位置を2方向から見た模式図",
            )
        ),
    ),
    "scallop-strain": (
        "梁端下側の引張で切欠きの縁にひずみが集まり、き裂がフランジに伸びる例。切欠きがない場合はこの集中を避けられる。",
        (
            compare(
                "切欠きの縁に集中",
                "切欠きをなくす",
                beam_end()
                + arrow(122, 46, 46, 81, RED)
                + path("M43 80l4 5 -3 6 7 7", RED, 3)
                + arrow(98, 98, 151, 98, BLUE),
                beam_end(False)
                + arrow(98, 98, 151, 98, BLUE)
                + path("M60 78v14M78 78v14M96 78v14M114 78v14", BLUE, 2),
                "赤はき裂の例",
                "伸びが分散しやすい",
                "下のフランジが引っ張られるときの比較",
            )
        ),
    ),
    "panel-check": (
        "横にずれる柱梁の交差部を拡大するとパネルがせん断変形する。Dsの判定では骨組をつくる柱・梁や筋かいの種別と負担を調べる。",
        (
            compare(
                "接合部の確認",
                "階のDsの判定",
                path("M80 0V108M6 55H154", INK, 14)
                + guide("M45 19H115V91H45Z")
                + path("M59 19H129L115 91H45Z", ORANGE, 2, AMBER)
                + arrow(43, 8, 117, 8, RED),
                portal()
                + path("M20 97L140 25", BLUE, 5)
                + label(102, 89, "筋かい", BLUE, 13)
                + label(77, 15, "梁")
                + label(5, 71, "柱"),
                "パネルで力を渡す",
                "各部材の種別を見る",
                "パネルの降伏後も力を伝えられる場合がある",
            )
        ),
    ),
    "beam-first": (
        "上下のフランジを柱につなぐ仕口。梁の全塑性モーメントが200kN·mなら、その1.2倍の240kN·m以上を仕口に確保する。",
        (
            compare(
                "梁を先に降伏させる",
                "仕口の破断を防ぐ",
                beam_end(False) + rect(64, 22, 25, 67, AMBER, ORANGE) + arrow(135, 7, 82, 21, ORANGE),
                beam_end(False) + path("M43 20V91", BLUE, 7) + arrow(95, 5, 48, 26, BLUE),
                "梁 200 kN·m",
                "仕口 240 kN·m以上",
                "SN490B級の例。仕口の下限は梁の1.2倍",
            )
        ),
    ),
    "joint-distortion": (
        "柱と梁の交差部が平行四辺形にゆがむ。階全体のずれは柱の曲げ、梁の曲げ、パネルのせん断変形による分の合計。",
        (
            compare(
                "パネルを拡大",
                "階の横ずれの内訳",
                guide("M32 23H108V99H32Z")
                + path("M32 99L56 23H132L108 99Z", ORANGE, 2, AMBER)
                + arrow(32, 12, 56, 12, ORANGE),
                rect(6, 41, 73, 26)
                + rect(79, 41, 42, 26, CONCRETE)
                + rect(121, 41, 32, 26, AMBER, ORANGE)
                + label(42, 32, "柱")
                + label(100, 32, "梁")
                + label(124, 94, "パネル", ORANGE, 13)
                + arrow(137, 82, 137, 68, ORANGE),
                "角度が変わる",
                "橙の分も加わる",
                "柱と梁の曲がりが大部分を占める例",
            )
        ),
    ),
    "flange-weld": (
        "梁端の上下は板厚全体を溶かし込む。中央の縦板と柱の交わりを上から見ると、両側に三角のすみ肉がある。",
        (
            compare(
                "横から見る",
                "ウェブを上から見る",
                beam_end(False)
                + path("M45 21V29M45 82V90", ORANGE, 8)
                + arrow(128, 10, 59, 10, RED)
                + arrow(59, 102, 128, 102, BLUE),
                rect(12, 4, 26, 102)
                + rect(38, 49, 111, 12)
                + path("M38 49V30L57 49ZM38 61V80L57 61Z", ORANGE, 2, AMBER)
                + label(108, 39, "ウェブ", INK, 13),
                "上下は完全溶込み",
                "両側にすみ肉",
                "橙は柱の面に梁を溶接する部分",
            )
        ),
    ),
    "inner-diaphragm": (
        "柱の縦断面で、柱を切って内面に水平の板を取り付け、再び柱をつなぐ。完成した板の端は鋼管の内側にある。",
        (
            label(180, 23, "角形鋼管を縦に切って見る")
            + "".join(
                move(
                    x,
                    47,
                    path("M0 0V40M63 0V40M0 67V120M63 67V120", INK, 8)
                    + (path("M4 78H59", ORANGE, 8) if i else "")
                    + (
                        path("M0 40V67M63 40V67", INK, 8) + path("M-6 54H6M57 54H69", BLUE, 5)
                        if i == 2
                        else guide("M-6 54H69")
                    )
                    + label(31, 148, t),
                )
                for i, (x, t) in enumerate([(28, "切断"), (149, "内側に溶接"), (269, "柱を再接合")])
            )
            + arrow(101, 100, 132, 100)
            + arrow(222, 100, 253, 100)
        ),
    ),
    "weld-alignment": (
        "青い引張力の作用線がずれると曲げが加わる。突合せ溶接に外から見える割れがなくても、二枚の鋼板の表面の段差が許容値を超えると補強を要する。",
        (
            compare(
                "板の位置がそろう",
                "食い違いが大きい",
                seam() + arrow(67, 59, 16, 59, BLUE) + arrow(93, 59, 144, 59, BLUE),
                rect(7, 28, 64, 36)
                + rect(89, 50, 64, 36)
                + path("M71 28L89 50V86L71 64Z", ORANGE, 2, AMBER)
                + guide("M71 28H155")
                + arrow(135, 5, 135, 28, RED)
                + arrow(135, 65, 135, 50, RED)
                + arrow(65, 46, 14, 46, BLUE)
                + arrow(95, 68, 146, 68, BLUE),
                "段差なし",
                "許容値超過なら補強",
                "青は板を引く力。段差があると力の線がずれる",
            )
        ),
    ),
    "splice-position": (
        "両端支持の梁に等分布荷重をかける。中央から支点に近づくほど、曲げは小さくなるが、せん断力は大きくなる。",
        (
            path("M96 48H330", INK, 5)
            + "".join(arrow(x, 24, x, 45, RED) for x in range(96, 331, 26))
            + support(96, 50)
            + support(330, 50)
            + path("M96 123H330M96 152H330", GRAY, 1)
            + path("M96 123Q213 31 330 123", BLUE, 3)
            + path("M96 128L330 176", ORANGE, 3)
            + guide("M130 26V175")
            + dot(130, 100, 4, BLUE, BLUE)
            + dot(130, 135, 4, ORANGE, ORANGE)
            + label(48, 109, "曲げ", BLUE)
            + label(48, 155, "せん断力", ORANGE)
            + label(112, 18, "継手候補")
            + label(180, 198, "全長に等分布荷重。破線の位置で両方を見る", INK, 13)
        ),
    ),
    "splice-clearance": (
        "両側に添え板を重ねると下の添え板が隣の部材とぶつかる。一面摩擦に変えると、ナットまで含めて収まる例。",
        (
            compare(
                "二面摩擦",
                "一面摩擦",
                splice(2) + path("M29 76l12 9m0 -9l-12 9", RED, 3),
                splice(1),
                "下の添え板が干渉",
                "片側の添え板を省く",
                "左下の色付きの部材とナットの位置に注意",
            )
        ),
    ),
    "metal-touch": (
        "圧縮力800kNの柱継手で、密着した端面が直接伝える分は最大200kN。残り600kNは接合部を通る。柱脚では扱いが変わる。",
        (
            compare(
                "柱の途中の継手",
                "最下部の柱脚",
                column_joint()
                + arrow(80, 19, 80, 89, BLUE)
                + path("M29 32H14V78H29M131 32H146V78H131", ORANGE, 4)
                + label(80, 8, "圧縮 800 kN", INK, 12),
                anchors() + arrow(80, 33, 80, 92, BLUE),
                "端面は最大200 kN",
                "基礎と接する位置",
                "左で残る600 kNは両脇の接合部を通る例",
            )
        ),
    ),
    "box-splice": (
        "柱端を押し付けると接触面は圧縮を渡す。引き離そうとすると端面が開くので、断面をつなぐ溶接部に引張力を伝える。",
        (
            compare(
                "端面を押し付ける",
                "上下に引き離す",
                column_joint() + arrow(80, 0, 80, 43, RED) + arrow(80, 110, 80, 65, RED),
                rect(51, 17, 39, 76)
                + rect(90, 36, 9, 38, GRAY)
                + path("M51 32L90 51V59L51 77Z", ORANGE, 2, AMBER)
                + arrow(70, 33, 70, 0, BLUE)
                + arrow(70, 77, 70, 110, BLUE),
                "接触面で押し合う",
                "溶接でつなぎ止める",
                "右は箱形柱の一枚の板。灰色は裏当て金",
            )
        ),
    ),
}
