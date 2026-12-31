"""The worked answer must survive every projection without altering quiz state."""

from dataclasses import replace
from pathlib import Path
from xml.etree import ElementTree

import pytest

from principle_catalog import catalog
from principle_catalog.catalog import CatalogError, display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.construction_diagrams import CONSTRUCTION_DIAGRAMS, FILING_DIAGRAMS, SITE_DIAGRAMS
from principle_catalog.foundation_diagrams import FOUNDATION_DIAGRAMS
from principle_catalog.lesson_diagrams import DIAGRAMS, render_diagram
from principle_catalog.load_diagrams import LOAD_DIAGRAMS
from principle_catalog.models import RuleDisplayContent
from principle_catalog.planning_diagrams import PLANNING_DIAGRAMS
from principle_catalog.question_sheet import question_sheet_rows
from principle_catalog.rc_diagrams import RC_DIAGRAMS
from principle_catalog.site import _content_revision, _explanation, _question_revision
from principle_catalog.steel_figures import STEEL_FIGURES
from principle_catalog.timber_diagrams import TIMBER_DIAGRAMS


@pytest.fixture(scope="module")
def steel(catalog_source):
    return catalog_source


def assert_sheet_lesson(text, facets):
    blocks = []
    for facet in facets.sections:
        assert facet.values
        if facet.kind == "table":
            blocks.extend([facet.label, *facet.values])
        else:
            blocks.append(f"{facet.label}：{' '.join(facet.values)}")
    assert text == "\n".join(blocks)


def test_all_steel_questions_have_complete_lessons_and_keep_their_approved_revisions(steel, steel_r3, steel_r5):
    from collections import Counter

    assert Counter(item.type for item in steel.principles) == {
        "principle": 126, "identification": 8, "rule": 37,
    }
    rows = {row[-1]: row[8] for row in question_sheet_rows(steel, "steel", "https://test.example/")}
    demos, diagrams = set(), set()
    for item in steel.principles:
        facets = display_facets(steel, item)
        lesson = facets.lesson
        assert lesson and lesson.mistake and lesson.takeaway
        if item.id in steel.question_editions.editions["K6-R6"].assignments:
            assert item.review_revision.content == _content_revision(item, facets)
            assert _question_revision(item, facets) == item.review_revision.revision
        else:
            assert item.review_revision is None
            assert _question_revision(item, facets) == _content_revision(item, facets)
        rendered = _explanation(steel, item, facets)
        assert 'class="lesson-sources"' in rendered
        assert ("<table" in rendered) == bool(lesson.table)
        assert ('class="lesson-more"' in rendered) == bool(lesson.more)
        assert_sheet_lesson(rows[item.id], facets)
        if lesson.demo:
            demos.add(lesson.demo)
        if lesson.diagram:
            diagrams.add(lesson.diagram)
    assert demos == {"slip", "edge-min", "plate"}
    for entry in steel_r5.principles:
        old = display_facets(steel_r5, entry).lesson
        if old.demo:
            demos.add(old.demo)
        if old.diagram:
            diagrams.add(old.diagram)
    assert demos == {
        "slip", "bolts", "edge-min", "brace",
        "slenderness", "plate", "uplift", "damper",
    }
    diagrams.update(display_facets(steel_r3, item).lesson.diagram for item in steel_r3.principles
                    if display_facets(steel_r3, item).lesson.diagram)
    assert diagrams == set(DIAGRAMS).difference(
        RC_DIAGRAMS, TIMBER_DIAGRAMS, LOAD_DIAGRAMS, PLANNING_DIAGRAMS, FOUNDATION_DIAGRAMS,
        CONSTRUCTION_DIAGRAMS, FILING_DIAGRAMS, SITE_DIAGRAMS,
    )


def test_steel_figures_are_accessible_and_can_repeat_on_one_page():
    for name, (description, _) in STEEL_FIGURES.items():
        svg = ElementTree.fromstring(render_diagram(name))
        assert svg.get("role") == "img"
        assert description and svg.get("aria-label") == description
        # Two cards can use the same drawing. Keep each self-contained and free of duplicate IDs.
        assert not any("id" in element.attrib for element in svg.iter()), name
        assert svg.find(".//image") is None, name
        assert svg.find(".//text") is not None, name


