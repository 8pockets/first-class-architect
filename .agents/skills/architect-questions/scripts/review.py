#!/usr/bin/env python3
"""既存台帳を読み取り、候補があれば一時コピーで検証する。外部書き込みなし。"""
import argparse
from collections import Counter, defaultdict
from contextlib import chdir
from dataclasses import replace
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unicodedata
import xml.etree.ElementTree as ET

import yaml


def require(ok, message):
    if not ok:
        raise ValueError(message)


def normalized(text):
    return "".join(unicodedata.normalize("NFKC", text).split())


def catalog_subjects():
    # 構造だけの旧チェックアウトでも、既存問題の点検と試作を続けられるようにする。
    try:
        import principle_catalog.subjects as subjects
    except ModuleNotFoundError as exc:
        if exc.name != "principle_catalog.subjects":
            raise
        from types import SimpleNamespace
        subjects = SimpleNamespace(
            SUBJECTS={"structure": {"title": "構造", "series": "K"}},
            subject_for=lambda _: "structure", item_prefix=lambda cid: f"structure.{cid}.",
            home_path=lambda _: "",
        )
    return subjects


def audit(rows, cues):
    numbers, ids = [r[0] for r in rows], [r[12] for r in rows]
    require(len(ids) == len(set(ids)), "問題IDの重複")
    require(len(numbers) == len(set(numbers)), "問題番号の重複")
    prompts = defaultdict(list)
    for row in rows:
        prompts[normalized(row[4])].append(row[0])
    flags = {}
    for word in cues:
        hits = []
        for row in rows:
            sides = [label for label, text in zip("AB", row[5:7])
                     if normalized(word) in normalized(text)]
            if len(sides) == 1:
                hits.append({"number": row[0], "id": row[12], "side": sides[0],
                             "incorrect": sides[0] != row[7]})
        flags[word] = {"one_side": len(hits), "incorrect": sum(h["incorrect"] for h in hits),
                       "items": hits}
    return {"total": len(rows), "correct_positions": dict(Counter(r[7] for r in rows)),
            "duplicate_prompts": [group for group in prompts.values() if len(group) > 1],
            "punctuation": [r[0] for r in rows if "。、" in r[8]], "cues": flags}


def audit_order(sheet):
    """章全体の順序を照合する。実際の履歴や解答は使わない。"""
    rows = sheet["rows"]
    required, positions = sheet["prerequisites"], sheet["introduction_order"]
    keys = {row[12] for row in rows}
    require(keys == required.keys(), "前提問題のIDに過不足があります")
    report = {"questions": len(keys), "with_prerequisites": sum(bool(x) for x in required.values()),
              "links": sum(map(len, required.values())), "order_checked": bool(positions)}
    if not positions:
        return report
    require(keys == positions.keys() and sorted(positions.values()) == list(range(1, len(keys) + 1)),
            "新規導入順が連番ではありません")
    numbers = {row[0]: positions[row[12]] for row in rows}
    for key, deps in required.items():
        require(all(numbers[n] < positions[key] for n in deps), f"{key} より後に前提問題があります")
    high = [positions[k] for k in keys if sheet["priorities"][k]["rank"] in ("S", "A")]
    report.update(high_in_first_50=sum(pos <= 50 for pos in high), last_high=max(high, default=None))
    return report


