"""Build a public, read-only, privacy-bounded static catalog."""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import tempfile
from collections import Counter
from html import escape
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import principle_catalog.catalog as catalog_module
from principle_catalog.learning_plan import copy_references, load_plan, plan_html, recall_html
from principle_catalog.subjects import SUBJECTS, home_path, subject_for
from principle_catalog.chapters import ChapterCatalog, archived_edition, load_chapters
from principle_catalog.edition_history import WITHDRAWN_EDITIONS, edition_directory, saved_editions
from principle_catalog.figures import question_figure
from principle_catalog.foundation_tables import FOUNDATION_TABLES
from principle_catalog.lesson_diagrams import render_diagram
from principle_catalog.learning_priority import LearningPriority, RANK_LABELS, load_priorities
from principle_catalog.question_sheet import question_sheet_id
from principle_catalog.practice import load_practice, render_practice
from principle_catalog.exam_coverage import ExamCoverageAudit, load_exam_coverage
from principle_catalog.catalog import (
    display_facets,
    display_principles,
    display_question_reference,
    load_catalog,
    load_public_progress,
    resolve_principle,
    validate_public_progress,
)
from principle_catalog.models import (
    CardDisplayFacets,
    Catalog,
    CoverageTierDefinition,
    PublicProgressProjection,
    Principle,
    PrincipleType,
    PublicProgress,
    QuestionEdition,
    ResearchCoverageRegistry,
    ResearchEvidence,
    ResearchIdentificationDetails,
    ResearchPrincipleDetails,
    ResearchQuestionRegistry,
    ResearchQuestionRevision,
    ResearchRuleDetails,
)
from principle_catalog.research import (
    ResearchQueryPair,
    ResearchQueryRecord,
    ResearchQueryRegistry,
    google_search_url,
    load_research_queries,
)
from principle_catalog.research_questions import (
    load_research_coverage,
    load_research_questions,
)


_OUTPUT_MARKER = ".principle-catalog-output"
_OUTPUT_MARKER_CONTENT = "first-class-architect-principle-catalog:v1\n"
_BASE_URL = re.compile(r"^https://[A-Za-z0-9.-]+/(?:[A-Za-z0-9._~-]+/)*$")
_PUBLIC_ASSETS = (
    *FOUNDATION_TABLES,
    "rule-lessons.css", "rule-demos.js",
    "heroui.css", "styles.css", "figure-viewer.js", "catalog.js", "answer-history.js", "study-session.js",
    "study-navigation.js", "study-ui.js", "practice-ui.js", "research.js", "chapter-home.js",
    "chapter-legacy.js", "favorites.js", "favorite-page.js", "og.png",
)
_STEEL_ASSETS = ("records.js", "records.css", "steel-app.js", "steel-store.js", "steel-journal.js", "explanation-images.js", "explanation-images.css")
_APP_FILES = ("manifest.webmanifest", "apple-touch-icon.png", "icon-192.png", "icon-512.png")
_APP_HEAD = """
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <meta name="apple-mobile-web-app-title" content="一級建築士">"""
_TRANSFER_ASSETS = ("history-transfer.js", "history-transfer-ui.js")
_TIERS = {
    1: CoverageTierDefinition(1, "core", "骨格"),
    2: CoverageTierDefinition(2, "standard", "標準"),
    3: CoverageTierDefinition(3, "advanced", "発展"),
}
_TYPE_LABELS = {
    "principle": "原理",
    "rule": "規定",
    "identification": "識別",
}
_PROGRESS_LABELS: dict[PublicProgress, str] = {
    "unstarted": "未学習",
    "learning": "学習中",
    "reviewing": "復習中",
    "retained_14d": "14日保持",
}
_PAGE_KIND_LABELS = {
    "chapter_cover": "章扉",
    "prior_question_table": "本試験知識表",
    "teaching_material": "教材本文",
    "worked_examples": "例題・解説",
}
_SOURCE_KIND_LABELS = {
    "pdf": "PDF",
    "law": "法令",
    "notification": "告示",
    "jis": "JIS",
    "aij": "日本建築学会",
    "government_spec": "官庁仕様",
    "government_research": "公的研究機関",
    "professional_body": "専門団体",
    "local_government": "自治体技術資料",
    "official_exam": "公式試験資料",
    "study_material": "教材・補完範囲",
    **_PAGE_KIND_LABELS,
}
_SUPPORT_LABELS = {
    "statement": "主張",
    "explanation": "説明",
    "conditions": "条件",
}
_RESEARCH_STATUS_LABELS = {
    "draft": "未監査",
    "source_gap": "根拠確認待ち",
    "source_checked": "確認済み",
}
_RESEARCH_QUESTION_STATE_LABELS = {
    "provisional_answer": "暫定正解あり",
    "pending": "判定保留",
}
_RESEARCH_COVERAGE_LABELS = {
    1: ("core", "候補層：骨格"),
    2: ("standard", "候補層：標準"),
    3: ("advanced", "候補層：発展"),
}
_RESEARCH_EVIDENCE_SUPPORT_LABELS = {
    "question": "問題",
    "answer": "暫定正解",
    "details": "内容",
}


def _asset_text(name: str) -> str:
    if name in FOUNDATION_TABLES:
        return FOUNDATION_TABLES[name]
    path = Path(__file__).with_name("static") / name
    return path.read_text(encoding="utf-8")


def _versioned_asset_url(base_url: str, name: str) -> str:
    version = hashlib.sha256(_asset_text(name).encode("utf-8")).hexdigest()[:12]
    return urljoin(base_url, f"assets/{name}") + f"?v={version}"


def _stylesheet_url(base_url: str) -> str:
    return _versioned_asset_url(base_url, "styles.css")


_LOADING_SCRIPT = f'<script>{_asset_text("study-loading.js")}</script>'
_LOADING_PANEL = '<div class="loading-panel" aria-hidden="true"><i></i><i></i><i></i></div>'


def _loading_placeholder(page: str) -> str:
    pair = f'<div class="loading-pair">{_LOADING_PANEL * 2}</div>'
    if page == "home":
        heading = '<span class="loading-heading"></span>'
        layout = heading + _LOADING_PANEL + heading + pair
    else:
        dashboard = f'<div class="loading-pair loading-dashboard">{_LOADING_PANEL * 2}</div>' if page == "chapter" else ""
        layout = dashboard + '<span class="loading-filter"></span>' + pair
    return f"""
  <div class="study-loading" role="status">
    <span class="visually-hidden">読み込み中…</span>
    {layout}
  </div>
  <div class="loading-retry" role="status">読み込みに時間がかかっています。<button type="button">再試行</button></div>"""


def _lesson_assets(base_url: str) -> str:
    css = escape(_versioned_asset_url(base_url, "rule-lessons.css"))
    js = escape(_versioned_asset_url(base_url, "rule-demos.js"))
    return f'<link rel="stylesheet" href="{css}">\n  <script defer src="{js}"></script>'


def _page_styles(base_url: str) -> str:
    # Resolve the local preference before the first paint, independently of login.
    return f"""<meta name="theme-color" content="#ffffff">
  <script id="appearance">{_asset_text("appearance.js")}</script>
  <link rel="stylesheet" href="{escape(_versioned_asset_url(base_url, "heroui.css"))}">
  <link rel="stylesheet" href="{escape(_stylesheet_url(base_url))}">"""


def _app_script() -> str:
    # Keep recovery in the document so it works even if the first script fails.
    url = _versioned_asset_url("/", "steel-app.js")
    return f"""<link rel="modulepreload" id="study-module" href="{url}">
  <script type="module">{_asset_text("study-startup.js")}</script>"""


def _page_kinds(catalog: Catalog | ChapterCatalog, item: Principle) -> tuple[str, ...]:
    if isinstance(catalog, ChapterCatalog):
        return ()
    return tuple(
        dict.fromkeys(catalog.audit.kind_for_page(page) for page in item.source.pages)
    )


def _source_filter_kinds(catalog: Catalog | ChapterCatalog, item: Principle) -> tuple[str, ...]:
    return tuple(dict.fromkeys((*item.source.kinds, *_page_kinds(catalog, item))))


def _source_label(catalog: Catalog | ChapterCatalog, item: Principle) -> str:
    pages = "・".join(f"P{page}" for page in item.source.pages)
    parts = [f"PDF {pages}"] if pages else []
    if item.source.question_codes:
        parts.append(f"問題コード {'・'.join(item.source.question_codes)}")
    kinds = "・".join(
        _PAGE_KIND_LABELS.get(kind, kind) for kind in _page_kinds(catalog, item)
    )
    if kinds:
        parts.append(f"ページ種別 {kinds}")
    return " / ".join(parts)


def _authoritative_sources(item: Principle) -> str:
    if not item.source.authoritative_sources:
        return ""
    rendered: list[str] = []
    for source in item.source.authoritative_sources:
        title = escape(source.title)
        if source.url:
            title = (
                f'<a class="authority-link" href="{escape(source.url)}" '
                f'rel="noopener noreferrer">{title}</a>'
            )
        supports = "・".join(_SUPPORT_LABELS[support] for support in source.supports)
        rendered.append(
            f"<li>{escape(_SOURCE_KIND_LABELS.get(source.kind, source.kind))}："
            f"{title} / {escape(source.locator)} / 対応：{escape(supports)}</li>"
        )
    return (
        '<ul class="authority-sources" aria-label="外部権威ソース">'
        + "".join(rendered)
        + "</ul>"
    )


def _binary_choices(item: Principle) -> str:
    if item.question is None:
        raise ValueError(f"published principle has no confirmation question: {item.id}")
    answer_id = f"answer-{item.code}"
    return "".join(
        f'<li><button type="button" class="choice-button" data-answer-choice="{label}" '
        f'aria-controls="{escape(answer_id)}" aria-expanded="false">'
        f'<span class="choice-label">{label}</span>'
        f'<span class="choice-text">{escape(text)}</span></button></li>'
        for label, text in (
            ("A", item.question.choice_a),
            ("B", item.question.choice_b),
        )
    )


def _facet_value(values: tuple[str, ...]) -> str:
    if not values:
        return "—"
    if len(values) == 1:
        return escape(values[0])
    return "<ul>" + "".join(f"<li>{escape(value)}</li>" for value in values) + "</ul>"


def _lesson_table(table: tuple[tuple[str, ...], ...]) -> str:
    headings = "".join(f'<th scope="col">{escape(cell)}</th>' for cell in table[0])
    rows = []
    for name, *cells in table[1:]:
        data = "".join(f"<td>{escape(cell)}</td>" for cell in cells)
        rows.append(f'<tr><th scope="row">{escape(name)}</th>{data}</tr>')
    return (
        f'<table class="lesson-table"><thead><tr>{headings}</tr></thead>'
        f'<tbody>{"".join(rows)}</tbody></table>'
    )


def _explanation(
    catalog: Catalog | ChapterCatalog, item: Principle, facets: CardDisplayFacets,
    *, glossary: str = "", readonly: bool = False,
) -> str:
    lesson = facets.lesson
    sections = []
    if glossary:
        sections.append(
            f'<div class="study-glossary"><dt>用語を確認</dt><dd><p>{escape(glossary)}</p></dd></div>'
        )
    extra = ""
    for facet in facets.sections:
        label = escape(facet.label)
        if not lesson:
            value = _facet_value(facet.values)
        elif facet.kind == "table":
            value = _lesson_table(lesson.table)
        elif facet.kind == "detail":
            extra = (
                f'<details class="lesson-more"><summary>{label}</summary>'
                f'<p>{escape(facet.values[0])}</p></details>'
            )
            continue
        else:
            value = "".join(f"<p>{escape(line)}</p>" for line in facet.values)
        demo = ""
        if not readonly and lesson and lesson.demo and facet is facets.primary:
            demo = f'<dd class="rule-demo" data-demo="{escape(lesson.demo)}" hidden></dd>'
        if lesson and lesson.diagram and facet is facets.primary:
            demo = f'<dd class="lesson-figure">{render_diagram(lesson.diagram)}</dd>'
        sections.append(f"<div><dt>{label}</dt><dd>{value}</dd>{demo}</div>")
    main = '<dl class="three-point">' + "".join(sections) + "</dl>"
    note = "" if readonly else f'<div data-understanding-note="{escape(item.id)}"></div>'
    if not lesson:
        return main + note
    # The old edge-distance illustration shows minimum values only.
    if not readonly and lesson.demo != "edge-max":
        extra += '<details class="lesson-images" hidden open><summary>参考画像</summary></details>'
    origin = _source_label(catalog, item)
    source_label = f"{catalog.manifest.source_title}　" if origin and isinstance(catalog, Catalog) else ""
    sources = (f"<p>{escape(source_label + origin)}</p>" if origin else "") + _authoritative_sources(item)
    if sources:
        sources = f'<details class="lesson-sources"><summary>根拠・出典</summary>{sources}</details>'
    extra += f'<div class="lesson-footer">{sources}{note}</div>'
    if not readonly and lesson.related and lesson.related not in item.prerequisites:
        target = next((entry for entry in catalog.principles if entry.id == lesson.related
                       and entry.editorial_status == "source_checked"), None)
        if target:
            extra += (
                f'<a class="lesson-related" href="#{escape(target.code)}" '
                f'data-prerequisite-link="{escape(target.id)}">関連問題　{escape(target.principle)}</a>'
            )
    return f'<div class="rule-lesson">{main}{extra}</div>'


