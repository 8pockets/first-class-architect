"""Read-only comparison of a chapter's exported questions before and after a lesson edit."""
import argparse
from collections import Counter
import json
from pathlib import Path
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--chapter", required=True)
    parser.add_argument("--before", type=Path, required=True, help="改訂前の章全体のexport-question-sheet出力")
    parser.add_argument("--after", type=Path, required=True, help="改訂後の同じ出力")
    parser.add_argument("--reviews", type=Path, nargs=2, metavar=("PRE", "POST"),
                        help="改訂前後のビルドから得たassets/review-items.json")
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--types", nargs="+", choices=("principle", "identification", "rule"),
                           help="指定した型の公開問題すべてと改訂範囲が一致するか確認")
    selection.add_argument("--all-rules", action="store_true", help="解説の変更対象が章の規定全問と一致するかも確認")
    args = parser.parse_args()
    sys.path.insert(0, str(Path.cwd()))
    from principle_catalog.catalog import load_catalog, display_facets
    from principle_catalog.chapters import load_chapters
    from principle_catalog.question_sheet import question_sheet_id

    before, after = load(args.before), load(args.after)
    changed, sources = compare(before, after)
    catalog = load_catalog()
    chapters = {c.id: c for c in load_chapters(catalog.taxonomy.display_schema)}
    chapter = {"steel": catalog, **chapters}[args.chapter]
    rows = {row[12]: row for row in after["rows"]}
    types = set(args.types or ["rule"])
    exact = args.all_rules or bool(args.types)
    selected, counts, by_type = set(), Counter(), Counter()
    for item in chapter.principles:
        if item.editorial_status != "source_checked" or item.type not in types:
            continue
        key = question_sheet_id(chapter, item)
        selected.add(key)
        by_type[item.type] += 1
        require(key in rows, f"{key} が問題一覧にありません")
        facets = display_facets(chapter, item)
        if not facets.lesson:
            require(not exact, f"{key} が旧形式です")
            continue
        counts["lessons"] += 1
        for field in ("table", "diagram", "demo", "more", "related"):
            counts[field] += int(bool(getattr(facets.lesson, field)))
        for section in facets.sections:
            require(section.label in rows[key][8] and all(x in rows[key][8] for x in section.values),
                    f"{key} の解説に欠落があります。{section.label}")
    if exact:
        require(set(by_type) == types, f"対象問題のない型があります。{sorted(types - set(by_type))}")
        require(changed == selected, f"指定した型と変更対象に差分があります。{sorted(selected ^ changed)}")
        require(sources <= selected, f"対象外の出典が変更されています。{sorted(sources - selected)}")
    report = {"chapter": args.chapter, "questions": len(rows), "types": by_type, "rules": by_type["rule"],
              "changed": len(changed), "sources": len(sources), **counts}
    if args.reviews:
        pre, post = map(load, args.reviews)
        require(pre == post and any(row["chapter"] == args.chapter for row in post),
                "学習版・学習キー・設問などの復習用データが一致しません")
        report["review_items_unchanged"] = len(post)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
