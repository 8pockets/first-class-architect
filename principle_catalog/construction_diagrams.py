"""Original construction details and elapsed-time diagrams for answer cards."""


def _label(x: int, y: int, text: str) -> str:
    return f'<text x="{x}" y="{y}" text-anchor="middle">{text}</text>'


def _block(x: int, y: int, width: int, height: int, fill: str) -> str:
    return (f'<rect x="{x}" y="{y}" width="{width}" height="{height}" '
            f'fill="{fill}" stroke="#405673" rx="2"/>')


def _float_bar(free: bool) -> str:
    end = 7 if free else 9
    return (
        _label(180, 30, "後続が始まる最早時刻" if free else "工期を守れる終了の限度")
        + _block(32, 70, 168, 45, "#c7e3ff")
        + _block(200, 70, 42 * (end - 6), 45, "#ffdc9c")
        + _label(116, 98, "作業 4日")
        + _label(200 + 21 * (end - 6), 98, f"{end - 6}日")
        + "".join(_label(32 + 42 * (day - 2), 139, f"{day}日") for day in (2, 6, end))
        + f'<path d="M180 38L{32 + 42 * (end - 2)} 65" stroke="#a74a00" stroke-width="2"/>'
        + _label(180, 182, "自由に使える余裕 ＝ 7 − 6" if free else "工期までの余裕 ＝ 9 − 6")
    )