def test_steel_lesson_examples_distinguish_the_quantities_in_the_sheet_and_figure(steel_r3):
    steel = steel_r3
    rows = {row[0].split()[1]: row for row in question_sheet_rows(steel, "steel", "https://test.example/")}
    items = {item.id: item for item in steel.principles}

    def figure(number):
        lesson = display_facets(steel, items[rows[number][-1]]).lesson
        return "".join(render_diagram(lesson.diagram).split())

    plate = rows["Q024"][8]
    assert all(term in plate for term in ("結晶", "降伏点", "40mm", "325N/mm²", "295N/mm²"))
    assert "12.5mm" in figure("Q024")

    base = rows["Q235"][8]
    assert "60−40＝20kN" in base
    drawing = figure("Q235")
    assert all(term in drawing for term in ("Q120kN", "Q260kN", "40kN"))
    assert "20＋40−60＝0" in base
    assert "鉄骨を取り出す" in drawing and "RCが受ける力" in drawing

    # The two beam questions use different comparisons, even for the same steel grade.
    assert all(term in figure("Q049") for term in ("0.6m", "100kN", "0.4m", "150kN"))
    assert "断面二次モーメント" in rows["Q050"][8] and "I/2" in figure("Q050")
    assert "帯板" in figure("Q267") and "斜材" not in figure("Q267")


def test_steel_questions_disambiguate_limits_before_the_lesson_opens(steel_r3):
    steel = steel_r3
    rows = {row[0].split()[1]: row for row in question_sheet_rows(steel, "steel", "https://test.example/")}
    # The limiting sway case allows equality. Both choices must test shortening.
    prompt, a, b, correct = rows["Q054"][4:8]
    assert "水平移動が拘束されていない" in prompt
    assert "階高より短く" in a and "階高より短く" in b
    assert "できない" in {"A": a, "B": b}[correct]
    assert all("圧縮軸力" in cell for cell in rows["Q238"][4:7])
    for number, conditions, answer in [
        ("Q103", ("二面摩擦", "0.3T", "長期", "必要最小本数"), "3本"),
        ("Q191", ("ルート2", "地上階", "5/7を超え", "下限"), "1.5倍"),
        ("Q215", ("柱と柱", "削り仕上げ", "密着", "引張応力", "800kN", "上限"), "200kN"),
        ("Q283", ("ルート1", "許容応力度計算", "下限"), "0.3"),
    ]:
        prompt, a, b, correct = rows[number][4:8]
        assert all(condition in prompt for condition in conditions), number
        assert {"A": a, "B": b}[correct] == answer
        assert a != b


def test_uniform_bracing_example_crosses_a_threshold_but_the_counterexample_does_not(steel):
    from math import ceil

    item = next(i for i in steel.principles if i.id == "S-K6-WIDER-FLANGE-REDUCES-BRACING-DEMAND")
    lesson = display_facets(steel, item).lesson
    limits = [170 + 20 * n for n in (1, 2, 3)]
    assert [int(row[1]) for row in lesson.table[1:]] == limits
    for value in (220, 200):
        assert str(value) in item.question.prompt
    counts = [ceil((value - 170) / 20) for value in (200, 220)]
    answer = item.question.choice_a if item.question.correct == "A" else item.question.choice_b
    assert f"広い梁は{counts[0]}箇所" in answer and f"狭い梁は{counts[1]}箇所" in answer
    assert all(str(value) in lesson.more for value in (205, 200))
    assert f"両方とも{ceil((205 - 170) / 20)}箇所" in lesson.more


