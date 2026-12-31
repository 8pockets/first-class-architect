"""章の試作を、学習記録に接続せず一問ずつ試す。"""
from html import escape
from pathlib import Path
from string import Template


def practice_preview(chapter, export, scope, links):
    from reference_cards import VIEWER, image_block
    from structure_study import APPENDIX, PHASES, reference_cards
    from principle_catalog.catalog import display_facets
    from principle_catalog.figures import question_figure
    from principle_catalog.site import _asset_text, _binary_choices, _explanation

    entries = {p.id: p for p in chapter.principles}
    figures = reference_cards(scope)
    courses = scope["courses"]
    route = {slug: (phase, i) for phase in PHASES for i, slug in enumerate(courses[phase])}
    labels = "".join(f'<option value="{phase}">{phase}　{len(courses[phase])}問</option>'
                     for phase in PHASES if courses[phase])
    if courses["追加"]:
        labels += f'<option value="通常">通常　{len(courses["初回"])+len(courses["追加"])}問</option>'
    units = {}
    for i, unit in enumerate(scope.get("units", []), 1):
        units.update(dict.fromkeys(unit["items"], str(i)))
        labels += f'<option value="{i}">{i:02d}　{escape(unit["title"])}　{len(unit["items"])}問</option>'
    recall = {}
    for article in scope["tac"]["articles"].values():
        for topic in article.get("topics", []):
            if topic["coverage"] != "補足":
                continue
            slug = topic["item"]
            target = scope["decisions"][slug].get("explained_by", slug)
            check = {k: escape(v) for k, v in topic["recall"].items()}
            recall.setdefault(target, []).append(
                f'<div class="recall"><b>暗記チェック</b>　{check["question"]}'
                f'<p>A　{check["A"]}<br>B　{check["B"]}</p><details><summary>答えを確認</summary>'
                f'{check["answer"]}　{check["reason"]}</details></div>')
    glossary = scope.get("glossary", {})
    sections = {}
    for r in scope["decisions"].values():
        if r.get("explained_by") == APPENDIX:
            sections.setdefault(r["heading"], []).append(f'<p>{escape(r["excerpt"])}</p>')
    appendix = "".join(f'<details><summary>{escape(h)}</summary>{"".join(lines)}</details>'
                       for h, lines in sections.items())
    cards = []
    for row in export["rows"]:
        key = row[12]
        item = entries[export["learning_ids"][key]]
        material = next(s for s in item.source.authoritative_sources if s.kind == "study_material")
        rank = export.get("priorities", {}).get(key, {}).get("rank", "")
        rank_label = f'<span class="priority">優先度 {rank}</span>' if rank else ""
        number = row[0].split()[-1]
        slug = item.id.rsplit(".", 1)[-1]
        phase, index = route[slug]
        images = "".join(image_block(k, figures[k]) for k in sorted(links.get(slug, [])))
        term = (f'<details><summary>用語を確認</summary>{escape(glossary[slug])}</details>'
                if slug in glossary else "")
        cards.append(f"""
<article class="exercise" id="{escape(item.id)}" data-number="{escape(number)}"
         data-topic="{escape(row[2])}" data-rank="{rank}" data-correct="{row[7]}"
         data-order="{index}" data-phase="{phase}" data-unit="{units.get(slug, "")}" hidden>
  <header><strong>{escape(number)}</strong><span>{escape(row[3])}</span>{rank_label}</header>
  <h2>{escape(row[2])}</h2>
  {term}<p class="practice-question-text">{escape(row[4])}</p>
  {question_figure(item.question.figure)}
  <ul class="binary-choices">{_binary_choices(item)}</ul>
  <div class="tools"><button type="button" data-unknown>分からない</button>
    <button type="button" data-retry hidden>解き直す</button></div>
  <section id="answer-{escape(item.code)}" data-answer-disclosure hidden>
    <div class="result" role="status"></div>
    <h3>{escape(item.principle)}</h3>
    <div class="reference"><b>{escape(material.title)}</b>　{escape(material.locator)}</div>
    {"".join(recall.get(slug, []))}
    {_explanation(chapter, item, display_facets(chapter, item))}
    {images}
  </section>
</article>""")
    template = Path(__file__).resolve().parents[1] / "assets/practice.html"
    return Template(template.read_text(encoding="utf-8")).substitute(
        styles="\n".join(_asset_text(name) for name in ("heroui.css", "styles.css", "rule-lessons.css")),
        title=escape(chapter.title), edition=escape(chapter.question_edition),
        count=len(cards), cards="\n".join(cards), demos=_asset_text("rule-demos.js"),
        viewer=_asset_text("figure-viewer.js"), memory_viewer=VIEWER, phases=labels,
        appendix=f"<h2>章末の補足</h2>{appendix}" if appendix else "",
    )
