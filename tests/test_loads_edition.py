"""Edition numbers can move while earlier questions remain individually addressable."""

import json
import re
from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.learning_priority import load_priorities
from principle_catalog.site import _question_revision


def test_loads_history_follows_the_decision_not_the_display_number(extra_chapters):
    latest = next(c for c in extra_chapters if c.id == "loads")
    _, current = archived_edition(latest)
    assert latest.question_edition == "K4-R3"
    assert set(latest.question_numbers).isdisjoint(current.question_numbers)
    assert sorted(latest.question_numbers.values()) == list(range(1, 147))
    assert Counter(latest.tiers.values()) == {1: 75, 2: 66, 3: 5}
    directory, previous = archived_edition(current)
    assert current.question_edition == "K4-R2" and previous.question_edition == "K4-R1"
    assert sorted(previous.question_numbers.values()) == list(range(1, 105))
    assert sorted(current.question_numbers.values()) == list(range(1, 101))
    assert Counter(current.tiers.values()) == {1: 26, 2: 54, 3: 20}
    old = {p.id: p for p in previous.principles}
    new = {p.id: p for p in current.principles}
    assert len(old.keys() & new.keys()) == 84
    assert {current.question_numbers[k] for k in new.keys() - old.keys()} == {2, 31, 36, 46} | set(range(89, 101))
    for key in old.keys() & new.keys():
        assert old[key].question == new[key].question
        assert previous.tiers[key] == current.tiers[key]
        assert _question_revision(old[key], display_facets(previous, old[key])) == _question_revision(
            new[key], display_facets(current, new[key]),
        )
    assert all(new[k].review_revision is None for k in new.keys() - old.keys())
    prior = load_priorities("loads", previous.principles, path=directory / "priorities.yaml")
    important = {key for key, value in prior.items() if value.rank in ("S", "A")}
    assert len(important) == 50
    assert important <= new.keys()


def test_loads_old_links_and_archive_stay_out_of_current_progress(public_site, extra_chapters):
    chapter = next(c for c in extra_chapters if c.id == "loads")
    _, older = archived_edition(chapter)
    home = (public_site / "index.html").read_text()
    rows = json.loads(re.search(r'id="chapter-items">([^<]+)', home)[1])["loads"]
    assert len(rows) == 146
    assert {r["itemId"] for r in rows} == set(chapter.question_numbers)
    root = public_site / "chapters/loads"
    active = (root / "index.html").read_text()
    assert not (root / "k4-r1").exists()
    assert not (root / "k4-r2").exists()
    assert 'id="previous-edition"' not in active
    for key in older.question_numbers:
        if key not in chapter.question_numbers:
            assert f'id="{key}" data-unpublished-route' in active
            assert f'href="../../records/#{key}"' in active
            assert f'data-study-id="{key}"' not in active
