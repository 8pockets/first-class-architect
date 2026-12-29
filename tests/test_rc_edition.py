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
    assert len(rows) == 133
    assert {item["itemId"] for item in rows} == set(current.question_numbers)
    assert (public_site / "chapters/rc/k7-r1/index.html").is_file()
