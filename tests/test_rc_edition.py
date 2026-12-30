"""RC numbering is edition-specific. Only unchanged decisions inherit answers."""

import json
import re
from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.learning_priority import load_priorities
from principle_catalog.site import _question_revision


def test_rc_r2_preserves_only_unchanged_questions(extra_chapters):
    current = next(chapter for chapter in extra_chapters if chapter.id == "rc")
    _, current = archived_edition(current)
    _, current = archived_edition(current)
    directory, previous = archived_edition(current)
    assert current.question_edition == "K7-R2"
    assert previous.question_edition == "K7-R1"
    assert sorted(previous.question_numbers.values()) == list(range(1, 181))
    assert Counter(current.tiers.values()) == {1: 24, 2: 71, 3: 38}
    old = {p.id: p for p in previous.principles}
    new = {p.id: p for p in current.principles}
    assert len(old.keys() & new.keys()) == 115
    assert {current.question_numbers[k] for k in new.keys() - old.keys()} == {46, 54, 68, 73, 98} | set(range(121, 134))
    for key in old.keys() & new.keys():
        assert new[key].question == old[key].question
        assert _question_revision(old[key], display_facets(previous, old[key])) == _question_revision(
            new[key], display_facets(current, new[key]),
        )
    for key in new.keys() - old.keys():
        assert new[key].review_revision is None
    priorities = load_priorities("rc", previous.principles, path=directory / "priorities.yaml")
    important = {key for key, value in priorities.items() if value.rank in ("S", "A")}
    assert len(important) == 69
    assert important <= new.keys()


def test_rc_previous_edition_stays_out_of_home_progress(public_site, extra_chapters):
    home = (public_site / "index.html").read_text()
    rows = json.loads(re.search(r'id="chapter-items">([^<]+)', home)[1])["rc"]
    current = next(chapter for chapter in extra_chapters if chapter.id == "rc")
    assert len(rows) == 177
    assert (public_site / "chapters/rc/k7-r2/index.html").is_file()
    assert {item["itemId"] for item in rows} == set(current.question_numbers)
    assert (public_site / "chapters/rc/k7-r1/index.html").is_file()


def test_rc_r3_keeps_only_reviewed_decisions(extra_chapters, public_site):
    from principle_catalog.learning_plan import load_plan

    current = next(chapter for chapter in extra_chapters if chapter.id == "rc")
    active = current
    _, current = archived_edition(active)
    _, prior = archived_edition(current)
    _, earliest = archived_edition(prior)
    assert current.question_edition == "K7-R3"
    assert Counter(current.tiers.values()) == {1: 45, 2: 89, 3: 43}
    old = {p.id: p for p in prior.principles}
    new = {p.id: p for p in current.principles}
    shared = old.keys() & new.keys()
    assert len(shared) == 91
    assert not (earliest.tiers.keys() - old.keys()) & new.keys()
    assert sum(old[k].question == new[k].question for k in shared) == 83
    for key in shared:
        assert old[key].question.correct == new[key].question.correct
        assert _question_revision(old[key], display_facets(prior, old[key])) == _question_revision(
            new[key], display_facets(current, new[key]),
        )
    assert all(new[k].review_revision is None for k in new.keys() - shared)
    plan = load_plan(current)
    assert [sum(len(u["items"]) for u in plan["units"] if u["course"] == phase)
            for phase in ("初回", "追加", "苦手別")] == [110, 64, 3]
    assert len(plan["recalls"]) == 16 and len(plan["notes"]) == 29
    assert len(list((public_site / "assets/rc-r3").glob("*.svg"))) == 39
    favorites = (public_site / "favorites/index.html").read_text()
    archives = json.loads(re.search(r'id="steel-history">([^<]+)', favorites)[1])["favorites"]
    expected = {key: edition.question_edition.lower() for edition in (earliest, prior)
                for key in edition.tiers if key not in new}
    assert len(expected) == 107
    expected.update({k: "k7-r3" for k in current.tiers if k not in active.tiers})
    assert {k: v for k, v in archives.items() if k.startswith("structure.rc.")} == expected
