"""リポジトリのルートで新章の試作・監査、正式出力、配信画面、Sheets再読値を照合する。外部アクセスなし。"""
import argparse
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys

import yaml


def require(ok, message):
    if not ok:
        raise ValueError(message)


def chapter_items(data, chapter):
    items = [item for item in data if item["chapter"] == chapter]
    by_id = {item["questionId"]: item for item in items}
    require(items and len(by_id) == len(items) and all(by_id), "章の問題がないか、問題IDが空欄または重複です")
    return by_id


def check_export(export, items, base_url):
    rows = {row[12]: row for row in export["rows"]}
    require(len(rows) == len(export["rows"]) and rows.keys() == items.keys(), "ビルドと問題一覧の問題IDが不一致です")
    for field in ("learning_ids", "priorities", "prerequisites", "introduction_order"):
        require(export[field].keys() == rows.keys(), f"{field} が全問分そろっていません")
    require(len(set(export["learning_ids"].values())) == len(rows), "学習IDの重複があります")
    order = export["introduction_order"]
    require(sorted(order.values()) == list(range(1, len(rows) + 1)), "新規導入順が連番ではありません")
    positions = {row[0]: order[key] for key, row in rows.items()}
    require(len(positions) == len(rows), "問題番号の重複があります")
    for key, row in rows.items():
        item = items[key]
        require(row[:3] == [item["number"], item["title"], item["sectionTitle"]]
                and row[4] == item["prompt"] and item["revision"]
                and export["learning_ids"][key] == item["itemId"]
                and row[11] == f'{base_url.rstrip("/")}/chapters/{item["chapter"]}/#{item["anchor"]}',
                f"{key} の問題番号・見出し・設問・学習ID・版・リンクを確認してください")
        require(all(number in positions and positions[number] < order[key]
                    for number in export["prerequisites"][key]), f"{key} の前提と導入順が不一致です")
    return rows


def check_trial(folder, chapter, export):
    from principle_catalog.catalog import _load_yaml
    from review import verify_trial_files
    from selection import check_assessments

    verify_trial_files(folder)
    draft = _load_yaml(folder / "draft.yaml")
    official = _load_yaml(Path("data/principles/chapters") / f"{chapter}.yaml")
    require(draft["id"] == chapter, "別の章の試作です")
    if draft != official:
        def by_id(data):
            return {p["id"]: p for s in data["sections"] for p in s["principles"]}

        before, after = by_id(draft), by_id(official)
        changed = sorted(k for k in before.keys() | after.keys() if before.get(k) != after.get(k))
        raise ValueError(f"試作と正式YAMLが異なります。再試作・再監査が必要です {changed or '章・小項目・並び順'}")

    trial = load(folder / "export.json")
    require(trial["learning_ids"] == export["learning_ids"] and trial["prerequisites"] == export["prerequisites"],
            "試作と正式出力の学習ID・前提が一致しません")
    check_assessments(folder, trial["rows"])
    for old, row in zip(trial["rows"], export["rows"], strict=True):
        # Only L changes from the preview URL to the production URL.
        require(old[:11] == row[:11] and old[12:] == row[12:], f"{row[0]} の試作と正式出力が不一致です")


def check_priorities(folder, chapter, export):
    from principle_catalog.catalog import _load_yaml
    from review import catalog_subjects
    from selection import check_selection

    subjects = catalog_subjects()
    report = load(folder / "priority.json")
    survey = _load_yaml(folder / "priority.yaml")
    require(survey["subject"] == subjects.SUBJECTS[subjects.subject_for(chapter)]["title"], "優先度の対象科目が不一致です")
    check_selection(folder, export, survey, report)
    expected = {
        subjects.item_prefix(chapter) + row["item"]: dict(rank=row["learning_priority"], basis=row["priority_basis"],
                                                          direct=row["direct"])
        for row in report["decisions"]
    }
    registered = _load_yaml(Path("data/principles/learning-priorities") / f"{chapter}.yaml")
    require(registered == expected, "最終試作の採点と正式な優先度YAMLが不一致です")
    require(all(expected[item]["rank"] == export["priorities"][key]["rank"]
                for key, item in export["learning_ids"].items()), "最終試作の採点とO列が不一致です")


