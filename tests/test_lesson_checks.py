"""Exercise the authoring skill with actual chapter exports and local edits."""
import json
import runpy
import sys
from pathlib import Path

import pytest

from principle_catalog import catalog, chapters
from principle_catalog.question_sheet import export_question_sheet


@pytest.fixture(scope="module")
def books():
    steel = catalog.load_catalog()
    extra = chapters.load_chapters(steel.taxonomy.display_schema)
    sheets = {key: json.dumps(export_question_sheet(steel, key, "https://preview.invalid/"))
              for key in ("steel", "rc")}
    return steel, extra, sheets


@pytest.fixture
def check(books, tmp_path, monkeypatch, capsys):
    steel, extra, sheets = books
    monkeypatch.setattr(catalog, "load_catalog", lambda: steel)
    monkeypatch.setattr(chapters, "load_chapters", lambda schema: extra)
    monkeypatch.setattr(sys, "path", sys.path.copy())
    script = Path(".agents/skills/architect-questions/scripts/check_lessons.py")
    before, after = tmp_path / "before.json", tmp_path / "after.json"

    def run(chapter, edit, *flags):
        old, new = json.loads(sheets[chapter]), json.loads(sheets[chapter])
        edit(old["rows"], new["rows"])
        before.write_text(json.dumps(old))
        after.write_text(json.dumps(new))
        monkeypatch.setattr(sys, "argv", [str(script), "--chapter", chapter, "--before", str(before),
                                          "--after", str(after), *flags])
        runpy.run_path(str(script), run_name="__main__")
        return json.loads(capsys.readouterr().out)

    return run


def test_all_edited_lessons_are_checked_without_a_type_filter(check):
    def replace_all(old, new):
        for row in old:
            row[8] = "改訂前"

    rc = check("rc", replace_all)
    assert rc["changed"] == rc["lessons"] == 180
    assert rc["types"] == {"principle": 144, "rule": 36}
    assert rc == check("rc", replace_all, "--types", "principle", "rule")
    steel = check("steel", replace_all)
    assert steel["changed"] == steel["lessons"] == 311
    assert steel["types"] == {"principle": 104, "identification": 65, "rule": 142}


def test_partial_edits_include_source_changes_and_reject_missing_principle(check):
    def partial(old, new):
        old[0][8] = "旧解説"
        old[2][9] = "旧出典"

    result = check("rc", partial)
    assert result["changed"] == result["sources"] == 1
    assert result["types"] == {"principle": 1, "rule": 1}
    with pytest.raises(ValueError, match="変更対象"):
        check("rc", partial, "--types", "principle", "rule")

    def blank(old, new):
        new[0][8] = ""

    with pytest.raises(ValueError, match="RC-K7-BEAM-FLEXURE-SHEAR"):
        check("rc", blank)


def test_no_edits_and_strict_rules_scope(check, books):
    assert check("rc", lambda old, new: None)["lessons"] == 0
    rc = next(c for c in books[1] if c.id == "rc")
    rules = {p.id for p in rc.principles if p.type == "rule"}

    def rules_only(old, new):
        for row in old:
            if row[11].split("#")[1] in rules:
                row[8] = "旧解説"

    assert check("rc", rules_only, "--all-rules")["lessons"] == 36

    def extra_source(old, new):
        rules_only(old, new)
        new[0][9] = ""

    with pytest.raises(ValueError, match="対象外の出典"):
        check("rc", extra_source, "--all-rules")
    with pytest.raises(ValueError, match="出典が台帳と一致しません"):
        check("rc", extra_source)


@pytest.mark.parametrize("swap_bodies", [True, False])
def test_explanation_text_must_belong_to_its_heading_and_appear_in_order(check, swap_bodies):
    def edit(old, new):
        # Q003 is a rule. Keep every word in the cell.
        lines = new[2][8].splitlines()
        a, b = (next(i for i, line in enumerate(lines) if line.startswith(label))
                for label in ("答えの決め手：", "間違えやすい点："))
        if swap_bodies:
            first, second = (lines[i].split("：", 1) for i in (a, b))
            lines[a], lines[b] = first[0] + "：" + second[1], second[0] + "：" + first[1]
        else:
            lines[a], lines[b] = lines[b], lines[a]
        new[2][8] = "\n".join(lines)

    with pytest.raises(ValueError, match="RC-K7-BEAM-BAR-STRENGTH-ANCHORAGE-LENGTH"):
        check("rc", edit)
