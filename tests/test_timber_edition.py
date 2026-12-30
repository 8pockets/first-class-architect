"""Edition numbers can move while earlier questions remain individually addressable."""

import json
import re
from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.learning_priority import load_priorities
from principle_catalog.site import _question_revision


def test_timber_history_follows_the_decision_not_the_display_number(extra_chapters):
    _, current = archived_edition(next(c for c in extra_chapters if c.id == "timber"))
    directory, previous = archived_edition(current)
    assert current.question_edition == "K10-R2" and previous.question_edition == "K10-R1"
    assert sorted(previous.question_numbers.values()) == list(range(1, 59))
    assert sorted(current.question_numbers.values()) == list(range(1, 60))
    assert Counter(current.tiers.values()) == {1: 21, 2: 25, 3: 13}
    old = {p.id: p for p in previous.principles}
    new = {p.id: p for p in current.principles}
    assert len(old.keys() & new.keys()) == 35
    assert {current.question_numbers[k] for k in new.keys() - old.keys()} == {
        5, 12, 14, 23, 31, 35, 36, 38, 40, 43, 44, *range(47, 60),
    }
    for key in old.keys() & new.keys():
        assert old[key].question.correct == new[key].question.correct
        assert _question_revision(old[key], display_facets(previous, old[key])) == _question_revision(
            new[key], display_facets(current, new[key]),
        )
    assert all(new[k].review_revision is None for k in new.keys() - old.keys())
    prior = load_priorities("timber", previous.principles, path=directory / "priorities.yaml")
    important = {key for key, value in prior.items() if value.rank in ("S", "A")}
    assert len(important) == 27
    assert important - new.keys() == {
        f"structure.timber.{slug}" for slug in (
            "brace-size", "edge-load", "floor", "irregular", "light",
            "ratio", "settlement", "transfer", "unequal",
        )
    }
    assert {
        key for key in old.keys() & new.keys() if previous.tiers[key] != current.tiers[key]
    } == {"structure.timber.embed", "structure.timber.hold-down"}
    assert {"structure.timber.lower-roof", "structure.timber.edge-panel"} <= new.keys()


def test_timber_old_links_and_archive_stay_out_of_current_progress(public_site, extra_chapters):
    chapter = next(c for c in extra_chapters if c.id == "timber")
    _, older = archived_edition(chapter)
    home = (public_site / "index.html").read_text()
    rows = json.loads(re.search(r'id="chapter-items">([^<]+)', home)[1])["timber"]
    assert len(rows) == 63
    assert {r["itemId"] for r in rows} == set(chapter.question_numbers)
    root = public_site / "chapters/timber"
    active = (root / "index.html").read_text()
    assert not (root / "k10-r1").exists()
    assert not (root / "k10-r2").exists()
    assert 'id="previous-edition"' not in active
    for key in older.question_numbers:
        if key not in chapter.question_numbers:
            assert f'id="{key}" data-unpublished-route' in active
            assert f'href="../../records/#{key}"' in active
            assert f'data-study-id="{key}"' not in active


def test_timber_r3_preserves_only_matching_decisions(extra_chapters):
    from principle_catalog.learning_plan import load_plan

    chapter = next(c for c in extra_chapters if c.id == "timber")
    _, previous = archived_edition(chapter)
    _, first = archived_edition(previous)
    assert (chapter.question_edition, previous.question_edition) == ("K10-R3", "K10-R2")
    old = {p.id: p for p in previous.principles}
    same = chapter.question_numbers.keys() & old.keys()
    assert len(same) == 36
    assert len(old.keys() - same) == 23
    assert not (chapter.question_numbers.keys() - same) & first.question_numbers.keys()
    # 先行破壊の要否、2断面の対比、増打ちの効果などは旧問と判断が異なる。
    assert {f"structure.timber.{slug}" for slug in (
        "knee", "diagonal-rating", "brace-hardware", "retrofit", "exception", "brace-role"
    )}.isdisjoint(chapter.question_numbers)
    for p in chapter.principles:
        material, = (r for r in p.source.authoritative_sources if r.kind == "study_material")
        assert material.title == "10_木質構造.pdf" and material.locator.startswith("PDF P")
        if p.id in same:
            assert p.question.correct == old[p.id].question.correct
            assert _question_revision(p, display_facets(chapter, p)) == _question_revision(
                old[p.id], display_facets(previous, old[p.id]))
        else:
            assert p.review_revision is None
    plan = load_plan(chapter)
    assert Counter(unit["course"] for unit in plan["units"] for _ in unit["items"]) == {
        "初回": 45, "追加": 14, "苦手別": 4,
    }
    assert len(plan["recalls"]) == 6 and len(plan["notes"]) == 9
    grades = load_priorities("timber", chapter.principles)
    assert Counter(v.rank for v in grades.values()) == {"S": 6, "A": 20, "B": 36, "C": 1}
    assert sum(v.direct for v in grades.values()) == 56
    assert not any(plan["order"][key]["manualOnly"] for key, v in grades.items() if v.direct or v.rank in "SA")