def _window() -> str:
    return "".join(
        _label(180, y - 12, caption)
        + "".join(_block(20 + 40 * n, y, 37, 39, "#b8dbff") for n in (0, 1, 2, 5, 6, 7))
        + (_block(140, y, 16, 39, "#ffd7a3") if y == 43 else "")
        + _block(140 + offset, y - 4, 77 - offset, 47, "#e4ecf6")
        + _label(178 + offset // 2, y + 25, "窓")
        for y, offset, caption in [(43, 20, "窓際に細いタイルが残る"), (143, 0, "目地の位置に窓の端を合わせる")]
    )


CONSTRUCTION_DIAGRAMS = {
    "construction-duct": (
        "断面の例。梁とダクトがぶつかる案と、梁の下にダクトを通す案。",
        _label(89, 28, "調整前") + _label(270, 28, "高さを調整")
        + "".join(_block(x, 45, 70, 78, "#d3dce7") + _label(x + 35, 69, "梁") for x in [54, 235])
        + _block(15, 82, 148, 34, "#ffcda5") + _label(89, 104, "ダクトが干渉")
        + _block(195, 138, 148, 34, "#bcdeff") + _label(269, 160, "ダクト")
        + '<path d="M180 12V190M15 189H345" stroke="#51677f"/>'
        + _label(89, 167, "通せない") + _label(270, 205, "天井"),
    ),
    "construction-tile": (
        "窓左端に細い端物が残る例と、開口幅を調整し目地の位置にそろえた例。", _window(),
    ),
    "construction-shrink": (
        "乾燥収縮の例。早く補修しても、左右のコンクリートがさらに縮むとすき間が生じ得る。",
        _label(180, 23, "早い段階で補修")
        + _block(39, 37, 132, 48, "#d7e1ee") + _block(171, 37, 18, 48, "#ffcf82")
        + _block(189, 37, 132, 48, "#d7e1ee") + _label(104, 66, "壁") + _label(255, 66, "壁")
        + _label(180, 115, "さらに乾燥して収縮")
        + _block(39, 130, 119, 48, "#d7e1ee") + _block(158, 130, 18, 48, "#ffcf82")
        + _block(202, 130, 119, 48, "#d7e1ee")
        + '<path d="M132 154H63l12 -9m-12 9l12 9M225 154H294l-12 -9m12 9l-12 9" stroke="#1565a7" stroke-width="3" fill="none"/>'
        + _label(189, 199, "再びすき間ができる例"),
    ),
    "construction-dummy": (
        "アが終わればウに進める。エにはアとイの終了が必要で、上から下へ0日のダミーを入れる。",
        '<path d="M44 101L158 50M44 109L158 160M198 44H309M198 166H309" stroke="#2267a1" stroke-width="2" fill="none"/>'
        '<path d="M158 50l-12 -1 5 10ZM158 160l-12 1 5 -10ZM309 44l-10 -5v10ZM309 166l-10 -5v10Z" fill="#2267a1"/>'
        '<path d="M178 63V146" stroke="#a74a00" stroke-width="2" stroke-dasharray="5 4"/>'
        '<path d="M178 147l-6 -12h12Z" fill="#a74a00"/>'
        + "".join(f'<circle cx="{x}" cy="{y}" r="18" fill="white" stroke="#405673"/>' + _label(x, y + 5, str(i))
                  for i, (x, y) in enumerate([(26, 105), (178, 44), (178, 166), (328, 44), (328, 166)], 1))
        + _label(87, 59, "ア") + _label(87, 162, "イ") + _label(251, 30, "ウ") + _label(251, 153, "エ")
        + _label(247, 110, "ダミー 0日") + _label(180, 203, "エはアとイの完了を待つ"),
    ),
    "construction-critical": (
        "北側は11日、南側は8日。3日の待ち時間の後、同時に引渡しできる。",
        _label(80, 34, "北側") + _block(40, 45, 275, 36, "#ffc981") + _label(178, 69, "11日")
        + _label(80, 113, "南側") + _block(40, 124, 200, 36, "#bfddff") + _label(140, 148, "8日")
        + _block(240, 124, 75, 36, "#fff") + _label(277, 148, "待ち3日")
        + '<path d="M315 29V178" stroke="#a74a00" stroke-dasharray="5 3" stroke-width="2"/>'
        + _label(40, 193, "開始") + _label(279, 193, "引渡し"),
    ),
    "construction-total": ("2日から4日作業して6日。終了の限度9日まで3日の余裕。", _float_bar(False)),
    "construction-free": ("6日に終わってから後続の最早開始7日までの余裕は1日。", _float_bar(True)),
    "construction-split": (
        "工期を守れる4日のうち、1日は後続に影響せず、3日は後続の開始を動かす。",
        _label(180, 34, "全体の余裕 4日")
        + '<path d="M32 64V50H328V64" fill="none" stroke="#405673" stroke-width="2"/>'
        + _block(32, 75, 74, 52, "#bce6d7") + _label(69, 107, "1日")
        + _block(106, 75, 222, 52, "#ffdb9a") + _label(217, 107, "3日")
        + _label(69, 155, "後続に") + _label(69, 176, "影響なし")
        + _label(217, 155, "後続の最早開始が") + _label(217, 176, "遅くなる部分"),
    ),
}

# Construction site management. These illustrations appear after the learner answers.
_BLUE = "#c7e3ff"
_AMBER = "#ffdb9e"
_GRAY = "#d4dfeb"


def _line(path: str, color: str = "#51677f") -> str:
    return f'<path d="{path}" fill="none" stroke="{color}" stroke-width="2"/>'


def _stack(x: int, y: int, width: int, thickness: int, count: int) -> str:
    return "".join(_block(x, y - n * thickness, width, thickness, _BLUE) for n in range(1, count + 1))


def _rolls() -> str:
    return (
        _label(91, 24, "ルーフィング・壁紙") + _label(266, 24, "ロールカーペット")
        + _block(62, 56, 58, 104, _BLUE)
        + '<ellipse cx="91" cy="56" rx="29" ry="9" stroke="#405673" fill="#fff"/>'
        + '<ellipse cx="91" cy="56" rx="9" ry="4" stroke="#405673" fill="#d4dfeb"/>'
        + "".join(
            f'<circle cx="{x}" cy="{y}" r="22" fill="#ffdb9e" stroke="#405673"/>'
            f'<circle cx="{x}" cy="{y}" r="7" fill="#fff" stroke="#405673"/>'
            for row in range(3) for i in range(3 - row)
            for x, y in [(222 + i * 44 + row * 22, 138 - row * 38)]
        )
        + _line("M21 161H337M177 35V161")
        + _label(91, 188, "立てる") + _label(266, 188, "横にして俵積み")
    )


SITE_DIAGRAMS = {
    "construction-roles": (
        "元請の統括安全衛生責任者が元方安全衛生管理者を指揮。下請の安全衛生責任者と連絡する。",
        _block(83, 9, 194, 50, _GRAY) + _label(180, 29, "元請・現場全体")
        + _label(180, 49, "統括安全衛生責任者")
        + _line("M180 59V78H88V124l-5 -8m5 8l5 -8M180 78H272V124m-5 -8l5 8 5 -8M264 86l8 -8 8 8")
        + _label(56, 108, "指揮") + _label(304, 108, "連絡")
        + _block(6, 128, 165, 65, _BLUE) + _block(189, 128, 165, 65, _AMBER)
        + _label(88, 154, "元方安全衛生管理者") + _label(272, 154, "安全衛生責任者")
        + _label(88, 178, "元請の技術管理") + _label(272, 178, "下請各社の窓口"),
    ),
    "construction-dig": (
        "根切りの断面。地表から底までの鉛直距離が2m。底の幅は選任基準ではない。",
        _label(180, 23, "根切りの断面") + _label(55, 52, "地表")
        + '<path d="M14 62H98L142 162H320V62H348V196H14Z" fill="#f5e1bd" stroke="#806447"/>'
        + _line("M102 62H214M195 62V162M187 72L195 62 203 72M187 152L195 162 203 152", "#a34b09")
        + _label(253, 111, "高さ 2m") + _label(234, 184, "掘削底"),
    ),
    "construction-strut": (
        "上から見た土止め。壁に沿う腹起こしを、壁と壁の間の切りばりで支える。",
        _label(180, 21, "土止めを上から見る")
        + "".join(_block(x, 37, 15, 128, _GRAY) for x in (30, 315))
        + "".join(_block(x, 37, 16, 128, _AMBER) for x in (45, 299))
        + "".join(_block(61, y, 238, 16, _BLUE) for y in (56, 128))
        + _line("M180 75V89M54 150L93 173M305 150L268 173")
        + _label(180, 106, "切りばり") + _label(96, 192, "腹起こし") + _label(260, 192, "腹起こし"),
    ),
    "construction-sling": (
        "玉掛け用ワイヤロープ1本にかかる張力は最大15kN。切断荷重90kNとの比は6。",
        _line("M127 18V36Q113 64 98 39M115 45L39 133M115 45L191 133")
        + _line("M39 133L115 45M66 100L92 70l-13 5M92 70L90 84", "#b54d00")
        + _label(50, 58, "15kN") + _block(19, 133, 192, 44, _GRAY) + _label(115, 161, "荷")
        + _label(269, 59, "1本の最大荷重") + _label(269, 84, "15kN")
        + _label(269, 122, "切断荷重") + _label(269, 147, "90kN") + _label(263, 189, "90 ÷ 15 ＝ 6"),
    ),
    "construction-assist": (
        "専任特例2号。監理技術者が2現場を兼任し、補佐は各現場に専任する。",
        _block(75, 15, 210, 43, _BLUE) + _label(180, 42, "監理技術者 1人")
        + _line("M180 58V84H93V108M180 84H267V108")
        + "".join(_block(x - 75, 108, 150, 78, _AMBER) + _label(x, 135, "現場" + name)
                  + _label(x, 165, "補佐が専任") for x, name in [(93, "Ａ"), (267, "Ｂ")]),
    ),
    "construction-route": (
        "監理者が建築主へ矛盾を報告。必要に応じ、建築主を通して設計者に確認する。",
        _block(88, 9, 184, 32, _BLUE) + _label(180, 31, "工事監理者")
        + _line("M180 41V87l-5 -8m5 8l5 -8M180 121V167l-5 -8m5 8l5 -8")
        + _label(112, 68, "矛盾を報告")
        + _block(88, 89, 184, 32, _AMBER) + _label(180, 110, "建築主")
        + _label(258, 148, "必要なら確認")
        + _block(88, 169, 184, 32, _GRAY) + _label(180, 191, "設計者"),
    ),
    "construction-burial": (
        "床スラブの断面。打込み前には配管を撮影できるが、打込み後は表面から見えない。",
        _label(89, 30, "打込み前") + _label(271, 30, "打込み後")
        + _block(195, 75, 150, 65, _GRAY)
        + "".join(_block(x, 140, 150, 12, _AMBER)
                  + _block(x + 18, 97, 114, 25, _BLUE) + _label(x + 75, 115, "配管") for x in (15, 195))
        + _line("M89 47V88l-6 -9m6 9l6 -9M270 47V70M259 60L281 79M281 60L259 79", "#ad5100")
        + _label(89, 187, "上から撮影できる") + _label(270, 187, "コンクリートで隠れる"),
    ),
    "construction-pile": (
        "既製杭の例外的な2段仮置き。枕木の上下をそろえ、くさびで転がりを防ぐ。",
        _label(180, 22, "やむを得ず積む場合の側面")
        + "".join(_block(26, y, 308, 36, _GRAY) + _label(180, y + 24, "同径の杭")
                  + "".join(_block(x, y + 36, 31, 18, _AMBER) for x in (73, 256)) for y in (39, 93))
        + _line("M12 148H348M88 150L121 168M271 150L238 168")
        + _label(180, 181, "枕木をそろえる") + _label(180, 202, "横への転がりはくさびで止める"),
    ),
    "construction-sl": (
        "地盤が沈下する際に杭が下へ引かれるのを、表面のすべり層で軽減する。",
        _block(23, 58, 134, 126, "#f5e1bd") + _block(157, 12, 58, 185, _GRAY)
        + _block(142, 58, 15, 126, _AMBER) + _label(186, 111, "杭")
        + _label(82, 88, "周囲の地盤") + _line("M82 99V157l-8 -10m8 10l8 -10", "#ad5100")
        + _line("M149 66L236 37H315") + _label(283, 28, "すべり層")
        + _label(282, 109, "下に引く力を") + _label(282, 132, "小さくする"),
    ),
    "construction-form": (
        "せき板の試験断面。セメントペーストをはがして木に触れていた側の硬化を確認する。",
        _label(180, 29, "試験中の断面") + _label(180, 62, "空気に触れる面")
        + _block(50, 72, 260, 34, _GRAY) + _label(180, 95, "セメントペースト")
        + _block(25, 108, 310, 34, _AMBER) + _label(180, 132, "木製せき板")
        + _line("M50 106H310L344 106V162H278", "#b94a0a")
        + _label(180, 168, "ここが接触面") + _label(180, 196, "はがした後、板に触れた側を確認"),
    ),
    "construction-rolls": (
        "ルーフィングや壁紙は立てて置く。ロールカーペットは横にして俵積み。", _rolls(),
    ),
    "construction-lap": (
        "砂付きルーフィングを立て、上端のラップ部を床や上段の重さから守る。",
        _block(54, 46, 91, 126, _BLUE) + _block(54, 46, 91, 30, _AMBER)
        + '<ellipse cx="99.5" cy="46" rx="45.5" ry="12" fill="white" stroke="#405673"/>'
        + '<ellipse cx="99.5" cy="46" rx="11" ry="4" fill="#d4dfeb" stroke="#405673"/>'
        + _line("M14 173H343M124 65H192")
        + _label(263, 70, "ラップ部を上へ") + _label(256, 115, "上に重ねず") + _label(256, 137, "一段で立てる"),
    ),
    "construction-foam": (
        "断熱材の断面。両端だけで支えると中央がたわむ。平らな面で水平に受ける。",
        _label(180, 23, "両端だけで支えた例")
        + _block(30, 58, 70, 27, _GRAY) + _block(260, 58, 70, 27, _GRAY)
        + '<path d="M30 42Q180 70 330 42V54Q180 82 30 54Z" fill="#ffdb9e" stroke="#405673"/>'
        + _label(180, 112, "平らな敷台で受ける") + _stack(30, 171, 300, 15, 3)
        + _block(30, 171, 300, 18, _GRAY),
    ),
    "construction-cover": (
        "断熱材を屋外に置く場合の断面例。日射を反射する淡い覆いの下に通気のすき間を設ける。",
        _label(180, 25, "淡い色の覆い")
        + '<path d="M18 78L29 44H331L342 78" fill="#fff9dc" stroke="#9d681c" stroke-width="4"/>'
        + _line("M57 79H294l-10 -5m10 5l-10 5", "#1869a2") + _label(180, 69, "風の通り道")
        + _stack(54, 162, 252, 21, 3) + _block(38, 162, 284, 15, _GRAY)
        + _label(180, 197, "覆いを断熱材に密着させない"),
    ),
    "construction-heat": (
        "油の酸化で発生した熱が、重なった布の内側にたまる過程。",
        _label(180, 23, "油の付いた布が重なる")
        + "".join(_block(52, y, 256, 22, _GRAY) for y in (51, 75, 99, 123))
        + '<ellipse cx="180" cy="98" rx="71" ry="31" fill="#ffc181" stroke="#a45114"/>'
        + _label(180, 104, "熱がこもる") + _line("M16 98H94l-8 -5m8 5l-8 5M344 98H266l8 -5m-8 5l8 5")
        + _label(180, 183, "油が空気中の酸素と反応して発熱"),
    ),
    "construction-heights": (
        "積置き高さの比較。ALCは1段1m以下、総高さ2m以下。押出成形セメント板は1m以下。",
        _label(89, 26, "ALCパネル") + _label(267, 26, "押出成形セメント板")
        + _stack(23, 162, 74, 10, 5) + _stack(23, 103, 74, 10, 5)
        + _block(29, 103, 62, 9, _AMBER) + _stack(198, 162, 74, 10, 5)
        + _line("M10 163H349M104 53H118V162H104M279 112H293V162H279")
        + _label(146, 111, "2m") + _label(319, 142, "1m")
        + _label(90, 191, "2段の総高さ") + _label(266, 191, "積置き高さ"),
    ),
    "construction-sleepers": (
        "上の板を支える台木は下の台木の真上に。中央だけ高い3点支持では荷重が偏る。",
        _label(180, 23, "台木は上下をそろえる")
        + "".join(_block(27, y, 306, 16, _BLUE)
                  + "".join(_block(x, y + 16, 28, 15, _AMBER) for x in (74, 258)) for y in (34, 65))
        + _line("M15 96H345") + _label(180, 122, "中央の台木が高いと負担が集中")
        + _block(27, 144, 306, 16, _GRAY)
        + _block(74, 174, 28, 16, _AMBER) + _block(258, 174, 28, 16, _AMBER)
        + _block(166, 160, 28, 30, "#ffb279") + _line("M15 190H345M180 128V144l-6 -7m6 7l6 -7", "#a94d00"),
    ),
    "construction-pieces": (
        "プレキャスト部材の仮置きの目安。平板6枚程度、柱は2段まで。台木は同じ線上にそろえる。",
        _label(90, 25, "平板") + _label(269, 25, "柱部材")
        + "".join(_block(x, 157 - n * (h + 8) - h, w, h, _BLUE)
                  + "".join(_block(x + off, 157 - n * (h + 8), 14, 8, _AMBER) for off in (12, w - 26))
                  for x, w, h, count in [(15, 150, 11, 6), (230, 78, 49, 2)] for n in range(count))
        + _line("M10 165H350") + _label(90, 190, "6枚程度") + _label(269, 190, "2段まで"),
    ),
    "construction-balcony": (
        "張出し床板の断面。壁の位置から台木を内側へ移すと張出しが長くなる。左端がバルコニー。",
        _label(69, 22, "バルコニー側") + _label(242, 22, "設置後の壁位置")
        + _line("M162 25L106 44M299 25L298 44") + _block(24, 44, 312, 19, _BLUE)
        + "".join(_block(x, 63, 22, 29, _GRAY) for x in [95, 287])
        + _label(180, 115, "左の台木を内側へずらした例")
        + _block(24, 130, 312, 19, _GRAY) + _block(165, 149, 22, 21, _AMBER)
        + _block(287, 149, 22, 21, _AMBER) + _line("M24 157V174H165V157", "#a04b0d")
        + _label(108, 196, "張出しが長くなる"),
    ),
    "construction-pipes": (
        "井げた積みの端面。管を交互に直交させ、呼び径150mm以下は積上げ1.5m以下。",
        _label(180, 24, "呼び径 150mm以下の硬質塩ビ管")
        + "".join(_block(29, y, 198, 27, _BLUE)
                  + "".join(f'<circle cx="{x}" cy="{y + 41}" r="13" fill="white" stroke="#405673" stroke-width="2"/>'
                            for x in range(44, 222, 28)) for y in (47, 103))
        + _block(22, 159, 213, 16, _AMBER) + _line("M240 47H254V158H240") + _label(305, 106, "1.5m以下")
        + _label(180, 198, "角材の上で段ごとに向きを変える"),
    ),
}