def _action_icon(name: str) -> str:
    shapes = {
        "star": '<path d="M12 2.7 14.96 8.76 21.67 9.73 16.8 14.46 17.96 21.16 12 17.98 6.04 21.16 7.2 14.46 2.33 9.73 9.04 8.76Z"/>',
        "close": '<path d="M6 6l12 12M6 18 18 6"/>',
        "settings": (
            '<path d="M9.7 2.4h4.6l.65 2.47 1.77 1.04 2.48-.69 2.3 3.95-1.83 1.79v2.08l1.83 1.79'
            '-2.3 3.95-2.48-.69-1.77 1.04-.65 2.47H9.7l-.65-2.47-1.77-1.04-2.48.69-2.3-3.95'
            ' 1.83-1.79v-2.08L2.5 9.17l2.3-3.95 2.48.69 1.77-1.04Z"/><circle cx="12" cy="12" r="3.25"/>'
        ),
        "list": '<path d="M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2" stroke-width="2"/>',
        "flag": '<path d="M5 21V3m0 1C11 0 13 7 20 4v11c-7 3-9-4-15 0"/>',
        "more": '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></g>',
        "right": '<path d="m9 5 7 7-7 7"/>',
        "search": '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
        "chart": '<path d="M5 20v-7m7 7V4m7 16V9" stroke-width="2.5"/>',
        "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/>',
        "date": '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/>',
        "logo": '<g transform="scale(0.75)"><g stroke="currentColor" stroke-width="2.1" stroke-linecap="round" fill="none"><path d="M3 25V10l13-7 13 7v15L16 31ZM3 10l13 7 13-7M16 17v14M9.5 28V14l13-7m0 21V14l-13-7"/></g></g>',
        "eye": '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
        "eye-off": '<path d="m3 3 18 18M10.6 5.1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 3.9M6.2 6.2A21 21 0 0 0 2 12s3.5 7 10 7a13 13 0 0 0 5.8-1.8M10 10a3 3 0 0 0 4 4"/>',
        "home": '<path d="M3 10 12 2.5 21 10v9a2 2 0 0 1-2 2h-4v-8H9v8H5a2 2 0 0 1-2-2Z"/>',
        "info": '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
        "retry": '<path d="M3 10a9 9 0 1 1 1.6 7M3 4v6h6"/>',
        "copy": '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
        "check": '<path d="m5 12 4 4L19 6"/>',
    }
    return (
        f'<svg class="action-icon" data-icon="{name}" viewBox="0 0 24 24" '
        'width="18" height="18" fill="none" stroke="currentColor" '
        'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" '
        f'aria-hidden="true" focusable="false">{shapes[name]}</svg>'
    )


def _settings_button() -> str:
    return (
        '<button class="appearance-button" type="button" aria-haspopup="dialog" '
        f'aria-label="設定" title="設定">{_action_icon("settings")}</button>'
    )


def _header_home_link(url: str) -> str:
    return (
        f'<a class="chapter-back" href="{escape(url)}" aria-label="ホームに戻る" '
        f'title="ホームに戻る">{_action_icon("home")}</a>'
    )


def _explanation_search_action(query: str, reference: str) -> str:
    accessible_name = f"{reference}：さらに調べる（Google検索・別タブ）"
    return f"""
<div class="explanation-search-action">
  <a class="explanation-search-button" href="{escape(google_search_url(query))}" target="_blank"
    rel="external nofollow noopener noreferrer" referrerpolicy="no-referrer"
    aria-label="{escape(accessible_name)}"
    data-research-search="explanation">さらに調べる</a>
</div>""".strip()


def _prerequisite_links(catalog: Catalog | ChapterCatalog, item: Principle) -> str:
    published = {
        candidate.id: candidate for candidate in catalog.principles
        if candidate.editorial_status == "source_checked"
    }
    links = [
        f'<li><a href="#{escape(published[key].code)}" '
        f'data-prerequisite-link="{escape(key)}">{escape(published[key].principle)}</a></li>'
        for key in item.prerequisites if key in published
    ]
    if not links:
        return ""
    return (
        '<aside class="prerequisite-links" aria-label="理解の土台になる論点">'
        '<h5>つまずいたら、前提を確かめる</h5><ul>'
        + "".join(links) + '</ul></aside>'
    )


def _question_revision(item: Principle, facets: CardDisplayFacets) -> str:
    content = _content_revision(item, facets)
    # An approved rewording keeps progress only for that exact content.
    # Any later change automatically starts a new revision.
    if item.review_revision and item.review_revision.content == content:
        return item.review_revision.revision
    return content


