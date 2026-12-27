"""Regression checks for RC questions whose answers depend on the comparison shown."""

from math import sqrt
from xml.etree import ElementTree

import pytest

from principle_catalog.catalog import display_facets, load_catalog
from principle_catalog.chapters import load_chapters
from principle_catalog.lesson_diagrams import render_diagram


@pytest.fixture(scope="module")
def cards():
    schema = load_catalog().taxonomy.display_schema
    rc = next(c for c in load_chapters(schema) if c.id == "rc")
    return {p.id.removeprefix("structure.rc."): (p.question, display_facets(rc, p).lesson)
            for p in rc.principles}


def test_stirrup_grade_holds_ratio_fixed_and_shows_spacing_counterexample(cards):
    question, lesson = cards["transverse-grade"]
    assert all(condition in question.prompt for condition in ("梁の幅", "径", "脚数", "配置間隔", "降伏強度だけ"))
    assert question.correct == "B" and question.choice_b == "大きくなる"
    # With identical legs, p_w is inversely proportional to the spacing.
    fixed, doubled = (sqrt(1.44 / spacing) for spacing in (1, 2))
    assert fixed > 1 > doubled
    assert lesson.table[1][-1] == f"{fixed:.2f}倍"
    assert lesson.table[2][-1] == f"約{doubled:.2f}倍"


def test_rc_diagrams_show_the_geometry_in_the_question(cards):
    def diagram(key):
        return ElementTree.fromstring(render_diagram(cards[key][1].diagram))

    window = diagram("short-column-failure")
    assert {"垂れ壁", "腰壁", "内法"} <= {node.text for node in window.iter("text")}
    assert cards["short-column-force"][1].diagram != cards["short-column-failure"][1].diagram

    # The location question compares two equal openings. The next question varies the diameter.
    holes = list(diagram("opening-location").iter("circle"))
    assert len(holes) == 2 and holes[0].get("r") == holes[1].get("r")
    assert holes[0].get("cx") != holes[1].get("cx")
    assert cards["opening-location"][1].diagram != cards["opening-resistant-area"][1].diagram

    hook = diagram("l-beam-hook")
    assert {"一体の床スラブ", "90度フック", "斜めに戻る端"} <= {node.text for node in hook.iter("text")}
    assert "同じ隅" in hook.get("aria-label")
