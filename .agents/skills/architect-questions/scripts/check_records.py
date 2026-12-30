"""Verify public/private question separation without loading the learning journal."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlsplit


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check(site: Path, bundle: Path, chapter: str | None = None, sheet: Path | None = None):
    require(not bundle.resolve().is_relative_to(site.resolve()), "旧問ファイルが公開フォルダ内にあります")
    active = json.loads((site / "assets/review-items.json").read_text())
    retired = json.loads(bundle.read_text())
    require(not (site / "assets/archived-items.json").exists(), "旧問一覧が公開されています")
    require(not list((site / "chapters").glob("*/*/index.html")), "旧版の公開ページが残っています")
    for key in ("itemId", "questionId"):
        ids = [r[key] for r in active + retired]
        require(all(ids) and len(ids) == len(set(ids)), f"{key} が欠落または重複しています")
    redirects = (site / "_redirects").read_text().splitlines()
    for row in retired:
        path = f"/chapters/{row['chapter']}/{row['archive']}/ "
        require(any(line.startswith(path) and "records/" in line for line in redirects),
                f"{path}の学習記録への転送がありません")
        require(row["prompt"] and row["explanation"] and len(row["choices"]) == 2 and row["correct"] in ("A", "B"),
                "旧問の閲覧に必要な項目がありません")
    for name in {r["chapter"] for r in active}:
        html = (site / "chapters" / name / "index.html").read_text()
        require(not re.search(r'previous-edition|earlier-edition|href="(?:[^"]*/)?[a-z]+\d+-r\d+/', html),
                f"{name} に旧版へのリンクがあります")
    if chapter:
        active = [r for r in active if r["chapter"] == chapter]
        retired = [r for r in retired if r["chapter"] == chapter]
        require(active, "対象章の現行問題がありません")
    if sheet:
        require(chapter, "--sheets は --chapter と一緒に指定してください")
        rows = json.loads(sheet.read_text())
        for kind, cards in (("current", active), ("retired", retired)):
            index = {r["itemId"]: r for r in cards}
            require(len(rows[kind]) == len(index), f"{kind} の行数が一致しません")
            for number, link, question, item in rows[kind]:
                card = index.pop(item, None)
                require(card and (number, question) == (card["number"], card["questionId"]),
                        f"{kind} のA・M・X列の対応が違います")
                target = urlsplit(link)
                suffix = "/records/" if kind == "retired" else f"/chapters/{chapter}/"
                require((target.path.endswith(suffix) or (kind == 'current' and chapter == 'steel' and target.path == '/')) and target.fragment == card["anchor"],
                        f"{kind} のL列のリンクが違います")
    return len(active), len(retired)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=Path("_site-worker"))
    parser.add_argument("--records", type=Path, default=Path("_site-worker-records.json"))
    parser.add_argument("--chapter")
    parser.add_argument("--sheets", type=Path)
    args = parser.parse_args()
    current, old = check(args.site, args.records, args.chapter, args.sheets)
    print(f"current={current} retired={old} sheets={bool(args.sheets)}")
