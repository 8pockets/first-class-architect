import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from copy import deepcopy
from pathlib import Path

import pytest
import yaml

from principle_catalog.__main__ import main
from principle_catalog.catalog import CatalogError, display_principles
from principle_catalog.chapters import load_chapters
from principle_catalog.figures import question_figure
from principle_catalog.lesson_diagrams import render_diagram
from principle_catalog import learning_priority
from principle_catalog.question_sheet import QUESTION_SHEET_HEADERS, export_question_sheet, question_sheet_rows


BASE_URL = "https://example.org/study/"


@pytest.fixture(scope="module")
def rc_source():
    return yaml.safe_load(Path("data/principles/chapters/rc.yaml").read_text())


@pytest.fixture(scope="module")
def rc_sample(rc_source):
    # Keep invalid-input cases independent of the number of published questions.
    by_id = {item["id"]: item for section in rc_source["sections"] for item in section["principles"]}
    items = [deepcopy(by_id[key]) for key in (
        "beam-flexure-shear", "beam-shear-reserve",
        "beam-bar-strength-anchorage-length", "slab-thickness-short-span",
    )]
    for item in items:
        item.pop("prerequisites", None)
        item["display_content"]["lesson"].pop("related", None)
    # Keep the cycle case in the same tier regardless of editorial changes.
    items[1]["tier"] = items[0]["tier"]
    items[1]["prerequisites"] = [items[0]["id"]]
    section = {**rc_source["sections"][0], "principles": items}
    return {**rc_source, "sections": [section]}


@pytest.fixture
def small_chapter(rc_sample):
    return deepcopy(rc_sample)


@pytest.mark.fixed_catalog
@pytest.mark.parametrize("field, reference", [
    ("prompt", "教 材の規定"),
    ("A", "上記の表"),
    ("B", "前述の内容"),
    ("prompt", "下図の配置"),
    ("reason", "テキストを参照"),
    ("applicability", "教材の表による"),
])
def test_study_text_cannot_require_external_material(catalog, tmp_path, field, reference, small_chapter):
    items = small_chapter["sections"][0]["principles"]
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
    (tmp_path / "rc.yaml").write_text(yaml.safe_dump(small_chapter, allow_unicode=True))
    with pytest.raises(CatalogError, match="self-contained"):
        load_chapters(catalog.taxonomy.display_schema, tmp_path)


def test_published_questions_stand_alone_and_keep_sources_and_embedded_figures(catalog):
    rows = question_sheet_rows(catalog, "steel", BASE_URL)
    assert all("教材" not in "".join(row[4:9]) for row in rows)
    assert any("教材" in row[9] for row in rows)
    assert any("図1" in row[5] and row[10] for row in rows)
    assert all(row[0].startswith("K6-R7 ") and "06_鉄骨構造.pdf" in row[9] for row in rows)
    prior = catalog.question_editions.editions["K6-R5"]
    by_number = {prior.reference(row[12]): row for row in rows if row[12] in prior.assignments}
    assert "たわみ" in by_number["K6-R5 Q023"][4]
    bracing = next(row for row in rows if row[0] == "K6-R7 Q039")
    assert all(value in bracing[4] for value in ("170＋20n", "130＋20n", "λ＝200"))
    assert "3箇所" in bracing[5] and "4箇所" in bracing[6] and "3.5" in bracing[8]
    assert "許容値を超え" in by_number["K6-R5 Q097"][4]


