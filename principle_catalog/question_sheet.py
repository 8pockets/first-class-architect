"""Project source-checked questions into the shared Google Sheets layout."""

from __future__ import annotations

import json
import subprocess
from collections.abc import Sequence
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from principle_catalog.catalog import (
    CatalogError,
    coverage_assignment,
    display_facets,
    display_principles,
    display_question_reference,
)
from principle_catalog.chapters import ChapterCatalog, load_chapters
from principle_catalog.learning_priority import LearningPriority, load_priorities
from principle_catalog.learning_plan import load_plan
from principle_catalog.models import Catalog, Principle


QUESTION_SHEET_HEADERS = (
    "問題番号", "分野", "小項目", "学習範囲", "問題文", "選択肢A", "選択肢B", "正答",
    "解説", "出典", "図", "台帳リンク", "問題ID", "理解メモ", "学習優先度",
    "前提問題", "新規導入順（全層）",
    "画像URL①", "出典記事URL①", "画像の着目点①", "画像URL②", "出典記事URL②", "画像の着目点②",
    "学習ID",
)


def question_sheet_id(catalog: Catalog | ChapterCatalog, item: Principle) -> str | None:
    """Column M is stable across row moves and independent of display numbering."""
    if isinstance(catalog, Catalog):
        return item.id
    if not catalog.question_series:
        return None
    return f"{catalog.id.upper()}-{catalog.question_series}-{item.code.rsplit('.', 1)[-1].upper()}"


def _introduction_order(pool: list[dict]) -> dict[str, int]:
    try:
        result = subprocess.run(
            ["node", str(Path(__file__).with_name("export-order.mjs"))],
            input=json.dumps(pool), text=True, capture_output=True, check=True,
        )
        ordered = json.loads(result.stdout)
    except (OSError, subprocess.CalledProcessError, ValueError) as exc:
        raise CatalogError(f"cannot export study order with Node.js: {exc}") from exc
    if len(ordered) != len(pool) or set(ordered) != {item["itemId"] for item in pool}:
        raise CatalogError("incomplete new question order")
    return {key: i for i, key in enumerate(ordered, 1)}


def question_sheet_rows(
    catalog: Catalog,
    chapter_id: str,
    base_url: str,
    question_ids: Sequence[str] = (),
) -> tuple[tuple[str, ...], ...]:
    """Return A:M in display order. Sheets computes the note in column N."""
    return export_question_sheet(catalog, chapter_id, base_url, question_ids, include_priorities=False)["rows"]


def export_question_sheet(
    catalog: Catalog,
    chapter_id: str,
    base_url: str,
    question_ids: Sequence[str] = (),
    *,
    include_priorities: bool = True,
) -> dict:
    """Key O:Q and X by M so imports preserve N formulas and R:W images."""
    url = urlsplit(base_url)
    if url.scheme != "https" or not url.hostname or url.query or url.fragment:
        raise CatalogError("--base-url must be an HTTPS site root without a query or fragment")

    view: Catalog | ChapterCatalog
    if chapter_id == "steel":
        view = catalog
        items = display_principles(catalog, published_only=True)
        edition = catalog.question_editions.editions[catalog.question_editions.current]
    else:
        chapters = load_chapters(catalog.taxonomy.display_schema)
        chapter = next((entry for entry in chapters if entry.id == chapter_id), None)
        if chapter is None:
            raise CatalogError(f"unknown chapter: {chapter_id}")
        if chapter.question_series is None:
            raise CatalogError(f"chapter {chapter_id} needs a question_edition to export a question sheet")
        view = chapter
        items = chapter.principles
        edition = None

    priorities = load_priorities(chapter_id, items) if include_priorities else {}
    return _project_questions(catalog, view, chapter_id, base_url, items, edition, priorities, question_ids)


