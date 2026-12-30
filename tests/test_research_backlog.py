from __future__ import annotations

from pathlib import Path

import yaml



BACKLOG_PATH = Path("data/principles/steel/research-backlog.yaml")


def _backlog() -> dict[str, object]:
    loaded = yaml.safe_load(BACKLOG_PATH.read_text(encoding="utf-8"))
    assert isinstance(loaded, dict)
    return loaded


def test_public_coverage_backlog_is_the_exact_unpublished_primary_code_gap(catalog) -> None:
    backlog = _backlog()["public_coverage_backlog"]
    assert isinstance(backlog, dict)
    codes = backlog["primary_question_codes"]
    assert isinstance(codes, list)

    published_codes = {
        code
        for item in catalog.principles
        if item.editorial_status == "source_checked"
        for code in item.source.question_codes
    }
    expected = [
        code
        for code in catalog.audit.primary_question_codes
        if code not in published_codes
    ]

    assert backlog["priority"] == 1
    assert backlog["count"] == len(codes) == 5
    assert backlog["status"] == "archive_only"
    assert codes == expected
    assert len(codes) == len(set(codes))


def test_resolved_topic_backlog_preserves_the_original_fire_and_special_load_scope(steel_r3) -> None:
    catalog = steel_r3
    data = _backlog()
    backlog = data["initial_snapshot"]["topic_backlog"]
    assert isinstance(backlog, dict)
    subtopics = backlog["subtopics"]
    keys = backlog["keys"]
    assert isinstance(subtopics, list)
    assert isinstance(keys, list)

    fire_group = next(
        group for group in catalog.taxonomy.groups if group.id == "steel.fire-special"
    )
    expected_subtopics = [subtopic.id for subtopic in fire_group.subtopics]
    expected_keys = [
        item.id
        for item in catalog.principles
        if catalog.taxonomy.assignments[item.id] in set(expected_subtopics)
    ]

    assert backlog["priority"] == 2
    assert subtopics == expected_subtopics
    assert len(keys) == 8
    assert set(keys) <= set(expected_keys)
    assert all(
        item.editorial_status == "source_checked"
        for item in catalog.principles
        if item.id in set(keys)
    )
    assert data["topic_backlog"]["keys"] == []
    assert data["topic_backlog"]["subtopics"] == []
    assert data["topic_backlog"]["status"] == "resolved"


def test_resolved_authoritative_backlog_uses_allowed_sources_and_preserves_original_keys(
    steel_r3,
) -> None:
    catalog = steel_r3
    data = _backlog()
    policy = data["policy"]
    backlog = data["initial_snapshot"]["authoritative_source_backlog"]
    assert isinstance(policy, dict)
    assert isinstance(backlog, dict)
    keys = backlog["keys"]
    assert isinstance(keys, list)
    by_key = {item.id: item for item in catalog.principles}

    assert policy["allowed_source_kinds"] == list(
        catalog.manifest.authoritative_source_schema.allowed_kinds
    )
    assert policy["unresolved_publication"] == "research_page_only"
    assert backlog["priority"] == 4
    assert backlog["required_supports"] == [
        "statement",
        "explanation",
        "conditions",
    ]
    assert len(keys) == len(set(keys)) == 3
    assert all(by_key[key].editorial_status == "source_checked" for key in keys)
    assert all(by_key[key].source.authoritative_sources for key in keys)
    assert data["authoritative_source_backlog"]["keys"] == []
    assert data["authoritative_source_backlog"]["status"] == "resolved"


def test_atomicity_source_gap_is_resolved_without_deleting_its_original_audit_trail(steel_r5) -> None:
    catalog = steel_r5
    data = _backlog()
    backlog = data["initial_snapshot"]["source_gap_backlog"]
    assert isinstance(backlog, dict)
    keys = backlog["keys"]
    assert isinstance(keys, list)
    by_key = {item.id: item for item in catalog.principles}

    assert backlog["priority"] == 3
    assert backlog["required_supports"] == [
        "statement",
        "explanation",
        "conditions",
    ]
    assert keys == ["S-K6-BRACED-FRAME-COLUMN-BRACE-CAPACITY-SUM"]
    assert by_key[keys[0]].editorial_status == "source_checked"
    assert "P170" in backlog["description"]
    assert "P200〜204" in backlog["description"]
    assert data["source_gap_backlog"]["keys"] == []
    assert data["source_gap_backlog"]["status"] == "resolved"


def test_backlog_resolution_retains_the_initial_30_primary_codes_and_a_report(catalog) -> None:
    data = _backlog()
    original = data["initial_snapshot"]["public_coverage_backlog"]
    assert original["count"] == len(original["primary_question_codes"]) == 30
    assert len(set(original["primary_question_codes"])) == 30
    assert set(original["primary_question_codes"]) <= set(catalog.audit.primary_question_codes)
    assert data["status"] == "resolved"
    assert Path(data["resolution_report"]).is_file()
