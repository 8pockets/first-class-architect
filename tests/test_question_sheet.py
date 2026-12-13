import json
import sys
from pathlib import Path

import pytest
import yaml

from principle_catalog.__main__ import main
from principle_catalog.catalog import CatalogError, display_principles, load_catalog
from principle_catalog.chapters import load_chapters
from principle_catalog.question_sheet import QUESTION_SHEET_HEADERS, question_sheet_rows


BASE_URL = "https://example.org/study/"


@pytest.fixture(scope="module")
def catalog():
    return load_catalog()


@pytest.mark.parametrize("field, reference", [
    ("prompt", "教 材の規定"),
    ("A", "上記の表"),
    ("B", "前述の内容"),
    ("prompt", "下図の配置"),
    ("reason", "テキストを参照"),
    ("applicability", "教材の表による"),
])
def test_study_text_cannot_require_external_material(catalog, tmp_path, field, reference):
    data = yaml.safe_load(Path("data/principles/chapters/rc.yaml").read_text())
    items = [item for section in data["sections"] for item in section["principles"]]
    item = next(i for i in items if i["type"] == ("rule" if field == "applicability" else "principle"))
    if field == "applicability":
        item["display_content"][field].append(reference)
    elif field == "reason":
        item[field] = reference
    elif field == "prompt":
        item["question"][field] = reference + "について、正しい結論はどちらか。"
    else:
        item["question"]["choices"] = {"A": "比較する条件", "B": "比較する対象"}
        item["question"]["choices"][field] = reference
    (tmp_path / "rc.yaml").write_text(yaml.safe_dump(data, allow_unicode=True))
    with pytest.raises(CatalogError, match="self-contained"):
        load_chapters(catalog.taxonomy.display_schema, tmp_path)


def test_published_questions_stand_alone_and_keep_sources_and_embedded_figures(catalog):
    rows = question_sheet_rows(catalog, "steel", BASE_URL)
    assert all("教材" not in "".join(row[4:9]) for row in rows)
    assert any("教材" in row[9] for row in rows)
    assert any("図1" in row[5] and row[10] for row in rows)
    by_number = {row[0]: row for row in rows}
    assert "たわみ" in by_number["K6-R3 Q047"][4]
    bracing = by_number["K6-R3 Q075"]
    assert all(value in bracing[4] for value in ("170＋20n", "130＋20n", "λ＝200"))
    assert "2箇所から4箇所" in bracing[8]
    assert "許容値を超え" in by_number["K6-R3 Q208"][4]


def test_steel_sheet_preserves_number_key_and_public_link(catalog):
    rows = question_sheet_rows(catalog, "steel", BASE_URL)
    items = display_principles(catalog, published_only=True)
    edition = catalog.question_editions.editions[catalog.question_editions.current]

    assert QUESTION_SHEET_HEADERS == (
        "問題番号", "分野", "小項目", "学習範囲", "問題文", "選択肢A", "選択肢B", "正答",
        "解説", "出典", "図", "台帳リンク", "問題ID", "理解メモ",
    )
    assert len(rows) == len(items)
    assert len({row[12] for row in rows}) == len(rows)
    for row, item in zip(rows, items, strict=True):
        assert len(row) == 13
        assert all(isinstance(cell, str) for cell in row)
        assert row[0] == edition.reference(item.id)
        assert row[4:8] == (
            item.question.prompt, item.question.choice_a, item.question.choice_b, item.question.correct,
        )
        assert row[10:] == (
            "台帳で表示" if item.question.figure else "",
            f"{BASE_URL}chapters/steel/#{item.code}",
            item.id,
        )


def test_rc_sheet_exports_typed_explanation_and_source(catalog):
    first = "RC-K7-BEAM-FLEXURE-SHEAR"
    rule = "RC-K7-BEAM-BAR-STRENGTH-ANCHORAGE-LENGTH"
    study_id = "structure.rc.beam-bar-strength-anchorage-length"

    rows = question_sheet_rows(catalog, "rc", BASE_URL, (study_id, first))
    assert [row[12] for row in rows] == [first, rule]
    assert rows[0][:4] == ("K7-R1 Q001", "鉄筋コンクリート構造（RC造）", "梁の設計", "骨格")
    assert rows[1][0] == "K7-R1 Q003"
    assert rows[0][8].startswith("結論：")
    assert rows[1][8].startswith("規定：")
    assert "\n適用範囲：" in rows[1][8]
    assert "P22（問題コード 02113・27121）" in rows[1][9]
    assert rows[1][10:] == ("", f"{BASE_URL}chapters/rc/#{study_id}", rule)

    with pytest.raises(CatalogError, match="unknown or unpublished question IDs"):
        question_sheet_rows(catalog, "steel", BASE_URL, (rule,))


