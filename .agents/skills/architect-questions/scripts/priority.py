#!/usr/bin/env python3
"""本試験の直接出題を集計し、確認状況と学習優先度を別々に出力する。"""
import argparse
import json
import re
import sys
import unicodedata
from copy import deepcopy
from fractions import Fraction
from pathlib import Path

import yaml


def require(ok, message):
    if not ok:
        raise ValueError(message)


def is_text(value):
    return isinstance(value, str) and bool(value.strip())


def read_yaml(path):
    """台帳と同じ重複キー検査を、リポジトリ版・個人版の入力にも適用する。"""
    if "principle_catalog" not in sys.modules:
        for root in (Path.cwd(), Path(__file__).resolve().parents[4],
                     Path.home() / "Documents/first-class-architect"):
            if (root / "principle_catalog/catalog.py").is_file():
                sys.path.insert(0, str(root))
                break
        else:
            raise ValueError("first-class-architect のルートから実行してください")
    from principle_catalog.catalog import _load_yaml
    return _load_yaml(path)


def evidence_location(e):
    """One evidence entry identifies one question or one choice within it."""
    ref = unicodedata.normalize("NFKC", e["ref"])
    # A four-digit year in a title like 過去問2023 is not a question number.
    questions = {int(n) for n in re.findall(r"問\s*([0-9]{1,2})(?![0-9])", ref)}
    choices = {int(n) for n in re.findall(r"肢\s*([0-9]+)", ref)}
    codes = re.findall(r"(?:教材|コード)\s*[0-9]{2}([0-9]{2})([0-9])(?![0-9])", ref)
    for q, k in codes:
        questions.add(int(q))
        choices.add(int(k))
    # Reject compact lists such as 肢1・2, but allow 問11-3 and a trailing publication year.
    combined = re.search(
        r"(?:問\s*[0-9]{1,2}\s*[・、,〜~–]|肢\s*[0-9]+\s*[・、,/〜~–-])\s*[0-9]{1,2}(?![0-9])"
        r"|(?:教材|コード)\s*[0-9]{5}\s*[・、,/〜~–-]\s*[0-9]{5}(?![0-9])", ref)
    require(not combined and len(questions) <= 1 and len(choices) <= 1,
            f"複数の問・肢は出典を分けてください。{ref}")
    question = e.get("question", next(iter(questions), None))
    choice = e.get("choice", next(iter(choices), None))
    require(all(n is None or (type(n) is int and n > 0) for n in (question, choice)),
            "問番号と肢番号は正の整数です")
    if "figure_code" in e:
        # 図全体の掲載コードの末尾は個々の肢を表さない。
        code = e["figure_code"]
        require(is_text(code) and re.fullmatch(r"[0-9]{5}", code) and not codes,
                "図全体の掲載コードは ref から分けて figure_code に5桁の文字列で記してください")
        require(e.get("question") == int(code[2:4]) and "choice" in e
                and questions <= {question} and choices <= {choice},
                f"図問題の question と choice を明記し、出典と照合してください。{ref}")
    return question, choice


def cited_codes(item):
    locators = " ".join(s["locator"] for s in item["sources"] if s["kind"] == "study_material")
    return set(re.findall(r"(?<!\d)\d{5}(?!\d)", unicodedata.normalize("NFKC", locators)))


def official_location(source):
    text = unicodedata.normalize("NFKC", source["title"] + " " + source["locator"])
    # 和暦の年数と掲載コード先頭の2桁を混同しない。年度不明なら全年度と照合。
    years = {int(y) for y in re.findall(r"(?<!\d)(\d{4})\s*年", text)}
    for era, y in re.findall(r"(令和|平成)\s*(元|\d{1,2})\s*年", text):
        years.add((2018 if era == "令和" else 1988) + (1 if y == "元" else int(y)))
    question, choice = evidence_location({"ref": text})
    require(question and len(years) <= 1, f"初見用との照合には公式出典を問・年度ごとに分けてください。{text}")
    return next(iter(years), None), question, choice