def check_peer_questions(comparison, catalog, reviews):
    """公開用一覧にない両肢と設問図は、同じビルドの章HTMLから照合する。"""
    from review import catalog_subjects
    from selection import digest

    subjects = catalog_subjects()
    prior = comparison["prior"]
    peers = {}
    error = "比較対象が変わりました。再照合してください"
    for item in catalog:
        chapter = item["chapter"]
        if comparison["subject"] == "構造" and chapter != comparison["chapter"]:
            continue
        if (subjects.SUBJECTS[subjects.subject_for(chapter)]["title"] == comparison["subject"]
                and item["questionId"] not in comparison["questions"]):
            peers.setdefault(chapter, []).append(item)
    require(peers.keys() == prior.keys(), error)
    questions = {}
    for chapter, items in peers.items():
        require(sorted(i["questionId"] for i in items) == sorted(prior[chapter]), error)
        by_id = {i["itemId"]: i for i in items}
        path = reviews.parent.parent / "chapters" / chapter / "index.html"
        cards = rendered_cards(path.read_text(encoding="utf-8"))
        if chapter == comparison["chapter"]:
            cards = [card for card in cards if any(f'data-study-id="{key}"' in card for key in by_id)]
        require(len(cards) == len(by_id) == len(items), error)
        for card in cards:
            identity = re.search(r'\bdata-study-id="([^"]+)"', card)
            require(identity and identity[1] in by_id, error)
            item = by_id.pop(identity[1])
            match = re.search(r'<p class="practice-question-text">(.*?)</p>(.*?)<ul class="binary-choices">(.*?)</ul>',
                              card, re.S)
            require(match and unescape(match[1]) == item["prompt"]
                    and f'data-question-revision="{item["revision"]}"' in card, error)
            choices = re.findall(r'<span class="choice-text">(.*?)</span>', match[3], re.S)
            require(len(choices) == 2, error)
            questions[item["questionId"]] = [item["prompt"], *map(unescape, choices), match[2].strip()]
    require(digest(questions) == comparison["prior_questions"], error)


def rendered_cards(html):
    return re.findall(r'<article class="principle-card"\s.*?</article>', html, re.S)


