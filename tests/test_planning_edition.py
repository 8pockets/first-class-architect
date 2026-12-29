"""Edition numbers can move while earlier questions remain individually addressable."""

import json
import re
from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.learning_priority import load_priorities
from principle_catalog.site import _question_revision


def test_planning_history_follows_the_decision_not_the_display_number(extra_chapters):
    current = next(c for c in extra_chapters if c.id == "planning")
    directory, previous = archived_edition(current)
    assert current.question_edition == "K5-R2" and previous.question_edition == "K5-R1"
    assert sorted(previous.question_numbers.values()) == list(range(1, 82))
    assert sorted(current.question_numbers.values()) == list(range(1, 74))
    assert Counter(current.tiers.values()) == {1: 23, 2: 36, 3: 14}
    old = {p.id: p for p in previous.principles}
    new = {p.id: p for p in current.principles}
    assert len(old.keys() & new.keys()) == 51
    assert {current.question_numbers[k] for k in new.keys() - old.keys()} == {
        3, 5, 8, 10, 19, 33, 38, 41, 47, 57, 61, 63, 64, *range(65, 74),
    }
    for key in old.keys() & new.keys():
        assert old[key].question.correct == new[key].question.correct
        assert previous.tiers[key] == current.tiers[key]
        assert _question_revision(old[key], display_facets(previous, old[key])) == _question_revision(
            new[key], display_facets(current, new[key]),
        )
    assert all(new[k].review_revision is None for k in new.keys() - old.keys())
    prior = load_priorities("planning", previous.principles, path=directory / "priorities.yaml")
    important = {key for key, value in prior.items() if value.rank in ("S", "A")}
    assert len(important) == 29
    assert important - new.keys() == {"structure.planning.radius", "structure.planning.length"}
    assert {"structure.planning.cross-walls", "structure.planning.buckling-factors"} <= new.keys()


def test_planning_old_links_and_archive_stay_out_of_current_progress(public_site, extra_chapters):
    chapter = next(c for c in extra_chapters if c.id == "planning")
    _, older = archived_edition(chapter)
    home = (public_site / "index.html").read_text()
    rows = json.loads(re.search(r'id="chapter-items">([^<]+)', home)[1])["planning"]
    assert len(rows) == 73
    assert {r["itemId"] for r in rows} == set(chapter.question_numbers)
    root = public_site / "chapters/planning"
    active = (root / "index.html").read_text()
    archive = (root / "k5-r1/index.html").read_text()
    assert 'id="previous-edition" href="k5-r1/"' in active
    assert 'id="current-edition"' in archive
    for key in older.question_numbers:
        assert archive.count(f'data-study-id="{key}"') == 1
        if key not in chapter.question_numbers:
            assert f'id="{key}" data-unpublished-route' in active
            assert f'href="k5-r1/#{key}"' in active
            assert f'data-study-id="{key}"' not in active
