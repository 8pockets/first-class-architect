#!/usr/bin/env python3
"""本試験知識表の所在を拾う。問題文・解説・正答は書き出さない。"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata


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
    with pdf.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"material": pdf.name, "sha256": digest, "subject": subject,
            "pages": [first, last], "topic": topic, "rows": rows,
            "distinct_codes": len({r["code"] for r in rows})}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pdf", type=Path)
    p.add_argument("--pages", type=int, nargs=2, required=True, metavar=("FIRST", "LAST"))
    p.add_argument("--subject", required=True, help="原出題の科目。章の名称と区別する")
    p.add_argument("--topic", help="小項目欄の先頭行と一致する語")
    p.add_argument("--expect", type=int, help="目視等で別に確認した行数")
    a = p.parse_args()
    try:
        index = index_pdf(a.pdf, *a.pages, a.subject, a.topic, a.expect)
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        p.error(str(exc))
    json.dump(index, sys.stdout, ensure_ascii=False, indent=2)
    print()


if __name__ == "__main__":
    main()
