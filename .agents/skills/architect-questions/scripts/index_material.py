#!/usr/bin/env python3
"""各科目の教材PDFを特定し、本試験知識表の所在を拾う。本文・解説・正答は書き出さない。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata


def subject_folders():
    registry = Path("principle_catalog/subjects.json")
    if not registry.is_file():
        registry = Path(__file__).resolve().parents[4] / registry
    if not registry.is_file():
        registry = Path.home() / "Documents/first-class-architect/principle_catalog/subjects.json"
    root = Path.home() / "Documents/一級建築士勉強教材/合格ロケット_2026.py/download.py"
    if not registry.is_file():
        # 科目別管理に移る前の構造教材の場所。
        return {root / "構造/項目別ファイル_文章問題": "structure"}
    subjects = json.loads(registry.read_text(encoding="utf-8"))
    return {root / folder: key for key, subject in subjects.items() for folder in subject["folders"]}


def resolve_pdf(value):
    """明示されたパスはそのまま使い、ファイル名だけなら章別教材と通し版も探す。"""
    path = Path(value).expanduser()
    if path.suffix.lower() != ".pdf":
        raise ValueError("PDFファイル名を指定してください")
    if value != path.name:
        if not path.is_file():
            raise ValueError(f"指定のPDFが見つかりません {path}")
        return path.resolve()
    folders = subject_folders()
    matches = set()
    for folder in {*folders, *(path.parent for path in folders), Path.cwd()}:
        if not folder.is_dir():
            continue
        for file in folder.iterdir():
            if unicodedata.normalize("NFC", file.name) == unicodedata.normalize("NFC", value) and file.is_file():
                matches.add(file.resolve())
    if not matches:
        raise ValueError(f"章別教材・通し版・作業ディレクトリに該当PDFがありません {value}")
    if len(matches) > 1:
        raise ValueError("同名PDFが複数あります。パスを確認してください " + " / ".join(map(str, sorted(matches))))
    return matches.pop()


def identity(pdf):
    with pdf.open("rb") as stream:
        return {"material": pdf.name, "sha256": hashlib.file_digest(stream, "sha256").hexdigest()}


def inspect_pdf(pdf):
    info = subprocess.run(["pdfinfo", str(pdf)], env={**os.environ, "LC_ALL": "C"},
                          check=True, capture_output=True, text=True, errors="replace")
    match = re.search(r"^Pages:\s+(\d+)\s*$", info.stdout, re.M)
    if not match or not int(match[1]):
        raise ValueError("PDFのページ数を確認できません")
    subject = subject_folders().get(pdf.parent)
    return {**identity(pdf), "path": str(pdf), "page_count": int(match[1]),
            **({"catalog_subject": subject} if subject else {})}


def index_pdf(pdf, first, last, subject, topic, expect):
    if first < 1 or first > last:
        raise ValueError("PDFの開始・終了ページを確認してください")
    # Preserve leading zeroes. Other series or OCR-only pages need visual review.
    result = subprocess.run(
        ["pdftotext", "-layout", "-enc", "UTF-8", "-f", str(first), "-l", str(last),
         str(pdf.resolve()), "-"], check=True, capture_output=True, encoding="utf-8",
    )
    pages = result.stdout.split("\f")
    if not pages[-1].strip():
        pages.pop()
    if len(pages) != last - first + 1:
        raise ValueError("指定ページ範囲と抽出ページ数が不一致です")
    rows, empty = [], []
    for n, page in enumerate(pages, first):
        if not page.strip():
            empty.append(n)
        for line in unicodedata.normalize("NFKC", page).splitlines():
            match = re.match(r"^\s*(\d{5})\s+\S+\s+(\S+)", line)
            if match and (topic is None or match[2] == unicodedata.normalize("NFKC", topic)):
                rows.append({"code": match[1], "page": n})
    if empty:
        raise ValueError(f"文字を取得できないページ {empty}。画像で確認してください")
    if not rows or (expect is not None and len(rows) != expect):
        raise ValueError(f"抽出は{len(rows)}行。表の対象範囲・折り返し・小項目の先頭行を画像で照合してください")
    return {**identity(pdf), "subject": subject,
            "pages": [first, last], "topic": topic, "rows": rows,
            "distinct_codes": len({r["code"] for r in rows})}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pdf", help="PDFのファイル名またはパス")
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--inspect", action="store_true", help="所在・版・ページ数だけを確認する")
    mode.add_argument("--pages", type=int, nargs=2, metavar=("FIRST", "LAST"))
    p.add_argument("--subject", help="索引抽出時は原出題の科目を指定。章の名称と区別する")
    p.add_argument("--topic", help="小項目欄の先頭行と一致する語")
    p.add_argument("--expect", type=int, help="目視等で別に確認した行数")
    a = p.parse_args()
    if a.inspect and any(value is not None for value in (a.subject, a.topic, a.expect)):
        p.error("--inspect では索引抽出のオプションを指定できません")
    if a.pages and not a.subject:
        p.error("--pages には --subject が必要です")
    try:
        pdf = resolve_pdf(a.pdf)
        index = inspect_pdf(pdf) if a.inspect else index_pdf(pdf, *a.pages, a.subject, a.topic, a.expect)
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        p.error(str(exc))
    json.dump(index, sys.stdout, ensure_ascii=False, indent=2)
    print()


if __name__ == "__main__":
    main()