@pytest.mark.parametrize("chapter_id,types,drawings,expected_demos", [
    ("rc", {"principle": 146, "rule": 31}, RC_DIAGRAMS, {
        "rc-order", "rc-slab", "rc-vibration", "rc-modulus",
        "rc-span", "rc-spacing", "rc-moment", "rc-pitch",
    }),
    ("timber", {"principle": 27, "rule": 35, "identification": 1}, TIMBER_DIAGRAMS, {
        "timber-quantity", "timber-balance",
    }),
    ("loads", {"principle": 50, "rule": 96}, LOAD_DIAGRAMS, {
        "loads-speed", "loads-rt", "loads-depth", "loads-brace-share", "loads-site-gain",
    }),
    ("planning", {"principle": 71, "rule": 49, "identification": 5}, PLANNING_DIAGRAMS, {
        "planning-limit", "planning-center", "planning-pdelta", "planning-length",
    }),
    ("soil", {"principle": 67, "rule": 18}, FOUNDATION_DIAGRAMS, set()),
    ("foundation", {"principle": 49, "rule": 16}, FOUNDATION_DIAGRAMS, {
        "foundation-rigidity", "foundation-soil-spring",
    }),
    ("construction-planning", {"principle": 16, "rule": 16, "identification": 8}, CONSTRUCTION_DIAGRAMS, {
        "construction-join", "construction-delay",
    }),
    ("construction-site", {"principle": 8, "rule": 61, "identification": 5}, SITE_DIAGRAMS, {
        "construction-contract",
    }),
    ("construction-filings", {"rule": 56, "identification": 5}, FILING_DIAGRAMS, {
        "construction-scaffold", "construction-removal",
    }),
])
@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_chapter_cards_and_sheet_keep_each_lesson_and_only_the_approved_revision(
    steel, extra_chapters, chapter_id, types, drawings, expected_demos,
):
    from collections import Counter

    chapter = next(c for c in extra_chapters if c.id == chapter_id)
    assert Counter(item.type for item in chapter.principles) == types
    sheet = question_sheet_rows(steel, chapter_id, "https://test.example/")
    text = {row[11].split("#")[1]: row[8] for row in sheet}
    demos, diagrams = set(), set()
    archived = archived_edition(chapter)
    previous = archived[1] if archived else None
    for item in chapter.principles:
        facets = display_facets(chapter, item)
        lesson = facets.lesson
        assert lesson and lesson.mistake and lesson.takeaway
        revision = _question_revision(item, facets)
        if chapter.question_edition == "K5-R3" and item.id == "structure.planning.design-peak":
            # Q093 was clarified after K5-R3 shipped. No K5-R2 progress is carried.
            assert previous and item.id not in previous.question_numbers
            assert item.review_revision.content == _content_revision(item, facets)
            assert revision == "917c3cd893fef76aeafe8f94e8473464d6cc601ec441f522b70a18059c065904"
            assert revision == item.review_revision.revision
            for output in (text[item.id], _explanation(chapter, item, facets)):
                assert "載荷初期に同じ圧縮応力" in output and "最大応力時はそれぞれの頂点" in output
        elif previous and item.id in previous.question_numbers and (
            chapter_id == "rc" or item.review_revision is not None
        ):
            assert item.review_revision.content == _content_revision(item, facets)
            assert revision == item.review_revision.revision
        else:
            assert item.review_revision is None
            assert revision == _content_revision(item, facets)
        changed = replace(item, question=replace(item.question, prompt=item.question.prompt + "（改題）"))
        assert _question_revision(changed, facets) != revision
        rendered = _explanation(chapter, item, facets)
        assert 'class="lesson-sources"' in rendered and 'class="lesson-images"' in rendered
        assert_sheet_lesson(text[item.id], facets)
        if lesson.diagram:
            diagrams.add(lesson.diagram)
            assert drawings[lesson.diagram][0] in rendered
        if lesson.demo:
            demos.add(lesson.demo)
            assert f'data-demo="{lesson.demo}"' in rendered
    if previous:
        if chapter_id == "rc":
            assert demos == {"rc-order", "rc-slab", "rc-modulus", "rc-span", "rc-moment", "rc-spacing"}
        else:
            assert demos == expected_demos
    while archived:
        _, previous = archived
        archived = archived_edition(previous)
        for item in previous.principles:
            lesson = display_facets(previous, item).lesson
            if lesson.diagram:
                diagrams.add(lesson.diagram)
            if lesson.demo:
                demos.add(lesson.demo)
    if chapter_id in {"soil", "foundation"}:
        assert diagrams <= set(drawings)
    else:
        assert diagrams == set(drawings)
    assert demos == expected_demos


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