def check_plan(index, plan, existing):
    for key in ("subject", "sha256"):
        require(plan[key] == index[key] and plan[key], f"教材の {key} が一致しません")
    codes = {r["code"] for r in index["rows"]}
    require(all(isinstance(c, str) and re.fullmatch(r"[0-9]{5}", c) for c in codes),
            "索引には先頭0を保った5桁コードが必要です")
    years = plan["years"]
    require(codes and set(years) == codes, "年度表のコードを索引と照合してください。先頭0を保つため文字列で指定します")
    require(all(y is None or (type(y) is int and 1000 <= y <= 9999)
                for y in years.values()), "年度は西暦の整数か null にしてください")
    study, reserved, proposed = set(), set(), {}
    labels, summary = set(), []
    for d in plan["decisions"]:
        label, status = d["judgment"], d["coverage"]
        require(label.strip() and normalized(label) not in labels, f"判断名の空欄または重複 {label}")
        labels.add(normalized(label))
        require(status in {"直接", "解説のみ", "未出題", "未確認"}, f"{label} の対応区分が不明です")
        refs = d.get("existing_ids", [])
        require(isinstance(refs, list) and set(refs) <= existing, f"{label} の参照IDを確認してください")
        if status in {"直接", "解説のみ"}:
            require(refs, f"{label} の既存IDがありません")
        source, hold = d["sources"], d.get("reserve", [])
        require(isinstance(source, list) and isinstance(hold, list), "sources / reserve はリストです")
        require(source or hold, f"{label} に原典コードがありません")
        group = set(source + hold)
        require(group <= codes, f"{label} に索引外のコードがあります")
        require(not reserved.intersection(hold), f"{label} の初見候補を別の判断でも使っています")
        study.update(source)
        reserved.update(hold)
        if "item" in d:
            require(status != "直接", f"{label} は既出です。既存問を使うか、独立した判断を別行に分けてください")
            require(status != "未確認" and source and d["item"] not in proposed,
                    f"{label} の出典、確認状態、候補IDを確認してください")
            proposed[d["item"]] = set(source)
        # These are leads for the editor, never counts of direct exam appearances.
        summary.append({"judgment": label, "coverage": status,
                        "years": sorted({years[c] for c in source if years[c] is not None}),
                        "year_unknown": sorted(c for c in source if years[c] is None),
                        "item": d.get("item"), "reserved": len(hold)})
    require(not study & reserved, "初見用と作問用に同じ原典を使用しています")
    require(study | reserved == codes, f"判断に未割り当てのコード {sorted(codes - study - reserved)}")
    return {"codes": len(codes), "judgments": summary, "reserved": len(reserved)}, proposed, reserved


def priority_template(plan, index, existing, items, subject="構造", *, candidates=None):
    """作問資料の所在だけを移し、本試験での対応は別途判定する。"""
    if plan is None:
        plan = {"subject": subject, "decisions": [
            {"judgment": candidates[slug] if candidates else item["principle"], "item": slug, "sources": []}
            for slug, item in items.items()]}
    locations = defaultdict(set)
    for entry in (index or {}).get("rows", []):
        if entry.get("page"):
            locations[entry["code"]].add(str(entry["page"]))
    tiers = {r[12]: {"骨格": 1, "標準": 2, "発展": 3}.get(r[3]) for r in existing}
    rows = []
    for d in plan["decisions"]:
        row = {"judgment": d["judgment"]}
        if "item" in d:
            row["item"] = d["item"]
            if d["item"] in items:
                row["tier"] = items[d["item"]]["tier"]
        elif d["coverage"] == "直接":
            row["existing_ids"] = d["existing_ids"]
            values = {tiers[k] for k in d["existing_ids"]}
            if len(values) == 1 and None not in values:
                row["tier"] = values.pop()
        row["evidence"] = []
        for code in dict.fromkeys(d["sources"]):
            pages = "・".join(sorted(locations[code]))
            ref = f"教材 {code}" + (f" PDF p.{pages}" if pages else "")
            row["evidence"].append({"year": plan["years"][code], "ref": ref, "match": "未確認"})
        row.update(necessity="", application="", trial_priority=None, rationale="")
        rows.append(row)
    meta = {k: plan[k] for k in ("subject", "sha256") if k in plan}
    return {**meta, "decisions": rows}


def stage_plan(chapter, scope):
    """Stage the exercise order in the isolated chapter, using the site's plan loader."""
    from structure_study import PHASES
    from principle_catalog.learning_plan import load_plan

    keys = {p.id.rsplit(".", 1)[-1]: p.id for p in chapter.principles}
    units = []
    for phase in PHASES:
        slugs = scope["courses"][phase]
        for start in range(0, len(slugs), 10):
            units.append(dict(course=phase, items=[keys[k] for k in slugs[start:start + 10]]))
    glossary = {keys[k]: text for k, text in scope.get("glossary", {}).items()}
    path = chapter.plan_path
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(yaml.safe_dump(dict(edition=chapter.question_edition, units=units,
                                        glossary=glossary, notes=[], recalls=[])), encoding="utf-8")
    return load_plan(chapter)["order"]


