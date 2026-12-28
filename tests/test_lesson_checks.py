"""Exercise the authoring skill with actual chapter exports and local edits."""
import json
import runpy
import subprocess
import sys
from pathlib import Path

import pytest

from principle_catalog import catalog, chapters
from principle_catalog.question_sheet import export_question_sheet


pytestmark = pytest.mark.fixed_catalog


@pytest.fixture(scope="module")
def books(catalog_source, extra_chapters):
    steel = catalog_source
    sheets = {key: json.dumps(export_question_sheet(steel, key, "https://preview.invalid/"))
              for key in ("steel", "rc")}
    return steel, extra_chapters, sheets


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


def test_all_edited_lessons_are_checked_without_a_type_filter(check, books):
    def replace_all(old, new):
        for row in old:
            row[8] = "改訂前"

    rc = check("rc", replace_all)
    legacy_rc = next(c for c in books[1] if c.id == "rc").question_edition == "K7-R1"
    assert rc["changed"] == rc["lessons"] == (180 if legacy_rc else 120)
    assert rc["types"] == ({"principle": 144, "rule": 36} if legacy_rc else {"principle": 101, "rule": 19})
    assert rc == check("rc", replace_all, "--types", "principle", "rule")
    steel = check("steel", replace_all)
    legacy = books[0].question_editions.current == "K6-R3"
    assert steel["changed"] == steel["lessons"] == (311 if legacy else 150)
    assert steel["types"] == (
        {"principle": 104, "identification": 65, "rule": 142} if legacy
        else {"principle": 65, "identification": 15, "rule": 70}
    )


def test_partial_edits_include_source_changes_and_reject_missing_principle(check):
    def partial(old, new):
        old[0][8] = "旧解説"
        rule = next(row for row in old if row[12] == "RC-K7-BEAM-BAR-STRENGTH-ANCHORAGE-LENGTH")
        rule[9] = "旧出典"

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
    sheet_only = check("rc", lambda old, new: None)
    assert sheet_only["lessons"] == 0 and sheet_only["visuals"] is None
    rc = next(c for c in books[1] if c.id == "rc")
    rules = {p.id for p in rc.principles if p.type == "rule"}

    def rules_only(old, new):
        for row in old:
            if row[11].split("#")[1] in rules:
                row[8] = "旧解説"

    assert check("rc", rules_only, "--all-rules")["lessons"] == len(rules)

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
        # Keep every word in the rule's explanation.
        rule = next(row for row in new if row[12] == "RC-K7-BEAM-BAR-STRENGTH-ANCHORAGE-LENGTH")
        lines = rule[8].splitlines()
        a, b = (next(i for i, line in enumerate(lines) if line.startswith(label))
                for label in ("答えの決め手：", "間違えやすい点："))
        if swap_bodies:
            first, second = (lines[i].split("：", 1) for i in (a, b))
            lines[a], lines[b] = first[0] + "：" + second[1], second[0] + "：" + first[1]
        else:
            lines[a], lines[b] = lines[b], lines[a]
        rule[8] = "\n".join(lines)

    with pytest.raises(ValueError, match="RC-K7-BEAM-BAR-STRENGTH-ANCHORAGE-LENGTH"):
        check("rc", edit)


def test_reviews_must_preserve_the_full_chapter(check, tmp_path):
    before, after = tmp_path / "old.json", tmp_path / "new.json"
    before.write_text('[{"chapter":"steel","questionId":"one","itemId":"one"}]')
    after.write_text("[]")
    with pytest.raises(ValueError, match="学習版"):
        check("steel", lambda old, new: None, "--reviews", str(before), str(after))
    with pytest.raises(ValueError, match="復習用データの問題ID"):
        check("steel", lambda old, new: None, "--reviews", str(before), str(before))


def test_visual_only_edits_include_non_initial_states_and_shared_demos(books, check, tmp_path):
    from principle_catalog.lesson_diagrams import render_diagram
    from principle_catalog.site import _explanation

    # CI installs Playwright browsers after pytest. Run with the local Chromium when available.
    installed = subprocess.run(["node", "-e", "console.log(require('playwright').chromium.executablePath())"],
                               capture_output=True, text=True)
    if installed.returncode or not Path(installed.stdout.strip()).is_file():
        pytest.skip("Playwright Chromium is required for the offline lesson comparison")
    steel, _, sheets = books
    ids = json.loads(sheets["steel"])["learning_ids"]
    reviews = [{"chapter": "steel", "questionId": k, "itemId": v} for k, v in ids.items()]
    cards = [f'<article class="principle-card" data-study-id="{item.id}"><details data-answer-disclosure>'
             f'{_explanation(steel, item, catalog.display_facets(steel, item))}</details></article>'
             for item in steel.principles if item.id in ids]
    script = Path("principle_catalog/static/rule-demos.js").read_text()

    def build(name, html, js):
        root = tmp_path / name
        (root / "chapters/steel").mkdir(parents=True)
        (root / "chapters/steel/index.html").write_text(html)
        (root / "assets").mkdir()
        (root / "assets/rule-demos.js").write_text(js)
        path = root / "assets/review-items.json"
        path.write_text(json.dumps(reviews))
        return str(path)

    # Change only Q024's old SVG and a comparison table reached after changing
    # the plate thickness. Q076 merged into Q084. Card order is immaterial.
    old = "".join(reversed(cards)).replace(render_diagram("plate-cooling"), render_diagram("jacket-shear"))
    before = build("pre", old, script.replace('["幅厚比", "10", ratioText(thickness)]', '["幅厚比", "旧", "値"]'))
    after = build("post", "".join(cards), script)
    flags = "--reviews", before, after
    report = check("steel", lambda old, new: None, *flags)
    plates = ["S-K6-STEEL-THIN-SECTION-BUCKLING"]
    if steel.question_editions.current == "K6-R3":
        plates.insert(0, "S-K6-20-LOCAL-BUCKLING")
    assert report["changed"] == report["lessons"] == 1 + len(plates)
    assert report["text"] == report["sources"] == 0
    assert report["visuals"] == {
        "diagram": ["S-K6-EXAM-SN-THICKNESS-F"],
        "demo": plates,
    }
    with pytest.raises(ValueError, match="変更対象"):
        check("steel", lambda old, new: None, *flags, "--all-rules")
    with pytest.raises(ValueError, match="S-K6-EXAM-SN-THICKNESS-F"):
        check("steel", lambda old, new: None, "--reviews", after, before)