def test_rc_floor_slabs_keep_their_numbers_and_learning_links(catalog):
    rows = question_sheet_rows(catalog, "rc", BASE_URL)
    slabs = [row for row in rows if row[2] == "床スラブ"]
    expected = [
        ("K7-R1 Q006", "slab-diaphragm-stiffness", "骨格", "A"),
        ("K7-R1 Q007", "slab-thickness-short-span", "標準", "B"),
        ("K7-R1 Q008", "cantilever-slab-support-thickness", "標準", "A"),
        ("K7-R1 Q009", "secondary-beam-deflection", "骨格", "B"),
        ("K7-R1 Q010", "slab-depth-deflection", "標準", "A"),
        ("K7-R1 Q011", "slab-serviceability", "発展", "A"),
        ("K7-R1 Q012", "slab-bar-spacing", "標準", "A"),
        ("K7-R1 Q013", "slab-shrinkage-steel", "発展", "B"),
        ("K7-R1 Q014", "cantilever-vertical-motion", "骨格", "A"),
    ]
    for row, (number, slug, tier, answer) in zip(slabs, expected, strict=True):
        assert (row[0], row[3], row[7]) == (number, tier, answer)
        assert row[11] == f"{BASE_URL}chapters/rc/#structure.rc.{slug}"
        assert row[12] == f"RC-K7-{slug.upper()}"


def test_rc_published_numbers_sources_and_learning_keys(catalog):
    rows = question_sheet_rows(catalog, "rc", BASE_URL)
    assert sorted(row[0] for row in rows) == [f"K7-R1 Q{n:03d}" for n in range(1, 181)]
    assert len({row[12] for row in rows}) == len(rows)
    assert len({row[4] for row in rows}) == len(rows)
    for row in rows:
        assert row[8] and row[9]
        assert row[12].startswith("RC-K7-")
        slug = row[12].removeprefix("RC-K7-").lower()
        assert row[11] == f"{BASE_URL}chapters/rc/#structure.rc.{slug}"


def test_export_question_sheet_cli(catalog, monkeypatch, capsys):
    question_id = "RC-K7-BEAM-FLEXURE-SHEAR"
    monkeypatch.setattr("principle_catalog.__main__.load_catalog", lambda: catalog)
    monkeypatch.setattr(sys, "argv", [
        "principle-catalog", "export-question-sheet", "--chapter", "rc",
        "--base-url", BASE_URL, "--question-id", question_id,
    ])
    assert main() == 0
    export = json.loads(capsys.readouterr().out)
    assert export["headers"] == list(QUESTION_SHEET_HEADERS)
    assert len(export["rows"]) == 1
    assert len(export["rows"][0]) == len(export["headers"]) - 1
    assert export["rows"][0][-1] == question_id


def test_new_chapter_number_is_independent_of_its_display_order(catalog, tmp_path, monkeypatch):
    original_rows = question_sheet_rows(catalog, "rc", BASE_URL)
    chapter = yaml.safe_load(Path("data/principles/chapters/rc.yaml").read_text())
    sections = chapter["sections"]
    slabs = next(i for i, section in enumerate(sections) if section["id"] == "floor-slabs")
    sections.insert(0, sections.pop(slabs))
    path = tmp_path / "rc.yaml"
    path.write_text(yaml.safe_dump(chapter, allow_unicode=True))
    monkeypatch.setattr("principle_catalog.question_sheet.load_chapters", lambda schema: load_chapters(schema, tmp_path))

    reordered_rows = question_sheet_rows(catalog, "rc", BASE_URL)
    assert reordered_rows[0][0] == "K7-R1 Q006"
    assert {row[12]: row for row in reordered_rows} == {row[12]: row for row in original_rows}

    chapter["question_edition"] = "K7-R2"
    path.write_text(yaml.safe_dump(chapter, allow_unicode=True))
    next_edition_rows = question_sheet_rows(catalog, "rc", BASE_URL)
    for prior, current in zip(reordered_rows, next_edition_rows, strict=True):
        assert current[0] == prior[0].replace("K7-R1", "K7-R2")
        assert current[1:] == prior[1:]


def test_numbered_chapter_rejects_duplicate_question_numbers(catalog, tmp_path):
    chapter = yaml.safe_load(Path("data/principles/chapters/rc.yaml").read_text())
    cards = chapter["sections"][0]["principles"]
    cards[1]["number"] = cards[0]["number"]
    (tmp_path / "rc.yaml").write_text(yaml.safe_dump(chapter, allow_unicode=True))
    with pytest.raises(CatalogError, match="number must be positive and unique"):
        load_chapters(catalog.taxonomy.display_schema, tmp_path)
