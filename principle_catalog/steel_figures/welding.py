"""Answer diagrams for steel welding."""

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

from .common import axes, compare, dimension, guide, joint, pull, seam, section, wave


def partial():
    return (
        rect(12, 31, 136, 57) + path("M52 31L75 64H85L108 31Z", ORANGE, 2, AMBER) + path("M80 64V88", RED, 3)
    )


def groove(angle):
    half = 28 if angle == 50 else 35
    return (
        rect(5, 26, 128, 77)
        + path(f"M{73 - half} 26L73 86L{73 + half} 26", INK, 2, PAPER)
        + path(f"M{73 - half} 26h{2 * half}", PAPER, 4)
        + label(73, 42, f"{angle}°")
        + path("M137 26h14M144 26V86m-7 0h14", ORANGE)
        + path("M73 86v17", INK)
        + label(75, 15, "深さ 10 mm")
        + (path("M145 68V86", RED, 6) if angle == 50 else "")
    )


def gouge(x, stage):
    return (
        rect(x, 68, 94, 55)
        + path(f"M{x + 22} 68l20 39h10l20 -39Z", ORANGE, 2, AMBER)
        + (
            path(f"M{x + 47} 106v17", RED, 5)
            if stage == 0
            else path(f"M{x + 27} 124q20 -64 40 0", ORANGE, 2, PAPER if stage == 1 else AMBER)
        )
        + label(x + 47, 152, ["根元が残る", "裏から削る", "裏から埋める"][stage], INK, 13)
    )


def thermal_history():
    return (
        axes("溶接部付近の温度", "時間")
        + guide("M32 126H334M32 90H334")
        + path("M33 151L94 123L106 31Q145 103 193 109L204 33Q248 88 309 93", INK, 3)
        + dot(94, 123, 5, BLUE, BLUE)
        + dot(193, 109, 5, ORANGE, ORANGE)
        + dot(309, 93, 5, ORANGE, ORANGE)
        + label(69, 113, "予熱", BLUE)
        + label(244, 149, "予熱の下限", BLUE)
        + label(274, 57, "パス間の上限", ORANGE)
        + path("M260 63L255 90", ORANGE)
        + label(168, 26, "1回目")
        + label(120, 192, "丸の時点で確認する例", GRAY, 13)
    )


def rivets():
    return (
        rect(28, 18, 104, 72)
        + "".join(dot(x, y, 6, PLATE) for x in (56, 104) for y in (36, 72))
        + pull(54, 26, 134)
    )


