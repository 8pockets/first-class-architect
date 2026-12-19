"""The worked answer must survive every projection without altering quiz state."""

from dataclasses import replace
from pathlib import Path

import pytest

from principle_catalog import catalog
from principle_catalog.catalog import CatalogError, display_facets, load_catalog
from principle_catalog.lesson_diagrams import DIAGRAMS
from principle_catalog.models import RuleDisplayContent
from principle_catalog.question_sheet import question_sheet_rows
from principle_catalog.site import _content_revision, _explanation, _question_revision


@pytest.fixture(scope="module")
def steel():
    return load_catalog()


def test_all_steel_questions_have_complete_lessons_and_keep_their_approved_revisions(steel):
    from collections import Counter

    assert Counter(item.type for item in steel.principles) == {
        "principle": 104, "identification": 65, "rule": 142,
    }
    rows = {row[-1]: row[8] for row in question_sheet_rows(steel, "steel", "https://test.example/")}
    demos, diagrams = set(), set()
    for item in steel.principles:
        facets = display_facets(steel, item)
        lesson = facets.lesson
        assert lesson and lesson.mistake and lesson.takeaway
        assert item.review_revision.content == _content_revision(item, facets)
        assert _question_revision(item, facets) == item.review_revision.revision
        rendered = _explanation(steel, item, facets)
        assert 'class="lesson-sources"' in rendered
        assert ("<table" in rendered) == bool(lesson.table)
        assert ('class="lesson-more"' in rendered) == bool(lesson.more)
        for facet in facets.sections:
            assert facet.label in rows[item.id]
            assert facet.values and all(text in rows[item.id] for text in facet.values)
        if lesson.demo:
            demos.add(lesson.demo)
        if lesson.diagram:
            diagrams.add(lesson.diagram)
    assert demos == {
        "slip", "bolts", "edge-min", "edge-max", "brace",
        "yield-ratio", "slenderness", "plate", "uplift", "damper",
    }
    assert diagrams == set(DIAGRAMS)


@pytest.mark.parametrize("kind", ["principle", "identification", "rule"])
def test_lesson_changes_are_audited_and_future_content_changes_get_new_revisions(steel, kind):
    item = next(i for i in steel.principles if i.type == kind)
    data = item.display_content
    altered = replace(item, display_content=replace(data, lesson=replace(
        data.lesson, mistake="<script>other</script>",
    )))
    facets = display_facets(steel, altered)
    assert catalog._question_audit_sha256((item,)) != catalog._question_audit_sha256((altered,))
    assert _question_revision(altered, facets) != item.review_revision.revision
    html = _explanation(steel, altered, facets)
    assert "&lt;script&gt;other&lt;/script&gt;" in html


@pytest.mark.parametrize("invalid", [
    {"heading": ""}, {"mistake": None}, {"takeaway": " "}, {"more_title": "空の補足"},
    {"more": "見出しなし"}, {"table": []}, {"table": [["a"], ["b"], ["c"]]},
    {"table": [["a", "b"], ["c", "d"], ["e"]]}, {"table": [["a", "b"], ["c", "d"], ["e", 3]]},
    {"demo": "custom"}, {"diagram": "<svg>"}, {"demo": "slip", "diagram": "nut"}, {"html": "foo"},
])
def test_lesson_blocks_must_have_valid_shapes(invalid):
    lesson = {"heading": "手順", "mistake": "注意", "takeaway": "復習", **invalid}
    with pytest.raises(CatalogError, match="lesson"):
        catalog._load_lesson(lesson, Path("sample.yaml"), "lesson")


@pytest.mark.parametrize("field, value, message", [
    ("mistake", "教材の表で確認する", "self-contained"),
    ("related", "other-chapter", "another item"),
    ("takeaway", "判断が重複", "duplicate text"),
])
def test_review_checks_the_new_fields(steel, field, value, message):
    item = next(i for i in steel.principles if isinstance(i.display_content, RuleDisplayContent))
    lesson = replace(item.display_content.lesson, **{field: value})
    data = replace(item.display_content, rule="判断が重複", lesson=lesson)
    altered = replace(item, display_content=data)
    changed = replace(steel, principles=tuple(altered if x.id == item.id else x for x in steel.principles))
    with pytest.raises(CatalogError, match=message):
        catalog._check_explanations(changed, Path("sample.yaml"))

def test_identification_accepts_either_legacy_confusion_or_lesson_but_not_both():
    def read(**fields):
        return catalog._load_display_content(
            {"definition": "名称", "distinguishing_conditions": ["位置"], **fields},
            "identification", Path("sample.yaml"), "display_content",
        )

    lesson = {"heading": "どこにある？", "mistake": "内外を混同", "takeaway": "開口を見る"}
    old = read(confusable_points=["内外を混同"])
    new = read(lesson=lesson)
    assert old.lesson is None
    assert old.confusable_points == new.confusable_points == (new.lesson.mistake,)
    with pytest.raises(CatalogError, match="display_content keys"):
        read(lesson=lesson, confusable_points=["二重登録"])
    with pytest.raises(CatalogError, match="display_content keys"):
        read()