def check_reserves(data, plans, *, draft_path=None):
    """同一科目の全章で、作問用・初見用・採点用の所在を照合する。"""
    reserved, used, codes = set(), set(), set()
    for plan in plans:
        require(isinstance(plan, dict) and plan.get("subject") == data["subject"],
                "初見用の計画は同じ科目のものを指定してください")
        for row in plan["decisions"]:
            for field in ("sources", "reserve"):
                for code in row.get(field, []):
                    require(is_text(code) and re.fullmatch(r"[0-9]{5}", code), "作問用・初見用コードを確認してください")
                    year = plan["years"][code]
                    require((field == "sources" and year is None) or
                            (type(year) is int and 1000 <= year <= 9999), f"{code} の出題年度を確認してください")
                    key = (year, int(code[2:4]), int(code[4]))
                    if field == "reserve":
                        require(key not in reserved, f"初見用の肢が重複しています。{key}")
                        reserved.add(key)
                        codes.add(code)
                    else:
                        used.add(key)

    def overlaps(year, question, choice):
        if year is not None and choice is not None:
            return (year, question, choice) in reserved
        # 年度が未確定なら全年度、肢を特定しない図問題なら設問全体を照合する。
        return any(year in (None, y) and question == q and choice in (None, k) for y, q, k in reserved)

    for key in used:
        require(not overlaps(*key), f"作問用と初見用が重なっています。{key}")
    for row in data["decisions"]:
        for e in row["evidence"]:
            q, k = evidence_location(e)
            require(not reserved or e["match"] != "直接" or q is not None,
                    f"{row['judgment']} の問番号を明記してください")
            require(not overlaps(e["year"], q, k),
                    f"{row['judgment']} に初見用と重なる出典があります。除外して再集計してください")
    if reserved and draft_path:
        for section in read_yaml(draft_path)["sections"]:
            for item in section["principles"]:
                matches = cited_codes(item) & codes
                require(not matches, f"{item['id']} の実際の出典と初見用が重なっています {sorted(matches)}")
                for source in item["sources"]:
                    if source["kind"] == "official_exam":
                        location = official_location(source)
                        require(not overlaps(*location), f"{item['id']} の公式出典と初見用が重なっています {location}")


def grade(points):
    if points >= 75:
        return "S"
    if points >= 55:
        return "A"
    return "B" if points >= 30 else "C"


def provisional_grade(need, use):
    """出題を確認できない間も、理解と応用の50点分で学習順を示す。"""
    if need == 35 and use == 15:
        return "A"
    return "B" if need + use >= 25 else "C"


def score(rows, shift=0):
    """Two passes: only independently qualified judgments can justify an exception."""
    ids = {}
    for i, d in enumerate(rows):
        keys = d.get("existing_ids", [])
        require(isinstance(keys, list), "existing_ids はリストで指定してください")
        for key in [*keys, *([d["item"]] if "item" in d else [])]:
            require(is_text(key) and key not in ids, f"同一IDの判断を統合してください {key}")
            ids[key] = i
        if "assessment" not in d:
            continue
        a = d["assessment"]
        label = d["judgment"]
        require(isinstance(a, dict), f"{label} の評価欄を確認してください")
        need, use = a.get("necessity"), a.get("application")
        require(type(need) is int and need in (0, 10, 25, 35)
                and type(use) is int and use in (0, 8, 15), f"{label} の理解・応用の配点が不正です")
        require(all(is_text(d.get(k)) for k in ("necessity", "application", "rationale")),
                f"{label} の理解・応用・判断の理由を記載してください")
        recent, older = (len(d[k]["direct_years"]) for k in ("recent", "older"))
        r = (0, 15, 30, 40)[min(3, recent)]
        o = min(2, older) * 5
        # Missing years imply a lower bound. Never infer absence from a blank bibliography.
        total = Fraction((r + o) * (50 + shift), 50) + Fraction(need * (35 - shift), 35) + use
        base = grade(total) if recent or older or not d["incomplete"] else None
        d.update(points={"recent": r if recent or d["recent"]["count"] == 0 else None,
                         "older": o if older or d["older"]["count"] == 0 else None,
                         "necessity": need, "application": use},
                 score_floor=round(float(total), 2) if base else None,
                 understanding_points=need + use, base_priority=base,
                 learning_priority=base or provisional_grade(need, use),
                 priority_basis="出題と理解" if base else "理解と応用",
                 promoted=False, qualified_supports=[])

    graph = {}
    for i, d in enumerate(rows):
        if "assessment" not in d:
            continue
        links = d["assessment"].get("supports", [])
        require(isinstance(links, list), "supports はリストです")
        graph[i] = set()
        for link in links:
            require(isinstance(link, dict) and is_text(link.get("id")) and link["id"] in ids
                    and is_text(link.get("why")), f"{d['judgment']} が支えるIDと理由を確認してください")
            j = ids[link["id"]]
            require(i != j and j not in graph[i], "自身または重複した判断を前提の根拠にできません")
            graph[i].add(j)
            if rows[j].get("base_priority") in ("S", "A"):
                d["qualified_supports"].append(link["id"])
        if d["points"]["necessity"] == 35 and len(d["qualified_supports"]) >= 2:
            d["promoted"] = d["base_priority"] != "S"
            if d["promoted"]:
                d.update(learning_priority="S", priority_basis="不可欠な前提")
        # 旧形式の集計表でも同じ学習優先度を読めるようにする。
        d["trial_priority"] = d["learning_priority"]

    checked, path = set(), set()

    def visit(i):
        require(i not in path, f"前提関係が循環しています {rows[i]['judgment']}")
        if i in checked:
            return
        path.add(i)
        for j in graph.get(i, ()):
            visit(j)
        path.remove(i)
        checked.add(i)

    for i in graph:
        visit(i)