FIGURES = {
    "weld-metal": (
        "母材の縁も一部溶ける。外から足す溶接材料の金属と母材が混ざって固まった部分が溶接金属。",
        (
            compare(
                "溶かす前",
                "固まった後",
                rect(12, 47, 136, 37)
                + path("M54 46L80 79L106 46", INK, 2, PAPER)
                + path("M54 46H106", PAPER, 4)
                + path("M80 1V32", ORANGE, 7)
                + dot(80, 42, 4, AMBER, ORANGE),
                seam() + path("M53 39L69 80M107 39L91 80", ORANGE, 4) + arrow(113, 9, 94, 40, ORANGE),
                "母材と溶接材料",
                "混ざった範囲全体",
                "色を付けた部分が溶接金属。突合せの断面例",
            )
        ),
    ),
    "toe-shape": (
        "板と溶接の境である止端。形が急に変わると力が集中しやすい。滑らかな移り変わりと比較。",
        (
            compare(
                "急な止端",
                "滑らかな止端",
                rect(12, 49, 136, 33)
                + path("M53 49Q57 3 107 49Z", ORANGE, 2, AMBER)
                + dot(53, 49, 5, RED, RED)
                + arrow(20, 20, 49, 44, RED)
                + pull(67),
                rect(12, 49, 136, 33)
                + path("M34 49C56 49 58 32 80 32S104 49 126 49Z", ORANGE, 2, AMBER)
                + pull(67),
                "赤丸付近に集中",
                "変化が緩やか",
                "同じ引張力で表面の形を比較した例",
            )
        ),
    ),
    "net-section": (
        "同じ幅、厚さの板を途中で切る。孔がある板は切断線上に鋼材がない部分が生じる。",
        (
            compare(
                "ボルト孔を通る断面",
                "孔のない溶接部",
                rect(10, 8, 140, 94) + dot(80, 55, 22, PAPER) + path("M80 8V33M80 77V102", BLUE, 6),
                rect(10, 8, 140, 94) + rect(70, 8, 20, 94, AMBER, ORANGE) + path("M80 8V102", BLUE, 6),
                "孔の分だけ減る",
                "全幅が残る",
                "板を上から見る。青線が切り口に残る鋼材",
            )
        ),
    ),
    "penetration-depth": (
        "開先の表面を埋めても奥の境目が残る部分溶込みと、裏まで溶け合う完全溶込みの断面を比較。",
        (
            compare(
                "部分溶込み",
                "完全溶込み",
                partial() + arrow(118, 94, 85, 75, RED),
                rect(12, 31, 136, 57) + path("M52 31L73 88H87L108 31Z", ORANGE, 2, AMBER),
                "奥に境目が残る",
                "全厚がつながる",
                "赤はつながっていない部分。指定する溶込みを比較",
            )
        ),
    ),
    "arc-pulse": (
        "同じ最大電流でも切り替わる時間が違う。急激なアークの変動と空気の振動の関係を模式的に示す。",
        (
            compare(
                "急な切替え",
                "緩やかな切替え",
                path("M12 51H50V10H103V51H148", INK, 3)
                + guide("M12 85H148")
                + wave(12, 85, 136, 18, 3, ORANGE),
                path("M12 51H23L65 10H93L135 51H148", INK, 3)
                + guide("M12 85H148")
                + wave(12, 85, 136, 7, 3, ORANGE),
                "空気の振動が大きい",
                "小さくなる場合",
                "上は電流、下は音圧の模式図。横は時間",
            )
        ),
    ),
    "toe-growth": (
        "完全溶込みでも止端に小さなき裂ができ、繰返し引張りで内部へ進む場合がある。",
        (
            compare(
                "繰返しの初期",
                "さらに繰り返す",
                seam() + pull(60) + path("M59 39l-2 9", RED, 4) + arrow(38, 13, 57, 35, RED),
                seam() + pull(60) + path("M59 39l-2 9 5 8 -5 8 5 9", RED, 4) + arrow(39, 93, 59, 75, RED),
                "止端に小さなき裂",
                "板の中へ進む",
                "同じ完全溶込み継手の断面。き裂は拡大",
            )
        ),
    ),
    "weld-length": (
        "上から見た溶接線の長さと、横から見た板厚方向の溶込みを別々に測る。",
        (
            compare(
                "上から見る",
                "横から切って見る",
                rect(14, 34, 132, 63)
                + rect(14, 55, 132, 14, AMBER, ORANGE)
                + dimension(14, 25, 146, "全幅が有効"),
                seam() + path("M110 39H140M110 80H140M130 39V80", INK) + label(125, 26, "板厚"),
                "溶接線に沿う",
                "表から裏まで",
                "材幅いっぱいを完全溶込みでつないだ例",
            )
        ),
    ),
    "weld-step": (
        "厚さ12mmと16mmの板を下でそろえる。両方に共通する12mmの範囲が力の伝達に使える。",
        (
            label(180, 21, "厚さの異なる板の突合せ")
            + rect(49, 78, 131, 72)
            + rect(180, 54, 131, 96)
            + rect(180, 54, 131, 24, CONCRETE, GRAY)
            + path("M154 78L171 150H189L206 78Z", ORANGE, 2, AMBER)
            + guide("M39 78H326")
            + label(103, 119, "12 mm")
            + label(254, 119, "16 mm")
            + label(252, 70, "差 4 mm", RED)
            + path("M26 78H45M26 150H45M34 78V150", ORANGE)
            + label(180, 188, "両方の板に共通する高さは 12 mm", ORANGE)
        ),
    ),
    "gouging-sequence": (
        "表から溶接した後、裏から根元の不健全な部分を削り取り、健全な溶着部分を露出させてから裏溶接を行う。",
        (
            label(180, 21, "表側を上にそろえた同じ断面")
            + gouge(10, 0)
            + gouge(133, 1)
            + gouge(256, 2)
            + arrow(106, 93, 130, 93)
            + arrow(229, 93, 253, 93)
            + arrow(180, 134, 180, 100, ORANGE)
            + label(180, 195, "表溶接 → 裏はつり → 裏溶接")
        ),
    ),
    "tab-position": (
        "フランジの外側に溶接線を延長するタブ。裏当て金は溶接線の下を横切り、突出した端でタブを仮留めする。",
        (
            label(180, 20, "板を上から見た配置例")
            + rect(84, 31, 192, 122)
            + rect(19, 72, 322, 43, CONCRETE, GRAY)
            + rect(40, 56, 44, 75, AMBER, ORANGE)
            + rect(276, 56, 44, 75, AMBER, ORANGE)
            + rect(84, 72, 192, 43)
            + path("M40 94H320", BLUE, 6)
            + label(180, 57, "フランジ母材")
            + label(180, 142, "フランジ母材")
            + dot(38, 85, 5, ORANGE, ORANGE)
            + dot(322, 85, 5, ORANGE, ORANGE)
            + label(52, 46, "タブ", ORANGE)
            + label(302, 46, "タブ", ORANGE)
            + path("M19 116L19 168H69", GRAY)
            + label(136, 173, "下の裏当て金")
            + label(180, 198, "青は本溶接の線。丸がタブの仮留め位置", INK, 13)
        ),
    ),
    "return-length": (
        "まわし部分を含めた溶接線の始点と終点から6mmずつ除く。同じ線の途中の角で追加の控除はしない。",
        (
            label(180, 21, "まわし部分を含む全長 132 mm の例")
            + rect(66, 66, 228, 73)
            + path("M63 96V63H297V96", ORANGE, 6)
            + path("M63 96V112M297 96V112", RED, 6)
            + label(180, 109, "有効 120 mm", ORANGE)
            + label(31, 132, "6 mm", RED)
            + label(329, 132, "6 mm", RED)
            + path("M33 118L60 106M327 118L300 106", RED)
            + label(180, 186, "132 − 6 − 6 ＝ 120 mm")
        ),
    ),
    "built-h-weld": (
        "H形鋼の上下フランジと中央ウェブの四隅。部材の長さ方向に続くすみ肉溶接で板を組み立てる。",
        (
            compare(
                "梁端から見る",
                "横から見る",
                section()
                + path(
                    "M77 21h-11l11 11ZM83 21h11L83 32ZM77 89h-11l11 -11ZM83 89h11l-11 -11Z", ORANGE, 2, AMBER
                ),
                rect(9, 18, 142, 74, CONCRETE)
                + path("M5 15H155M5 95H155", INK, 7)
                + path("M9 22H151M9 88H151", ORANGE, 4)
                + arrow(29, 55, 131, 55),
                "ウェブの両側",
                "長手に連続",
                "梁端で柱につなぐ場所とは区別する",
            )
        ),
    ),
    "partial-load": (
        "部分溶込み溶接。溶接線に沿うせん断と、直角に引いて未溶込み部を開く場合を比較する。",
        (
            compare(
                "溶接線に沿うせん断",
                "溶接線直角の引張",
                rect(20, 11, 120, 88)
                + rect(72, 11, 16, 88, AMBER, ORANGE)
                + arrow(49, 17, 49, 91, BLUE)
                + arrow(111, 91, 111, 17, BLUE),
                partial() + pull(57) + dot(80, 64, 4, RED, RED),
                "上から見るとずれる",
                "断面の奥が開く",
                "赤は未溶込み部とその先端。左は静的な場合",
            )
        ),
    ),
    "fillet-reinforcement": (
        "直角を挟む二辺は同じ長さ。根元から基準三角形の斜辺へ直角に引いた距離を使い、外側に膨らんだ余盛は除く。",
        (
            rect(52, 22, 22, 131)
            + rect(52, 153, 250, 21)
            + path("M74 33Q176 54 194 153H74Z", ORANGE, 2, AMBER)
            + path("M74 33L194 153H74Z", INK, 2, CONCRETE)
            + path("M74 153L134 93", BLUE, 4)
            + path("M126 101l8 8 8 -8", BLUE)
            + label(242, 47, "余盛を除く", ORANGE)
            + arrow(207, 52, 148, 90, ORANGE)
            + label(249, 111, "4.2 mm", BLUE)
            + path("M115 116H212", BLUE, 1.4)
            + label(180, 198, "サイズ 6 mm × 0.7 ＝ 4.2 mm")
        ),
    ),
    "bevel-angle": (
        "開先深さ10mmの例。被覆アーク溶接で50度は底の3mmを引く。60度はこの控除の対象外。",
        (
            compare(
                "50° の場合",
                "60° ちょうど",
                groove(50),
                groove(60),
                "10 − 3 ＝ 7 mm",
                "この控除はなし",
                "被覆アーク溶接の例。赤が底の 3 mm",
            )
        ),
    ),
    "slag-inclusion": (
        "前の層の表面に残った固形のスラグは、次の溶接で覆うと内部に取り残される。丸い気孔との違いを示す。",
        (
            compare(
                "次の層を置く前",
                "残したまま重ねた例",
                rect(10, 59, 140, 37, AMBER, ORANGE)
                + path("M32 59l18 -7 19 6Z", INK, 2, INK)
                + arrow(78, 22, 55, 51)
                + label(76, 16, "スラグ"),
                rect(10, 59, 140, 37, AMBER, ORANGE)
                + rect(10, 21, 140, 37, AMBER, ORANGE)
                + path("M32 59l18 -7 19 6Z", INK, 2, INK)
                + dot(116, 40, 9, PAPER)
                + arrow(84, 7, 111, 32)
                + label(65, 12, "気孔"),
                "表面で取り除ける",
                "固形物が内部に残る",
                "断面の黒い部分がスラグ。白い丸は比較用の気孔",
            )
        ),
    ),
    "pit-groove": (
        "上から見て溶接の縁の母材に沿って走るアンダーカットと、溶接金属に点状に開くピットを比較。",
        (
            compare(
                "アンダーカット",
                "ピット",
                rect(9, 13, 142, 81)
                + rect(9, 39, 142, 31, AMBER, ORANGE)
                + path("M20 35H137", RED, 5)
                + arrow(80, 1, 80, 30, RED),
                rect(9, 13, 142, 81)
                + rect(9, 39, 142, 31, AMBER, ORANGE)
                + dot(83, 55, 6, INK)
                + arrow(80, 1, 83, 47, RED),
                "母材側に沿う溝",
                "溶接表面の穴",
                "上から見た形。中央の帯が溶接金属",
            )
        ),
    ),
    "ultrasonic-echo": (
        "滑らかな表面の下に未溶込み部が残る例。探触子から超音波を入れ、内部の境界で反射して戻る信号を調べる。",
        (
            label(180, 21, "突合せ溶接の断面")
            + rect(19, 78, 322, 79)
            + path("M176 78L213 157H221L258 78Z", ORANGE, 2, AMBER)
            + rect(59, 44, 62, 33, GRAY)
            + label(90, 66, "探触子", PAPER)
            + path("M217 123V157", RED, 5)
            + arrow(94, 79, 212, 149, BLUE)
            + arrow(202, 149, 80, 79, ORANGE)
            + label(243, 54, "表面は連続")
            + label(282, 123, "未溶込み", RED)
            + arrow(270, 130, 222, 141, RED)
            + label(180, 191, "青は入射、橙は反射して戻る経路の模式図")
        ),
    ),
    "interpass-temperature": (
        "最初の溶接前に予熱下限を確認。溶接ごとに上がる温度が次の開始前に上限以下まで下がったか確認。予熱指定が続く場合は下限も見る。",
        (thermal_history()),
    ),
    "weld-passes": (
        "開先を深さ方向に何回かに分けて埋める多パス溶接と、長さ方向に間隔をあける断続溶接の違い。",
        (
            compare(
                "断面を切って見る",
                "長手を上から見る",
                rect(10, 12, 140, 84)
                + path("M23 12L66 96H94L137 12Z", ORANGE, 2, AMBER)
                + path("M52 68H108M38 40H122", ORANGE)
                + label(80, 87, "1")
                + label(80, 60, "2")
                + label(80, 32, "3"),
                rect(6, 18, 148, 77)
                + path("M6 57H154", INK, 1)
                + path("M6 57h37M61 57h37M116 57h37", ORANGE, 9),
                "3回重ねる例",
                "途中に間をあける",
                "左が多パス溶接、右は断続溶接",
            )
        ),
    ),
    "weld-distortion": (
        "溶接部付近だけが膨らみ、冷えると表面に近い側ほど大きく縮んで板が折れるように反る例。",
        (
            compare(
                "片面を溶接中",
                "冷却した後",
                seam() + arrow(8, 20, 54, 20, RED) + arrow(152, 20, 106, 20, RED),
                guide("M8 39H152M8 80H152")
                + path("M10 14L80 40L150 14V54L80 80L10 54Z", INK, 2, PLATE)
                + path("M68 35L80 80L92 35Z", ORANGE, 2, AMBER)
                + arrow(10, 50, 10, 11, BLUE)
                + arrow(150, 50, 150, 11, BLUE),
                "周囲が膨張を抑える",
                "両側が上へ反る",
                "破線は加熱前の位置。角変形を拡大した一例",
            )
        ),
    ),
    "residual-stress": (
        "熱を受けた区間が自由に縮む場合と、周囲に拘束され、冷えた後も内部の引張と圧縮が釣り合う場合。",
        (
            compare(
                "自由に縮む",
                "周囲が縮みを止める",
                guide("M10 34H150V76H10Z")
                + rect(32, 34, 96, 42, AMBER, ORANGE)
                + arrow(10, 18, 31, 18)
                + arrow(150, 18, 129, 18),
                rect(10, 10, 140, 89)
                + rect(10, 40, 140, 29, AMBER, ORANGE)
                + pull(55, 54, 106)
                + pull(24, 48, 112, inward=True)
                + pull(86, 48, 112, inward=True),
                "長さが変わる",
                "内部に力が残る",
                "中央は引張、周囲は圧縮となる例。変形は誇張",
            )
        ),
    ),
    "sequence-friction": (
        "先に本締めすれば密着した面を確保できる。先に溶接した場合は熱による変形で密着が妨げられるおそれがある。",
        (
            compare(
                "本締め → 溶接",
                "溶接 → 本締め",
                joint() + path("M108 42v13h13Z", ORANGE, 2, AMBER) + path("M52 55H73M87 55H108", BLUE, 4),
                rect(52, 55, 92, 20)
                + path("M15 18L108 35V55L15 38Z", INK, 2, PLATE)
                + path("M108 42v13h13Z", ORANGE, 2, AMBER)
                + arrow(34, 84, 69, 50, RED),
                "面が先に密着",
                "溶接で反るおそれ",
                "右は締める前の変形例。橙はすみ肉溶接",
            )
        ),
    ),
    "weld-sharing": (
        "許容耐力が80kNと40kNなら負担比は2対1。90kNを三等分し二つ分と一つ分に配る。",
        (
            label(180, 22, "許容耐力　突合せ 80 kN　すみ肉 40 kN")
            + label(180, 56, "伝える力 90 kN")
            + "".join(
                rect(x, 71, 90, 35, AMBER if x < 220 else PLATE) + label(x + 45, 94, "30 kN")
                for x in [45, 135, 225]
            )
            + path("M45 116v8H225v-8M230 116v8H315v-8", INK)
            + label(135, 147, "突合せ 60 kN", ORANGE)
            + label(271, 147, "すみ肉 30 kN")
            + label(180, 191, "同じ 30 kN を 2 個分と 1 個分に分ける")
        ),
    ),
    "bolt-clearance": (
        "同じ小さなずれで比較。溶接金属はすでに力を伝える一方、普通ボルトではまだ孔壁が軸を押していない。",
        (
            compare(
                "つながった溶接部",
                "普通ボルトの孔",
                seam() + pull(60, 42, 118),
                rect(14, 11, 132, 90)
                + dot(80, 56, 36, PAPER)
                + dot(73, 56, 23, GRAY)
                + arrow(138, 31, 106, 49, ORANGE)
                + label(122, 16, "すき間", ORANGE),
                "すぐ力を受ける",
                "まだ孔壁に当たらない",
                "同じ小さなずれの段階。右はすき間を拡大",
            )
        ),
    ),
    "existing-load": (
        "同じ向きに引く。補強前からの力を既存のリベットが受け続ける。荷重を除かずに行う補強では、後から増えた分を新たな溶接に渡す。",
        (
            compare(
                "補強する前",
                "荷重を残して増築",
                rivets(),
                rivets()
                + path("M28 18H132M28 90H132", ORANGE, 5)
                + "".join(arrow(26, y, 3, y, ORANGE) + arrow(134, y, 157, y, ORANGE) for y in (33, 75)),
                "既存のリベット",
                "周囲に溶接を追加",
                "青は元からの引張力、橙は増築で増える分",
            )
        ),
    ),
}
