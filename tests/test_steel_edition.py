"""Keep the released steel edition readable without inflating the current syllabus."""

from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.site import _question_revision, _steel_history


def _revisions(catalog):
    return {
        item.id: _question_revision(item, display_facets(catalog, item))
        for item in catalog.principles
    }


def test_r5_appends_to_r4_and_preserves_the_original_edition_and_exact_continuations(catalog_source, steel_r3):
    archived = steel_r3.question_editions.editions["K6-R3"].assignments
    live = catalog_source.question_editions.editions["K6-R4"].assignments
    assert catalog_source.question_editions.editions["K6-R3"].assignments == archived
    assert len(archived) == 311
    assert len(live) == 150
    before = _revisions(steel_r3)
    after = _revisions(catalog_source)
    assert set(before) == set(archived)
    editions = catalog_source.question_editions
    assert editions.current == "K6-R5"
    current = editions.editions[editions.current].assignments
    assert len(current) == 177
    assert {key: current[key] for key in live} == live
    assert {current[key] for key in current.keys() - live.keys()} == set(range(151, 178))
    assert set(after) == set(current)
    shared = set(archived) & set(live)
    assert len(shared) == 136
    assert all(before[key] == after[key] for key in shared)
    assert len(set(live) - shared) == 14
    assert len(set(archived) - shared) == 175


def test_only_equivalent_questions_project_history(catalog_source, steel_r3):
    transition = _steel_history(catalog_source, steel_r3)
    old = steel_r3.question_editions.editions["K6-R3"].assignments
    by_number = {number: key for key, number in old.items()}
    before = _revisions(steel_r3)
    after = _revisions(catalog_source)
    assert transition["equivalents"] == {
        by_number[source]: {
            "fromRevision": before[by_number[source]],
            "itemId": by_number[target],
            "revision": after[by_number[target]],
        }
        for source, target in ((72, 75), (76, 84), (131, 130))
    }
    assert set(before) - set(after) <= set(transition["legacy"])
    retired = catalog_source.migration.retired
    assert Counter(retired[key].progress_policy for key in set(before) - set(after))["carry_equivalent"] == 3
    assert all(target["itemId"] in old for target in transition["equivalents"].values())