def _content_revision(item: Principle, facets: CardDisplayFacets) -> str:
    if item.question is None:
        raise ValueError(f"published principle has no confirmation question: {item.id}")
    # Numbering/taxonomy/source metadata can change without regrading history.
    # A changed question, answer, or taught content starts a separate revision.
    return hashlib.sha256(json.dumps({
        "prompt": item.question.prompt,
        "choices": [item.question.choice_a, item.question.choice_b],
        "correct": item.question.correct,
        "figure": item.question.figure,
        "content": [facet.values for facet in facets.sections],
    }, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def _priority_filter(priorities: dict[str, LearningPriority]) -> str:
    if not priorities:
        return ""
    counts = Counter(priority.rank for priority in priorities.values())
    options = "".join(
        f'<option value="{rank}">{rank} {label}（{counts[rank]}問）</option>'
        for rank, label in RANK_LABELS.items()
    )
    return f"""
      <label class="select-field priority-field">
        <span>重要度</span>
        <select id="priority-filter">
          <option value="all">すべて</option>
          <option value="SA">S・A（{counts["S"] + counts["A"]}問）</option>
          {options}
        </select>
      </label>"""


def _study_order(catalog: Catalog | ChapterCatalog, item: Principle) -> tuple[CoverageTierDefinition, int]:
    if isinstance(catalog, ChapterCatalog):
        return _TIERS[catalog.tiers[item.id]], item.order
    coverage = catalog_module.coverage_assignment(catalog, item)
    return catalog.coverage.tiers[coverage.tier], coverage.introduction_order


def _card(
    catalog: Catalog | ChapterCatalog,
    item: Principle,
    progress: PublicProgress,
    print_position: int,
    question_reference: str,
    legacy_anchor_aliases: tuple[str, ...],
    legacy_search_aliases: tuple[str, ...],
    facets: CardDisplayFacets,
    taxonomy_context: tuple[str, ...],
    research_queries: ResearchQueryPair | None,
    practice_html: str = "",
    priority: LearningPriority | None = None,
    plan: dict | None = None,
) -> str:
    if item.question is None:
        raise ValueError(f"published principle has no confirmation question: {item.id}")
    chapter_title = catalog.title if isinstance(catalog, ChapterCatalog) else "鉄骨構造"
    coverage_tier, introduction_order = _study_order(catalog, item)
    section_id = catalog.taxonomy.assignments[item.id]
    group = next(
        group for group in catalog.taxonomy.groups
        if any(subtopic.id == section_id for subtopic in group.subtopics)
    )
    section_title = taxonomy_context[-1]
    explanation_query = (
        research_queries.explanation if research_queries
        else f"{chapter_title} {section_title} {item.principle} 解説"
    )
    revision = _question_revision(item, facets)
    page_kinds = _page_kinds(catalog, item)
    source_kinds = _source_filter_kinds(catalog, item)
    authoritative_search = tuple(
        value
        for source in item.source.authoritative_sources
        for value in (
            source.kind,
            _SOURCE_KIND_LABELS.get(source.kind, source.kind),
            source.title,
            source.locator,
            source.url or "",
            *source.supports,
        )
    )
    search_text = " ".join(
        [
            item.code,
            item.id,
            *legacy_search_aliases,
            question_reference,
            item.principle,
            item.question.prompt,
            item.question.choice_a,
            item.question.choice_b,
            *(
                value
                for facet in facets.sections
                for value in facet.values
            ),
            *(
                facet.label
                for facet in facets.sections
            ),
            *taxonomy_context,
            *(f"P{page}" for page in item.source.pages),
            *(str(page) for page in item.source.pages),
            *item.source.question_codes,
            *page_kinds,
            *(_PAGE_KIND_LABELS.get(kind, kind) for kind in page_kinds),
            *item.source.kinds,
            *(_SOURCE_KIND_LABELS.get(kind, kind) for kind in item.source.kinds),
            *authoritative_search,
            item.type,
            _TYPE_LABELS[item.type],
            item.editorial_status,
            progress,
            _PROGRESS_LABELS[progress],
            item.verification.statement_source,
            item.verification.explanation_completeness,
            item.verification.conditions_completeness,
            str(coverage_tier.tier),
            coverage_tier.slug,
            coverage_tier.label,
        ]
    )
    legacy_anchors = "".join(
        f'<span id="{escape(alias)}" data-legacy-anchor '
        f'data-canonical-fragment="{escape(item.code)}" aria-hidden="true"></span>'
        for alias in legacy_anchor_aliases
        if alias != item.code
    )
    priority_badge = priority_details = priority_attribute = ""
    if priority:
        description = escape(f"重要度 {priority.detail}")
        priority_attribute = f' data-learning-priority="{priority.rank}"'
        priority_badge = f'<span class="priority-badge" title="{description}">重要度 {priority.rank}</span>'
        priority_details = f'<p class="card-priority">{description}</p>'
    plan_attrs = glossary = checks = ""
    if plan:
        entry = plan["order"][item.id]
        plan_attrs = f' data-plan-order="{entry["planOrder"]}"'
        if entry["manualOnly"]:
            plan_attrs += ' data-manual-only="true"'
        glossary = plan["glossary"].get(item.id, "")
        checks = "".join(recall_html(check) for check in plan["recalls"] if check["item"] == item.id)
        if checks:
            checks = f'<details class="recall-group"><summary>暗記チェック（採点外）</summary>{checks}</details>'
    chapter_label = "RC造" if chapter_title.endswith("（RC造）") else chapter_title
    return f"""
<article class="principle-card" id="{escape(item.code)}"
  data-study-id="{escape(item.id)}"
  data-question-revision="{revision}"
  data-chapter-title="{escape(chapter_title)}"
  data-correct-choice="{item.question.correct}"
  data-type="{escape(item.type)}"
  data-section="{escape(section_id)}"
  data-section-title="{escape(section_title)}"
  data-group="{escape(group.id)}"
  data-group-title="{escape(group.title)}"
  data-introduction-order="{introduction_order}"
  data-prerequisites="{escape(' '.join(item.prerequisites))}"
  data-progress="{escape(progress)}"
  data-source-kind="{escape(' '.join(source_kinds))}"
  data-coverage-tier="{coverage_tier.tier}"
  data-coverage-label="{escape(coverage_tier.label)}"{priority_attribute}{plan_attrs}
  data-search="{escape(search_text.casefold())}">
  {legacy_anchors}
  <div class="question-content">
  <header class="card-header">
    <div class="badge-row">
      <strong class="question-number" aria-hidden="true">{escape(question_reference.split()[-1])}</strong>
      <span class="chip chip--sm chip--accent chip--soft"><span class="coverage-badge coverage-{escape(coverage_tier.slug)}"><span class="visually-hidden">学習段階 </span>{escape(coverage_tier.label)}</span></span>
      {priority_badge}
    </div>
    <p class="card-id">{escape(question_reference)}</p>
    <div class="card-topic">{escape(chapter_label)} <span>/</span> <h3>{escape(section_title)}</h3></div>
    <button class="favorite-button" type="button" data-favorite-toggle aria-pressed="false" aria-label="お気に入り：{escape(question_reference)}" title="お気に入りに追加" hidden>{_action_icon('star')}</button>
  </header>
  <div class="practice-question">
    <p class="print-question-number" aria-hidden="true"><span data-print-position>問{print_position}</span> [{escape(question_reference)}]</p>
    <p class="practice-question-text">{escape(item.question.prompt)}</p>
    {question_figure(item.question.figure)}
    <ul class="binary-choices">{_binary_choices(item)}</ul>
  </div>
  <div class="answer-feedback">
    <div class="answer-summary">
      <div data-answer-result role="status" aria-live="polite"></div>
      <div class="retention" data-retention hidden>
        <span class="retention-label">定着<span>の目安</span></span>
        <span class="retention-days"><span data-before></span><strong data-after></strong></span>
        <time></time>
      </div>
    </div>
    <button class="unknown-choice" type="button" data-answer-skip hidden>分からない</button>
    <button class="answer-retry card-action" type="button" data-answer-retry title="もう一度解く" aria-label="もう一度解く：{escape(question_reference)}" hidden>{_action_icon('retry')}</button>
  </div>
  <div class="card-disclosures">
  <button class="prompt-copy card-action" type="button" data-prompt-copy title="ChatGPTへの解説依頼文をコピー（正解・解説を含む）" aria-label="解説依頼文をコピー：{escape(question_reference)}（正解・解説を含む）" hidden>{_action_icon('copy')}{_action_icon('check')}</button>
  <span class="visually-hidden" data-prompt-copy-status role="status" aria-live="polite"></span>
  <details id="answer-{escape(item.code)}" class="answer-disclosure" data-answer-disclosure>
    <summary class="card-action" title="正解と解説を開閉">
      <span class="disclosure-label-closed">{_action_icon('eye')}<span aria-hidden="true">解説を見る</span><span class="visually-hidden">正解と解説を見る</span><span class="visually-hidden">：{escape(question_reference)}</span></span>
      <span class="disclosure-label-open">{_action_icon('eye-off')}<span aria-hidden="true">解説を閉じる</span><span class="visually-hidden">正解と解説を閉じる</span><span class="visually-hidden">：{escape(question_reference)}</span></span>
    </summary>
    <div class="answer-content">
      <h4>{escape(item.principle)}</h4>
      <div class="answer-row">
        <p class="answer-key"><span>正解</span><strong>{escape(item.question.correct)}</strong></p>
        {_explanation_search_action(explanation_query, question_reference)}
      </div>
      <div class="recall-rating" data-recall-rating hidden></div>
      {_explanation(catalog, item, facets, glossary=glossary)}

      {"" if facets.lesson else _authoritative_sources(item)}
      {_prerequisite_links(catalog, item)}
      {checks}
      {practice_html}
    </div>
  </details>
  <details class="card-tools">
    <summary class="card-action" title="補助情報（回答状況・種類・履歴・出典）">{_action_icon('info')}<span class="visually-hidden">補助情報：{escape(question_reference)}</span></summary>
    <div class="card-tools-content">
    <h4>問題情報</h4>
    <p class="card-id">{escape(question_reference)}</p>
    <p class="answer-status-details" data-answer-status-details>未回答</p>
    {priority_details}
    <p class="card-content-type">内容の種類 <span class="type-badge type-{escape(item.type)}">{_TYPE_LABELS[item.type]}</span></p>
    <details class="answer-history" data-answer-history>
      <summary>この問題の回答履歴</summary>
      <ul data-answer-history-list><li>この端末にはまだ履歴がありません。</li></ul>
    </details>
    <footer class="card-source">
      <p class="card-id">{escape(item.code)}</p>
      <details class="source-provenance">
        <summary>出典・確認状況</summary>
        <span>{escape(_source_label(catalog, item))}</span>
        <span>主張根拠 {escape(item.verification.statement_source)} / 説明 {escape(item.verification.explanation_completeness)} / 条件 {escape(item.verification.conditions_completeness)}</span>
      </details>
      <a href="#{escape(item.code)}" data-principle-link aria-label="{escape(question_reference)}への固定リンク">#</a>
    </footer>
    </div>
  </details>
  <div class="prompt-copy-fallback" data-prompt-copy-fallback hidden>
    <p>自動コピーできませんでした。下の依頼文を選択してコピーし、ChatGPTに貼り付けて送信してください。</p>
    <textarea data-prompt-copy-text readonly rows="8" aria-label="解説依頼文：{escape(question_reference)}"></textarea>
  </div>
  </div>
  </div>
</article>""".strip()


def _taxonomy_nav(catalog: Catalog | ChapterCatalog, items: tuple[Principle, ...]) -> str:
    taxonomy = catalog.taxonomy
    visible_keys = {item.id for item in items}
    links: list[str] = []
    for group in sorted(taxonomy.groups, key=lambda candidate: candidate.order):
        subtopic_ids = {subtopic.id for subtopic in group.subtopics}
        count = sum(
            key in visible_keys and subtopic_id in subtopic_ids
            for key, subtopic_id in taxonomy.assignments.items()
        )
        if count == 0:
            continue
        links.append(
            f'<a href="#group-{escape(group.id)}">'
            f'{escape(group.title)}<span data-total-count="{count}" '
            f'data-count-for="group-{escape(group.id)}">{count}</span></a>'
        )
    return "".join(links)


def _taxonomy_sections(
    catalog: Catalog | ChapterCatalog,
    items: tuple[Principle, ...],
    progress: dict[str, PublicProgress],
    edition: QuestionEdition | None,
    legacy_anchor_aliases: dict[str, tuple[str, ...]],
    legacy_search_aliases: dict[str, tuple[str, ...]],
    research_queries: ResearchQueryRegistry | None,
    practice_variants: dict | None = None,
    *,
    practice_reference_only: bool = False,
    priorities: dict[str, LearningPriority] | None = None,
) -> str:
    by_subtopic: dict[str, list[Principle]] = {}
    for item in items:
        by_subtopic.setdefault(catalog.taxonomy.assignments[item.id], []).append(item)

    plan = load_plan(catalog)
    rendered_groups: list[str] = []
    for group in sorted(catalog.taxonomy.groups, key=lambda candidate: candidate.order):
        subtopic_ids = {subtopic.id for subtopic in group.subtopics}
        rendered_subtopics: list[str] = []
        group_count = 0
        for subtopic in sorted(group.subtopics, key=lambda candidate: candidate.order):
            subtopic_items = by_subtopic.get(subtopic.id, [])
            group_count += len(subtopic_items)
            cards = "\n".join(
                _card(
                    catalog,
                    item,
                    progress.get(item.id, "unstarted"),
                    edition.assignments[item.id] if edition else item.order,
                    display_question_reference(catalog, item, edition),
                    legacy_anchor_aliases.get(item.id, ()),
                    legacy_search_aliases.get(item.id, ()),
                    display_facets(catalog, item),
                    (group.id, group.title, subtopic.id, subtopic.title),
                    (
                        research_queries.items[item.id].current
                        if research_queries and item.id in research_queries.items
                        else None
                    ),
                    "".join(
                        render_practice(variant, reference_only=practice_reference_only)
                        for variant in (practice_variants or {}).get(item.id, ())
                    ),
                    priority=priorities.get(item.id) if priorities else None,
                    plan=plan,
                )
                for item in subtopic_items
            )
            rendered_subtopics.append(
                f"""
<section class="catalog-section" id="subtopic-{escape(subtopic.id)}"
  data-catalog-section data-taxonomy-subtopic="{escape(subtopic.id)}">
  <div class="section-heading">
    <p>{escape(subtopic.id)}</p>
    <h3>{escape(subtopic.title)}</h3>
    <span data-total-count="{len(subtopic_items)}" data-count-for="subtopic-{escape(subtopic.id)}">{len(subtopic_items)}件</span>
  </div>
  <div class="card-grid">{cards}</div>
</section>""".strip()
            )
        pending_count = sum(
            item.editorial_status != "source_checked"
            and catalog.taxonomy.assignments[item.id] in subtopic_ids
            for item in catalog.principles
        )
        coverage_notice = (
            f'<p class="coverage-gap-notice">{escape(group.title)}：'
            f"根拠確認待ち{pending_count}件</p>"
            if group_count == 0 and pending_count
            else ""
        )
        if group_count == 0:
            if coverage_notice:
                rendered_groups.append(coverage_notice)
            continue
        rendered_subtopics_html = "\n".join(rendered_subtopics)
        rendered_groups.append(
            coverage_notice
            +
            f"""
<section class="catalog-group" id="group-{escape(group.id)}"
  data-catalog-group data-taxonomy-group="{escape(group.id)}">
  <div class="section-heading">
    <p>{escape(group.id)}</p>
    <h2>{escape(group.title)}</h2>
    <span data-total-count="{group_count}" data-count-for="group-{escape(group.id)}">{group_count}件</span>
  </div>
  {rendered_subtopics_html}
</section>""".strip()
        )
    return "\n".join(rendered_groups)


def _identity_identifiers(
    catalog: Catalog,
    published_keys: set[str],
) -> tuple[str, ...]:
    identifiers: set[str] = set()
    issued_keys = {
        key
        for edition in catalog.question_editions.editions.values()
        for key in edition.assignments
    }
    for identity in catalog.identities.active.values():
        if identity.key in published_keys or identity.key in issued_keys:
            identifiers.update((identity.key, identity.code, *identity.aliases))
    for identity in catalog.identities.retired.values():
        if identity.key in issued_keys:
            identifiers.update((identity.key, identity.code, *identity.aliases))
    return tuple(sorted(identifiers))


def _migration_notice(
    identifier: str,
    targets: tuple[Principle, ...],
    published_keys: set[str],
    *,
    is_split: bool,
) -> str:
    target_items: list[str] = []
    pending_count = 0
    for item in targets:
        if item.id in published_keys:
            label = f"{item.code} — {item.principle}"
            target_items.append(
                f'<li><a href="#{escape(item.code)}">{escape(label)}</a></li>'
            )
        else:
            pending_count += 1
    if pending_count:
        pending_message = (
            f"ほか{pending_count}件は根拠確認中のため非公開"
            if is_split
            else "対象項目は根拠確認中のため非公開"
        )
        target_items.append(f'<li class="pending-targets">{pending_message}</li>')
    data_attribute = "data-split-migration" if is_split else "data-unpublished-route"
    heading = (
        "旧IDは複数の原理に分割されました"
        if is_split
        else "この項目は現在非公開です"
    )
    identifier_label = (
        f"<p>識別子：<code>{escape(identifier)}</code></p>" if is_split else ""
    )
    return f"""
<section class="migration-notice legacy-route" id="{escape(identifier)}" {data_attribute}>
  {identifier_label}
  <h2>{heading}</h2>
  <ul>{"".join(target_items)}</ul>
</section>""".strip()


def _steel_archives(catalog: Catalog) -> list[str]:
    # R4 shares its questions with R5 and has no separate archive.
    editions = catalog.question_editions.editions
    return sorted((key for key in editions if key in saved_editions() and editions[key].status == "archived"),
                  key=lambda key: int(key.split("-R")[1]))


def _identity_routes(
    catalog: Catalog,
) -> tuple[
    dict[str, tuple[str, ...]],
    dict[str, tuple[str, ...]],
    str,
]:
    published_keys = {
        item.id
        for item in display_principles(catalog, published_only=True)
    }
    anchor_aliases: dict[str, set[str]] = {
        item.id: set() for item in catalog.principles
    }
    search_aliases: dict[str, set[str]] = {
        item.id: set() for item in catalog.principles
    }
    notices: list[str] = []
    for identifier in _identity_identifiers(catalog, published_keys):
        resolution = resolve_principle(catalog, identifier)
        for item in resolution.principles:
            if item.id in published_keys:
                search_aliases[item.id].add(identifier)
        if not resolution.principles:
            anchor = escape(identifier)
            notices.append(
                f'<section class="migration-notice legacy-route" id="{anchor}" data-unpublished-route>'
                f'<h2>この問題の出題は終了しました</h2><a href="../../records/#{anchor}">学習記録を確認</a></section>'
            )
            continue
        if resolution.is_split:
            notices.append(
                _migration_notice(
                    identifier,
                    resolution.principles,
                    published_keys,
                    is_split=True,
                )
            )
            continue
        item = resolution.require_one()
        if item.id not in published_keys:
            notices.append(
                _migration_notice(
                    identifier,
                    resolution.principles,
                    published_keys,
                    is_split=False,
                )
            )
        elif identifier != item.code:
            anchor_aliases[item.id].add(identifier)
    return (
        {key: tuple(sorted(values)) for key, values in anchor_aliases.items()},
        {key: tuple(sorted(values)) for key, values in search_aliases.items()},
        "\n".join(notices),
    )


def _legacy_section_routes(
    catalog: Catalog,
    published: tuple[Principle, ...],
) -> str:
    active_by_key = {item.id: item for item in catalog.principles}
    published_keys = {item.id for item in published}
    targets_by_section: dict[str, set[str]] = {}
    for edition in catalog.question_editions.editions.values():
        if edition.status != "archived":
            continue
        for legacy_key in edition.assignments:
            resolution = resolve_principle(catalog, legacy_key)
            legacy_section = (
                active_by_key[legacy_key].section_id
                if legacy_key in active_by_key
                else catalog.migration.retired[legacy_key].legacy_section
            )
            targets_by_section.setdefault(legacy_section, set()).update(
                resolution.keys
            )

    routes: list[str] = []
    for section_id in sorted(targets_by_section):
        targets = targets_by_section[section_id]
        by_subtopic: dict[str, list[Principle]] = {}
        for key in targets:
            item = active_by_key[key]
            subtopic_id = catalog.taxonomy.assignments[key]
            by_subtopic.setdefault(subtopic_id, []).append(item)
        destinations: list[str] = []
        for group in sorted(catalog.taxonomy.groups, key=lambda candidate: candidate.order):
            for subtopic in sorted(group.subtopics, key=lambda candidate: candidate.order):
                items = by_subtopic.get(subtopic.id)
                if not items:
                    continue
                public_count = sum(item.id in published_keys for item in items)
                pending_count = len(items) - public_count
                label = f"{group.title} / {subtopic.title}"
                if public_count:
                    destination = (
                        f'<a href="#subtopic-{escape(subtopic.id)}">'
                        f"{escape(label)}</a>"
                    )
                else:
                    destination = escape(label)
                status_parts = []
                if public_count:
                    status_parts.append(f"公開{public_count}件")
                if pending_count:
                    status_parts.append(f"公開準備中{pending_count}件")
                destinations.append(
                    f'<li data-subtopic-destination="{escape(subtopic.id)}">'
                    f"{destination}<span>{' / '.join(status_parts)}</span></li>"
                )
        if not destinations:
            destinations.append('<li><a href="../../records/">学習記録を確認</a></li>')
        heading = (
            "本試験知識（横断）の再分類先"
            if section_id == "K6-00"
            else f"{section_id}の再分類先"
        )
        routes.append(
            f"""
<section class="redistribution-index legacy-route" id="section-{escape(section_id)}" data-section-migration>
  <p>旧セクション：{escape(section_id)}</p>
  <h2>{escape(heading)}</h2>
  <p>旧セクションの項目は、判断に使う主題ごとの小項目へ再分類しました。</p>
  <ul>{"".join(destinations)}</ul>
</section>""".strip()
        )
    return "\n".join(routes)


def _source_kind_options(catalog: Catalog | ChapterCatalog, items: tuple[Principle, ...]) -> str:
    present = {
        kind
        for item in items
        for kind in _source_filter_kinds(catalog, item)
    }
    ordered = (
        "pdf",
        "law",
        "notification",
        "jis",
        "aij",
        "government_spec",
        *_SOURCE_KIND_LABELS,
        *(() if isinstance(catalog, ChapterCatalog) else catalog.audit.page_kinds),
    )
    return "".join(
        f'<option value="{escape(kind)}">{escape(_SOURCE_KIND_LABELS.get(kind, kind))}</option>'
        for kind in dict.fromkeys(ordered)
        if kind in present
    )


def _research_detail_rows(question: ResearchQuestionRevision) -> str:
    details = question.details
    if isinstance(details, ResearchPrincipleDetails):
        rows = (
            ("暫定結論", (details.conclusion,)),
            ("暫定理由", (details.reason,)),
            ("暫定条件", details.conditions),
        )
    elif isinstance(details, ResearchRuleDetails):
        rows = (
            ("暫定規定", (details.rule,)),
            ("暫定適用範囲", details.applicability),
            ("暫定数値・例外", details.numbers_exceptions),
        )
    elif isinstance(details, ResearchIdentificationDetails):
        rows = (
            ("暫定定義", (details.definition,)),
            ("暫定識別条件", details.distinguishing_conditions),
            ("暫定混同注意", details.confusable_points),
        )
    else:
        raise TypeError(f"unsupported research details: {type(details).__name__}")
    return "".join(
        f"<div><dt>{label}</dt><dd>{_facet_value(values)}</dd></div>"
        for label, values in rows
    )


def _research_evidence_item(evidence: ResearchEvidence) -> str:
    supports = "・".join(
        _RESEARCH_EVIDENCE_SUPPORT_LABELS[support]
        for support in evidence.supports
    )
    if evidence.kind == "ledger":
        description = "既存台帳"
    elif evidence.kind == "external":
        description = "外部資料確認"
    else:
        description = "Codex補足（正答根拠外）"
    return f"<li><span>{description}</span><small>対応：{escape(supports)}</small></li>"


def _research_card(
    item: Principle,
    queries: ResearchQueryPair,
    question: ResearchQuestionRevision,
    question_type: PrincipleType,
    coverage_tier: int,
) -> str:
    tier_slug, tier_label = _RESEARCH_COVERAGE_LABELS[coverage_tier]
    answer_id = f"research-answer-{item.code}"
    choices = "".join(
        f'<li><button type="button" class="research-choice-button" '
        f'data-research-answer-choice aria-controls="{escape(answer_id)}" '
        f'aria-expanded="false">'
        f'<span class="research-choice-label">{label}</span>'
        f'<span class="research-choice-text">{escape(text)}</span></button></li>'
        for label, text in (("A", question.choice_a), ("B", question.choice_b))
    )
    if question.answer is None:
        answer = '<p class="research-answer-pending">暫定正解は保留中です。</p>'
        disclosure_label = "判定保留の内容を見る"
        disclosure_close_label = "判定保留の内容を閉じる"
    else:
        answer_text = question.choice_a if question.answer == "A" else question.choice_b
        answer = (
            '<p class="research-answer-key"><span>暫定正解</span>'
            f'<span class="research-answer-label">{question.answer}</span>'
            f'<strong>{escape(answer_text)}</strong></p>'
        )
        disclosure_label = "暫定正解と内容を見る"
        disclosure_close_label = "暫定正解と内容を閉じる"
    evidence = "".join(_research_evidence_item(item) for item in question.evidence)
    return f"""
<article class="research-card" id="{escape(item.code)}"
  data-editorial-status="{escape(item.editorial_status)}"
  data-research-coverage-tier="{coverage_tier}">
  <header class="research-card-header">
    <div class="badge-row">
      <span class="type-badge type-{escape(question_type)}">{_TYPE_LABELS[question_type]}</span>
      <span class="research-status-badge">{escape(_RESEARCH_STATUS_LABELS[item.editorial_status])}</span>
      <span class="research-question-state state-{escape(question.state)}">{_RESEARCH_QUESTION_STATE_LABELS[question.state]}</span>
      <span class="research-tier-badge tier-{tier_slug}">{tier_label}</span>
    </div>
    <p class="card-id">{escape(item.code)}</p>
    <h3>{escape(item.principle)}</h3>
  </header>
  <p class="research-card-warning"><strong>未確認：</strong>誤り・欠落を含む可能性があります。</p>
  <section class="research-question" aria-label="暫定確認問題">
    <p>{escape(question.prompt)}</p>
    <ol class="research-binary-choices">{choices}</ol>
  </section>
  <details id="{escape(answer_id)}" class="research-answer-disclosure" data-research-answer-disclosure>
    <summary>
      <span class="disclosure-label-closed">{disclosure_label}<span class="visually-hidden">：{escape(item.principle)}</span></span>
      <span class="disclosure-label-open">{disclosure_close_label}<span class="visually-hidden">：{escape(item.principle)}</span></span>
    </summary>
    {answer}
    <dl class="provisional-three-point">{_research_detail_rows(question)}</dl>
  </details>
  <aside class="research-evidence" aria-label="根拠の状態">
    <h4>根拠の状態</h4>
    <ul>{evidence}</ul>
  </aside>
  {_explanation_search_action(queries.explanation, item.principle)}
  <footer class="card-source research-card-source">
    <a href="#{escape(item.code)}" data-principle-link aria-label="{escape(item.principle)}への固定リンク">#</a>
  </footer>
</article>""".strip()


def _research_transition(
    item: Principle,
    publication: ResearchQueryRecord,
    base_url: str,
) -> str:
    return f"""
<section class="research-transition legacy-route" id="{escape(publication.code)}"
  data-research-transition>
  <p>この調査項目は根拠確認を完了しました。</p>
  <h2>{escape(item.principle)}</h2>
  <a href="{escape(urljoin(base_url, f'./#{item.code}'))}">確認済みの学習カードを見る</a>
</section>""".strip()


def _research_migration_transition(
    catalog: Catalog,
    key: str,
    publication: ResearchQueryRecord,
    registry: ResearchQueryRegistry,
    base_url: str,
) -> str:
    resolution = resolve_principle(catalog, key)
    if resolution.is_split:
        operation = "split"
    elif resolution.migration is not None:
        operation = resolution.migration.operation
    else:
        operation = "rename"
    visible_targets: list[str] = []
    unpublished_count = 0
    for target in resolution.principles:
        if target.editorial_status == "source_checked":
            target_url = urljoin(base_url, f"./#{target.code}")
            destination = "確認済みの学習カード"
        elif (
            target.id in registry.items
            and registry.items[target.id].has_research_route
        ):
            target_url = f"#{registry.items[target.id].code}"
            destination = "暫定調査カード"
        else:
            unpublished_count += 1
            continue
        visible_targets.append(
            f'<li><a href="{escape(target_url)}">{escape(target.principle)}</a>'
            f"<span>{destination}</span></li>"
        )

    if not resolution.principles:
        message = "この調査項目の出題は終了しました。"
        url = urljoin(base_url, f"records/#{publication.code}")
        visible_targets.append(f'<li><a href="{escape(url)}">学習記録を確認</a></li>')
    elif operation == "split":
        message = "この調査項目は複数の項目へ分割されました。"
    elif operation == "merge":
        message = "この調査項目は別の項目へ統合されました。"
    else:
        message = "この調査項目は別の項目へ移行しました。"
    destinations = (
        f'<ul class="research-migration-targets">{"".join(visible_targets)}</ul>'
        if visible_targets
        else ""
    )
    unpublished = ""
    if unpublished_count:
        label = (
            f"ほか{unpublished_count}件の移行先は根拠確認中のため未公開です。"
            if visible_targets
            else "移行先は根拠確認中のため未公開です。"
        )
        unpublished = (
            f'<p data-unpublished-research-targets="{unpublished_count}">'
            f"{label}</p>"
        )
    return f"""
<section class="research-transition legacy-route" id="{escape(publication.code)}" data-research-migration="{operation}">
  <p>{message}</p>
  <h2>調査URLの移行先</h2>
  {destinations}
  {unpublished}
</section>""".strip()


def _research_active_keys(
    registry: ResearchQuestionRegistry | ResearchCoverageRegistry,
) -> tuple[str, ...]:
    return tuple(registry.active_keys)


def _research_sections(
    catalog: Catalog,
    queries: ResearchQueryRegistry,
    questions: ResearchQuestionRegistry,
    candidate_coverage: ResearchCoverageRegistry,
    base_url: str,
) -> tuple[str, str, tuple[Principle, ...]]:
    by_key = {item.id: item for item in catalog.principles}
    active_keys = set(_research_active_keys(questions)) & set(
        _research_active_keys(candidate_coverage)
    )
    visible = tuple(
        item
        for item in display_principles(catalog)
        if item.id in active_keys
        and item.id in queries.items
        and queries.items[item.id].has_research_route
        and item.editorial_status != "source_checked"
    )
    by_subtopic: dict[str, list[Principle]] = {}
    for item in visible:
        by_subtopic.setdefault(catalog.taxonomy.assignments[item.id], []).append(item)

    nav: list[str] = []
    sections: list[str] = []
    for group in sorted(catalog.taxonomy.groups, key=lambda candidate: candidate.order):
        for subtopic in sorted(group.subtopics, key=lambda candidate: candidate.order):
            items = by_subtopic.get(subtopic.id, [])
            if not items:
                continue
            nav.append(
                f'<a href="#research-{escape(subtopic.id)}" '
                f'data-research-nav-target="research-{escape(subtopic.id)}">'
                f"{escape(subtopic.title)}<span>{len(items)}</span></a>"
            )
            cards = "\n".join(
                _research_card(
                    item,
                    queries.items[item.id].current,
                    questions.items[item.id].current,
                    questions.items[item.id].type,
                    candidate_coverage.items[item.id].current.tier,
                )
                for item in items
            )
            sections.append(
                f"""
<section class="research-section" id="research-{escape(subtopic.id)}" data-research-section>
  <div class="section-heading">
    <p>{escape(subtopic.id)}</p>
    <h2>{escape(subtopic.title)}</h2>
    <span>{len(items)}件</span>
  </div>
  <div class="research-card-grid">{cards}</div>
</section>""".strip()
            )
    transitions: list[str] = []
    for key, publication in queries.items.items():
        if not publication.has_research_route:
            continue
        item = by_key.get(key)
        if item is not None and item.editorial_status == "source_checked":
            transitions.append(_research_transition(item, publication, base_url))
        elif item is None:
            transitions.append(
                _research_migration_transition(
                    catalog,
                    key,
                    publication,
                    queries,
                    base_url,
                )
            )
    return "".join(nav), "\n".join((*sections, *transitions)), visible


def _research_page(
    base_url: str,
    catalog: Catalog,
    queries: ResearchQueryRegistry,
    questions: ResearchQuestionRegistry,
    candidate_coverage: ResearchCoverageRegistry,
    *,
    worker: bool = False,
) -> str:
    link_base = "/" if worker else base_url
    nav, sections, visible = _research_sections(
        catalog,
        queries,
        questions,
        candidate_coverage,
        link_base,
    )
    if worker and visible:
        raise ValueError("Workers assets cannot include provisional research cards")
    visible_count = len(visible)
    answerable_count = sum(
        questions.items[item.id].current.state == "provisional_answer"
        for item in visible
    )
    pending_count = visible_count - answerable_count
    tier_counts = Counter(
        candidate_coverage.items[item.id].current.tier for item in visible
    )
    canonical_url = urljoin(base_url, "research/")
    script_url = urljoin(link_base, "assets/research.js")
    home_url = urljoin(link_base, "./")
    if not visible:
        return f'''<!doctype html>
<html lang="ja" class="research-document">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,follow">
  <title>確認済みカードへの移行案内 — 鉄骨構造 原理台帳</title>
  <link rel="canonical" href="{escape(canonical_url)}">
  {_page_styles(link_base)}
</head>
<body class="study-page migration-page">
  <header class="site-header">
    <h1>確認済みの学習カードへ</h1>
    {_header_home_link(home_url)}
    {_settings_button()}
  </header>
  <main id="research-items" data-research-catalog-root>
    <section class="card card--default">
      <h2>{_action_icon("check")} 根拠の確認が完了しました</h2>
      <p class="lead">旧調査ページの確認待ち項目は、出典と適用条件を確認・修正し、学習カードへ移しました。現在、根拠確認中のカードはありません。</p>
      <a class="button button--primary" href="{escape(urljoin(home_url, 'chapters/steel/'))}">鉄骨構造の問題を解く</a>
      <a class="button button--secondary" href="{escape(urljoin(home_url, 'chapters/steel/?view=list'))}">以前の固定リンクから探す</a>
    </section>
    {sections}
  </main>
  <script src="{escape(script_url)}" defer></script>
</body>
</html>'''
    summary = (
        "根拠確認中の鉄骨構造項目について、暫定内容と分かりやすい解説を探す"
        "Google検索ボタンを掲載する調査ページ。"
    )
    return f"""<!doctype html>
<html lang="ja" class="research-document">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>根拠を調べる — 鉄骨構造 原理台帳</title>
  <meta name="description" content="{escape(summary)}">
  <meta name="robots" content="noindex,follow">
  <link rel="canonical" href="{escape(canonical_url)}">
  {_page_styles(link_base)}
</head>
<body class="research-page">
  <a class="skip-link" href="#research-items">調査項目へ移動</a>
  <header class="site-header research-header">
    {_settings_button()}
    <div class="eyebrow">FIRST-CLASS ARCHITECT / EVIDENCE REVIEW</div>
    <p class="research-back-link"><a href="{escape(home_url)}">← 確認済みの原理台帳へ</a></p>
    <h1>根拠を<br><span>調べる</span></h1>
    <p class="lead">確認前の内容と、<strong>分かりやすい解説</strong>を探すボタンを公開しています。</p>
    <div class="hero-stats" aria-label="調査ページの項目数">
      <div><strong>{visible_count}</strong><span>暫定問題</span></div>
      <div><strong>{answerable_count}</strong><span>暫定正解あり</span></div>
      <div><strong>{pending_count}</strong><span>判定保留</span></div>
    </div>
  </header>

  <main>
    <section class="research-warning" aria-labelledby="research-warning-title">
      <p>PROVISIONAL CONTENT</p>
      <h2 id="research-warning-title">ここは確認済み学習カードではありません</h2>
      <p>掲載内容は根拠確認前の暫定情報です。誤り、条件不足、複数の論点の混同を含む可能性があります。試験知識として確定せず、リンク先の一次資料や信頼できる解説で該当箇所を確認してください。</p>
      <p class="search-disclosure">「さらに調べる」を開くと、項目ごとの解説向け検索語がGoogleへ送信されます。Googleの検索結果は台帳の根拠ではありません。</p>
      <p>検索語はCodexによる調査結果を反映した監査スナップショットです。検索や内容更新を自動実行する仕組みではありません。</p>
    </section>

    <section class="research-controls" aria-labelledby="research-filter-title">
      <div>
        <p class="control-kicker">CANDIDATE COVERAGE</p>
        <h2 id="research-filter-title">候補層で絞り込む</h2>
        <p>候補層は調査中の学習順案です。確認済み台帳の正式な導入層ではありません。</p>
      </div>
      <label for="research-coverage-filter">表示する候補層
        <select id="research-coverage-filter">
          <option value="all">すべて（{visible_count}件）</option>
          <option value="core-only">骨格のみ（{tier_counts[1]}件）</option>
          <option value="standard-only">標準のみ（{tier_counts[2]}件）</option>
          <option value="advanced-only">発展のみ（{tier_counts[3]}件）</option>
          <option value="core+standard">骨格＋標準（{tier_counts[1] + tier_counts[2]}件）</option>
        </select>
      </label>
      <p class="research-result-summary" aria-live="polite">
        <strong id="research-visible-count">{visible_count}</strong><span> / {visible_count}件を表示</span>
      </p>
    </section>

    <nav class="section-nav research-nav" aria-label="調査分野から探す">{nav}</nav>
    <div id="research-items" class="research-catalog" data-research-catalog-root>{sections}</div>
  </main>

  <footer class="site-footer">
    <p>確認済みへの昇格には、正式資料の出典名・該当箇所・対応範囲の記録が必要です。</p>
    <p>閲覧専用 / Cookie・外部解析なし / 検索語版：v{queries.version}</p>
  </footer>
  <script src="{escape(script_url)}" defer></script>
</body>
</html>
"""


_LOGIN_SLOT = '<div id="steel-login"></div>'


def _account_controls(worker: bool, *, home: bool = False) -> tuple[str, str]:
    if not worker:
        return "", ""
    account = f"""
    <div class="steel-account">
      {"" if home else _LOGIN_SLOT}
      <button type="button" id="steel-logout" aria-label="ログアウト" title="ログアウト" aria-haspopup="dialog" hidden>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5M9 12h12m-5-5 5 5-5 5"/>
        </svg>
        <span>ログアウト</span>
      </button>
      <span id="steel-account-status" role="status" aria-live="polite"></span>
    </div>
    <div id="startup-error" hidden>
      <span role="status"></span>
      <button type="button" id="startup-retry">再試行</button>
    </div>"""
    sync_controls = """
      <div class="steel-sync">
        <span id="steel-sync-status" role="status" aria-live="polite"></span>
        <button type="button" id="steel-retry" hidden>同期を再試行</button>
      </div>
      <section id="steel-conflicts" class="steel-conflicts" hidden></section>"""
    return account, sync_controls


def _review_filter(worker: bool) -> str:
    return f"""<label class="select-field">
        <span>{'回答・復習' if worker else 'この端末の回答・復習'}</span>
        <select id="review-filter">
          <option value="all">すべて</option>
          <option value="unanswered">未回答</option>
          <option value="review">要復習（苦手を含む）</option>
          <option value="priority">苦手（改善中を含む）</option>
          <option value="improving">改善中</option>
          <option value="recovered">克服</option>
          <option value="history">回答履歴あり</option>
        </select>
      </label>"""


_LEVEL_FILTER = """<fieldset class="filter-group mastery-filter" id="mastery-filter" hidden>
        <legend>習熟度（複数選択可）</legend>
      </fieldset>"""


def _mastery_panel(panel_id: str, list_url: str = "") -> str:
    all_levels = (
        f'<a id="mastery-list-link" href="{escape(list_url)}">全章から習熟度で絞り込む</a>'
        if list_url else ""
    )
    return f"""<details class="mastery-panel" id="{panel_id}" hidden>
        <summary><strong></strong><span data-measured></span></summary>
        <div data-level-bars></div>
        <p>棒グラフを押すと、そのレベルの問題を開けます。定着の目安が2日、7日、30日、90日に達するとレベルが上がります。独力で答えていない問題は未判定で、平均から除きます。</p>
        {all_levels}
      </details>"""


_RECALL_RATING = """<template id="recall-rating-controls">
    <div class="rating-heading" aria-hidden="true"><strong>手応え</strong><span>任意</span></div>
    <div class="rating-options" role="group" aria-label="答えを選んだときの手応え（任意）">
      <button type="button" data-rating="1" title="採点は正解のまま、連続正解は0回に戻ります。"><span>勘だった</span><small></small></button>
      <button type="button" data-rating="2"><span class="rating-full">迷って解けた</span><span class="rating-short">迷った</span><small></small></button>
      <button type="button" data-rating="3" title="選ばなければ「解けた」で記録します。"><span>解けた</span><small></small></button>
      <button type="button" data-rating="4"><span class="rating-full">余裕で解けた</span><span class="rating-short">余裕</span><small></small></button>
    </div>
    <p data-rating-hint role="status"></p>
  </template>"""
_NOTE_EDITOR = """<template id="understanding-note-editor">
    <form class="understanding-note">
      <button type="button" class="note-edit" aria-expanded="false">＋ 理解メモ</button>
      <p class="note-text" hidden></p>
      <textarea rows="3" aria-label="理解メモ" autocomplete="off" placeholder="なぜそうなるかを、自分の言葉で" hidden></textarea>
      <div class="understanding-note-actions">
        <span role="status"></span>
        <button type="button" class="note-cancel">キャンセル</button>
        <button type="submit" class="button button--secondary">保存</button>
      </div>
    </form>
  </template>"""
_BULK_ANSWER_BUTTON = (
    '<button class="answer-toggle-button" id="toggle-visible-answers" type="button" '
    'data-toggle-visible-answers aria-controls="catalog" aria-pressed="false">表示中の答えをすべて開く</button>'
)


def _favorite_link(base: str, chapter: str = "") -> str:
    url = urljoin(base, "favorites/") + (f"?chapter={chapter}" if chapter else "")
    return (
        f'<a class="favorite-link" id="study-favorites" href="{escape(url)}">'
        f'{_action_icon("star")}<span>お気に入り<span id="favorite-count"></span></span></a>'
    )


_PROGRESS_ROWS = """
        <div data-all>
          <div class="progress-caption">
            <span>全問題</span>
            <span><span class="visually-hidden">着手 </span><strong data-chapter-started></strong> / <span data-total></span>問</span>
          </div>
          <progress aria-label="全問題の着手数" value="0"></progress>
        </div>
        <div data-important>
          <div class="progress-caption">
            <span>重要度 S・A</span>
            <span><span class="visually-hidden">着手 </span><strong data-important-started></strong> / <span data-total></span>問</span>
          </div>
          <progress aria-label="重要度S・Aの着手数" value="0"></progress>
        </div>"""


def _uses_steel_archive(catalog: Catalog) -> bool:
    # Renumbering alone does not retire questions or require an archived site.
    return any(
        record.progress_policy in {"archive_only", "carry_equivalent"}
        for record in catalog.migration.retired.values()
    )


def _page(
    base_url: str,
    catalog: Catalog | ChapterCatalog,
    research_queries: ResearchQueryRegistry | None = None,
    exam_audit: ExamCoverageAudit | None = None,
    *,
    prior_editions: tuple[ChapterCatalog, ...] = (),
    worker: bool = False,
) -> str:
    history_script = ""
    if isinstance(catalog, ChapterCatalog):
        chapter_id, title = catalog.id, catalog.title
        published = catalog.principles
        projection = PublicProgressProjection({})
        practice_variants = {}
        current_edition = None
        legacy_anchor_aliases, legacy_search_aliases = {}, {}
        identity_route_notices = legacy_section_routes = ""
        if prior_editions:
            retired = {key for old in prior_editions for key in old.tiers if key not in catalog.tiers}
            records = "../../" + home_path(subject_for(chapter_id)) + "records/"
            identity_route_notices = "".join(
                f'<section class="migration-notice legacy-route" id="{escape(key)}" data-unpublished-route>'
                f'<h2>この問題の出題は終了しました</h2><a href="{records}#{escape(key)}">'
                '学習記録を確認</a></section>' for key in sorted(retired)
            )
        scheme = f"{chapter_id}-coverage"
        max_tier = max(catalog.tiers.values())
        plan = load_plan(catalog)
        scope_note = f"対象　{plan['source_title']}（PDF P1〜P{plan['last_page']}）" if plan else ""
        placeholder = "例：曲げ、せん断"
    else:
        chapter_id, title = "steel", "鉄骨構造"
        published = display_principles(catalog, published_only=True)
        projection = load_public_progress()
        validate_public_progress(catalog, projection)
        practice_variants = load_practice(catalog)
        current_edition = catalog.question_editions.editions[catalog.question_editions.current]
        legacy_anchor_aliases, legacy_search_aliases, identity_route_notices = _identity_routes(catalog)
        legacy_section_routes = _legacy_section_routes(catalog, published)
        scheme = catalog.coverage.current
        max_tier = 3
        scope_note = (
            f"対象：教材の鉄骨構造（PDF P{catalog.manifest.first_page}-P{catalog.manifest.last_page}）"
            "＋鋼材・合成構造・耐震設計の関連論点"
        )
        if load_plan(catalog):
            scope_note = f"対象　{catalog.manifest.source_title}（PDF P1〜P{catalog.manifest.last_page}）"
        placeholder = "例：座屈、アンカーボルト、溶接"
    if not published:
        raise ValueError("no source-checked principles are available for publication")
    priorities = load_priorities(
        chapter_id, published, published_subset=True, path=None,
    )
    type_counts = Counter(item.type for item in published)
    progress_counts = Counter(
        projection.items.get(item.id, "unstarted") for item in published
    )
    research_count = sum(
        research_queries is not None and item.id in research_queries.items
        and research_queries.items[item.id].has_research_route
        and item.editorial_status != "source_checked"
        for item in catalog.principles
    )
    group_count = len(catalog.taxonomy.groups)
    subtopic_count = sum(len(group.subtopics) for group in catalog.taxonomy.groups)
    subtopics = {catalog.taxonomy.assignments[item.id] for item in published}
    subtopic_options = "".join(
        f'<option value="subtopic-{escape(topic.id)}">{escape(topic.title)}</option>'
        for group in sorted(catalog.taxonomy.groups, key=lambda group: group.order)
        for topic in sorted(group.subtopics, key=lambda topic: topic.order)
        if topic.id in subtopics
    )
    canonical_url = urljoin(base_url, f"chapters/{chapter_id}/")
    og_url = urljoin(base_url, "assets/og.png")
    link_base = "/" if worker else base_url
    script_url = _versioned_asset_url(link_base, "catalog.js")
    research_url = urljoin(link_base, "research/")
    history_script_url = urljoin(link_base, "assets/answer-history.js")
    session_script_url = urljoin(link_base, "assets/study-session.js")
    navigation_script_url = urljoin(link_base, "assets/study-navigation.js")
    study_script_url = urljoin(link_base, "assets/study-ui.js")
    practice_script_url = _versioned_asset_url(link_base, "practice-ui.js")
    if worker:
        image_css = _versioned_asset_url(link_base, "explanation-images.css")
        image_js = _versioned_asset_url(link_base, "explanation-images.js")
        scripts = f"""{_app_script()}
  <link rel="stylesheet" href="{escape(image_css)}">
  <script defer src="{escape(image_js)}"></script>"""
    else:
        scripts = "\n  ".join(
            f'<script defer src="{escape(url)}"></script>' for url in (
                history_script_url, session_script_url, script_url, navigation_script_url,
                study_script_url, practice_script_url,
            )
        )
    account, sync_controls = _account_controls(worker)
    history_storage = (
        "学習記録はログイン後にGoogle Sheetsと同期"
        if worker else "回答履歴・理解メモは端末内のみ / Cookie・外部解析なし"
    )
    status_text = "" if worker else "履歴はこのブラウザに保存します。"
    metrics_label = "学習アカウントの回答状況" if worker else "この端末の回答状況"
    summary = f"{title}を、自作2択問題と解説で学べる原理台帳。"
    subject = subject_for(chapter_id)
    top_url = urljoin(link_base, home_path(subject) or "./")
    if subject == "construction":
        placeholder = "例：工程、検査"
    # Leave the abbreviation visible on narrow screens, e.g. RC造.
    heading = re.sub(
        r"^(.+（)([^（）]+)(）)$",
        r'<span class="chapter-full">\1</span>\2<span class="chapter-full">\3</span>',
        escape(title),
    )
    tier_options = "".join(
        f'<option value="{tier}"{" selected" if tier == max_tier else ""}>{label}</option>'
        for tier, label in enumerate(("骨格のみ", "骨格＋標準", "全層（おすすめ）")[:max_tier], start=1)
    )
    stats = json.dumps(
        {
            "published": len(published),
            "planned": len(catalog.principles),
            "groups": group_count,
            "subtopics": subtopic_count,
            "types": dict(type_counts),
            "progress": dict(progress_counts),
            "coverage_scheme": scheme,
        },
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return f"""<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)} 原理台帳</title>{_APP_HEAD if worker else ""}{history_script}
  <meta name="description" content="{escape(summary)}">
  <link rel="canonical" href="{escape(canonical_url)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="{escape(title)} 原理台帳">
  <meta property="og:description" content="{escape(summary)}">
  <meta property="og:url" content="{escape(canonical_url)}">
  <meta property="og:image" content="{escape(og_url)}">
  <meta name="twitter:card" content="summary_large_image">
  {_page_styles(link_base)}
  {_lesson_assets(link_base)}
  {_LOADING_SCRIPT}
  <script defer src="{escape(_versioned_asset_url(link_base, "figure-viewer.js"))}"></script>
  {scripts}
</head>
<body class="study-page{' steel-cloud' if worker else ''}" data-chapter="{escape(chapter_id)}"{_subject_attr(subject)}>
  <a class="skip-link" href="#catalog">原理一覧へ移動</a>
  <header class="site-header">
    <h1>{heading} <span>原理台帳</span></h1>
    {_header_home_link(top_url)}
    <details class="catalog-about">
      <summary aria-label="台帳について" title="台帳について">{_action_icon('info')}</summary>
      <div class="sheet-shade" aria-hidden="true"></div>
      <div class="catalog-about-content sheet">
        <div class="sheet-heading">
          <h2>台帳について</h2>
          <button type="button" data-close-panel aria-label="閉じる">{_action_icon("close")}</button>
        </div>
    <p class="lead">2択から結論を選び、<strong>理由・条件</strong>までつなげて理解する。</p>
    {f'<div class="scope-note">{escape(scope_note)}</div>' if scope_note else ''}
    {'<p class="search-disclosure">解説に図や写真がある場合は、解説を開くと外部の配信元から読み込みます。</p>' if worker else ''}
    <p class="search-disclosure">「さらに調べる」を開くと、項目ごとの解説向け検索語がGoogleへ送信されます。Googleの検索結果は台帳の根拠ではありません。</p>
    <div class="hero-stats" aria-label="台帳の収録範囲">
      <div><strong>{len(published)}</strong><span>公開項目</span></div>
      <div><strong>{group_count}</strong><span>大項目</span></div>
      <div><strong>{subtopic_count}</strong><span>小項目</span></div>
    </div>
    {f'''<details class="exam-scope">
      <summary>教材・本試験との対応範囲</summary>
      <p><a href="{escape(exam_audit.index_url)}" target="_blank" rel="noopener noreferrer">2017–2026年の公式問題</a>の構造{exam_audit.questions}問・全選択肢から鉄骨関連{exam_audit.steel_questions}問を選別。学習目標{exam_audit.objectives}件のうち、成立条件と設問の対応を{exam_audit.verified}件確認しています。</p>
      <p>このうち、解説だけで扱う論点は直接の対応件数に含めていません。一般力学の基礎問題は別枠です。過去10年の対応は将来の全出題や合格を保証しません。図は独自の学習用模式図で、試験原図の転載ではありません。</p>
    </details>''' if exam_audit else ''}
      </div>
    </details>
    {account}
    {_settings_button()}
  </header>

  <header id="study-session" class="study-session" aria-labelledby="study-session-title" tabindex="-1" hidden>
    <h2 id="study-session-title" class="visually-hidden">今日の学習</h2>
    <div class="study-session-toolbar">
      <div class="study-session-counts">
        <div class="study-session-line">
          <strong id="study-session-progress" role="status" aria-live="polite"></strong>
          <span id="study-timer" role="timer" aria-label="学習時間" hidden>{_action_icon("clock")}<span id="study-elapsed"></span></span>
        </div>
        <span id="study-session-mix"></span>
        <span id="study-session-daily" role="status"></span>
      </div>
      <button type="button" id="study-toggle-answers" data-toggle-visible-answers aria-label="表示中の答えをすべて開く" aria-controls="catalog" aria-pressed="false">答えを開く</button>
      <button type="button" id="study-next-set" aria-describedby="study-session-daily" hidden>次の10問へ</button>
      <details id="study-session-menu" class="study-session-menu">
        <summary aria-label="その他">{_action_icon("more")}</summary>
        <div class="sheet-shade" aria-hidden="true"></div>
        <div class="study-session-actions sheet">
          <div class="sheet-heading">
            <h2>その他</h2>
            <button type="button" data-close-panel aria-label="閉じる">{_action_icon("close")}</button>
          </div>
          <button type="button" id="study-finish">{_action_icon('flag')}このセットを終える</button>
          <button type="button" id="study-open-result" hidden>{_action_icon('chart')}今回の結果を見る</button>
          <button type="button" id="study-pause">{_action_icon('list')}一覧へ戻る</button>
          <a class="chapter-menu-link" href="{escape(top_url)}">{_action_icon("home")}ホームに戻る</a>
        </div>
      </details>
      {_settings_button()}
    </div>
    <progress id="study-set-progress" aria-label="セットの進捗" value="0"></progress>
  </header>

  {_loading_placeholder("chapter")}
  <main>
    <section id="study-dashboard" class="study-dashboard" aria-labelledby="study-dashboard-title" hidden>
      <div class="daily-card card card--default">
      <div class="study-dashboard-heading">
        <h2 id="study-dashboard-title">{_action_icon("date")}今日の学習</h2>
        <label class="select-field"{' hidden' if max_tier == 1 else ''}>
          <span class="visually-hidden">学習範囲</span>
          <select id="study-tier">
            {tier_options}
          </select>
        </label>
      </div>
      <div id="study-plan" role="status" hidden>
        <strong id="study-goal" class="visually-hidden"></strong>
        <div class="plan-count">
          <strong id="study-remaining"></strong>
          <span id="study-total"></span>
        </div>
        <div class="plan-mix"><span id="study-mix"></span><strong id="study-done"></strong></div>
        <progress id="study-day-progress" aria-label="今日の学習の進捗" value="0"></progress>
      </div>
      <div class="study-actions">
        <button type="button" class="study-primary button button--primary" id="study-start" aria-describedby="study-plan">今日の学習を始める</button>
        <button type="button" class="study-primary button button--primary" id="study-resume" aria-describedby="study-plan" hidden>続きから</button>
        {_favorite_link(top_url, chapter_id)}
      </div>
      {plan_html(load_plan(catalog), catalog)}
      </div>
      <div class="progress-card card card--default">
      <h2>この章の進捗</h2>
      <div class="progress-pair" id="study-progress" role="group" aria-label="この章の進捗" hidden>
        {_PROGRESS_ROWS}
      </div>
      {_mastery_panel("study-mastery")}
      <details class="study-progress-summary">
        <summary>{_action_icon("chart")}<span class="personal-stats">成績・苦手な問題</span><span class="guest-guide">学習ガイド・小項目一覧</span></summary>
        <div id="study-metrics" class="study-metrics" aria-label="{metrics_label}"></div>
        <div id="study-weakness" class="study-weakness" hidden></div>
        <details class="guide-details">
          <summary>出題の順序と進捗の数え方</summary>
        <p class="study-guide">今日の目標は、この章で期限が来た復習すべてと新規10問です。新規が10問未満なら、出題できる分までです。復習から順に1セット最大10問ずつ進めます。</p>
        <p class="study-guide">新規は選んだ範囲の重要度S・Aから、理解に必要な前提を先に出します。</p>
        <p class="study-guide">学習段階は骨格・標準・発展の順です。進捗は章全体が対象です。選択肢か「分からない」を押した問題は、何度解いても1問と数えます。</p>
        </details>
        <details id="study-map" class="study-map">
          <summary>小項目ごとの現在地を見る</summary>
          <p>同じ問題は何度解いても1問です。苦手な問題数には改善中も含みます。</p>
          <div id="study-map-content"></div>
        </details>
      </details>
      </div>
    </section>
    {f'''<section class="research-entry" aria-labelledby="research-entry-title">
      <div>
        <p class="section-kicker">EVIDENCE REVIEW</p>
        <h2 id="research-entry-title">根拠確認中の項目を調べる</h2>
        <p>根拠確認中の{research_count}件について、暫定内容と「さらに調べる」ボタンを別ページに分けました。</p>
      </div>
      <a href="{escape(research_url)}">根拠確認中の項目を見る <span aria-hidden="true">→</span></a>
    </section>''' if research_count else ''}

    <noscript><p>回答の採点・保存・絞込みにはJavaScriptが必要です。正解と解説は各カードで開けます。</p></noscript>

    <details id="catalog-browser" class="catalog-browser">
      <summary id="filter-title">{_action_icon("search")}問題を検索・絞り込む</summary>
    <section id="catalog-controls" class="controls" aria-labelledby="filter-title" tabindex="-1">
      <label class="search-field">
        <span>キーワード検索</span>
        <input type="search" id="catalog-search" placeholder="{escape(placeholder)}" autocomplete="off">
      </label>
      {_LEVEL_FILTER}
      {_review_filter(worker)}
      <label class="select-field">
        <span>学習段階</span>
        <select id="coverage-filter">
          <option value="all">全て</option>
          <option value="core-only">骨格のみ</option>
          <option value="standard-only">標準のみ</option>
          <option value="advanced-only">発展のみ</option>
          <option value="core+standard">骨格＋標準</option>
        </select>
      </label>
      {_priority_filter(priorities)}
      <label class="select-field">
        <span>小項目</span>
        <select id="subtopic-filter">
          <option value="">すべて</option>
          {subtopic_options}
        </select>
      </label>
      <details class="advanced-filters">
        <summary>詳細条件：種類・学習計画・出典</summary>
        <div class="advanced-filter-fields">
          <fieldset class="filter-group" data-filter-group="type">
            <legend>種類</legend>
            <button type="button" class="filter-chip is-active" data-filter-type="all" aria-pressed="true">すべて</button>
            <button type="button" class="filter-chip" data-filter-type="principle" aria-pressed="false">原理</button>
            <button type="button" class="filter-chip" data-filter-type="rule" aria-pressed="false">規定</button>
            <button type="button" class="filter-chip" data-filter-type="identification" aria-pressed="false">識別</button>
          </fieldset>
          <label class="select-field">
            <span>学習計画の状態（回答履歴とは別）</span>
            <select id="progress-filter">
              <option value="all">すべて</option>
              <option value="unstarted">未学習</option>
              <option value="learning">学習中</option>
              <option value="reviewing">復習中</option>
              <option value="retained_14d">14日保持</option>
            </select>
          </label>
          <label class="select-field">
            <span>出典種別</span>
            <select id="source-kind-filter">
              <option value="all">すべて</option>
              {_source_kind_options(catalog, published)}
            </select>
          </label>
        </div>
      </details>
      <div class="filter-actions">
        <button class="reset-button" id="reset-filters" type="button">条件をリセット</button>
        <button class="button button--primary" id="to-results" type="button" aria-controls="catalog">問題を見る</button>
      </div>
    </section>

    <nav class="section-nav" aria-label="分野から探す">{_taxonomy_nav(catalog, published)}</nav>
    </details>

    <div class="study-notices">
      <p id="study-status" role="status" aria-live="polite"></p>
      <p id="history-status" role="status" aria-live="polite">{status_text}</p>
      <p id="favorite-status" role="status" aria-live="polite"></p>{sync_controls}
    </div>
    <div id="study-route-notice" class="study-route-notice" hidden>
      <p id="study-route-message" role="status"></p>
      <a id="study-route-home" href="./">学習トップへ</a>
    </div>

    {legacy_section_routes}
    {identity_route_notices}

    <div id="study-session-result" class="study-session-result" hidden>
      <h2 id="result-title">今回の結果</h2>
      <p class="visually-hidden" id="study-session-summary" role="status" aria-live="polite"></p>
      <div class="result-score">
        <div class="round-icon">{_action_icon("check")}</div>
        <h2 id="result-heading">今回の結果</h2>
        <p>A・B で回答　<strong id="result-answered"></strong> / <span id="result-total"></span>問</p>
        <dl>
          <div><dt>正解</dt><dd id="result-right"></dd></div>
          <div><dt>不正解</dt><dd id="result-wrong"></dd></div>
          <div><dt>分からない</dt><dd id="result-unknown"></dd></div>
        </dl>
        <p class="result-review" id="result-time" hidden>学習時間 <strong id="result-elapsed"></strong></p>
        <p class="result-review">要復習 <strong id="result-pending"></strong></p>
        <p id="result-unfinished" hidden>未完了の問題は、出題条件を満たすと次のセットにも出ます。</p>
      </div>
      <button type="button" id="study-review-skipped" aria-controls="study-card-list" hidden>「分からない」の解説を見直す</button>
      <button class="button button--primary" type="button" id="result-next" hidden></button>
      <button type="button" id="result-back">一覧へ戻る</button>
    </div>
    <button type="button" id="study-return" class="study-return" hidden>元の問題へ戻る</button>
    <section id="due-review" class="due-review card card--default" hidden>
      <div class="list-heading"><h2>今日の復習</h2><strong id="due-remaining" aria-live="polite"></strong></div>
      <div class="due-actions">
        <a href="{escape(canonical_url if not worker else urljoin(link_base, 'chapters/' + chapter_id + '/'))}">章の一覧へ</a>
        <button type="button" class="button button--primary" id="due-next" hidden>次の復習へ</button>
      </div>
    </section>
    <div class="catalog-heading" id="catalog-heading" tabindex="-1">
      <div id="filter-summary" hidden>
        <span id="applied-filters"></span>
        <button type="button" id="change-filters">条件を変更</button>
      </div>
      <div class="list-heading">
        <p class="result-summary" aria-live="polite"><strong id="visible-count">{len(published)}</strong>問</p>
        {_BULK_ANSWER_BUTTON}
      </div>
    </div>
    <div id="catalog" class="catalog" data-catalog-root
      data-coverage-scheme="{escape(scheme)}">
      <div id="study-card-list" class="study-card-list" hidden></div>
      {_taxonomy_sections(
          catalog,
          published,
          projection.items,
          current_edition,
          legacy_anchor_aliases,
          legacy_search_aliases,
          research_queries,
          practice_variants,
          practice_reference_only=worker,
          priorities=priorities,
      )}
      <p class="empty-state" id="empty-state" hidden>条件に一致する原理がありません。</p>
    </div>
    <button type="button" id="study-end-action" hidden>このセットを終える</button>
  </main>

  <footer class="site-footer">
    <p>2択問題は台帳の内容から作成した自作です。原典の問題文・図版・PDFは掲載していません。</p>
    <p>{history_storage} / 学習段階の版：{escape(scheme)}</p>
  </footer>
  {_RECALL_RATING}
  {_NOTE_EDITOR}
  <script type="application/json" id="catalog-stats">{stats}</script>
</body>
</html>
"""


def _steel_history(catalog: Catalog, archived: Catalog) -> dict:
    """Project only reviewed equivalents. Old content and private records keep their keys."""
    previous = {item.id: item for item in archived.principles}
    active = {item.id: item for item in catalog.principles}
    equivalents = {}
    legacy = {}
    issued = archived.question_editions.editions[archived.question_editions.current].assignments
    for key, item in previous.items():
        if key not in issued:
            continue
        old_tier = _study_order(archived, item)[0].tier
        if key not in active or _study_order(catalog, active[key])[0].tier > old_tier:
            legacy[key] = old_tier
        record = catalog.migration.retired.get(key)
        if not record or record.progress_policy != "carry_equivalent":
            continue
        if record.targets[0] not in active or record.targets[0] not in previous:
            continue
        target = active[record.targets[0]]
        old_target = previous[target.id]
        if _question_revision(target, display_facets(catalog, target)) != _question_revision(
            old_target, display_facets(archived, old_target),
        ):
            # A later change of judgment invalidates this particular carry-over.
            continue
        if target.question.correct != item.question.correct:
            raise ValueError(f"Cannot carry a different answer position from {key}")
        equivalents[key] = {
            "fromRevision": _question_revision(item, display_facets(archived, item)),
            "itemId": target.id, "revision": _question_revision(target, display_facets(catalog, target)),
        }
    return {"equivalents": equivalents, "legacy": legacy}


def _review_items(chapters: list[tuple[str, str, Catalog | ChapterCatalog, tuple[Principle, ...]]]) -> list[dict]:
    """Public metadata for the Worker, using the same keys as the chapter cards."""
    result = []
    for chapter_id, title, catalog, items in chapters:
        edition = None if isinstance(catalog, ChapterCatalog) else catalog.question_editions.editions[catalog.question_editions.current]
        plan_order = load_plan(catalog).get("order", {})
        names = {sub.id: sub.title for group in catalog.taxonomy.groups for sub in group.subtopics}
        for item in items:
            section = catalog.taxonomy.assignments[item.id]
            result.append({
                "chapter": chapter_id, "title": title, "section": section, "sectionTitle": names[section],
                "itemId": item.id, "revision": _question_revision(item, display_facets(catalog, item)),
                "number": display_question_reference(catalog, item, edition), "anchor": item.code,
                **plan_order.get(item.id, {}),
                "questionId": question_sheet_id(catalog, item), "prompt": item.question.prompt,
            })
    return result


def _chapter_number(catalog: Catalog | ChapterCatalog) -> int | None:
    edition = catalog.question_edition if isinstance(catalog, ChapterCatalog) else catalog.question_editions.current
    return int(edition.partition("-")[0][1:]) if edition else None


def _subject_attr(subject: str) -> str:
    return "" if subject == "structure" else f' data-subject="{subject}"'


def _subject_tabs(base: str, subject: str, available: list[str]) -> str:
    if len(available) < 2:
        return ""
    links = []
    for key in available:
        href = urljoin(base, home_path(key) or "?subject=structure")
        current = ' aria-current="page"' if key == subject else ""
        links.append(f'<a href="{escape(href)}" data-subject-link="{key}"{current}>{SUBJECTS[key]["title"]}</a>')
    return '<nav class="subject-tabs" aria-label="科目">' + "".join(links) + "</nav>"


def _records_page(subject: str) -> str:
    home = "/" + home_path(subject)
    account, sync_controls = _account_controls(True)
    return f"""<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>学習記録 | {SUBJECTS[subject]['title']} | 一級建築士</title>{_APP_HEAD}
  {_page_styles("/")}
  <link rel="stylesheet" href="{_versioned_asset_url('/', 'records.css')}">
  {_LOADING_SCRIPT}
  {_app_script()}
</head>
<body class="study-page records-page steel-cloud"{_subject_attr(subject)}>
  <header class="site-header">
    <h1>学習記録</h1>{_header_home_link(home)}{account}{_settings_button()}
  </header>
  {_loading_placeholder("favorites")}
  <main id="saved-records">
    <h2>出題を終了した問題</h2>
    <p class="record-help">以前の解答と理解メモを確認できます。ここでの閲覧は習熟度や復習予定に影響しません。</p>
    <div class="study-notices">{sync_controls}</div>
    <p id="record-message" role="status"></p>
    <div id="record-filters" hidden>
      <select aria-label="チャプター"><option value="">すべての章</option></select>
      <select aria-label="記録の種類">
        <option value="">すべての記録</option><option value="star">お気に入り</option>
        <option value="note">理解メモあり</option><option value="answer">回答あり</option>
      </select>
    </div>
    <div id="record-list"></div>
  </main>
</body>
</html>"""


def _retired_rows(chapter: str, title: str, catalog: Catalog | ChapterCatalog,
                  folder: str, active: set[str]) -> list[dict]:
    """Worker-only contents, one copy per retired key. Never include personal data."""
    items = tuple(p for p in catalog.principles if p.id not in active)
    rows = _review_items([(chapter, title, catalog, items)])
    for row, item in zip(rows, items, strict=True):
        q = item.question
        facets = display_facets(catalog, item)
        row.update(archive=folder, choices=[q.choice_a, q.choice_b], correct=q.correct,
                   figure=question_figure(q.figure),
                   explanation=_explanation(catalog, item, facets, readonly=True))
    return rows


def _chapter_home(
    base_url: str,
    chapters: list[tuple[str, str, Catalog | ChapterCatalog, tuple[Principle, ...]]],
    *,
    worker: bool, subject: str, available: list[str],
) -> str:
    link_base = "/" if worker else base_url
    home = urljoin(link_base, home_path(subject))
    label = SUBJECTS[subject]["title"]
    account, sync_controls = _account_controls(worker, home=True)
    status = '<p id="chapter-progress-status" role="status"></p>'
    if worker:
        status = f"""
    <div class="home-login card card--default">
      <h2>学習の続きから始める</h2>
      {status}
      {_LOGIN_SLOT}
    </div>"""
    script = _app_script() if worker else (
        f'<script type="module" src="{escape(_versioned_asset_url(link_base, "chapter-home.js"))}"></script>'
    )
    legacy_url = _versioned_asset_url(link_base, "chapter-legacy.js")
    cards = []
    index = {}
    for chapter_id, title, catalog, items in chapters:
        href = escape(urljoin(link_base, f"chapters/{chapter_id}/"))
        priorities = load_priorities(chapter_id, items, published_subset=True)
        number = _chapter_number(catalog)
        badge = f'<span class="chapter-number">{number:02d}</span>' if number is not None else ""
        cards.append(f"""
        <li>
          <a class="chapter-card card card--default" href="{href}" data-chapter-link="{chapter_id}">
            <div class="chapter-title">
              {badge}
              <h2>{escape(title).replace("構造（", "<wbr>構造（")}</h2>
              {_action_icon("right")}
            </div>
            <p data-chapter-count>全{len(items)}問</p>
            <div class="chapter-progress" data-chapter-progress hidden>
              <div class="chapter-plan">
                今日の学習
                <p data-chapter-plan>{_action_icon("check")}<strong></strong><span></span></p>
              </div>
              <div class="progress-pair">{_PROGRESS_ROWS}</div>
              <dl class="chapter-stats">
                <div data-chapter-mastery><dt>平均習熟度</dt> <dd></dd></div>
                <div data-chapter-weakness><dt>苦手</dt> <dd></dd></div>
                <div data-chapter-tried><dt>独力で試した</dt> <dd></dd></div>
              </dl>
            </div>
          </a>
        </li>""")
        plan_order = load_plan(catalog).get("order", {})
        index[chapter_id] = []
        for item in items:
            tier, order = _study_order(catalog, item)
            index[chapter_id].append({
                "itemId": item.id, "revision": _question_revision(item, display_facets(catalog, item)),
                "learningPriority": priorities[item.id].rank if priorities else None,
                **plan_order.get(item.id, {}),
                "tier": tier.tier, "order": order, "section": catalog.taxonomy.assignments[item.id],
                "prerequisites": item.prerequisites,
            })
    catalog_data = json.dumps(index, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return f"""<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{label}の学習 | 一級建築士</title>{_APP_HEAD if worker else ""}
  <meta name="description" content="一級建築士の{label}をチャプター別の2択問題で学ぶ。">
  <link rel="canonical" href="{escape(urljoin(base_url, home_path(subject)))}">
  {_page_styles(link_base)}
  {_LOADING_SCRIPT}
  <script src="{escape(legacy_url)}" defer></script>
  {script}
</head>
<body class="study-page chapter-home{' steel-cloud' if worker else ''}"{_subject_attr(subject)}>
  <a class="skip-link" href="#chapter-list">チャプター一覧へ移動</a>
  <header class="site-header">
    <h1>{_action_icon("logo")}{label}の学習</h1>{account}
    {_settings_button()}
  </header>
  {_loading_placeholder("home")}
  <main>
    {_subject_tabs(link_base, subject, available)}
    {status}
    <section id="overall-progress" aria-labelledby="overall-heading" hidden>
      <div class="list-heading">
        <h2 id="overall-heading">全章の進捗</h2>
        <div class="progress-actions">
          {f'<a class="record-link" href="{escape(home)}records/">学習記録</a>' if worker else ''}
          {_favorite_link(home)}
        </div>
      </div>
      <div class="card card--default">
        <div class="progress-pair">{_PROGRESS_ROWS}</div>
        {_mastery_panel("overall-mastery", urljoin(home, "mastery/"))}
      </div>
    </section>
    <section id="due-chapters" class="due-review card card--default" aria-labelledby="due-heading" hidden>
      <div class="list-heading"><h2 id="due-heading">今日の復習</h2><strong id="due-total"></strong></div>
      <div id="due-links"></div>
    </section>
    <h2 class="chapter-heading">チャプター</h2>
    <ul class="chapter-list" id="chapter-list" aria-label="{label}のチャプター">
      {"".join(cards)}
    </ul>
    {sync_controls}
  </main>
  <script type="application/json" id="chapter-items">{catalog_data}</script>
</body>
</html>
"""


def _collection_page(
    base_url: str,
    chapters: list[tuple[str, str, Catalog | ChapterCatalog, tuple[Principle, ...]]],
    *,
    worker: bool,
    subject: str, mastery: bool = False,
) -> str:
    home = urljoin("/" if worker else base_url, home_path(subject))
    # Only publish the question index here. The browser reuses the rendered
    # chapter cards for the signed-in user's selection.
    base = "/" if worker else base_url
    account, sync_controls = _account_controls(worker)
    scripts = _app_script() if worker else (
        f'<script type="module" src="{escape(_versioned_asset_url(base, "favorite-page.js"))}"></script>'
    )
    if worker:
        scripts += f'''
  <link rel="stylesheet" href="{escape(_versioned_asset_url(base, "explanation-images.css"))}">
  <script defer src="{escape(_versioned_asset_url(base, "explanation-images.js"))}"></script>'''
    tabs = []
    items = {}
    metadata = {}
    priorities = {}
    for chapter, title, catalog, questions in chapters:
        items[chapter] = [item.id for item in questions]
        if mastery:
            ranks = load_priorities(chapter, questions, published_subset=True)
            priorities.update(ranks)
            for item in questions:
                metadata[item.id] = {
                    "revision": _question_revision(item, display_facets(catalog, item)),
                    "rank": ranks[item.id].rank if ranks else None,
                }
        label = "RC造" if chapter == "rc" else title
        tabs.append(
            f'<button type="button" data-favorite-chapter="{escape(chapter)}" data-label="{escape(label)}" aria-pressed="false">'
            f'{escape(label)} <span></span></button>'
        )
    index = json.dumps(items, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    heading = "習熟度別の問題" if mastery else "お気に入り"
    filters = ""
    if mastery:
        data = json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
        filters = f"""
    <script type="application/json" id="mastery-items">{data}</script>
    <section class="controls" id="mastery-controls" aria-label="絞り込み" hidden>
      {_LEVEL_FILTER}
      {_review_filter(worker)}
      {_priority_filter(priorities)}
      <div class="filter-actions"><button type="button" class="reset-button" id="reset-filters">条件をリセット</button></div>
    </section>"""
    return f"""<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{heading} | 一級建築士</title>{_APP_HEAD if worker else ""}
  <meta name="robots" content="noindex">
  {_page_styles(base)}
  {_lesson_assets(base)}
  {_LOADING_SCRIPT}
  <script defer src="{escape(_versioned_asset_url(base, "figure-viewer.js"))}"></script>
  {scripts}
</head>
<body class="study-page favorites-page{' steel-cloud' if worker else ''}"{_subject_attr(subject)}>
  <header class="site-header">
    <h1>{heading}<span id="favorite-count"></span></h1>
    {_header_home_link(home)}
    {account}
    {_settings_button()}
  </header>
  {_loading_placeholder("favorites")}
  <main>
    <div id="favorite-chapters" data-chapter-base="{escape(urljoin(base, 'chapters/'))}" role="group" aria-label="チャプター" hidden>
      <button type="button" data-favorite-chapter="" aria-pressed="true">すべて <span></span></button>
      {"".join(tabs)}
    </div>
    {filters}
    <div id="past-favorites" hidden></div>
    <div class="study-notices">
      <p id="favorite-page-status" role="status"></p>
      <button type="button" id="favorite-retry" hidden>再読み込み</button>
      <p id="history-status" role="status"></p>
      <p id="favorite-status" role="status"></p>{sync_controls}
    </div>
    <div id="favorite-actions" class="list-heading" hidden><span>{"チャプター順" if mastery else "登録が新しい順"}</span>{_BULK_ANSWER_BUTTON}</div>
    <div id="catalog" class="catalog study-card-list" data-catalog-root hidden></div>
    <section class="empty-state" id="empty-state" hidden>
      <div class="round-icon">{_action_icon("chart" if mastery else "star")}</div>
      <h2 id="empty-favorites-title">{"該当する問題はありません。" if mastery else "お気に入りはまだありません。"}</h2>
      <p>{"習熟度や絞り込み条件を変更してください。" if mastery else "問題の☆を押すと、ここに追加されます。"}</p>
      <a href="{escape(home)}">チャプターを選ぶ</a>
    </section>
    <noscript>{heading}の表示にはJavaScriptが必要です。</noscript>
  </main>
  {_RECALL_RATING}
  {_NOTE_EDITOR}
  <script type="application/json" id="favorite-items">{index}</script>
</body>
</html>
"""


def _prepare_output(output: Path) -> None:
    if not output.exists():
        return
    marker = output / _OUTPUT_MARKER
    if not marker.is_file() or marker.read_text(encoding="utf-8") != _OUTPUT_MARKER_CONTENT:
        raise ValueError(f"refusing to replace unmarked output directory: {output}")
    shutil.rmtree(output)


def build_site(output: Path, base_url: str, *, worker: bool = False,
               include_history_transfer: bool = False, records: list[dict] | None = None) -> tuple[int, int]:
    if not _BASE_URL.fullmatch(base_url):
        raise ValueError("base URL must be an HTTPS directory URL ending in /")
    if worker and urlsplit(base_url).path != "/":
        raise ValueError("Workers base URL must be an HTTPS origin followed by /")
    catalog = load_catalog()
    equivalents = {}
    archived_rows = {}
    redirects = []
    if _uses_steel_archive(catalog):
        for edition in _steel_archives(catalog):
            folder = edition.lower()
            path = edition_directory(edition)
            retired = catalog_module.load_catalog(path / "manifest.yaml")
            equivalents.update(_steel_history(catalog, retired)["equivalents"])
            redirects.append(("steel", folder))
            if worker:
                for row in _retired_rows("steel", f"鉄骨構造（旧版 {edition}）", retired,
                                         folder, set(catalog.identities.active)):
                    identity = catalog.identities.retired.get(row["itemId"])
                    if identity and identity.aliases:
                        row["aliases"] = list(identity.aliases)
                    archived_rows[row["itemId"]] = row
    chapters = load_chapters(catalog.taxonomy.display_schema)
    exam_audit = load_exam_coverage(catalog)
    research_queries = load_research_queries(catalog)
    research_questions = load_research_questions(catalog)
    research_coverage = load_research_coverage(catalog, research_questions)
    additional_count = sum(len(chapter.principles) for chapter in chapters)
    published_count = additional_count + sum(
        item.editorial_status == "source_checked" for item in catalog.principles
    )
    output = output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="principle-site-", dir=output.parent) as raw_temp:
        temp = Path(raw_temp)
        assets = temp / "assets"
        research = temp / "research"
        assets.mkdir(parents=True)
        research.mkdir(parents=True)
        index_chapters = [
            ("steel", "鉄骨構造", catalog, display_principles(catalog, published_only=True)),
            *((chapter.id, chapter.title, chapter, chapter.principles) for chapter in chapters),
        ]
        chapter_pages = {"chapters/steel/index.html": _page(
            base_url, catalog, research_queries, exam_audit, worker=worker,
        )}
        for chapter in chapters:
            folder = f"chapters/{chapter.id}/"
            previous = []
            past = archived_edition(chapter)
            while past:
                directory, old = past
                previous.append(old)
                version = old.question_edition.lower()
                redirects.append((chapter.id, version))
                if worker and old.question_edition not in WITHDRAWN_EDITIONS:
                    title = f"{old.title}（旧版 {old.question_edition}）"
                    for row in _retired_rows(chapter.id, title, old, version, set(chapter.tiers)):
                        archived_rows.setdefault(row["itemId"], row)
                past = archived_edition(old)
            chapter_pages[folder + "index.html"] = _page(
                base_url, chapter, prior_editions=tuple(reversed(previous)), worker=worker,
            )
        # Sort only the UI. Keep the review manifest stable and unnumbered chapters in order/id order.
        navigation = sorted(index_chapters, key=lambda row: _chapter_number(row[2]) or float("inf"))
        available = [key for key in SUBJECTS if any(subject_for(row[0]) == key for row in navigation)]
        for subject in available:
            rows = [row for row in navigation if subject_for(row[0]) == subject]
            folder = home_path(subject)
            chapter_pages[folder + "index.html"] = _chapter_home(
                base_url, rows, worker=worker, subject=subject, available=available,
            )
            for name in ("favorites", "mastery"):
                chapter_pages[f"{folder}{name}/index.html"] = _collection_page(
                    base_url, rows, worker=worker, subject=subject, mastery=name == "mastery",
                )
            if worker:
                chapter_pages[folder + "records/index.html"] = _records_page(subject)
            elif any(subject_for(ch) == subject for ch, _ in redirects):
                # Pages has no account or history API. Keep the fragment when
                # handing a previously issued link to the authenticated site.
                target = f"https://architect-study.8pockets.workers.dev/{folder}records/"
                chapter_pages[folder + "records/index.html"] = f"""<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>学習記録</title>{_page_styles(base_url)}
<body><header class="site-header"><h1>学習記録</h1>{_settings_button()}</header>
<main><a href="{target}">ログインして学習記録を確認</a></main>
<script>location.replace("{target}" + location.search + location.hash)</script></body></html>"""
        if equivalents:
            data = json.dumps({"equivalents": equivalents}, separators=(",", ":")).replace("<", "\\u003c")
            for name in ("chapters/steel/index.html", "index.html", "favorites/index.html", "mastery/index.html"):
                chapter_pages[name] = chapter_pages[name].replace(
                    "</head>", f'<script type="application/json" id="steel-history">{data}</script></head>',
                )
        for name, html in chapter_pages.items():
            page_path = temp / name
            page_path.parent.mkdir(parents=True, exist_ok=True)
            page_path.write_text(html, encoding="utf-8")
        root_page = chapter_pages["index.html"]
        (temp / "404.html").write_text(root_page, encoding="utf-8")
        (research / "index.html").write_text(
            _research_page(
                base_url,
                catalog,
                research_queries,
                research_questions,
                research_coverage,
                worker=worker,
            ),
            encoding="utf-8",
        )
        (temp / _OUTPUT_MARKER).write_text(_OUTPUT_MARKER_CONTENT, encoding="utf-8")
        references = copy_references(catalog, assets)
        for chapter in chapters:
            references.update(copy_references(chapter, assets))
        if worker and redirects:
            # Keep only illustrations actually referenced by the preserved image cells.
            for edition, folder, sources in (
                ("K6-R6", "steel-r6", ("reference/limit.svg",)),
                ("K7-R3", "rc-r3", ("learning-plans/rc/reference/elastic.svg", "learning-plans/rc/reference/reserve.svg")),
            ):
                if not any(version == edition.lower() for _, version in redirects):
                    continue
                for image in sources:
                    target = assets / folder / Path(image).name
                    target.parent.mkdir(exist_ok=True)
                    shutil.copyfile(edition_directory(edition) / image, target)
                    references.add(target.relative_to(temp).as_posix())
        for asset in _PUBLIC_ASSETS:
            if asset == "og.png":
                og_source = Path(__file__).with_name("static") / asset
                if not og_source.exists():
                    raise ValueError("social preview asset is missing")
                shutil.copy2(og_source, assets / asset)
            else:
                (assets / asset).write_text(_asset_text(asset), encoding="utf-8")
        if worker or include_history_transfer:
            transfer = temp / "history-transfer"
            transfer.mkdir()
            transfer_html = _asset_text("history-transfer.html").replace(
                "<!-- page-styles -->", _page_styles("/" if worker else base_url)
            ).replace("<!-- appearance-button -->", _settings_button())
            (transfer / "index.html").write_text(transfer_html, encoding="utf-8")
            for asset in _TRANSFER_ASSETS:
                (assets / asset).write_text(_asset_text(asset), encoding="utf-8")
        if worker:
            reviews = _review_items(index_chapters)
            by_key = {item["itemId"]: item for item in reviews}
            for old_id, target in equivalents.items():
                by_key[target["itemId"]].setdefault("equivalent", []).append({
                    "itemId": old_id, "revision": target["fromRevision"],
                })
            # The private bundle sits outside the static root and is imported only by entry.ts.
            if records is not None:
                records.extend(archived_rows.values())
            (temp / "_redirects").write_text("".join(
                f"/chapters/{ch}/{version}{suffix} /{home_path(subject_for(ch))}records/?chapter={ch} 302\n"
                for ch, version in redirects for suffix in ("", "/", "/index.html")
            ), encoding="utf-8")
            (assets / "review-items.json").write_text(
                json.dumps(reviews, ensure_ascii=False, separators=(",", ":")), encoding="utf-8",
            )
            for asset in _STEEL_ASSETS:
                (assets / asset).write_text(_asset_text(asset), encoding="utf-8")
            for name in _APP_FILES:
                shutil.copy2(Path(__file__).with_name("static") / name, temp / name)
            (temp / ".assetsignore").write_text(f"/{_OUTPUT_MARKER}\n", encoding="utf-8")
            allowed = {
                *references, "_redirects",
                "index.html", "404.html", "research/index.html", *chapter_pages, *_APP_FILES,
                "history-transfer/index.html", ".assetsignore", _OUTPUT_MARKER, "assets/review-items.json",
                *(f"assets/{asset}" for asset in (*_PUBLIC_ASSETS, *_STEEL_ASSETS, *_TRANSFER_ASSETS)),
            }
            files = {path.relative_to(temp).as_posix() for path in temp.rglob("*") if path.is_file()}
            if files != allowed:
                raise ValueError("Workers assets differ from the public file allowlist")
        else:
            (temp / ".nojekyll").write_text("", encoding="utf-8")
        _prepare_output(output)
        shutil.move(str(temp), str(output))
    return published_count, len(catalog.principles) + additional_count