def frequency_only(rows, actual, size):
    """同じ件数を出題点だけで選ぶ場合の捕捉期待数。同点の候補を等確率で扱う。"""
    groups = {}
    for i, row in enumerate(rows):
        points = row["points"]
        groups.setdefault((points["recent"] or 0) + (points["older"] or 0), set()).add(i)
    expected = Fraction()
    for points in sorted(groups, reverse=True):
        group = groups[points]
        n = min(size, len(group))
        expected += Fraction(n * len(group & actual), len(group))
        size -= n
        if not size:
            break
    return round(float(expected), 3)


def evaluate(data, through, start):
    """固定した現行の判断集合で、出題履歴だけを各試験の前年末までに制限する。"""
    require(1021 <= start <= through, "検証の開始年度を確認してください")
    ds = data["decisions"]
    require(all("assessment" in d for d in ds), "検証には全判断の評価が必要です")
    results = []
    for year in range(start, through + 1):
        past = {"subject": data["subject"], "decisions": []}
        actual = set()
        for i, d in enumerate(ds):
            if any(e["year"] == year and e["match"] == "直接" for e in d["evidence"]):
                actual.add(i)
            earlier = [e for e in d["evidence"] if e["year"] is None or e["year"] < year]
            checked = [y for y in d.get("checked_years", data.get("checked_years", [])) if y < year]
            past["decisions"].append({**d, "evidence": earlier, "checked_years": checked})
        snapshot = summarize(past, year - 1)["decisions"]
        chosen = {i for i, r in enumerate(snapshot) if r["learning_priority"] in ("S", "A")}
        seen = {i for i, r in enumerate(snapshot) if any(r[k]["direct_years"] for k in ("recent", "older"))}
        provisional = {i for i in chosen if snapshot[i]["priority_basis"] == "理解と応用"}
        results.append({"year": year, "eligible": len(ds), "selected": len(chosen),
                        "observed": len(actual), "captured": len(actual & chosen),
                        "repeat": len(actual & seen), "repeat_captured": len(actual & seen & chosen),
                        "provisional_selected": len(provisional),
                        "provisional_captured": len(actual & provisional),
                        "frequency_only_expected": frequency_only(snapshot, actual, len(chosen)),
                        "missed": [ds[i]["judgment"] for i in sorted(actual - chosen)]})
    return results


