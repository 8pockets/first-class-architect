"""構造の章別PDF、判断、設問、掲載出典を照合する。教材本文は保存しない。"""
import re
import unicodedata

from index_material import index_pdf, inspect_pdf, resolve_pdf
from priority import is_text, require


def verify_source(scope, pdf):
    """作問前に見た版を、実ファイルと知識表先頭のコードで固定する。"""
    pdf = resolve_pdf(str(pdf))
    source = inspect_pdf(pdf)
    require(source.get("catalog_subject", "structure") == "structure", "指定教材の科目が異なります")
    require(all(scope[k] == source[k] for k in ("sha256", "material", "page_count")),
            "章別教材のファイル名・版・ページ数が一致しません")
    first, last = scope["table"]
    require(1 <= first <= last <= scope["page_count"], "知識表のページ範囲が不正です")
    index = index_pdf(pdf, first, last, "structure", None, None)
    require(index["rows"] == scope["primary"], "主コードと掲載ページを章別PDFから再取得してください")


def locator(entry):
    pages = "・".join(f"P{page}" for page in entry["pages"])
    codes = "・".join(entry["codes"])
    return f"PDF {pages}" + (f"（問題コード {codes}）" if codes else "")


def check_mapping(scope, draft, candidates, audit=None, *, rebuild=False):
    """掲載箇所を照合。判断が実際に正答に必要かは範囲監査で別に確認する。"""
    material = scope["material"]
    name = re.fullmatch(r"([0-9]{2})_.+\.pdf", unicodedata.normalize("NFC", material))
    require(name and draft["question_edition"].split("-")[0] == f"K{int(name[1])}"
            and draft["id"] == scope["chapter"], "対象章ID・章番号と章別PDFを照合してください")
    require(re.fullmatch("[a-f0-9]{64}", scope["sha256"]), "章別教材のSHA-256が必要です")
    pages = set(range(1, scope["page_count"] + 1))
    notes = {int(p): reason for p, reason in scope["notes"].items() if str(p).isdecimal()}
    require(len(notes) == len(scope["notes"]), "章内ページ番号が不正です")
    require(all(type(p) is int and p in pages and is_text(note) for p, note in notes.items()),
            "表紙等のページ番号と判断を取らない理由を記録してください")
    index = {(row["code"], row["page"]) for row in scope["primary"]}
    require(index and len(index) == len(scope["primary"]) and all(is_text(c) and re.fullmatch("[0-9]{5}", c) and p in pages for c, p in index),
            "知識表の主コードと所在を確認してください")
    covered, reviewed = set(), set()
    rows = scope["decisions"]
    require({key: d["judgment"] for key, d in rows.items()} == candidates, "根拠表と全候補のID・判断が異なります")
    for slug, entry in rows.items():
        pp, codes = entry["pages"], entry["codes"]
        require(isinstance(pp, list) and pp and all(type(p) is int and p in pages for p in pp)
                and pp == sorted(set(pp)), f"{slug} の章内ページが空欄・重複・範囲外です")
        require(isinstance(codes, list) and all(is_text(c) for c in codes) and len(codes) == len(set(codes)),
                f"{slug} の主コードを文字列で記録してください")
        hits = {(c, p) for c in codes for p in pp if (c, p) in index}
        require({c for c, _ in hits} == set(codes), f"{slug} に章外または掲載ページ違いの主コードがあります")
        covered.update(hits)
        reviewed.update(pp)
    require(not reviewed.intersection(notes) and reviewed.union(notes) == pages,
            f"全ページに判断か対象外の理由が必要です。未確認 {sorted(pages - reviewed - notes.keys())}")
    held = {(row["code"], row["page"]) for row in scope.get("reserved", [])}
    require(not held.intersection(covered) and covered | held == index,
            f"主コードの不足、初見用の混入または過剰があります {sorted(index - covered - held)}")
    items = [item for section in draft["sections"] for item in section["principles"]]
    active = {item["id"] for item in items}
    require(active and len(active) == len(items) and active <= rows.keys(), "候補にない設問または重複があります")
    by_id = {item["id"]: item for item in items}
    if rebuild or "courses" in scope:
        from structure_study import verify_supplement
        for slug, entry in rows.items():
            if slug in active:
                require("also_tested_by" not in entry and "explained_by" not in entry, f"{slug} の出題先が重複しています")
                continue
            if not rebuild and is_text(entry.get("existing_id")):
                require(not entry.keys() & {"also_tested_by", "explained_by"} and is_text(entry.get("reason")),
                        f"{slug} の既出先と根拠を確認してください")
                continue
            if "explained_by" in entry:
                verify_supplement(scope, slug, by_id, rebuild)
                target = entry["explained_by"]
                if target in active:
                    missing = sorted(set(entry["pages"]) - set(rows[target]["pages"]))
                    require(not missing,
                            f"{slug} の補足の出典を掲載先 {target} に含めてください " +
                            "・".join(f"P{p}" for p in missing))
                continue
            target = entry.get("also_tested_by")
            require(target in active and is_text(entry.get("reason")),
                    f"{slug} の判断を直接解ける同じ章の設問と統合理由が必要です")
            source = rows[target]
            require(set(entry["pages"]) <= set(source["pages"]) and set(entry["codes"]) <= set(source["codes"]),
                    f"{slug} の出典を統合先に含めてください")
    for item in items:
        slug = item["id"]
        sources = [s for s in item["sources"] if s["kind"] == "study_material"]
        require(len(sources) == 1 and sources[0]["title"] == material and "statement" in sources[0]["supports"]
                and sources[0]["locator"] == locator(rows[slug]),
                f"{slug} の出題根拠には章別PDFの名前・章内ページ・主コードを指定してください")
    if audit is not None:
        targets = {note["候補ID"] for note in audit["採用"].values()}
        require(targets == active, "直接出題する問題が採否表と異なります")
        for label, note in audit["その他"].items():
            entry = rows.get(note.get("候補ID"), {})
            if not rebuild and entry.get("existing_id"):
                require(note["扱い"] == "既出" and note["参照先"] == entry["existing_id"],
                        f"{label} の既出先が根拠表と異なります")
            elif "explained_by" in entry:
                target = entry["explained_by"]
                require(note["扱い"] == "解説" and note.get("重要") is False and is_text(note["理由"])
                        and (rebuild and target == note["参照先"] == "章末" or
                             audit["採用"].get(note["参照先"], {}).get("候補ID") == target),
                        f"{label} の解説先が根拠表と異なります")
            else:
                require(note["扱い"] in ("統合", "既出") and is_text(note["参照先"]) and is_text(note["理由"]),
                        f"{label} の直接の出題先を確認してください")
                if entry.get("also_tested_by"):
                    require(audit["採用"].get(note["参照先"], {}).get("候補ID") == entry["also_tested_by"],
                            f"{label} の統合先が根拠表と異なります")
    return {"pages": len(pages), "primary": len(index), "decisions": len(rows), "questions": len(items)}
