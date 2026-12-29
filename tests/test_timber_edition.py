"""Edition numbers can move while earlier questions remain individually addressable."""

import json
import re
from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.learning_priority import load_priorities
from principle_catalog.site import _question_revision


def test_timber_history_follows_the_decision_not_the_display_number(extra_chapters):
    current = next(c for c in extra_chapters if c.id == "timber")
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
    assert len(rows) == 59
    assert {r["itemId"] for r in rows} == set(chapter.question_numbers)
    root = public_site / "chapters/timber"
    active = (root / "index.html").read_text()
    archive = (root / "k10-r1/index.html").read_text()
    assert 'id="previous-edition" href="k10-r1/"' in active
    assert 'id="current-edition"' in archive
    for key in older.question_numbers:
        assert archive.count(f'data-study-id="{key}"') == 1
        if key not in chapter.question_numbers:
            assert f'id="{key}" data-unpublished-route' in active
            assert f'href="k10-r1/#{key}"' in active
            assert f'data-study-id="{key}"' not in active
