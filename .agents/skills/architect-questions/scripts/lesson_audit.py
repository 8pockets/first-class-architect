#!/usr/bin/env python3
"""解説監査表の記録を問題単位で集計する。所見の正しさは確認者が判断する。"""
import argparse
from collections import Counter
from pathlib import Path
import re


ANSWER_COLUMNS = ("固定条件と問う量", "Aの判定と理由", "Bの判定と理由", "境界・反例と検算", "原典照合と採否")
CHECKS = ("イメージ", "因果関係", "専門用語", "図解", "誤解の解消", "応用", "正確性", "実画面")
NOTES = ("疑問と直感", "なぜそうなるか・説明の抜け", "反例と成立条件", "出典の位置", "修正と再確認")
VERDICTS = ("未点検", "根拠確認待ち", "要修正", "合格")


def table(columns, rows):
    return "\n".join([
        "| 問題番号 | " + " | ".join(columns) + " |",
        "|" + "---|" * (len(columns) + 1),
        *("| " + " | ".join(row) + " |" for row in rows),
    ])


def lesson_checks(numbers):
    def blank(columns):
        return table(columns, ([number] + [""] * len(columns) for number in numbers))

    return "\n\n".join([
        "# 作問者用の解説監査表",
        "両肢の再判定後に、各欄に記号（○・×・？・対象外）、空白、その問で確かめたことを書く。"
        "実画面は表示条件と観察結果を記す。空欄・記号のみは確認不足。総合判定は lesson_audit.py で集計する。",
        blank(CHECKS),
        "## 判定の根拠と再確認",
        blank(NOTES),
    ]) + "\n"


def read_table(lines, columns, numbers):
    def cells(line):
        return tuple(cell.strip() for cell in line[1:-1].split("|"))

    header = ("問題番号", *columns)
    if (len(lines) < 2 or cells(lines[0]) != header or cells(lines[1]) != ("---",) * len(header)
            or any(not line.endswith("|") or len(cells(line)) != len(header) for line in lines)):
        raise ValueError(f"「{columns[0]}」から始まる表の見出し・列数を確認してください")
    rows = [cells(line) for line in lines[2:]]
    if [row[0] for row in rows] != numbers:
        raise ValueError(f"「{columns[0]}」の表で対象の問題番号・件数・順番が questions.md と異なります")
    return [row[1:] for row in rows]


def summarize(questions, checks):
    numbers = re.findall(r"^## (.+)$", questions, re.M)
    if not numbers or len(set(numbers)) != len(numbers):
        raise ValueError("questions.md の対象が空か、問題番号が重複しています")
    tables = [block.splitlines() for block in checks.strip().split("\n\n") if block.startswith("|")]
    if len(tables) != 2:
        raise ValueError("lesson-checks.md の2表を確認してください")
    assessments = read_table(tables[0], CHECKS, numbers)
    notes = read_table(tables[1], NOTES, numbers)
    counts, rows, seen = Counter(), [], {}
    for number, assessment, note in zip(numbers, assessments, notes, strict=True):
        marks, reasons, missing = [], [], []
        for name, cell in zip(CHECKS, assessment, strict=True):
            parts = cell.split(maxsplit=1)
            mark = parts[0] if parts else ""
            if mark not in ("", "○", "×", "？", "対象外"):
                raise ValueError(f"{number} {name} の記号と所見を空白で区切ってください")
            if mark == "対象外" and name in ("正確性", "実画面"):
                raise ValueError(f"{number} {name} は対象外にできません")
            if len(parts) < 2:
                missing.append(name)
            else:
                reasons.append(parts[1])
            marks.append(mark)
        # 同じ所見の一括転記をそのまま個別点検の証跡にしない。
        if not missing:
            evidence = tuple(reasons[:-1])  # 画面条件だけを変えても7項目の所見は同じ
            if len(set(evidence)) == 1:
                raise ValueError(f"{number} 7項目の所見が重複しています。各項目を再確認してください")
            if evidence in seen:
                raise ValueError(f"{seen[evidence]} と {number} の7項目の所見が重複しています")
            seen[evidence] = number
        missing.extend(name for name, value in zip(NOTES[:-1], note[:-1], strict=True) if not value)
        if "？" in marks:
            verdict = "根拠確認待ち"
        elif "×" in marks:
            verdict = "要修正"
        elif missing:
            verdict = "未点検"
        else:
            verdict = "合格"
        counts[verdict] += 1
        rows.append([number, *marks, verdict, "、".join(missing)])
    summary = "、".join(f"{name} {counts[name]}問" for name in VERDICTS)
    report = table((*CHECKS, "総合判定", "不足している記録"), rows)
    return f"# 解説監査の集計\n\n対象 {len(numbers)}問。{summary}。\n\n{report}\n", counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="review.py の --blind または --draft の出力先")
    folder = parser.parse_args().directory
    try:
        report, counts = summarize((folder / "questions.md").read_text(encoding="utf-8"),
                                   (folder / "lesson-checks.md").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(report, end="")
    if any(counts[status] for status in VERDICTS if status != "合格"):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
