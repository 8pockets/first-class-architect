"""Keep the released steel edition readable without inflating the current syllabus."""

from collections import Counter

from principle_catalog.catalog import display_facets
from principle_catalog.site import _question_revision, _steel_history


def _revisions(catalog):
    return {
        item.id: _question_revision(item, display_facets(catalog, item))
        for item in catalog.principles
    }


def test_r5_appends_to_r4_and_preserves_the_original_edition_and_exact_continuations(steel_r5, steel_r3):
    catalog_source = steel_r5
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
        for source, target in ((76, 84), (131, 130))
    }
    # R7 tests rounding the minimum count. The old direction-only comparison stays in R6.
    assert by_number[72] not in transition["equivalents"]
    assert by_number[75] not in after
    assert set(before) - set(after) <= set(transition["legacy"])
    retired = catalog_source.migration.retired
    assert Counter(retired[key].progress_policy for key in set(before) - set(after))["carry_equivalent"] == 3
    assert all(target["itemId"] in old for target in transition["equivalents"].values())


def test_r6_keeps_only_equivalent_ids_and_archives_the_rest(catalog_source, steel_r5, public_site):
    from principle_catalog.learning_plan import load_plan

    from pathlib import Path
    from principle_catalog.catalog import load_catalog
    catalog_source = load_catalog(Path("data/principles/steel/archive/k6-r6/manifest.yaml"))
    assert catalog_source.question_editions.current == "K6-R6"
    old, new = _revisions(steel_r5), _revisions(catalog_source)
    retained = set(old) & set(new)
    assert len(new) == 171 and len(retained) == 81
    assert all(old[key] == new[key] for key in retained)
    assert set(new) - retained == {p.id for p in catalog_source.principles if not p.review_revision}
    previous = steel_r5.question_editions.editions["K6-R5"].assignments
    assert catalog_source.question_editions.editions["K6-R5"].assignments == previous
    assert {previous[key] for key in retained}.isdisjoint({8, 24, 58, 69, 74, 79, 82, 93, 109, 161, 164, 165})
    assert {16, 27, 39, 41, 43, 45, 85, 90, 95, 103, 104} <= {previous[key] for key in retained}
    before = (public_site / "chapters/steel/k6-r5/index.html").read_text()
    for item in steel_r5.principles:
        assert f'data-study-id="{item.id}"' in before
        if item.id in retained:
            continue
        record = catalog_source.migration.retired[item.id]
        assert record.legacy_section == item.section_id
        assert record.progress_policy == "archive_only" and not record.targets
    plan = load_plan(catalog_source)
    assert len(plan["units"]) == 28
    assert Counter(unit["course"] for unit in plan["units"] for _ in unit["items"]) == {
        "初回": 112, "追加": 36, "苦手別": 23,
    }
    assert len(plan["recalls"]) == 6 and len(plan["notes"]) == 59
