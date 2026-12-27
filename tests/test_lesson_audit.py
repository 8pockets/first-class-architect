"""The author records observations. A generated blank or a sheet of checkmarks is never a pass."""
from pathlib import Path
import runpy
import subprocess
import sys

import pytest


SCRIPT = Path(".agents/skills/architect-questions/scripts/lesson_audit.py")
audit = runpy.run_path(str(SCRIPT))
QUESTIONS = "## K6-R3 Q024\n\n設問\n"
NUMBER = "K6-R3 Q024"
OBSERVATIONS = [
    "○ 鋼板の中央から両表面までの距離を比べる", "○ 厚いと中央の熱が逃げにくい",
    "○ Fが何の値かを冒頭で定義", "○ 断面を同じ向きで比較できる",
    "○ 断面全体の力と単位面積当たりの強さを区別", "○ 25mmと40mmなら同じ区分",
    "○ 表の区分と数値が一致", "○ 390pxで寸法線と凡例を読めた",
]
NOTES = ["厚い方が強いのでは", "中心の冷え方が変わる", "40mmちょうどまで同じ", "試験用資料 表1", ""]


def recorded(observations=OBSERVATIONS, notes=NOTES):
    blank = audit["lesson_checks"]([NUMBER])
    for cells in (observations, notes):
        blank = blank.replace(f"| {NUMBER} |" + "  |" * len(cells), "| " + " | ".join([NUMBER, *cells]) + " |")
    return blank


def test_only_explicit_observations_allow_a_pass(tmp_path):
    (tmp_path / "questions.md").write_text(QUESTIONS)
    for checks, code, expected in [
        (audit["lesson_checks"]([NUMBER]), 1, "未点検"),
        (recorded(["○"] * 8), 1, "未点検"),
        (recorded(), 0, "合格"),
        (recorded().replace("因果関係", "総合判定"), 2, "見出し"),
    ]:
        source = tmp_path / "lesson-checks.md"
        source.write_text(checks)
        result = subprocess.run([sys.executable, str(SCRIPT), str(tmp_path)], text=True, capture_output=True)
        assert result.returncode == code
        if code == 2:
            assert expected in result.stderr
        else:
            assert expected + " 1問" in result.stdout
        assert source.read_text() == checks


@pytest.mark.parametrize(("fields", "verdict"), [
    ({1: ""}, "未点検"), ({1: "○"}, "未点検"), ({3: "対象外"}, "未点検"),
    ({3: "対象外 表の1行の読み方だけを問う"}, "合格"),
    ({7: ""}, "未点検"), ({7: "× 拡大時に文字が見切れる"}, "要修正"),
    ({1: "× 冷え方と降伏点の間が抜ける"}, "要修正"),
    ({1: "× 説明不足", 6: "？ 適用年を照合中"}, "根拠確認待ち"),
])
def test_criteria_and_screen_evidence(fields, verdict):
    observations = OBSERVATIONS.copy()
    for index, value in fields.items():
        observations[index] = value
    report, counts = audit["summarize"](QUESTIONS, recorded(observations))
    assert counts == {verdict: 1}
    if verdict == "未点検":
        assert audit["CHECKS"][next(iter(fields))] in report.splitlines()[-1]


def test_source_counterexample_and_specific_judgments_required():
    for value in NOTES[:-1]:
        assert audit["summarize"](QUESTIONS, recorded().replace(value, ""))[1] == {"未点検": 1}
    with pytest.raises(ValueError, match="対象外"):
        audit["summarize"](QUESTIONS, recorded().replace(OBSERVATIONS[-1], "対象外 後日見る"))
    with pytest.raises(ValueError, match="重複"):
        audit["summarize"](QUESTIONS, recorded(["○ 確認済み"] * 8))
    with pytest.raises(ValueError, match="見出し"):
        audit["summarize"](QUESTIONS, recorded().replace("出典の位置", "メモ"))


def test_both_tables_cover_the_original_selection_once():
    questions = QUESTIONS + "## K7-R1 Q024\n"
    blank = audit["lesson_checks"]([NUMBER, "K7-R1 Q024"])
    assert audit["summarize"](questions, blank)[1] == {"未点検": 2}
    for invalid in (recorded(), blank.replace("K7-R1", "K6-R3", 1), blank.replace("K7-R1", "K6-R3")):
        with pytest.raises(ValueError, match="問題番号"):
            audit["summarize"](questions, invalid)
    copied = "\n".join(line + "\n" + line.replace("K6-R3", "K7-R1") if line.startswith(f"| {NUMBER} |")
                       else line for line in recorded().splitlines())
    with pytest.raises(ValueError, match="所見が重複"):
        audit["summarize"](questions, copied)
