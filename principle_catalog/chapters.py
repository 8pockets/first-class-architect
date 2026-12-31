"""Load source-checked chapters that use the shared study card format."""

from __future__ import annotations

import re
from dataclasses import dataclass, field, replace
from graphlib import CycleError, TopologicalSorter
from pathlib import Path
from typing import cast

from principle_catalog import catalog as validation
from principle_catalog.subjects import SUBJECTS, item_prefix, subject_for
from principle_catalog.models import (
    ContentVerification,
    CoverageTier,
    DisplaySchema,
    Principle,
    PrincipleType,
    SourceRef,
    TaxonomyGroup,
    TaxonomyProjection,
    TaxonomySubtopic,
)

CHAPTERS_PATH = Path("data/principles/chapters")
_CHAPTER_ID = re.compile(r"[a-z][a-z0-9-]{0,39}")
_SLUG = re.compile(r"[a-z][a-z0-9-]{0,79}")
_NUMBERED_SLUG = re.compile(r"[a-z][a-z0-9]*(?:-[a-z0-9]+)*")
_QUESTION_EDITION = re.compile(r"[A-Z][1-9][0-9]*-R[1-9][0-9]*")


@dataclass(frozen=True)
class ChapterCatalog:
    id: str
    title: str
    order: int
    principles: tuple[Principle, ...]
    taxonomy: TaxonomyProjection
    tiers: dict[str, CoverageTier]
    question_edition: str | None = None
    question_numbers: dict[str, int] = field(default_factory=dict)
    plan_path: Path | None = None

    @property
    def question_series(self) -> str | None:
        return self.question_edition.split("-", 1)[0] if self.question_edition else None


def _slug(value: object, path: Path, label: str, pattern: re.Pattern = _SLUG) -> str:
    slug = validation._str(value, path, label)
    if not pattern.fullmatch(slug):
        validation._fail(path, f"{label} must be a lowercase slug")
    return slug


