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
