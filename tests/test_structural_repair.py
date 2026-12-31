"""Published decisions retain their review keys even when the wording is clearer."""
from collections import Counter
from pathlib import Path
import json

import pytest

from principle_catalog.edition_history import edition_directory
from principle_catalog.catalog import _load_yaml
from principle_catalog.learning_plan import load_plan


@pytest.fixture(scope="module")
def repair_worker(tmp_path_factory):
    from principle_catalog.site import build_site

    output = tmp_path_factory.mktemp("repair") / "worker"
    records = []
    build_site(output, "https://example.invalid/", worker=True, records=records)
    assert not (output / "assets/archived-items.json").exists()
    assert not list((output / "chapters").glob("*/*/index.html"))
    assert len(records) == len({r["itemId"] for r in records})
    assert Counter(row["chapter"] for row in records) == {
        "steel": 273, "rc": 111, "timber": 46, "planning": 30, "foundation": 115,
    }
    active = json.loads((output / "assets/review-items.json").read_text())
    assert not {r["itemId"] for r in active} & {r["itemId"] for r in records}
    return records


@pytest.mark.parametrize("chapter,edition,changed,manual,recalls", [
    ("steel", "K6-R6", {6, 39}, 23, 9),
    ("rc", "K7-R3", {6, 40, 137, 144}, 4, 22),
])
def test_revision_boundary(chapter, edition, changed, manual, recalls, repair_worker, catalog_source, extra_chapters):
    from principle_catalog.catalog import display_facets, load_catalog
    from principle_catalog.chapters import archived_edition
    from principle_catalog.site import _question_revision

    if chapter == "steel":
        new = catalog_source
        old = load_catalog(edition_directory("K6-R6") / "manifest.yaml")
        numbers = new.question_editions.editions[new.question_editions.current].assignments
        previous = old.question_editions.editions[edition].assignments
    else:
        new = next(c for c in extra_chapters if c.id == chapter)
        _, old = archived_edition(new)
        numbers, previous = new.question_numbers, old.question_numbers
    assert set(numbers.values()) == set(previous.values())
    assert {numbers[k] for k in numbers.keys() - previous.keys()} == changed
    assert {previous[k] for k in previous.keys() - numbers.keys()} == changed
    before = {p.id: p for p in old.principles}
    archive = repair_worker
    archived = {row["itemId"]: row for row in archive}
    for p in new.principles:
        if p.id not in before:
            assert p.review_revision is None and p.id not in archived
            continue
        old_item = before[p.id]
        assert previous[p.id] == numbers[p.id]
        assert old_item.question.correct == p.question.correct
        assert _question_revision(old_item, display_facets(old, old_item)) == _question_revision(
            p, display_facets(new, p))
    for key in previous.keys() - numbers.keys():
        assert archived[key]["archive"] == edition.lower()
        assert _question_revision(before[key], display_facets(old, before[key])) == archived[key]["revision"]
    plan = load_plan(new)
    assert sum(x["manualOnly"] for x in plan["order"].values()) == manual
    assert len(plan["recalls"]) == recalls


def test_rc_cracks_and_opening_follow_the_same_shear_direction():
    from principle_catalog.lesson_diagrams import render_diagram
    from xml.etree import ElementTree
    import re

    def paths(slug):
        doc = ElementTree.fromstring(render_diagram(slug))
        return [list(map(int, re.findall(r"\d+", node.attrib["d"])))
                for node in doc.iter("path") if "d" in node.attrib and node.attrib["d"].count("L") > 0 and "H" not in node.attrib["d"]]

    # The top moves to the right. Cracks run down to the right.
    for slug, starts in (("rc-light-shear", [(233, 63)]), ("rc-hoop-crack", [(50, 66), (229, 66)]),
                         ("rc-diagonal", [(102, 40)])):
        for x, y in starts:
            assert any(path[:2] == [x, y] and path[-2] > x and path[-1] > y for path in paths(slug))


def test_no_opening_prerequisite_for_solid_wall():
    rc = _load_yaml(Path("data/principles/chapters/rc.yaml"))
    cards = {p["number"]: p for s in rc["sections"] for p in s["principles"]}
    assert cards[84]["id"] not in cards[155].get("prerequisites", [])