def _load_chapter(path: Path, schema: DisplaySchema) -> ChapterCatalog:
    record = validation._load_yaml(path)
    chapter_keys = {"version", "id", "title", "order", "sections"}
    question_edition = None
    if "question_edition" in record:
        chapter_keys.add("question_edition")
        question_edition = validation._str(record["question_edition"], path, "question_edition")
        series = SUBJECTS[subject_for(path.stem)]["series"]
        if not _QUESTION_EDITION.fullmatch(question_edition) or not question_edition.startswith(series):
            validation._fail(path, f"question_edition must use {series}<chapter>-R<revision>, for example {series}7-R1")
    validation._exact_keys(record, chapter_keys, path, "chapter")
    if validation._int(record["version"], path, "version") != 1:
        validation._fail(path, "version must be 1")
    chapter_id = _slug(record["id"], path, "id", _CHAPTER_ID)
    if chapter_id == "steel" or path.stem != chapter_id:
        validation._fail(path, "chapter ID must match the filename and be distinct from steel")
    if question_edition and not _NUMBERED_SLUG.fullmatch(chapter_id):
        validation._fail(path, "numbered chapter IDs must use single hyphens between words")
    title = validation._str(record["title"], path, "title")
    order = validation._int(record["order"], path, "order")
    if order < 1:
        validation._fail(path, "order must be positive")

    group_id = f"{chapter_id}.topics"
    principles: list[Principle] = []
    assignments: dict[str, str] = {}
    tiers: dict[str, CoverageTier] = {}
    question_numbers: dict[str, int] = {}
    used_numbers: set[int] = set()
    sections: dict[str, TaxonomySubtopic] = {}
    for position, raw in enumerate(validation._list(record["sections"], path, "sections"), 1):
        section = validation._mapping(raw, path, f"section {position}")
        validation._exact_keys(section, {"id", "title", "principles"}, path, "section")
        section_id = f"{chapter_id}.{_slug(section['id'], path, 'section.id')}"
        if section_id in sections:
            validation._fail(path, f"duplicate section {section_id}")
        section_title = validation._str(section["title"], path, "section.title")
        sections[section_id] = TaxonomySubtopic(section_id, section_title, position)
        records = validation._list(section["principles"], path, f"{section_id}.principles")
        if not records:
            validation._fail(path, f"{section_id} must contain at least one question")
        for raw_item in records:
            item = validation._mapping(raw_item, path, "principle")
            slug = _slug(item.get("id"), path, "principle.id")
            item_id = item_prefix(chapter_id) + slug
            if item_id in assignments:
                validation._fail(path, f"duplicate question {item_id}")
            item_type = validation._str(item.get("type"), path, f"{item_id}.type")
            if item_type not in {"principle", "rule", "identification"}:
                validation._fail(path, f"{item_id}: unsupported principle type")
            keys = {"id", "type", "tier", "principle", "question", "conclusion", "reason", "conditions", "sources"}
            if "prerequisites" in item:
                keys.add("prerequisites")
            if item_type != "principle" or "display_content" in item:
                keys.add("display_content")
            if question_edition:
                keys.add("number")
            validation._exact_keys(item, keys, path, item_id)
            if question_edition:
                if not _NUMBERED_SLUG.fullmatch(slug):
                    validation._fail(path, f"{item_id} must use single hyphens between words")
                number = validation._int(item["number"], path, f"{item_id}.number")
                if number < 1 or number in used_numbers:
                    validation._fail(path, f"{item_id}.number must be positive and unique in {question_edition}")
                used_numbers.add(number)
                question_numbers[item_id] = number
            tier = validation._int(item["tier"], path, f"{item_id}.tier")
            if tier not in (1, 2, 3):
                validation._fail(path, f"{item_id}.tier must be 1, 2, or 3")
            conditions = validation._string_list(item["conditions"], path, f"{item_id}.conditions")
            if not conditions:
                validation._fail(path, f"{item_id}.conditions must not be empty")
            sources = validation._load_authoritative_sources(item["sources"], path, f"{item_id}.sources")
            if {claim for source in sources for claim in source.supports} != {"statement", "explanation", "conditions"}:
                validation._fail(path, f"{item_id} must cite sources for its statement, explanation, and conditions")
            principles.append(Principle(
                id=item_id,
                section_id=section_id,
                section_title=section_title,
                section_order=position,
                order=len(principles) + 1,
                type=cast(PrincipleType, item_type),
                principle=validation._str(item["principle"], path, f"{item_id}.principle"),
                question=validation._load_binary_question(item["question"], path, item_id),
                conclusion=validation._str(item["conclusion"], path, f"{item_id}.conclusion"),
                reason=validation._str(item["reason"], path, f"{item_id}.reason"),
                conditions=conditions,
                source=SourceRef((), (), sources),
                prerequisites=tuple(
                    item_prefix(chapter_id) + key for key in validation._string_list(
                        item.get("prerequisites", []), path, f"{item_id}.prerequisites"
                    )
                ),
                editorial_status="source_checked",
                code=item_id,
                display_content=validation._load_display_content(
                    item["display_content"], item_type, path, f"{item_id}.display_content",
                ) if "display_content" in item else None,
                verification=ContentVerification("verified", "complete", "complete"),
            ))
            assignments[item_id] = section_id
            tiers[item_id] = cast(CoverageTier, tier)
    used_tiers = set(tiers.values())
    if not used_tiers or used_tiers != set(range(1, max(used_tiers) + 1)):
        validation._fail(path, "chapter must have questions in each tier from 1 to its highest tier")
    # Question numbers and section positions are stable references, not dependency order.
    for item in principles:
        for key in item.prerequisites:
            if key not in tiers:
                validation._fail(path, f"{item.id} has unknown prerequisite: {key}")
            if tiers[key] > tiers[item.id]:
                validation._fail(path, f"{item.id} has prerequisite in a later tier: {key}")
    try:
        TopologicalSorter({item.id: item.prerequisites for item in principles}).prepare()
    except CycleError as error:
        validation._fail(path, f"prerequisite cycle: {error.args[1]}")
    taxonomy = TaxonomyProjection(
        schema, (TaxonomyGroup(group_id, title, 1, tuple(sections.values())),), assignments,
    )
    revisions_path = path.parent / "review-revisions" / path.name
    if revisions_path.exists():
        revisions = validation._load_review_revisions(revisions_path, set(assignments))
        principles = [replace(item, review_revision=revisions.get(item.id)) for item in principles]
    chapter = ChapterCatalog(
        chapter_id, title, order, tuple(principles), taxonomy, tiers, question_edition, question_numbers,
        plan_path=path.parent / "learning-plans" / chapter_id / "learning-plan.yaml",
    )
    validation._check_explanations(chapter, path)
    return chapter


def archived_edition(chapter: ChapterCatalog) -> tuple[Path, ChapterCatalog] | None:
    """Load the previous exercise set separately from the active catalog."""
    previous_edition = {
        ("rc", "K7-R4"): "K7-R3",
        ("rc", "K7-R3"): "K7-R2",
        ("rc", "K7-R2"): "K7-R1",
        ("loads", "K4-R3"): "K4-R2",
        ("loads", "K4-R2"): "K4-R1",
        ("planning", "K5-R3"): "K5-R2",
        ("planning", "K5-R2"): "K5-R1",
        # The combined edition belongs to the old /foundation/ links only.
        ("foundation", "K12-R1"): "K11-R1",
        ("timber", "K10-R3"): "K10-R2",
        ("timber", "K10-R2"): "K10-R1",
    }.get((chapter.id, chapter.question_edition))
    if previous_edition is None:
        return None
    from principle_catalog.edition_history import edition_directory
    directory = edition_directory(previous_edition)
    previous = _load_chapter(directory / f"{chapter.id}.yaml", chapter.taxonomy.display_schema)
    if previous.question_edition != previous_edition:
        validation._fail(directory, f"expected archived {chapter.id} edition {previous_edition}")
    return directory, previous


def load_chapters(schema: DisplaySchema, directory: Path = CHAPTERS_PATH) -> tuple[ChapterCatalog, ...]:
    chapters = []
    series_in_use = {"K6"}
    for path in sorted(directory.glob("*.yaml")):
        chapter = _load_chapter(path, schema)
        series = chapter.question_series
        if series is not None:
            if series in series_in_use:
                validation._fail(path, f"question series {series} is already assigned")
            series_in_use.add(series)
        chapters.append(chapter)
    return tuple(sorted(chapters, key=lambda chapter: (chapter.order, chapter.id)))