class StudyPage(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.cards = []
        self.chapters = {}
        self.in_index = False
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag == "article":
            card = dict(attrs)
            if "principle-card" in card.get("class", "").split():
                self.cards.append(card)
        elif tag == "script":
            self.in_index = dict(attrs).get("id") == "chapter-items"

    def handle_data(self, data):
        if self.in_index:
            self.chapters = json.loads(data)

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_index = False


def check_pages(reviews, chapter, export, rows, items):
    from principle_catalog.question_sheet import _introduction_order
    from review import catalog_subjects

    root = reviews.parent.parent
    html = (root / "chapters" / chapter / "index.html").read_text(encoding="utf-8")
    cards = StudyPage(html).cards
    # Compare the rendered question, choices, explanation, sources and figures, excluding the page shell.
    rendered = rendered_cards(html)
    subjects = catalog_subjects()
    top = root / subjects.home_path(subjects.subject_for(chapter)) / "index.html"
    home = StudyPage(top.read_text(encoding="utf-8")).chapters[chapter]
    require(len(cards) == len(rendered) == len(home) == len(rows), f"{root} の章画面・TOPの問題数が不一致です")
    ids = {row[0]: export["learning_ids"][key] for key, row in rows.items()}
    for n, (key, card, entry) in enumerate(zip(rows, cards, home, strict=True), 1):
        row, item = rows[key], items[key]
        deps = [ids[number] for number in export["prerequisites"][key]]
        rank = export["priorities"][key]["rank"]
        tier = {"骨格": 1, "標準": 2, "発展": 3}[row[3]]
        fields = {
            "id": item["anchor"], "data-study-id": item["itemId"], "data-question-revision": item["revision"],
            "data-correct-choice": row[7], "data-learning-priority": rank, "data-section": item["section"],
            "data-coverage-tier": str(tier), "data-coverage-label": row[3],
            "data-prerequisites": " ".join(deps), "data-introduction-order": str(n),
        }
        plan = {}
        if "planOrder" in item:
            plan = {"planOrder": item["planOrder"], "manualOnly": item["manualOnly"]}
            fields["data-plan-order"] = str(item["planOrder"])
            fields["data-manual-only"] = "true" if item["manualOnly"] else None
        for field, expected in fields.items():
            require(card.get(field) == expected, f"{root} の {key} の章画面で {field} が不一致です")
        require(entry == dict(itemId=item["itemId"], revision=item["revision"], section=item["section"],
                              tier=tier, order=n, learningPriority=rank, prerequisites=deps, **plan),
                f"{root} の {key} のTOP学習データが不一致です")
    # Q is the scheduler's output, not the raw order on each card.
    require(_introduction_order(home) == {item["itemId"]: export["introduction_order"][key]
                                         for key, item in items.items()}, "TOPの学習順とQ列が不一致です")
    return dict(zip(rows, rendered, strict=True))


def check_sheet(export, rows, values):
    # Nの理解メモ、R:Wの参考画像、リンク先、数式、メモと保護設定は別途確認する。
    require(values and values[0] == export["headers"] and len(values[0]) == 24, "A:Xの見出しが不一致です")
    seen = set()
    for n, row in enumerate(values[1:], 2):
        if not any(cell not in ("", None) for cell in row[:13] + row[14:]):
            continue
        require(len(row) == 24 and row[12] in rows and row[12] not in seen, f"{n}行目の列数・問題ID・重複を確認してください")
        key = row[12]
        seen.add(key)
        require(row[:13] == rows[key], f"{key} のA:Mが不一致です")
        deps = "、".join(number.split()[-1] for number in export["prerequisites"][key])
        require(row[14] == export["priorities"][key]["rank"] and row[15] == deps
                and type(row[16]) in (int, float) and row[16] == export["introduction_order"][key]
                and row[23] == export["learning_ids"][key], f"{key} のO:Q・Xが不一致です")
    require(seen == rows.keys(), f"Sheetsで未確認の問題が{len(rows) - len(seen)}問あります")


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check_lesson_base(base, chapter, export, rows, items, cards):
    """同じ問題版の公開後に解説を直す場合だけ、直前の公開物から判定する。"""
    original = chapter_items(load(base), chapter)
    require(original == items, "解説修正前の問題番号・ID・学習版と一致しません")
    # check_pages checks data-correct-choice, the revision and the study order on every card.
    prior = check_pages(base, chapter, export, rows, original)
    for key, card in cards.items():
        pattern = r'<p class="practice-question-text">.*?<ul class="binary-choices">.*?</ul>'
        old, new = (re.search(pattern, html, re.S) for html in (prior[key], card))
        require(old and new and old[0] == new[0], f"{key} の設問・設問図・両肢が解説修正前と異なります")
    return {item["itemId"]: item["revision"] for item in original.values()}


def check_rebuild(comparison, enabled, trial, chapter, reviews, items, lesson_base=None):
    """Keep the new-chapter path separate. A rebuild must have a readable predecessor."""
    require(bool(comparison.get("local_revision")) == enabled,
            "再編試作は --rebuild を指定し、新章の試作と区別してください")
    if not enabled:
        return
    from principle_catalog.catalog import display_facets, load_catalog
    from principle_catalog.chapters import _load_chapter, archived_edition, load_chapters
    from principle_catalog.learning_plan import load_plan
    from principle_catalog.site import _content_revision, _question_revision

    require(comparison.get("subject") == "構造" and comparison.get("scope", {}).get("chapter") == chapter,
            "章別の根拠表がある構造の再編試作を指定してください")
    active = _load_chapter(Path("data/principles/chapters") / f"{chapter}.yaml", load_catalog().taxonomy.display_schema)
    previous = archived_edition(active)
    if previous is None and active.question_series:
        # 分割後、旧リンクは片方にだけ残す。もう一方は同じ教材番号の旧版と照合する。
        split = [pair for other in load_chapters(active.taxonomy.display_schema)
                 if other.id != active.id and (pair := archived_edition(other))
                 and pair[1].question_series == active.question_series
                 and other.question_series != active.question_series
                 and pair[1].question_edition != active.question_edition]
        require(len(split) <= 1, "分割前の旧版を一意に特定できません")
        if split:
            previous = split[0]
    require(previous is not None, "直前の版の教材をGit履歴から読み出せません")
    _, earlier_chapter = previous
    earlier = earlier_chapter
    editions = {active.question_edition, earlier.question_edition}
    prior = {p.id: p for p in earlier.principles}
    before = set(prior)
    while previous := archived_edition(earlier):
        _, earlier = previous
        require(earlier.question_edition not in editions, "旧版の対応が循環しています")
        editions.add(earlier.question_edition)
        before.update(earlier.question_numbers)
    by_id = {p["itemId"]: p["revision"] for p in items.values()}
    for item in active.principles:
        if item.id not in prior:
            require(item.id not in before, f"{item.id} に旧版のIDを転用しています")
            if item.review_revision is not None:
                mapping = item.review_revision
                require(lesson_base and mapping.revision == lesson_base.get(item.id) == by_id.get(item.id)
                        and mapping.content == _content_revision(item, display_facets(active, item)),
                        f"{item.id} の学習版は同じ問題版の修正前の公開物と照合してください")
            continue
        old = prior[item.id]
        require(old.question.correct == item.question.correct and
                by_id.get(item.id) == _question_revision(old, display_facets(earlier_chapter, old)),
                f"{item.id} の引継ぎ対象の正答・学習版が旧版と異なります")
    plan = load_plan(active)
    require(plan and plan["edition"] == active.question_edition, "再編版の学習計画を照合してください")
    target = reviews.parent / f"{chapter}-{plan['edition'].split('-')[-1].lower()}"
    for image in (trial / "reference").glob("*.svg"):
        built = target / image.name
        require(built.is_file() and built.read_bytes() == image.read_bytes(),
                f"{image.name} が再編試作の参考画像と一致しません")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--chapter", required=True)
    p.add_argument("--rebuild", action="store_true", help="既存の構造章の再編として履歴・版・参考画像も検査する")
    p.add_argument("--lesson-base", type=Path, help="同じ問題版の解説だけを修正する場合の直前の本番 assets/review-items.json")
    p.add_argument("--trial", type=Path, required=True, help="新章の試作と記入済み再判定表・解説監査表のフォルダ")
    p.add_argument("--base-url", required=True, help="配信先のサイトURL。L列のリンクを完全一致で照合する")
    p.add_argument("--export", type=Path, required=True, help="正式な章全体の export-question-sheet 出力")
    p.add_argument("--reviews", type=Path, required=True, help="TOPと章HTMLを含むビルドの assets/review-items.json")
    p.add_argument("--published", type=Path, help="TOPと章HTMLも同じ構成で取得した本番の assets/review-items.json")
    p.add_argument("--sheet", type=Path, help="見出しを含むA:Xの再読値（未整形の二次元配列またはvalues付きJSON）")
    args = p.parse_args()
    sys.path.insert(0, str(Path.cwd()))
    try:
        require(re.fullmatch(r"[a-z][a-z0-9-]*", args.chapter), "章IDを確認してください")
        require(not args.published or args.sheet, "本番照合にはSheetsの再読値も必要です")
        export = load(args.export)
        catalog = load(args.reviews)
        items = chapter_items(catalog, args.chapter)
        rows = check_export(export, items, args.base_url)
        check_trial(args.trial, args.chapter, export)
        check_priorities(args.trial, args.chapter, export)
        comparison = load(args.trial / "comparison.json")
        cards = check_pages(args.reviews, args.chapter, export, rows, items)
        lesson_base = None
        if args.lesson_base:
            require(args.rebuild and all(args.lesson_base.resolve().parent.parent != path.resolve().parent.parent
                                         for path in (args.reviews, args.published) if path),
                    "--lesson-base は --rebuild で修正前の本番を別に取得して指定してください")
            lesson_base = check_lesson_base(args.lesson_base, args.chapter, export, rows, items, cards)
        check_rebuild(comparison, args.rebuild, args.trial, args.chapter, args.reviews, items, lesson_base)
        if comparison.get("scope"):
            from structure_study import check_course_order
            check_course_order(comparison["scope"], export, items)
        check_peer_questions(comparison, catalog, args.reviews)
        if args.sheet:
            data = load(args.sheet)
            values = data["values"] if isinstance(data, dict) else data
            check_sheet(export, rows, values)
            if comparison["subject"] == "構造":
                from structure_study import verify_sheet_images
                from priority import read_yaml
                verify_sheet_images(comparison, read_yaml(args.trial / "selection.yaml"), values)
        if args.published:
            require(args.published.resolve().parent.parent != args.reviews.resolve().parent.parent,
                    "本番の取得先とビルドを分けてください")
            public_catalog = load(args.published)
            published = chapter_items(public_catalog, args.chapter)
            check_rebuild(comparison, args.rebuild, args.trial, args.chapter, args.published, published, lesson_base)
            require(items == published, "配信された章の問題・学習版がビルドと一致しません")
            check_peer_questions(comparison, public_catalog, args.published)
            live = check_pages(args.published, args.chapter, export, rows, published)
            for key, card in cards.items():
                require(live[key] == card, f"{key} の配信カード本文がビルドと一致しません")
    except (OSError, ValueError, KeyError, IndexError, TypeError, AttributeError, yaml.YAMLError) as exc:
        p.error(str(exc))
    print(json.dumps({"chapter": args.chapter, "build": len(rows),
                      "sheet_values": len(rows) if args.sheet else None,
                      "published_items": len(rows) if args.published else None}))


if __name__ == "__main__":
    main()
