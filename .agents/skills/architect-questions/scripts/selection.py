"""作問者用。同じ科目の比較候補を挙げ、全候補の採否と再調査の記録を照合する。"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import unicodedata

import yaml

from priority import check_reserves, evaluate, evidence_location, is_text, read_yaml, require, summarize


ROLES = ("正答", "出題範囲", "教材")
REASONS = ("失う判断", "代替できない理由", "初見での応用", "学習時間を使う理由")


def normalize(text):
    # D と d など、量を区別する大文字・小文字は同一視しない。
    return "".join(unicodedata.normalize("NFKC", text).split())


def terms(row):
    # 数値例の変更に強い日本語の文字2-gram。よく出る定型句は除く。
    parts = [re.sub(r"\d+(?:\.\d+)?", "#", normalize(t).casefold().replace("正しい結論はどちらか。", ""))
             for t in row[4:7]]
    return {part[i:i + 2] for part in parts for i in range(len(part) - 1)}


def calculation_hint(row):
    """式や数値の読み替えだけで解けないか、点検するための手掛かり。"""
    prompt, a, b = (normalize(t).casefold() for t in row[4:7])
    return bool(re.search(r"[÷×=]|[a-z0-9]/[a-z(]", prompt)
                or (re.search(r"\d", a) and re.search(r"\d", b) and re.search(r"\d", prompt)))


def digest(values):
    return sha256(json.dumps(values, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def candidate_table(chapter, path, previous=None):
    """判断を作問前に固定する。再試作では追加だけを認める。"""
    original = {}
    if previous:
        from review import verify_trial_files
        verify_trial_files(previous)
        saved = json.loads((previous / "comparison.json").read_text(encoding="utf-8"))
        require(saved["chapter"] == chapter and saved.get("candidates"), "直前の試作の章ID・候補表を確認してください")
        original = saved["candidates"]
    if not path:
        return original
    source = read_yaml(path)
    rows = source.get("候補")
    require(source.get("章ID") == chapter and isinstance(rows, dict) and rows, "作問前の章ID・候補表を確認してください")
    require(all(is_text(key) and key.strip() == key and is_text(label) for key, label in rows.items()),
            "各候補の固定IDと判断名を文字列で指定してください")
    require(len({normalize(label) for label in rows.values()}) == len(rows), "元の候補表で判断名が重複しています")
    changed = [key for key, label in original.items() if rows.get(key) != label]
    require(not changed, f"元の候補ID・判断を削除または変更できません {changed}")
    return rows


def make_comparison(chapter, subject, rows, existing, plan=None, *, candidates=None, learning_ids=None,
                    prior_figures=None):
    """既存・章内から近い設問を抽出する。意味上の採否は自動決定しない。"""
    if subject == "構造":
        existing = {cid: part for cid, part in existing.items() if cid == chapter}
    prior = {r[12]: r for part in existing.values() for r in part}
    new = {r[12]: r for r in rows}
    require(new and len(new) == len(rows) and not new.keys() & prior.keys(), "照合対象の問題IDが空または重複です")
    all_rows = {**prior, **new}
    words = {key: terms(row) for key, row in all_rows.items()}
    # 固有の表現が少ない例外同士も、複数の同じ公開資料を引く場合は比較する。
    sources = {k: {normalize(line.split(" / ")[0]) for line in row[9].splitlines()
                   if " / http" in line} for k, row in new.items()}
    # 図を含む問は図の条件まで目視する。文面だけで同一とは断定できない。
    exact = {key: (normalize(r[4]), sorted(map(normalize, r[5:7])))
             for key, r in all_rows.items() if not r[10]}
    duplicates, neighbors = [], {}
    for key in new:
        neighbors[key] = {}
        for pool in (prior, new):
            scores = []
            for other in pool:
                if key == other:
                    continue
                if key in exact and exact[key] == exact.get(other) and (other in prior or other < key):
                    duplicates.append([key, other])
                common = words[key] & words[other]
                # 文字の重なりが薄い組の大量提示を避ける目安。採否や出題の対応には使用しない。
                if common:
                    similarity = 2 * len(common) / (len(words[key]) + len(words[other]))
                    if similarity >= 0.25:
                        scores.append((similarity, other))
            for _, other in sorted(scores, reverse=True)[:2]:
                neighbors[key][other] = all_rows[other][4:7]
        related = [(len(sources[key] & sources[k]), len(words[key] & words[k]), k)
                   for k in new if k != key and new[key][2] == new[k][2]]
        shared, _, other = max(related, default=(0, 0, ""))
        if shared >= 2:
            neighbors[key][other] = new[other][4:7]
    # リンク形式や問題番号に依存せず、学習ID末尾を固定の候補IDにする。
    ids = {k: learning_ids[k].rsplit(".", 1)[-1] if learning_ids is not None else k for k in new}
    if candidates:
        missing = set(ids.values()) - candidates.keys()
        require(not missing, f"作問前の候補表にないIDです {sorted(missing)}")
    return {"chapter": chapter, "subject": subject, "prior": {k: [r[12] for r in part] for k, part in existing.items()},
            "candidates": candidates or {}, "candidate_ids": ids,
            "prior_questions": digest({k: [*r[4:7], (prior_figures or {}).get(k, "").strip()]
                                       for k, r in prior.items()}),
            "sections": {k: [r[0], r[2]] for k, r in new.items()},
            "calculation_review": [k for k, r in new.items() if calculation_hint(r)],
            "questions": {k: r[4:7] for k, r in new.items()}, "neighbors": neighbors,
            "duplicates": duplicates, "plan": plan}


STRUCTURE_CHECKS = ("一つの判断と反例", "見出しと先行解説", "図の向き・軸・単位")


def check_structure_review(key, notes, evidence):
    """Record what a human verified, and flag reused explanations of direct matches."""
    for field in STRUCTURE_CHECKS:
        require(is_text(notes.get(field)) and normalize(notes[field]) not in {"済", "なし", "確認済み", "○", "合格"},
                f"{key} の「{field}」に具体的な所見が必要です")
    seen = {}
    for entry in evidence:
        if entry["match"] != "直接":
            continue
        question, choice = evidence_location(entry)
        require(question and choice, f"{key} は直接出題の問と肢を1件ずつ指定してください")
        location = (entry["year"], question, choice)
        reason = normalize(entry["why"])
        if reason in seen and seen[reason] != location:
            require(is_text(entry.get("same_reason")) and normalize(entry["same_reason"]) != reason,
                    f"{key} {location} は {seen[reason]} と同文です。同じ判断が必要な根拠を肢別に再確認してください")
        seen[reason] = location


def write_selection(folder, comparison, image_links=None):
    (folder / "comparison.json").write_text(json.dumps(comparison, ensure_ascii=False, indent=2) + "\n",
                                            encoding="utf-8")
    plan = comparison["plan"] or {}
    candidates = comparison["candidates"]
    ids = comparison["candidate_ids"]
    active = set(ids.values())
    other = {label: {"候補ID": cid, "重要": None, "扱い": "", "参照先": "", "理由": "", "再調査": ""}
             for cid, label in candidates.items() if cid not in active}
    items = {}
    for key, similar in comparison["neighbors"].items():
        items[key] = {"候補ID": ids[key], "判断": candidates.get(ids[key], ""),
                      "採用根拠": "", "比較": dict.fromkeys(similar or ["該当なし"], ""),
                      **dict.fromkeys(REASONS, "")}
    plans = dict.fromkeys(comparison["prior"], "")
    plans[comparison["chapter"]] = "試作時の計画" if plan else ""
    template = {"教材範囲": "", "候補総数": len(candidates) or None, "直近10年度": {}, "前10年度": "", "出題計画": plans,
                "監査": {role: {"方法": "", "判定": "確認待ち", "所見": ""} for role in ROLES},
                "採用": items, "その他": other}
    if comparison.get("scope"):
        rows = {note["候補ID"]: key for key, note in items.items()}
        scope = comparison["scope"]
        for note in items.values():
            note.update(dict.fromkeys(STRUCTURE_CHECKS, ""))
        for label, note in other.items():
            origin = scope["decisions"][note["候補ID"]]
            target = origin.get("explained_by") or origin.get("also_tested_by")
            if origin.get("existing_id"):
                note.update(重要=True, 扱い="既出", 参照先=origin["existing_id"], 理由=origin["reason"])
            elif target:
                note.update(重要=origin.get("important", False), 扱い="解説" if "explained_by" in origin else "統合",
                            参照先=rows.get(target, target), 理由=origin["reason"])
        template["参考画像監査"] = {}
        for slug, cards in (image_links or {}).items():
            template["参考画像監査"][slug] = {card: {
                "着目点": "", "条件と単位": "", "表示と拡大": "", "判定": "確認待ち", "画像URL": "", "出典URL": ""}
                for card in sorted(cards)}
    (folder / "selection.yaml").write_text(yaml.safe_dump(template, sort_keys=False, allow_unicode=True),
                                            encoding="utf-8")
    if not candidates:
        print("候補表なしの比較・プレビュー専用です。正式な採否検査には --candidates を指定して試作してください。")
    print(f"作問者向けの比較候補と採否表を作成。設問・両肢の一致 {len(comparison['duplicates'])}件、"
          f"式・数値の点検候補 {len(comparison['calculation_review'])}件。")


def check_assessments(folder, rows):
    from lesson_audit import ANSWER_COLUMNS, read_table, summarize as summarize_lessons

    numbers = [row[0] for row in rows]
    questions = (folder / "questions.md").read_text(encoding="utf-8")
    require(re.findall(r"^## (.+)$", questions, re.M) == numbers, "再判定の対象が試作と一致しません")
    answers = (folder / "answer-checks.md").read_text(encoding="utf-8")
    checks = read_table([line for line in answers.splitlines() if line.startswith("|")], ANSWER_COLUMNS, numbers)
    for row, cells in zip(rows, checks, strict=True):
        decision = cells[-1].split(maxsplit=2)
        require(all(cells) and len(decision) == 3 and decision[:2] == ["採用", row[7]],
                f"{row[0]} の再判定・採否・正答・原典照合を確認してください")
    _, counts = summarize_lessons(questions, (folder / "lesson-checks.md").read_text(encoding="utf-8"))
    require(counts["合格"] == len(numbers), "全問の解説監査が合格していません")


def check_scope(audit, comparison, through, target_plan=None):
    require(is_text(audit["教材範囲"]) and is_text(audit["前10年度"]), "教材範囲と前10年度の調査範囲を記録してください")
    years = audit["直近10年度"]
    require(isinstance(years, dict) and set(years) == set(range(through - 9, through + 1))
            and all(is_text(note) for note in years.values()), "直近10年度を年度ごとに照合してください")
    for role in ROLES:
        entry = audit["監査"][role]
        require(entry.get("判定") == "合格", f"{role}の監査が未合格です。指摘を解決し再確認してください")
        require(entry["方法"] in ("独立監査", "自己点検") and is_text(entry["所見"]),
                f"{role}の監査方法と所見を確認してください")
        if entry["方法"] == "自己点検":
            require(is_text(entry.get("理由")), f"{role}を自己点検した理由を記してください")
    require(len({normalize(audit["監査"][r]["所見"]) for r in ROLES}) == len(ROLES), "監査の所見が重複しています")
    accepted, other = audit["採用"], audit["その他"]
    require(isinstance(accepted, dict) and accepted.keys() == comparison["questions"].keys(),
            "採否表の問題IDが試作と一致しません")
    candidates = comparison.get("candidates")
    require(candidates, "作問前の候補表がありません。--candidates を指定して再試作してください")
    require(isinstance(other, dict) and type(audit["候補総数"]) is int
            and audit["候補総数"] == len(candidates) == len(accepted) + len(other), "全候補に行き先を記録してください")
    decisions = [(entry["判断"], entry) for entry in accepted.values()] + list(other.items())
    require(all(is_text(label) for label, _ in decisions)
            and len({normalize(label) for label, _ in decisions}) == len(decisions),
            "採用・その他の判断が空欄または重複しています。別の判断なら結論を分ける条件を明記してください")
    require({note.get("候補ID"): label for label, note in decisions} == candidates
            and {key: note.get("候補ID") for key, note in accepted.items()} == comparison["candidate_ids"],
            "候補ID・判断名と行き先が作問前の候補表に一致しません")
    require(not comparison["duplicates"], f"同じ設問と両肢があります {comparison['duplicates']}")
    if comparison["subject"] == "構造":
        require(set(comparison["prior"]) <= {comparison["chapter"]}, "構造の比較対象は対象章だけです")
    prior = {key for keys in comparison["prior"].values() for key in keys}
    plan = target_plan or comparison["plan"] or {}
    for d in plan.get("decisions", []):
        if "item" in d:
            require(d.get("coverage") not in ("直接", "未確認") and d["item"] in comparison["candidate_ids"].values()
                    and candidates[d["item"]] == d["judgment"], "出題計画と採用候補のID・判断・対応区分を確認してください")
    withheld = {d["judgment"]: d for d in plan.get("decisions", []) if "item" not in d}
    require(withheld.keys() <= other.keys(), "計画から外れた候補の扱いが未記入です")
    for label, note in other.items():
        action, target, core = note["扱い"], note["参照先"], note["重要"]
        require(is_text(label) and type(core) is bool and is_text(note["理由"])
                and action in ("既出", "統合", "解説", "対象外", "保留", "初見用"), f"{label} の採否が未確定です")
        if action in ("既出", "統合", "解説"):
            local_note = (comparison.get("local_revision") and action == "解説" and target == "章末")
            require(local_note or target in prior or (action != "既出" and target in accepted), f"{label} の参照先が不明です")
        if action == "既出" and withheld.get(label, {}).get("coverage") == "直接":
            require(target in withheld[label]["existing_ids"], f"{label} の既出の参照先が計画と異なります")
        require(not core or action in ("既出", "統合"), f"重要な判断が不足しています。{label}")
        if comparison["subject"] == "構造":
            entry = comparison.get("scope", {}).get("decisions", {}).get(note["候補ID"], {})
            require(action in ("既出", "統合") or action == "解説" and not core and entry.get("explained_by"),
                    f"{label} の同じ章の直接出題先または補足根拠を確認してください")
        if action == "保留" or withheld.get(label, {}).get("coverage") == "未確認":
            require(is_text(note.get("再調査")), f"{label} の保留理由を再調査してください")


def check_plans(folder, audit, comparison, survey):
    paths = audit["出題計画"]
    cid = comparison["chapter"]
    require(set(paths) == {*comparison["prior"], cid}, "照合対象の出題計画を確認してください")
    plans = {}
    for chapter, path in paths.items():
        if chapter == cid and comparison["plan"]:
            require(path == "試作時の計画", "対象章は試作時の計画を照合してください")
            plan = comparison["plan"]
        elif path == "初見候補なし":
            continue
        else:
            require(is_text(path), f"{chapter} の初見用と作問用の出題計画を確認してください")
            plan = read_yaml(folder / path)
        require(isinstance(plan, dict) and isinstance(plan.get("decisions"), list),
                f"{chapter} の出題計画を確認してください")
        plans[chapter] = plan
    if any(row.get("reserve") for plan in plans.values() for row in plan["decisions"]):
        require(len(plans) == len(paths), "初見用がある場合は作問用のみの章も含めて全計画が必要です")
    # 初見用の衝突は年度・問・肢だけで検査し、他章の本文・判断は照合しない。
    checks = list(plans.values())
    if comparison["subject"] == "構造":
        for path in audit.get("初見照合用の所在表", []):
            reference = read_yaml(folder / path)
            require(set(reference) <= {"subject", "years", "decisions"}
                    and all(set(d) <= {"sources", "reserve"} for d in reference["decisions"]),
                    "初見照合にはコードと年度だけの所在表を使用してください")
            checks.append(reference)
    check_reserves(survey, checks, draft_path=folder / "draft.yaml")
    return plans.get(cid)


def check_items(audit, comparison, scores, survey, export):
    ids = {key: value.rsplit(".", 1)[-1] for key, value in export["learning_ids"].items()}
    require(ids.keys() == audit["採用"].keys(), "試作と採否表の問題IDが一致しません")
    ranked = {d["item"]: d for d in scores if "item" in d}
    require(len(ranked) == len(scores) == len(ids) and ranked.keys() == set(ids.values()),
            "試作全問を一度ずつ採点してください")
    inputs = {d["item"]: d for d in survey["decisions"]}
    reasons = set()
    for key, slug in ids.items():
        notes, score, decision = audit["採用"][key], ranked[slug], inputs[slug]
        require(notes["候補ID"] == slug and notes["判断"] == decision["judgment"],
                f"{key} の候補ID・判断名を優先度と学習IDに照合してください")
        if comparison.get("scope"):
            check_structure_review(key, notes, decision["evidence"])
        peers = comparison["neighbors"][key]
        differences = notes["比較"]
        require(set(differences) == set(peers or ["該当なし"]) and all(is_text(v) for v in differences.values()),
                f"{key} の類似問と正答を分ける条件を確認してください")
        require(all(is_text(notes.get(k)) for k in REASONS), f"{key} の必要性の再審査が未完了です")
        rationale = tuple(normalize(notes[k]) for k in REASONS)
        require(rationale not in reasons, f"{key} の必要性の所見を他問から転記していないか確認してください")
        reasons.add(rationale)
        require(notes["採用根拠"] in ("直接出題", "必要な前提", "独立した判断"), f"{key} の採用根拠が不明です")
        if notes["採用根拠"] == "直接出題":
            require(score["direct"], f"{key} の直接出題が確認できません")
        if score["learning_priority"] == "C":
            require(is_text(notes.get("例外理由")), f"{key} はCです。解説に統合しない理由を「例外理由」に記してください")
        for e in decision["evidence"]:
            if e["match"] == "直接":
                require(evidence_location(e)[0] is not None, f"{key} は直接出題の問番号が必要です")
        if not score["direct"] or score["pending_sources"]:
            follow = decision.get("additional_review")
            require(isinstance(follow, dict) and is_text(follow.get("search_pattern")) and is_text(follow.get("summary")),
                    f"{key} の別表現・図・原題での再調査と一致しない理由が必要です")


def check_selection(folder, export, survey, report):
    comparison = json.loads((folder / "comparison.json").read_text(encoding="utf-8"))
    audit = read_yaml(folder / "selection.yaml")
    through = report["through"]
    require(comparison["subject"] == survey["subject"], "採否表と優先度の科目が異なります")
    require({r[12]: r[4:7] for r in export["rows"]} == comparison["questions"],
            "比較時の設問・両肢と試作が一致しません")
    require(report["subject"] == survey["subject"] and report["decisions"] == summarize(survey, through)["decisions"]
            and report.get("yearly") and all(s["learning_priority"] for s in report["decisions"])
            and report["yearly"] == evaluate(survey, through, report["yearly"][0]["year"]),
            "最終試作の優先度を年度別検証付きで再集計してください")
    target_plan = check_plans(folder, audit, comparison, survey)
    check_scope(audit, comparison, through, target_plan)
    if comparison["subject"] == "構造":
        from chapter_scope import check_mapping
        require(comparison.get("scope"), "構造は章別教材と根拠表を --material・--scope で照合してください")
        from structure_study import check_memory, verify_courses
        draft = read_yaml(folder / "draft.yaml")
        items = {p["id"]: p for s in draft["sections"] for p in s["principles"]}
        scope = comparison["scope"]
        check_mapping(scope, draft, comparison["candidates"], audit, rebuild=comparison.get("local_revision", False))
        verify_courses(scope, items)
        check_memory(scope, items, audit)
        for decision in report["decisions"]:
            if decision["direct"] or decision["learning_priority"] in ("S", "A"):
                require(decision["item"] not in scope["courses"]["苦手別"],
                        f'{decision["item"]} の直接出題・重要判断を通常演習に残してください')
    check_items(audit, comparison, report["decisions"], survey, export)
    return {"採用": len(audit["採用"]), "その他": Counter(n["扱い"] for n in audit["その他"].values())}


def main():
    from review import verify_trial_files

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trial", type=Path, help="採否表と最終試作のフォルダ")
    args = parser.parse_args()
    folder = args.trial
    try:
        verify_trial_files(folder)
        export, report = [json.loads((folder / name).read_text(encoding="utf-8"))
                          for name in ("export.json", "priority.json")]
        survey = read_yaml(folder / "priority.yaml")
        check_assessments(folder, export["rows"])
        print(json.dumps(check_selection(folder, export, survey, report), ensure_ascii=False))
    except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError, yaml.YAMLError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