def project_draft(catalog: Catalog, chapter: ChapterCatalog, priorities: dict[str, LearningPriority]) -> dict:
    """Render an isolated, numbered revision without registering or publishing it."""
    if not chapter.question_edition or (priorities and priorities.keys() != {p.id for p in chapter.principles}):
        raise CatalogError("draft needs a numbered chapter and matching priorities")
    return _project_questions(catalog, chapter, chapter.id, "https://preview.invalid/",
                              chapter.principles, None, priorities, ())


def _project_questions(catalog, view, chapter_id, base_url, items, edition, priorities, question_ids):
    sheet_ids = {item.id: question_sheet_id(view, item) for item in items}
    if len(set(sheet_ids.values())) != len(items) or None in sheet_ids.values():
        raise CatalogError(f"missing or duplicate question sheet ID in {chapter_id}")

    selected = set(question_ids)
    missing = selected.difference(sheet_ids, sheet_ids.values())
    if missing:
        raise CatalogError(
            f"unknown or unpublished question IDs in {chapter_id}: {', '.join(sorted(missing))}"
        )

    labels = {
        subtopic.id: (group.title, subtopic.title)
        for group in view.taxonomy.groups
        for subtopic in group.subtopics
    }
    chapter_url = urljoin(f"{base_url.rstrip('/')}/", f"chapters/{chapter_id}/")
    priority_cells = {}
    references = {item.id: display_question_reference(view, item, edition) for item in items}
    prerequisites = {}
    learning_ids = {}
    plan_order = load_plan(view).get("order", {})
    pool = []
    rows = []
    for item in items:
        sheet_id = sheet_ids[item.id]
        if isinstance(view, ChapterCatalog):
            tier, order = view.tiers[item.id], item.order
        else:
            assignment = coverage_assignment(view, item)
            tier, order = assignment.tier, assignment.introduction_order
        if priorities:
            pool.append({
                **plan_order.get(item.id, {}),
                "itemId": sheet_id, "tier": tier, "order": order,
                "section": view.taxonomy.assignments[item.id],
                "learningPriority": priorities[item.id].rank,
                "prerequisites": [sheet_ids[key] for key in item.prerequisites],
            })
        if selected and item.id not in selected and sheet_id not in selected:
            continue
        learning_ids[sheet_id] = item.id
        prerequisites[sheet_id] = [references[key] for key in item.prerequisites]
        if priorities:
            priority = priorities[item.id]
            priority_cells[sheet_id] = {"rank": priority.rank, "note": priority.description}
        question = item.question
        if question is None:
            raise CatalogError(f"published principle has no confirmation question: {item.id}")

        group, subtopic = labels[view.taxonomy.assignments[item.id]]
        facets = display_facets(view, item)
        lines = []
        for facet in facets.sections:
            if not facet.values:
                continue
            if facet.kind == "table":
                lines.extend((facet.label, *facet.values))
            else:
                lines.append(facet.label + "：" + (" " if facets.lesson else "、").join(facet.values))
        explanation = "\n".join(lines)
        sources = [f"主教材 p.{page}" for page in item.source.pages]
        sources.extend(item.source.question_codes)
        sources.extend(
            " / ".join(part for part in (source.title, source.locator, source.url) if part)
            for source in item.source.authoritative_sources
        )
        rows.append((
            references[item.id], group, subtopic, catalog.coverage.tiers[tier].label,
            question.prompt, question.choice_a, question.choice_b, question.correct, explanation,
            "\n".join(sources), "台帳で表示" if question.figure else "", f"{chapter_url}#{item.code}", sheet_id,
        ))
    # Filter after ordering so --question-id preserves the whole-chapter rank.
    positions = _introduction_order(pool) if pool else {}
    return {
        "headers": QUESTION_SHEET_HEADERS, "rows": tuple(rows), "priorities": priority_cells,
        "prerequisites": prerequisites, "introduction_order": {key: positions[key] for key in priority_cells},
        "learning_ids": learning_ids,
    }
