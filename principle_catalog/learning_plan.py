"""Optional chapter-specific practice order, reading notes and ungraded recall."""

from html import escape
from itertools import groupby
from pathlib import Path

from principle_catalog.catalog import CatalogError, _load_yaml
from principle_catalog.models import Catalog
from principle_catalog.chapters import ChapterCatalog


def _plan_path(catalog: Catalog | ChapterCatalog) -> Path | None:
    if isinstance(catalog, Catalog):
        return catalog.manifest.section_files[0].parent / "learning-plan.yaml"
    return getattr(catalog, "plan_path", None)


def load_plan(catalog: Catalog | ChapterCatalog) -> dict:
    path = _plan_path(catalog)
    if not path or not path.exists():
        return {}
    plan = _load_yaml(path)
    if isinstance(catalog, ChapterCatalog):
        edition, active = catalog.question_edition, catalog.tiers
    else:
        edition, active = catalog.question_editions.current, catalog.identities.active
    if plan["edition"] != edition:
        raise CatalogError(f"{path}: wrong question edition")
    order = {}
    for unit in plan["units"]:
        if unit["course"] not in ("初回", "追加", "苦手別") or not 1 <= len(unit["items"]) <= 10:
            raise CatalogError(f"{path}: invalid practice set")
        for key in unit["items"]:
            if key in order:
                raise CatalogError(f"{path}: repeated question {key}")
            order[key] = {"planOrder": len(order) + 1, "manualOnly": unit["course"] == "苦手別"}
    if set(order) != set(active) or set(plan["glossary"]) - order.keys():
        raise CatalogError(f"{path}: unexpected or missing questions")
    for item in catalog.principles:
        for key in item.prerequisites:
            if order[key]["planOrder"] >= order[item.id]["planOrder"] or (
                order[key]["manualOnly"] and not order[item.id]["manualOnly"]
            ):
                raise CatalogError(f"{path}: prerequisite must precede {item.id}")
    for entry in plan["notes"] + plan["recalls"]:
        if entry["item"] is not None and entry["item"] not in order:
            raise CatalogError(f"{path}: invalid supplement target")
    return {**plan, "order": order}


def recall_html(row: dict) -> str:
    return (
        f'<div class="recall-check"><p>{escape(row["question"])}</p>'
        f'<p>A　{escape(row["A"])}<br>B　{escape(row["B"])}</p>'
        f'<details><summary>答えを確認</summary><p><b>{escape(row["answer"])}　'
        f'{escape(row[row["answer"]])}</b></p><p>{escape(row["reason"])}</p></details></div>'
    )


def plan_html(plan: dict, catalog: Catalog | ChapterCatalog) -> str:
    if not plan:
        return ""
    sections = []
    for course, group in groupby(plan["units"], key=lambda unit: unit["course"]):
        units = list(group)
        count = sum(len(unit["items"]) for unit in units)
        buttons = "".join(
            f'<button type="button" data-study-unit="{escape(" ".join(unit["items"]))}">'
            f'{escape(unit["title"])}<span>{len(unit["items"])}問</span></button>'
            for unit in units
        )
        sections.append(f'<details><summary>{course}　{count}問</summary>{buttons}</details>')
    notes = []
    automatic = sum(not entry["manualOnly"] for entry in plan["order"].values())
    if isinstance(catalog, ChapterCatalog):
        title = plan["source_title"]
        numbers = {key: f"Q{n:03d}" for key, n in catalog.question_numbers.items()}
    else:
        title = catalog.manifest.source_title
        edition = catalog.question_editions.editions[plan["edition"]]
        numbers = {key: edition.reference(key).split()[-1] for key in plan["order"]}
    for note in plan["notes"]:
        key = note["item"]
        location = numbers[key] if key else "章末"
        pages = "・".join(str(page) for page in note["pages"])
        text = "".join(f'<li>{escape(line)}</li>' for line in note["lines"])
        notes.append(
            f'<details><summary>{escape(note["title"])}　{location}</summary>'
            f'<ul>{text}</ul><small>{escape(title)} p.{pages}</small></details>'
        )
    checks = "".join(map(recall_html, plan["recalls"]))
    return f"""
      <section class="unit-menu" aria-label="テーマ別の演習">
        <h3>テーマを選んで解く</h3>
        <p>今日の学習は初回と追加の計{automatic}問が対象です。苦手別は必要なときに選べます。</p>
        <p id="unit-resume" hidden>途中のセットを終えると、次のテーマを選べます。</p>
        {''.join(sections)}
        <details><summary>暗記チェック　{len(plan['recalls'])}問（採点外）</summary>{checks}</details>
        <details><summary>補足を読む　{len(notes)}項目</summary>{''.join(notes)}</details>
      </section>"""


def copy_references(catalog: Catalog | ChapterCatalog, assets: Path) -> set[str]:
    path = _plan_path(catalog)
    plan = load_plan(catalog)
    if not path or not plan:
        return set()
    source = path.parent / "reference"
    chapter = catalog.id if isinstance(catalog, ChapterCatalog) else "steel"
    folder = assets / f"{chapter}-{plan['edition'].split('-')[-1].lower()}"
    folder.mkdir()
    files = set()
    for image in source.glob("*.svg"):
        (folder / image.name).write_bytes(image.read_bytes())
        files.add(f"assets/{folder.name}/{image.name}")
    return files