def summarize(data, through):
    require(type(through) is int and 1020 <= through <= 9999, "基準年度は西暦で指定してください")
    require(isinstance(data, dict) and is_text(data.get("subject")), "科目を指定してください")
    require(isinstance(data.get("decisions"), list) and data["decisions"], "判断がありません")
    recent = set(range(through - 9, through + 1))
    older = set(range(through - 19, through - 9))
    result, seen = [], set()
    for d in data["decisions"]:
        require(isinstance(d, dict) and is_text(d.get("judgment")), "判断名が必要です")
        label = d["judgment"]
        key = "".join(unicodedata.normalize("NFKC", label).split())
        require(key not in seen, f"同じ判断を一行にまとめてください {label}")
        seen.add(key)
        require(isinstance(d.get("evidence"), list), f"{label} の evidence はリストです")
        direct, unresolved, refs = set(), set(), {}
        for e in d["evidence"]:
            require(isinstance(e, dict) and is_text(e.get("ref")), f"{label} の出典を確認してください")
            y, match, ref = e["year"], e["match"], e["ref"].strip()
            require(y is None or (type(y) is int and 1000 <= y <= through), f"{label} の年度が不正です")
            require(match in ("直接", "関連", "対象外", "未確認"), f"{label} の対応区分を確認してください")
            require(refs.setdefault((y, ref), match) == match, f"{label} の同一出典で対応区分が矛盾します")
            if match == "直接":
                require(y is not None and is_text(e.get("why")), f"{label} の直接出題に年度と対応理由が必要です")
                direct.add(y)
            elif match == "未確認":
                unresolved.add(y)
        # A positive example proves an appearance. Absence requires an exhaustive check.
        checked = d.get("checked_years", data.get("checked_years", []))
        require(isinstance(checked, list) and all(type(y) is int and 1000 <= y <= through for y in checked),
                f"{label} の照合済み年度を確認してください")
        known = set(checked) - unresolved if None not in unresolved else set()
        known |= direct
        require(d.get("trial_priority") is None and d.get("learning_priority") is None,
                f"{label} の優先度は計算結果です。assessment に配点を記してください")
        row = {k: d[k] for k in ("judgment", "item", "existing_ids", "tier", "necessity",
               "application", "rationale", "number", "section", "assessment") if k in d}
        row.update(learning_priority=None, trial_priority=None, priority_basis=None,
                   pending_sources=sum(m == "未確認" for m in refs.values()))
        for name, window in (("recent", recent), ("older", older)):
            hits, missing = sorted(direct & window), sorted(window - known)
            row[name] = {"direct_years": hits, "unknown_years": missing,
                         "count": len(hits) if not missing else None}
        row["direct"] = bool(direct & (recent | older))
        row["incomplete"] = any(row[k]["unknown_years"] for k in ("recent", "older"))
        row["frequency_status"] = "全期間確認"
        if row["incomplete"]:
            row["frequency_status"] = "直接確認あり" if row["direct"] else "直接未確認"
        result.append(row)
    if any("assessment" in d for d in result):
        score(result)
    return {"subject": data["subject"], "through": through, "decisions": result}


def sensitivity(rows):
    changes = {}
    for delta in (-5, 5):
        altered = deepcopy(rows)
        score(altered, shift=delta)
        changes[str(50 + delta)] = [
            {"judgment": r["judgment"], "from": r["learning_priority"], "to": s["learning_priority"]}
            for r, s in zip(rows, altered, strict=True) if r["learning_priority"] != s["learning_priority"]
        ]
    return changes


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--input", type=Path, required=True)
    p.add_argument("--through", type=int, required=True)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--require-all", action="store_true", help="全判断に学習優先度が付いていることを確認")
    p.add_argument("--validate-from", type=int, help="指定年度から各前年の履歴でS・Aを検証")
    p.add_argument("--reserve-plan", type=Path, action="append", default=[],
                   help="同じ科目の作問計画を章ごとに追加し、初見用の肢との重複を検査")
    args = p.parse_args()
    try:
        data = read_yaml(args.input)
        report = summarize(data, args.through)
        check_reserves(data, [read_yaml(path) for path in args.reserve_plan])
        if args.require_all:
            require(all(r["learning_priority"] for r in report["decisions"]),
                    "未評価の判断があります。必要度・応用と根拠を補ってください")
        if args.validate_from is not None:
            report["yearly"] = evaluate(data, args.through, args.validate_from)
            report["sensitivity"] = sensitivity(report["decisions"])
        with args.out.open("x", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
            f.write("\n")
    except (OSError, TypeError, KeyError, ValueError, yaml.YAMLError) as exc:
        p.error(str(exc))
    rows = report["decisions"]
    if any("assessment" in r for r in rows):
        print("学習優先度", {g or "未評価": sum(r["learning_priority"] == g for r in rows)
                       for g in ("S", "A", "B", "C", None)})
        print(f"理解と応用による暫定評価 {sum(r['priority_basis'] == '理解と応用' for r in rows)}件")
    print(f"判断 {len(rows)}件、直近10年で直接出題を確認した判断 {sum(bool(r['recent']['direct_years']) for r in rows)}件")
    print(f"2期間のいずれかに未確認年度あり {sum(any(r[k]['unknown_years'] for k in ('recent','older')) for r in rows)}件")


if __name__ == "__main__":
    main()
