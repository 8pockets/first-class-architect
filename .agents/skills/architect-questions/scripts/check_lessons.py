"""Read-only comparison of a chapter's exported questions before and after a lesson edit."""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
import sys


def require(ok, message):
    if not ok:
        raise ValueError(message)


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def compare(before, after):
    require(before["headers"] == after["headers"], "問題一覧の列定義が変わっています")
    require({k: v for k, v in before.items() if k != "rows"} ==
            {k: v for k, v in after.items() if k != "rows"},
            "学習ID・優先度・前提・順番などの付随情報に差分があります")
    old, new = before["rows"], after["rows"]
    require(len(old) == len(new) == len({r[12] for r in new}), "問題数の差またはIDの重複があります")
    changed, sources = set(), set()
    for a, b in zip(old, new, strict=True):
        require(len(a) == len(b) == 13 and a[:8] == b[:8] and a[10:] == b[10:],
                f"{a[0]} 解説と出典以外の列または並び順に差分があります")
        if a[8] != b[8]:
            changed.add(b[12])
        if a[9] != b[9]:
            sources.add(b[12])
    return changed, sources


def compare_visuals(chapter_id, reviews, chapter, published, learning_ids):
    from principle_catalog.catalog import display_facets
    from principle_catalog.lesson_diagrams import render_diagram

    require(learning_ids == {key: item.id for key, item in published.items()},
            "問題IDと学習IDの対応が台帳と一致しません")
    expected = {}
    for item in published.values():
        lesson = display_facets(chapter, item).lesson
        expected[item.id] = [render_diagram(lesson.diagram) if lesson and lesson.diagram else None,
                             lesson.demo if lesson and lesson.demo else None]
    builds = [path.parent.parent for path in reviews]
    run = subprocess.run(["node", Path(__file__).with_name("lesson_visuals.cjs"), chapter_id, *builds],
                         input=json.dumps(expected, ensure_ascii=False), text=True, capture_output=True)
    require(run.returncode == 0, f"解説図・操作例の照合に失敗しました。{run.stderr.strip()}")
    question_ids = {value: key for key, value in learning_ids.items()}
    return {kind: sorted(question_ids[item] for item in ids) for kind, ids in json.loads(run.stdout).items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chapter", required=True)
    parser.add_argument("--before", type=Path, required=True, help="改訂前の章全体のexport-question-sheet出力")
    parser.add_argument("--after", type=Path, required=True, help="改訂後の同じ出力")
    parser.add_argument("--reviews", type=Path, nargs=2, metavar=("PRE", "POST"),
                        help="改訂前後のビルドのassets/review-items.json。同じビルドの解説図・操作例も比較する")
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--types", nargs="+", choices=("principle", "identification", "rule"),
                           help="指定した型の公開問題すべてと改訂範囲が一致するか確認")
    selection.add_argument("--all-rules", action="store_true", help="解説の変更対象が章の規定全問と一致するかも確認")
    args = parser.parse_args()
    sys.path.insert(0, str(Path.cwd()))
    from principle_catalog.catalog import load_catalog, display_facets
    from principle_catalog.chapters import load_chapters
    from principle_catalog.question_sheet import question_sheet_id, question_sheet_rows

    before, after = load(args.before), load(args.after)
    text, sources = compare(before, after)
    catalog = load_catalog()
    chapters = {c.id: c for c in load_chapters(catalog.taxonomy.display_schema)}
    chapter = {"steel": catalog, **chapters}[args.chapter]
    rows = {row[12]: row for row in after["rows"]}
    published = {question_sheet_id(chapter, p): p for p in chapter.principles
                 if p.editorial_status == "source_checked"}
    require(rows.keys() == published.keys(), "公開問題と問題一覧のIDが一致しません")
    changed = text.copy()
    visuals = None
    if args.reviews:
        pre, post = map(load, args.reviews)
        require(pre == post, "学習版・学習キー・設問などの復習用データが一致しません")
        ids = [(row["questionId"], row["itemId"]) for row in post if row["chapter"] == args.chapter]
        require(len(ids) == len(rows) and dict(ids) == after["learning_ids"],
                "復習用データの問題ID・学習IDが問題一覧と一致しません")
        visuals = compare_visuals(args.chapter, args.reviews, chapter, published, after["learning_ids"])
        changed.update(visuals["diagram"], visuals["demo"])
    else:
        print("--reviews 未指定のため問題一覧のみ照合。解説図・操作例・学習版は未確認です。", file=sys.stderr)
    types = {"rule"} if args.all_rules else set(args.types or [])
    if types:
        missing = types - {p.type for p in published.values()}
        require(not missing, f"対象問題のない型があります。{sorted(missing)}")
        selected = {key for key, p in published.items() if p.type in types}
        require(changed == selected, f"指定した型と変更対象に差分があります。{sorted(selected ^ changed)}")
        require(sources <= selected, f"対象外の出典が変更されています。{sorted(sources - selected)}")

    # Match entire cells, including the heading paired with each paragraph and table row.
    touched = changed | sources
    counts, by_type = Counter(lessons=0), Counter()
    if touched:
        expected = question_sheet_rows(catalog, args.chapter, "https://preview.invalid/", sorted(touched))
        for row in expected:
            key = row[12]
            item = published[key]
            by_type[item.type] += 1
            require(rows[key][8] == row[8], f"{key} の解説が台帳と一致しません。見出し・本文・順序を確認してください")
            require(rows[key][9] == row[9], f"{key} の出典が台帳と一致しません")
            lesson = display_facets(chapter, item).lesson
            if not lesson:
                require(key not in changed, f"{key} が旧形式です")
                continue
            counts["lessons"] += 1
            for field in ("table", "diagram", "demo", "more", "related"):
                counts[field] += int(bool(getattr(lesson, field)))
        require({r[12] for r in expected} == touched, "変更箇所と検査対象のIDが一致しません")
    report = {"chapter": args.chapter, "questions": len(rows), "types": by_type, "rules": by_type["rule"],
              "changed": len(changed), "text": len(text), "visuals": visuals, "sources": len(sources), **counts}
    if args.reviews:
        report["review_items_unchanged"] = len(post)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