def stage(draft, proposed, reserved, load_yaml):
    # The caller stages changes in a private copy. Never replace an existing chapter.
    cid = draft["id"]
    require(re.fullmatch(r"[a-z][a-z0-9-]*", cid) and cid != "steel", "追加章のIDを指定してください")
    path = Path("data/principles/chapters") / (cid + ".yaml")
    keys = {"id", "question_edition", "sections"}
    new_chapter = not path.exists()
    if new_chapter:
        subjects = catalog_subjects()
        prefix = subjects.SUBJECTS[subjects.subject_for(cid)]["series"]
        require(set(draft) == keys | {"version", "title", "order"}
                and re.fullmatch(prefix + r"[1-9][0-9]*-R1", draft["question_edition"]),
                f"新章には version・title・order を含む章全体と初版 {prefix}<章番号>-R1 が必要です")
        chapter = {**draft, "sections": []}
        last = 0
    else:
        chapter = load_yaml(path)
        require(set(draft) == keys and chapter.get("question_edition") == draft["question_edition"]
                and chapter.get("question_edition"), "既存章には同じ問題版の追加差分だけを指定してください")
        last = max(i["number"] for s in chapter["sections"] for i in s["principles"])
    sections = {s["id"]: s for s in chapter["sections"]}
    items = {}
    for section in draft["sections"]:
        require(set(section) == {"id", "title", "principles"} and section["principles"], "小項目の形式が不正です")
        key = section["id"]
        require(not new_chapter or key not in sections, f"新章の小項目IDが重複しています {key}")
        if key not in sections:
            sections[key] = {"id": key, "title": section["title"], "principles": []}
            chapter["sections"].append(sections[key])
        require(sections[key]["title"] == section["title"], "既存の小項目名が異なります")
        for item in section["principles"]:
            slug = item["id"]
            require(slug not in items and item["number"] > last, "候補ID・既存番号との重複を確認してください")
            if proposed is not None:
                from priority import cited_codes
                cited = cited_codes(item)
                require(slug in proposed and proposed[slug] <= cited, f"{slug} の作問用コードを出典に記録してください")
                text = unicodedata.normalize("NFKC", str(item))
                require(not set(re.findall(r"(?<!\d)\d{5}(?!\d)", text)) & reserved,
                        f"{slug} の問題または出典に初見用コードがあります")
            items[slug] = item
            sections[key]["principles"].append(item)
    require(items and (proposed is None or items.keys() == proposed.keys()), "作問計画と試作のIDが一致しません")
    require(sorted(x["number"] for x in items.values()) == list(range(last + 1, last + 1 + len(items))),
            f"新規番号は {last+1} から連続して指定してください")
    path.write_text(yaml.safe_dump(chapter, allow_unicode=True, sort_keys=False), encoding="utf-8")
    return cid, items


def validate():
    run = subprocess.run([sys.executable, "-B", "-m", "principle_catalog", "validate"],
                         capture_output=True, text=True)
    require(run.returncode == 0, run.stderr.strip() or run.stdout.strip())


def blind_question(row, figure, figures):
    """解説を開く前に見える設問と図だけを、Markdownと同じ場所で読める形にする。"""
    parts = [f"## {row[0]}", row[4]]
    if figure:
        from principle_catalog.figures import question_figure

        frame = ET.fromstring(question_figure(figure))
        svg = frame.find("svg")
        require(svg is not None, f"{row[0]} の設問図を確認してください")
        svg.set("xmlns", "http://www.w3.org/2000/svg")
        svg.set("style", "background:white;color:black")
        name = f"{figure}.svg"
        figures[name] = ET.tostring(svg, encoding="unicode")
        parts.append(f'![{svg.get("aria-label", "設問図")}]({name})')
        if caption := frame.findtext("figcaption"):
            parts.append(caption)
    parts.append(f"- A　{row[5]}\n- B　{row[6]}\n")
    return "\n\n".join(parts)


def trial_files(folder):
    """再判定・解説監査中に編集しない試作物。記入用の表は含めない。"""
    paths = [folder / name for name in ("draft.yaml", "export.json", "questions.md", "author-preview.html",
                                        "comparison.json")]
    if (folder / "practice-preview.html").is_file():
        paths.append(folder / "practice-preview.html")
    paths.extend(sorted(folder.glob("reference/*.svg")))
    return {str(path.relative_to(folder)): sha256(path.read_bytes()).hexdigest()
            for path in [*paths, *sorted(folder.glob("*.svg"))]}