def test_steel_sheet_preserves_number_key_and_public_link(catalog):
    rows = question_sheet_rows(catalog, "steel", BASE_URL)
    items = display_principles(catalog, published_only=True)
    edition = catalog.question_editions.editions[catalog.question_editions.current]

    assert QUESTION_SHEET_HEADERS == (
        "問題番号", "分野", "小項目", "学習範囲", "問題文", "選択肢A", "選択肢B", "正答",
        "解説", "出典", "図", "台帳リンク", "問題ID", "理解メモ", "学習優先度",
        "前提問題", "新規導入順（全層）",
        "画像URL①", "出典記事URL①", "画像の着目点①", "画像URL②", "出典記事URL②", "画像の着目点②",
        "学習ID",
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


@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_rc_sheet_exports_typed_explanation_and_source(catalog):
    first = "RC-K7-BEAM-FLEXURE-SHEAR"
    rule = "RC-K7-BEAM-BAR-STRENGTH-ANCHORAGE-LENGTH"
    study_id = "structure.rc.beam-bar-strength-anchorage-length"

    rows = question_sheet_rows(catalog, "rc", BASE_URL, (study_id, first))
    assert [row[12] for row in rows] == [first, rule]
    assert rows[0][:4] == ("K7-R4 Q028", "鉄筋コンクリート構造（RC造）", "梁の壊れ方", "骨格")
    assert rows[1][0] == "K7-R4 Q054"
    assert rows[0][8].startswith("答えの決め手：")
    assert rows[1][8].startswith("答えの決め手：")
    assert "\n鉄筋から柱へ渡す力を比べる：" in rows[1][8]
    assert "\n間違えやすい点：" in rows[1][8]
    assert "P22・P39・P77（問題コード 02113・27121）" in rows[1][9]
    assert rows[1][10:] == ("", f"{BASE_URL}chapters/rc/#{study_id}", rule)

    with pytest.raises(CatalogError, match="unknown or unpublished question IDs"):
        question_sheet_rows(catalog, "steel", BASE_URL, (rule,))


@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_rc_floor_slabs_keep_their_numbers_and_learning_links(catalog):
    rows = question_sheet_rows(catalog, "rc", BASE_URL)
    slabs = [row for row in rows if row[2] == "床の厚さと変形"]
    expected = [
        ("K7-R4 Q067", "slab-thickness-short-span", "標準", "B"),
        ("K7-R4 Q068", "cantilever-slab-support-thickness", "標準", "A"),
        ("K7-R4 Q069", "slab-omission", "発展", "B"),
        ("K7-R4 Q070", "slab-diaphragm-stiffness", "骨格", "A"),
        ("K7-R4 Q071", "diaphragm-wall-force", "発展", "A"),
    ]
    for row, (number, slug, tier, answer) in zip(slabs, expected, strict=True):
        assert (row[0], row[3], row[7]) == (number, tier, answer)
        assert row[11] == f"{BASE_URL}chapters/rc/#structure.rc.{slug}"
        assert row[12] == f"RC-K7-{slug.upper()}"


@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_rc_published_numbers_sources_and_learning_keys(catalog):
    rows = question_sheet_rows(catalog, "rc", BASE_URL)
    assert sorted(row[0] for row in rows) == [f"K7-R4 Q{n:03d}" for n in range(1, 178)]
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
    assert len(export["rows"][0]) == 13  # A:M only, N is a live formula
    assert export["rows"][0][-1] == question_id
    assert export["learning_ids"] == {question_id: "structure.rc.beam-flexure-shear"}
    assert list(export["priorities"]) == [question_id]
    assert export["priorities"][question_id]["rank"] == "S"
    assert "直接出題は未確認" in export["priorities"][question_id]["note"]


@pytest.mark.parametrize("chapter", ["steel", "rc", "timber", "loads", "planning", "soil", "foundation", "construction-planning", "construction-site", "construction-filings"])
@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_learning_ids_match_journal_keys_even_when_rows_move(catalog, chapter, extra_chapters):
    sheet = export_question_sheet(catalog, chapter, BASE_URL)
    items = (display_principles(catalog, published_only=True) if chapter == "steel" else
             next(c for c in extra_chapters if c.id == chapter).principles)
    keys = sheet["learning_ids"]
    assert len(keys) == len(set(keys.values())) == len(sheet["rows"])
    assert [keys[row[12]] for row in reversed(sheet["rows"])] == [item.id for item in reversed(items)]
    last = sheet["rows"][-1][12]
    subset = export_question_sheet(catalog, chapter, BASE_URL, [keys[last]], include_priorities=False)
    assert subset["learning_ids"] == {last: keys[last]}


@pytest.mark.parametrize("chapter,counts,provisional", [
    ("steel", {"S": 41, "A": 49, "B": 71, "C": 10}, 0),
    ("rc", {"S": 31, "A": 56, "B": 74, "C": 16}, 0),
    ("timber", {"S": 6, "A": 20, "B": 36, "C": 1}, 0),
    ("loads", {"S": 22, "A": 52, "B": 66, "C": 6}, 9),
    ("planning", {"S": 7, "A": 40, "B": 76, "C": 2}, 12),
    ("soil", {"S": 10, "A": 24, "B": 44, "C": 7}, 0),
    ("foundation", {"S": 13, "A": 19, "B": 29, "C": 4}, 0),
    ("construction-planning", {"S": 3, "A": 16, "B": 19, "C": 2}, 15),
    ("construction-site", {"S": 5, "A": 28, "B": 34, "C": 7}, 11),
    ("construction-filings", {"S": 9, "A": 18, "B": 24, "C": 10}, 28),
])
@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_priorities_are_keyed_by_sheet_id(catalog, chapter, counts, provisional):
    export = export_question_sheet(catalog, chapter, BASE_URL)
    cells = export["priorities"]
    assert set(cells) == {r[12] for r in export["rows"]}
    assert Counter(cell["rank"] for cell in cells.values()) == counts
    assert sum("暫定評価" in cell["note"] for cell in cells.values()) == provisional


@pytest.mark.parametrize("chapter,links", [
    ("rc", 97), ("steel", 137), ("timber", 16), ("loads", 19), ("planning", 20),
    ("soil", 13), ("foundation", 14),
    ("construction-planning", 23), ("construction-site", 23), ("construction-filings", 28),
])
@pytest.mark.usefixtures("loaded_sheet_chapters")
def test_every_prerequisite_and_available_lower_layer_is_introduced_first(catalog, chapter, links):
    sheet = export_question_sheet(catalog, chapter, BASE_URL)
    rows = sheet["rows"]
    order = sheet["introduction_order"]
    deps = sheet["prerequisites"]
    assert set(order) == set(deps) == {row[12] for row in rows}
    assert sorted(order.values()) == list(range(1, len(rows) + 1))
    assert sum(len(prior) for prior in deps.values()) == links
    positions = {row[0]: order[row[12]] for row in rows}
    first_positions = {}
    for number, group, section, layer, *_ in rows:
        key = (group, section, layer)
        position = positions[number]
        first_positions[key] = min(first_positions.get(key, position), position)
    layers = ("骨格", "標準", "発展")
    for number, group, section, layer, *_, key in rows:
        assert all(positions[ref] < positions[number] for ref in deps[key])
        if chapter in ("steel", "rc"):
            # The reviewed learning path replaces the implicit layer order.
            continue
        for lower in layers[:layers.index(layer)]:
            earlier = first_positions.get((group, section, lower))
            assert earlier is None or earlier < positions[number]
    if chapter == "steel":
        from principle_catalog.learning_plan import load_plan
        assert order == {key: row["planOrder"] for key, row in load_plan(catalog)["order"].items()}
    if chapter == "rc":
        # Q144 now belongs to the optional set. Keep the printed numbers stable.
        assert [order[r[12]] for r in rows] == [*range(1, 144), 177, *range(144, 177)]
        key = "RC-K7-BEAM-SHEAR-RESERVE"
        subset = export_question_sheet(catalog, chapter, BASE_URL, [key])
        assert subset["prerequisites"] == {key: ["K7-R4 Q028", "K7-R4 Q029"]}
        assert subset["introduction_order"] == {key: order[key]}
        assert order[key] > 2


@pytest.mark.fixed_catalog
@pytest.mark.parametrize("bad,reason", [
    (["missing"], "unknown prerequisite"),
    (["beam-flexure-shear"], "prerequisite cycle"),
    (["beam-shear-reserve"], "prerequisite cycle"),
    (["slab-thickness-short-span"], "later tier"),
    (["beam-shear-reserve", "beam-shear-reserve"], "duplicates"),
])
def test_chapter_rejects_impossible_prerequisites(catalog, tmp_path, bad, reason, small_chapter):
    small_chapter["sections"][0]["principles"][0]["prerequisites"] = bad
    (tmp_path / "rc.yaml").write_text(yaml.safe_dump(small_chapter, allow_unicode=True))
    with pytest.raises(CatalogError, match=reason):
        load_chapters(catalog.taxonomy.display_schema, tmp_path)


@pytest.mark.fixed_catalog
@pytest.mark.parametrize("problem", ["missing", "unknown", "duplicate", "rank", "basis"])
def test_priority_must_cover_exactly_the_registered_questions(catalog, tmp_path, monkeypatch, problem):
    item = display_principles(catalog, published_only=True)[0]
    row = f"{item.id}: {{rank: A, basis: 理解と応用, direct: false}}\n"
    data = {
        "missing": "{}",
        "unknown": row + "other: {}",
        "duplicate": row * 2,
        "rank": row.replace("rank: A", "rank: Z"),
        "basis": row.replace("rank: A", "rank: S"),
    }
    (tmp_path / "steel.yaml").write_text(data[problem])
    monkeypatch.setattr(learning_priority, "PRIORITY_PATH", tmp_path)
    with pytest.raises(CatalogError):
        learning_priority.load_priorities("steel", (item,))


@pytest.mark.fixed_catalog
def test_new_chapter_number_is_independent_of_its_display_order(catalog, tmp_path, monkeypatch, rc_source):
    original_rows = question_sheet_rows(catalog, "rc", BASE_URL)
    chapter = deepcopy(rc_source)
    sections = chapter["sections"]
    slabs = next(i for i, section in enumerate(sections) if section["id"] == "floor-slabs")
    sections.insert(0, sections.pop(slabs))
    path = tmp_path / "rc.yaml"
    path.write_text(yaml.safe_dump(chapter, allow_unicode=True))
    monkeypatch.setattr("principle_catalog.question_sheet.load_chapters", lambda schema: load_chapters(schema, tmp_path))

    reordered_rows = question_sheet_rows(catalog, "rc", BASE_URL)
    edition = chapter["question_edition"]
    assert reordered_rows[0][0] == ("K7-R1 Q006" if edition == "K7-R1" else "K7-R2 Q018")
    assert {row[12]: row for row in reordered_rows} == {row[12]: row for row in original_rows}

    chapter["question_edition"] = "K7-R3"
    path.write_text(yaml.safe_dump(chapter, allow_unicode=True))
    next_edition_rows = question_sheet_rows(catalog, "rc", BASE_URL)
    for prior, current in zip(reordered_rows, next_edition_rows, strict=True):
        assert current[0] == prior[0].replace(edition, "K7-R3")
        assert current[1:] == prior[1:]


@pytest.mark.fixed_catalog
def test_numbered_chapter_rejects_duplicate_question_numbers(catalog, tmp_path, small_chapter):
    cards = small_chapter["sections"][0]["principles"]
    cards[1]["number"] = cards[0]["number"]
    (tmp_path / "rc.yaml").write_text(yaml.safe_dump(small_chapter, allow_unicode=True))
    with pytest.raises(CatalogError, match="number must be positive and unique"):
        load_chapters(catalog.taxonomy.display_schema, tmp_path)


def assert_blank_lesson_checks(out, numbers):
    # Keep the author-only assessment separate from the blind questions and answer key.
    tables = [block.splitlines() for block in (out / "lesson-checks.md").read_text().split("\n\n")
              if block.startswith("|")]
    headers = [
        ["問題番号", "イメージ", "因果関係", "専門用語", "図解", "誤解の解消", "応用", "正確性", "実画面"],
        ["問題番号", "疑問と直感", "なぜそうなるか・説明の抜け", "反例と成立条件", "出典の位置", "修正と再確認"],
    ]
    assert len(tables) == len(headers)
    for table, header in zip(tables, headers, strict=True):
        assert all(line.startswith("|") and line.endswith("|") for line in table)
        cells = [[cell.strip() for cell in line[1:-1].split("|")] for line in table]
        assert cells[0] == header
        assert cells[1] == ["---"] * len(header)
        assert cells[2:] == [[number] + [""] * (len(header) - 1) for number in numbers]


@pytest.mark.fixed_catalog
def test_blind_review_selects_existing_questions_without_answers_or_hints(tmp_path, catalog, rc_source):
    script = Path(".agents/skills/architect-questions/scripts/review.py")
    out = tmp_path / "blind"
    edition = catalog.question_editions.current
    issued = catalog.question_editions.editions[edition].assignments
    steel_keys = (
        "S-K6-BRACE-HYSTERESIS-BY-SLENDERNESS",
        "S-K6-WIDER-FLANGE-REDUCES-BRACING-DEMAND",
        "S-K6-EXAM-SN-THICKNESS-F",
    )
    rc = rc_source["question_edition"]
    numbers = [f"{rc} Q001", *(f"{edition} Q{issued[key]:03d}" for key in steel_keys), f"{rc} Q024"]
    result = subprocess.run([sys.executable, str(script), "--out", str(out), "--blind", *numbers],
                            check=True, capture_output=True, text=True)
    assert "誤答側" not in result.stdout
    assert not (out / "author-preview.html").exists()
    blind = (out / "questions.md").read_text()
    checks = (out / "answer-checks.md").read_text()
    rows = {r[0]: r for chapter in ("steel", "rc")
            for r in question_sheet_rows(catalog, chapter, BASE_URL)}
    assert re.findall(r"^## (.*)$", blind, re.M) == numbers
    assert re.findall(r"^\| (K\S+ Q\d+) \|", checks, re.M) == numbers
    assert_blank_lesson_checks(out, numbers)
    for number in numbers:
        row = rows[number]
        assert all(text in blind for text in row[4:7])
        assert all(text not in blind for text in (row[8].splitlines()[0], row[11], row[12]))
    image, = re.findall(r"!\[.*?\]\(([^)]+\.svg)\)", blind)
    assert ET.parse(out / image).getroot().get("aria-label")
    assert "正答" not in blind and "答えの決め手" not in blind
    assert not (out / "export.json").exists()
    assert not (out / "priority.yaml").exists()


@pytest.mark.fixed_catalog
def test_unassessed_draft_can_be_reviewed_before_publication(tmp_path, rc_source):
    root = Path.cwd()
    script = root / ".agents/skills/architect-questions/scripts/review.py"
    chapter = deepcopy(rc_source)
    section = chapter["sections"][0]
    number = 1 + max(r["number"] for s in chapter["sections"] for r in s["principles"])
    item = dict(section["principles"][0], id="review-sample", number=number)
    item["question"]["prompt"] = "試作例。" + item["question"]["prompt"]
    static = next(p for s in chapter["sections"] for p in s["principles"]
                  if p["id"] == "beam-bar-strength-anchorage-length")
    illustrated = dict(static, id="review-with-figure", number=number + 1, question={
        "prompt": "下図で囲まれた面積を比べる。正しい結論はどちらか。",
        "choices": {"A": "図1が大きい", "B": "図2が大きい"}, "correct": "A",
        "figure": "hysteresis-loops-v1",
    })
    illustrated["principle"] = "試作の見出し <テスト> & 梁"
    draft = {"id": "rc", "question_edition": chapter["question_edition"],
             "sections": [{**section, "principles": [item, illustrated]}]}
    source, out = tmp_path / "draft.yaml", tmp_path / "out"
    source.write_text(yaml.safe_dump(draft, allow_unicode=True))
    subprocess.run([sys.executable, str(script), "--repo", str(root),
                    "--draft", str(source), "--out", str(out)], check=True)
    preview = json.loads((out / "export.json").read_text())
    assert preview["headers"][13:17] == ["理解メモ", "学習優先度", "前提問題", "新規導入順（全層）"]
    assert preview["prerequisites"] == {"RC-K7-REVIEW-SAMPLE": [], "RC-K7-REVIEW-WITH-FIGURE": []}
    assert preview["headers"][23] == "学習ID"
    assert preview["learning_ids"] == {"RC-K7-REVIEW-SAMPLE": "structure.rc.review-sample",
                                       "RC-K7-REVIEW-WITH-FIGURE": "structure.rc.review-with-figure"}
    report = json.loads((out / "report.json").read_text())
    assert report["study_order"]["rc"]["links"] == sum(
        len(item.get("prerequisites", [])) for s in rc_source["sections"] for item in s["principles"]
    )
    assert set(report["study_order"]) == {"rc"}
    assert report["study_order"]["rc"]["order_checked"]
    assert len(preview["rows"][0]) == 13
    assert "review-sample" in (out / "priority.yaml").read_text()
    blind = (out / "questions.md").read_text()
    checks = (out / "answer-checks.md").read_text()
    assert all(row[0] in checks for row in preview["rows"])
    assert_blank_lesson_checks(out, [row[0] for row in preview["rows"]])
    image, = re.findall(r"!\[.*?\]\(([^)]+\.svg)\)", blind)
    assert blind.index(illustrated["question"]["prompt"]) < blind.index(image) < blind.index("図1が大きい")
    svg = ET.parse(out / image).getroot()
    assert svg.tag == "{http://www.w3.org/2000/svg}svg"
    assert svg.get("aria-label") and svg.findall(".//{http://www.w3.org/2000/svg}path")
    assert "図1" in "".join(svg.itertext()) and "図2" in "".join(svg.itertext())
    author = (out / "author-preview.html").read_text()
    assert re.findall(r'data-study-id="([^"]+)"', author) == list(preview["learning_ids"].values())
    assert "試作の見出し &lt;テスト&gt; &amp; 梁" in author
    assert question_figure("hysteresis-loops-v1") in author
    assert author.count('data-demo="rc-order"') == 1
    assert author.count("data-answer-disclosure open") == 2
    for asset in ("rule-lessons.css", "rule-demos.js", "figure-viewer.js"):
        assert (root / "principle_catalog/static" / asset).read_text() in author
    assert "preview.invalid" not in author and "<script src=" not in author
    assert re.findall(r'<span>正解</span><strong>([AB])</strong>', author) == [row[7] for row in preview["rows"]]
    assert all(row[0] in author for row in preview["rows"])
    for text in (item["conclusion"], illustrated["display_content"]["rule"], render_diagram("rc-bond"),
                 illustrated["sources"][0]["locator"], "答えの決め手"):
        assert text in author and text not in blind
    assert all(hint not in blind for hint in ("正答", "rc-order", "lesson-diagram", "author-preview"))