def verify_trial_files(folder):
    saved = json.loads((folder / "report.json").read_text(encoding="utf-8"))["trial"]["files"]
    current = trial_files(folder)
    changed = sorted(k for k in current.keys() | saved.keys() if current.get(k) != saved.get(k))
    require(not changed, f"再判定・解説監査の試作物が変わっています {changed}")


def author_preview(chapter, export):
    """試作した問だけを、学習記録に接続しない単独のHTMLにする。"""
    from principle_catalog.catalog import display_facets
    from principle_catalog.figures import question_figure
    from principle_catalog.learning_plan import load_plan
    from principle_catalog.site import _asset_text, _authoritative_sources, _explanation

    glossary = load_plan(chapter).get("glossary", {})
    # Limit related links to cards that actually exist in this file.
    ids = set(export["learning_ids"].values())
    items = {item.id: item for item in chapter.principles if item.id in ids}
    chapter = replace(chapter, principles=tuple(items.values()))
    cards = []
    for row in export["rows"]:
        item = items[export["learning_ids"][row[12]]]
        facets = display_facets(chapter, item)
        explanation = _explanation(chapter, item, facets, glossary=glossary.get(item.id, ""))
        if not facets.lesson:
            explanation += _authoritative_sources(item)
        choices = "".join(
            f'<li><div class="choice-button"><span class="choice-label">{label}</span>'
            f'<span class="choice-text">{escape(text)}</span></div></li>'
            for label, text in (("A", row[5]), ("B", row[6]))
        )
        cards.append(f"""<article class="principle-card" id="{escape(item.code)}" data-study-id="{escape(item.id)}">
  <header class="card-header"><h2>{escape(row[0])}　{escape(row[2])}</h2></header>
  <p class="practice-question-text">{escape(row[4])}</p>
  {question_figure(item.question.figure)}
  <ul class="binary-choices">{choices}</ul>
  <details class="answer-disclosure" data-answer-disclosure open>
    <summary><span class="disclosure-label-closed">解説を開く</span>
      <span class="disclosure-label-open">解説を閉じる</span></summary>
    <div class="answer-content">
      <div class="answer-row"><p class="answer-key"><span>正解</span><strong>{escape(row[7])}</strong></p></div>
      <h4>{escape(item.principle)}</h4>
      {explanation}
    </div>
  </details>
</article>""")
    styles = "\n".join(_asset_text(name) for name in ("heroui.css", "styles.css", "rule-lessons.css"))
    return f"""<!doctype html>
<html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>作問者用｜{escape(chapter.title)}の試作</title>
<style>{styles}
.binary-choices .choice-button {{ cursor: default; }}
</style></head><body>
<main class="study-card-list">
<header><h1>{escape(chapter.title)}　試作 {len(cards)}問</h1>
<p>作問者用・仮番号。正解と解説を含みます。採点や履歴の保存は行いません。</p></header>
{''.join(cards)}
</main>
<script>{_asset_text("figure-viewer.js")}</script>
<script>{_asset_text("rule-demos.js")}</script>
</body></html>
"""


def review(args):
    from lesson_audit import ANSWER_COLUMNS, lesson_checks, table

    repo = args.repo.resolve()
    require((repo / "principle_catalog/question_sheet.py").is_file(),
            "共通出力を持つ first-class-architect のルートを --repo で指定してください")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(repo))
    from principle_catalog.catalog import _load_yaml, load_catalog
    from principle_catalog.chapters import load_chapters
    from principle_catalog.question_sheet import QUESTION_SHEET_HEADERS, export_question_sheet
    from selection import candidate_table, make_comparison, write_selection

    subjects = catalog_subjects()
    subject_for, item_prefix = subjects.subject_for, subjects.item_prefix
    SUBJECTS = subjects.SUBJECTS

    require(bool(args.index) == bool(args.plan), "--index と --plan は一緒に指定してください")
    require(not args.out.exists(), f"既存の出力を保護しました。別の --out を指定してください {args.out}")
    require(all(normalized(w) for w in args.cue), "空の点検語は使えません")
    cues = list(dict.fromkeys(["だけ", *args.cue]))
    draft = _load_yaml(args.draft) if args.draft else None
    scope = _load_yaml(args.scope) if args.scope else None
    target = draft["id"] if draft else args.compare_chapter or args.chapter
    candidates = candidate_table(target, args.candidates, args.previous_trial)
    subject = subject_for(target or "steel")
    plan, index, items = None, None, {}
    proposed, reserved = None, set()
    export, blind, figures = None, {}, {}
    base = "https://preview.invalid/"
    with TemporaryDirectory(prefix="architect-questions-") as tmp:
        root = Path(tmp)
        for name in ("data/principles", "principle_catalog"):
            shutil.copytree(repo / name, root / name, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.pdf"))
        shutil.copyfile(repo / "data/public_progress.yaml", root / "data/public_progress.yaml")
        with chdir(root):
            validate()
            catalog = load_catalog()
            chapters = load_chapters(catalog.taxonomy.display_schema)
            included = ["steel", *(c.id for c in chapters if c.question_edition)]
            scoped = target and subject == "structure"
            if args.rebuild:
                included = []
            elif scoped or args.chapter:
                included = [cid for cid in included if cid == target]
            if args.chapter and args.blind is not None:
                require(included, "再判定する既存章のIDを確認してください")
            sheets = {k: export_question_sheet(catalog, k, base) for k in included}
            before = {k: sheet["rows"] for k, sheet in sheets.items()}
            all_rows = [r for part in before.values() for r in part]
            report = {"chapters": {k: len(v) for k, v in before.items()},
                      "study_order": {k: audit_order(sheet) for k, sheet in sheets.items()},
                      "excluded_unnumbered": [c.id for c in chapters if not c.question_edition and (not scoped or c.id == target)],
                      "existing": audit(all_rows, cues)}
            by_id = {item.id: item.question.figure for chapter in (catalog, *chapters)
                     if getattr(chapter, "id", "steel") in included for item in chapter.principles if item.question}
            if args.blind is not None:
                by_number = {r[0]: (r, sheet["learning_ids"][r[12]])
                             for sheet in sheets.values() for r in sheet["rows"]}
                for number in args.blind or by_number:
                    require(number in by_number, f"問題版と番号を確認してください。{number}")
                    require(number not in blind, f"問題番号の指定が重複しています。{number}")
                    row, key = by_number[number]
                    blind[number] = blind_question(row, by_id[key], figures)
            if args.index:
                index = json.loads(args.index.read_text(encoding="utf-8"))
                plan = _load_yaml(args.plan)
                if draft is None:
                    subject = next((k for k, v in SUBJECTS.items() if v["title"] == plan["subject"]), None)
                require(subject and plan["subject"] == SUBJECTS[subject]["title"], "出題計画と科目が一致しません")
                require(subject != "structure" or target, "構造の計画照合には --chapter で対象章を指定してください")
                existing = {r[12] for k, rows in before.items() if subject_for(k) == subject for r in rows}
                report["plan"], proposed, reserved = check_plan(index, plan, existing)
            same_subject = {k: v for k, v in before.items() if subject_for(k) == subject}
            if args.compare_chapter or draft is not None:
                from principle_catalog.figures import question_figure
                prior_figures = {key: question_figure(by_id[learning]) for chapter in same_subject
                                 for key, learning in sheets[chapter]["learning_ids"].items() if by_id[learning]}
            if args.compare_chapter:
                require(args.compare_chapter in same_subject, "照合対象の章IDを確認してください")
                cid = args.compare_chapter
                current = same_subject.pop(cid)
                comparison = make_comparison(cid, SUBJECTS[subject]["title"], current, same_subject,
                                             candidates=candidates, learning_ids=sheets[cid]["learning_ids"],
                                             prior_figures=prior_figures)
            if draft is not None:
                if "title" in draft and not args.rebuild:
                    # RC造 is the workbook tab prefix even though its displayed title is longer.
                    titles = {c.title for c in chapters if subject_for(c.id) == subject}
                    if subject == "structure":
                        titles.update({"鉄骨構造", "RC造"})
                    require(normalized(draft["title"]) not in {normalized(t) for t in titles},
                            "同名の章が既にあります。問題一覧の保存先を確認してください")
                if args.rebuild:
                    from principle_catalog.chapters import _load_chapter
                    from principle_catalog.learning_priority import load_priorities
                    from principle_catalog.question_sheet import project_draft

                    cid = target
                    require(subject == "structure" and re.fullmatch(r"[a-z][a-z0-9-]*", cid) and cid != "steel",
                            "構造の章全体を指定してください。鉄骨の試作IDは steel-preview です")
                    path = root / f"{cid}.yaml"
                    shutil.copyfile(args.draft, path)
                    chapter = _load_chapter(path, catalog.taxonomy.display_schema)
                    items = {p["id"]: p for section in draft["sections"] for p in section["principles"]}
                    numbers = {key: p["number"] for key, p in items.items()}
                    if sorted(numbers.values()) != list(range(1, len(items) + 1)):
                        require(args.previous_trial, "再編試作の飛び番号は直前の試作との照合が必要です")
                        original = _load_yaml(args.previous_trial / "draft.yaml")
                        before_ids = {p["id"]: p["number"] for s in original["sections"] for p in s["principles"]}
                        require(original["question_edition"] == draft["question_edition"]
                                and all(before_ids.get(k) == v for k, v in numbers.items()),
                                "試作の固定番号または版が変わっています")
                    ranks = load_priorities(cid, chapter.principles, path=args.ranks) if args.ranks else {}
                    from structure_study import verify_courses
                    verify_courses(scope, items)
                    stage_plan(chapter, scope)
                    staged = project_draft(catalog, chapter, ranks)
                else:
                    cid, items = stage(draft, proposed, reserved, _load_yaml)
                    chapter = next(c for c in load_chapters(catalog.taxonomy.display_schema) if c.id == cid)
                    if chapter.plan_path.exists():
                        require(args.learning_plan, "演習計画のある章への追加は更新後の --learning-plan を渡すか、章全体を --rebuild で試作してください")
                        shutil.copyfile(args.learning_plan, chapter.plan_path)
                    else:
                        require(not args.learning_plan, "--learning-plan は演習計画のある章への追加に使います")
                    if scope and "title" in draft:
                        from structure_study import verify_courses
                        verify_courses(scope, items)
                        stage_plan(chapter, scope)
                    staged = export_question_sheet(catalog, cid, base, include_priorities=False)
                after = staged["rows"]
                previous = before.get(cid, ())
                new = [r for r in after if r not in previous]
                require(tuple(r for r in after if r in previous) == previous,
                        "既存の問題一覧に差分が出ました")
                require(len(new) == len(items) and QUESTION_SHEET_HEADERS[12:14] == ("問題ID", "理解メモ")
                        and QUESTION_SHEET_HEADERS[14:17] == ("学習優先度", "前提問題", "新規導入順（全層）")
                        and QUESTION_SHEET_HEADERS[17:] == ("画像URL①", "出典記事URL①", "画像の着目点①",
                                                           "画像URL②", "出典記事URL②", "画像の着目点②", "学習ID"),
                        "試作件数または列定義が一致しません")
                for r in new:
                    slug = r[11].split("#")[-1].rsplit(".", 1)[-1]
                    item = items[slug]
                    question = item["question"]
                    series = draft["question_edition"].split("-")[0]
                    require(len(r) == 13 and r[0] == f'{draft["question_edition"]} Q{item["number"]:03d}'
                            and r[11].endswith(f"#{item_prefix(cid)}{slug}")
                            and r[12] == f"{cid}-{series}-{slug}".upper()
                            and staged["learning_ids"][r[12]] == item_prefix(cid) + slug
                            and r[4:8] == (question["prompt"], question["choices"]["A"],
                                          question["choices"]["B"], question["correct"]) and r[8] and r[9],
                            f"{slug} の出力に不一致があります")
                    blind[r[0]] = blind_question(r, question.get("figure"), figures)
                report["trial"] = audit(new, cues)
                comparison = make_comparison(cid, SUBJECTS[subject]["title"], new, same_subject, plan,
                                             candidates=candidates, learning_ids=staged["learning_ids"],
                                             prior_figures=prior_figures)
                combined = audit(all_rows + new, cues)
                report["overlap"] = [g for g in combined["duplicate_prompts"]
                                     if any(r[0] in g for r in new)]
                export = {"headers": QUESTION_SHEET_HEADERS, "rows": new,
                          "learning_ids": {r[12]: staged["learning_ids"][r[12]] for r in new},
                          "prerequisites": {r[12]: staged["prerequisites"][r[12]] for r in new}}
                if args.rebuild:
                    comparison["local_revision"] = True
                    export.update(priorities=staged["priorities"], introduction_order=staged["introduction_order"])
                    report["study_order"][cid] = audit_order(export)

                preview = author_preview(chapter, export)
    image_links = None
    if draft and args.scope:
        from chapter_scope import verify_source, check_mapping
        require(subject == "structure" and args.candidates, "構造の --scope には --candidates が必要です")
        verify_source(scope, args.material)
        previous = json.loads((args.previous_trial / "comparison.json").read_text()) if args.previous_trial else {}
        if "scope" in previous:
            require(previous["scope"]["sha256"] == scope["sha256"], "再試作で章別教材が変わりました")
        comparison["scope"] = scope
        report["coverage"] = check_mapping(scope, draft, candidates, rebuild=args.rebuild)
        from structure_study import (
            check_course_order, check_memory, comparison_rows, earlier_choice_phrases,
            earlier_examples, shared_references, verify_courses,
        )
        report["courses"] = verify_courses(scope, items)
        if export.get("introduction_order"):
            check_course_order(scope, export)
        report["tac"], image_links = check_memory(scope, items)
        report["shared_references"] = shared_references(scope, image_links)
        report["earlier_examples"] = earlier_examples(scope, items, image_links)
        report["earlier_choice_phrases"] = earlier_choice_phrases(scope, items, image_links)
        report["comparison_rows"] = comparison_rows(scope)
        from practice import practice_preview
        practice = practice_preview(chapter, export, scope, image_links)
    args.out.mkdir(parents=True, exist_ok=False)
    if export or args.compare_chapter:
        if comparison.get("scope"):
            from reference_cards import comparison_svg
            from structure_study import reference_cards
            images = args.out / "reference"
            images.mkdir()
            for key, card in reference_cards(comparison["scope"]).items():
                (images / f"{key}.svg").write_text(comparison_svg(card), encoding="utf-8")
        write_selection(args.out, comparison, image_links)
    if export:
        (args.out / "author-preview.html").write_text(preview, encoding="utf-8")
        if args.scope:
            (args.out / "practice-preview.html").write_text(practice, encoding="utf-8")
        # Keep the exact input used for the preview, independent of later edits to the working draft.
        (args.out / "draft.yaml").write_text(
            yaml.safe_dump(draft, allow_unicode=True, sort_keys=False), encoding="utf-8")
        (args.out / "export.json").write_text(json.dumps(export, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if blind:
        for name, svg in figures.items():
            (args.out / name).write_text(svg, encoding="utf-8")
        title = "試作問題" if draft is not None else "既存問題"
        (args.out / "questions.md").write_text(
            f"# {title}\n\n" + "\n".join(blind.values()), encoding="utf-8")
        checks = [
            "# 作問者用の再判定表", "",
            "設問・設問図・選択肢だけで全問のA・Bの仮判定と理由を記録する。その後に原典と登録正答を照合し、初回の記録を残す。", "",
        ]
        if draft:
            report["trial"]["files"] = trial_files(args.out)
            checks.extend(["新章の採用問は原典照合後に最終欄へ「採用 正答記号 原典の位置と照合結果」を空白区切りで記入する。", ""])
        checks.append(table(ANSWER_COLUMNS, ([number] + [""] * len(ANSWER_COLUMNS) for number in blind)))
        (args.out / "answer-checks.md").write_text("\n".join(checks) + "\n", encoding="utf-8")
        (args.out / "lesson-checks.md").write_text(lesson_checks(blind), encoding="utf-8")
    (args.out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.plan or draft is not None:
        # 公開しない判断の行き先は selection.yaml で追跡する。
        priority_plan = plan
        if plan and draft:
            priority_plan = {**plan, "decisions": [d for d in plan["decisions"] if "item" in d]}
        (args.out / "priority.yaml").write_text(
            yaml.safe_dump(priority_template(priority_plan, index, all_rows, items, SUBJECTS[subject]["title"],
                                             candidates=candidates),
                           allow_unicode=True, sort_keys=False), encoding="utf-8")
        print("priority.yaml に照合表を保存しました。本試験での直接出題は未判定です。")
    print("形式検証済み", report["chapters"], "番号なし・集計外", report["excluded_unnumbered"])
    if blind:
        print(f"再判定 {len(blind)}問。解答者には questions.md と参照先の設問図だけを渡してください。")
        if export:
            print("作問者用の author-preview.html は両肢の判定を記録した後に開いてください。")
    else:
        for word, entry in report["existing"]["cues"].items():
            print(f"既存の「{word}」片側 {entry['one_side']}問、うち誤答側 {entry['incorrect']}問")
    print(f"原典の内容・初見の判定は別途必要です。出力先 {args.out}")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--repo", type=Path, default=Path.cwd())
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--rebuild", action="store_true", help="構造の再編。既存章全体の新案を仮IDでローカル検証")
    p.add_argument("--learning-plan", type=Path, help="既存の番号付き章に追加するときの、追加分を含む章全体の学習計画")
    p.add_argument("--ranks", type=Path, help="再編試作用の学習優先度YAML")
    p.add_argument("--chapter", help="単章の既存問題または計画を点検する章ID")
    p.add_argument("--scope", type=Path, help="構造の章別教材・全ページ・判断の根拠表")
    p.add_argument("--material", type=Path, help="根拠表と照合する章別PDF")
    p.add_argument("--cue", action="append", default=[], help="片側への出現を調べる追加の表現")
    questions = p.add_mutually_exclusive_group()
    questions.add_argument("--draft", type=Path, help="新章全体または既存の番号付き追加章への差分YAML")
    questions.add_argument("--compare-chapter", help="再判定後の章を比較する。構造は章内のみ。作問者専用")
    questions.add_argument("--blind", nargs="*", metavar="番号",
                           help="正答を伏せた既存問題。例 --blind 'K6-R3 Q073' 'K7-R1 Q001'。番号なしで全問")
    for field in ("index", "plan"):
        p.add_argument("--" + field, type=Path)
    p.add_argument("--candidates", type=Path, help="作問前に固定した章ID・候補ID・判断名の全件表")
    p.add_argument("--previous-trial", type=Path, help="再試作時に候補IDを引き継ぐ直前の試作フォルダ")
    args = p.parse_args()
    if args.rebuild and (not args.draft or not args.scope or args.plan):
        p.error("--rebuild は --draft・--scope・--material・--candidates を使い、--plan は別に照合してください")
    if args.learning_plan and (not args.draft or args.rebuild or not args.learning_plan.is_file()):
        p.error("--learning-plan は既存章の --draft 差分と更新した計画ファイルを指定してください")
    if args.ranks and (not args.rebuild or not args.ranks.is_file()):
        p.error("--ranks には再編試作用の既存ファイルを指定してください")
    if args.chapter and (args.draft or args.compare_chapter):
        p.error("--chapter は --draft・--compare-chapter と同時に指定できません")
    if bool(args.scope) != bool(args.material) or args.scope and not args.draft:
        p.error("--scope と --material は --draft と一緒に指定してください")
    if args.candidates and not (args.draft or args.compare_chapter):
        p.error("--candidates は --draft または --compare-chapter で指定してください")
    if args.previous_trial and not args.draft:
        p.error("--previous-trial は --draft の再試作で指定してください")
    if args.compare_chapter and args.plan:
        p.error("--compare-chapter は既存の章全体を使います。--plan とは別に実行してください")
    for attr in ("scope", "material", "learning_plan", "out", "ranks", "index", "plan", "draft", "candidates", "previous_trial"):
        if getattr(args, attr) is not None:
            setattr(args, attr, getattr(args, attr).resolve())
    try:
        review(args)
    except (OSError, ValueError, KeyError, TypeError, subprocess.CalledProcessError, yaml.YAMLError) as exc:
        p.error(str(exc))


if __name__ == "__main__":
    main()
