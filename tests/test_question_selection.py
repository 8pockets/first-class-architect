"""候補の採否と公開前の照合。架空の自作問で検査し、私有資料や利用者の記録を使わない。"""
from pathlib import Path
import sys

import pytest
import yaml


SCRIPTS = Path(__file__).resolve().parents[1] / ".agents/skills/architect-questions/scripts"


@pytest.fixture
def tools(monkeypatch):
    monkeypatch.syspath_prepend(str(SCRIPTS))
    import selection
    return selection


def card(key, prompt, a="大きい", b="小さい"):
    return [key, "架空の章", "例", "標準", prompt, a, b, "A", "", "", "", "", key]


def test_structure_neighbors_and_calculation_are_chapter_local(tools):
    formula = card("S", "全階が鉄骨造である建物の高さをhとし、告示の略算式で設計用一次固有周期を求める。",
                   "0.02h", "0.03h")
    numeric = card("L", "全階が鉄骨造である建物の高さは20m。告示の略算式で設計用一次固有周期を求める。",
                   "0.40秒", "0.60秒")
    snow = card("N", "多雪区域で積雪時の荷重を組み合わせる。")
    comparison = tools.make_comparison("loads", "構造", [numeric, snow, card("M", "多雪区域で地震時の荷重を組み合わせる。")],
                                       {"steel": [formula]})
    assert comparison["prior"] == {} and "S" not in comparison["neighbors"]["L"]
    assert "M" in comparison["neighbors"]["N"]
    local = tools.make_comparison("loads", "構造", [numeric], {"loads": [formula]})
    assert "S" in local["neighbors"]["L"]
    assert not comparison["duplicates"] and comparison["calculation_review"] == ["L"]
    assert tools.calculation_hint(card("RC", "比をn＝Es/Ecとする。Ecを増やしたときのnを比べる。"))
    assert not tools.calculation_hint(snow)


def test_reordered_choices_duplicate_and_different_diagram(tools):
    first = card("A", "材料Ａの比較")
    second = card("B", "材料 A の比較", "小さい", "大きい")
    assert tools.make_comparison("steel", "構造", [first, second], {})["duplicates"] == [["B", "A"]]
    second[10] = "台帳で表示"
    assert not tools.make_comparison("steel", "構造", [first, second], {})["duplicates"]


def test_case_sensitive_quantities_are_peers_not_exact_duplicates(tools):
    area = card("full", "梁の幅をbとする。bDで求める値はどちらか。", "全断面積", "有効断面積")
    effective = card("effective", "梁の幅をbとする。bdで求める値はどちらか。", "全断面積", "有効断面積")
    result = tools.make_comparison("rc", "構造", [area, effective], {})
    assert not result["duplicates"] and "effective" in result["neighbors"]["full"]


def test_different_terms_with_shared_sources_still_get_reviewed(tools):
    wall = card("W", "壁が水平力を負担できない場合。", "限界時", "変形後")
    column = card("P", "柱の鉛直荷重を移せないとき。", "局部崩壊", "除外")
    for row in (wall, column):
        row[9] = f"規準 / {row[0]} / https://example.invalid/a\n指針 / {row[0]} / https://example.invalid/b"
    result = tools.make_comparison("loads", "構造", [wall, column], {})
    assert "P" in result["neighbors"]["W"] and not result["duplicates"]


def test_no_reauthoring_direct_coverage(tools):
    from review import check_plan
    index = dict(subject="施工", sha256="abc", rows=[dict(code="02011")])
    decision = dict(judgment="担当者", coverage="直接", existing_ids=["P"], sources=["02011"], item="role")
    plan = dict(subject="施工", sha256="abc", years={"02011": 2020}, decisions=[decision])
    with pytest.raises(ValueError, match="既出"):
        check_plan(index, plan, {"P"})
    del decision["item"]
    check_plan(index, plan, {"P"})


@pytest.fixture
def audited(tmp_path, tools):
    from priority import evaluate, summarize
    rows = [card("C1", "着手前に確認する担当者は誰か。"), card("C2", "変更後に確認する担当者は誰か。")]
    prior = {"construction-first": [card("C0", "着手前に記録する時期はいつか。")]}
    match = tools.make_comparison("construction-next", "施工", rows, prior,
                                  candidates={"C1": "C1", "C2": "C2", "record": "記録"})
    tools.write_selection(tmp_path, match)
    survey = dict(subject="施工", decisions=[])
    data = yaml.safe_load((tmp_path / "selection.yaml").read_text())
    data.update(教材範囲="全頁の仮候補3件", 候補総数=3, 前10年度="教材索引の範囲",
                直近10年度={y: f"{y}年の照合結果" for y in range(2017, 2027)})
    data["出題計画"] = dict.fromkeys(data["出題計画"], "初見候補なし")
    for role, audit in data["監査"].items():
        audit.update(方法="独立監査", 判定="合格", 所見=f"{role}の点検")
    data["その他"]["記録"].update(重要=True, 扱い="既出", 参照先="C0", 理由="同じ時期")
    for key, row in data["採用"].items():
        row.update(判断=key, 採用根拠="独立した判断", 失う判断=key, 代替できない理由="作業の段階を識別",
                   初見での応用="作業順の変更", 学習時間を使う理由="手順の抜けを防ぐ",
                   比較={k: "対象の工程が異なる" for k in row["比較"]})
        survey["decisions"].append(dict(item=key, judgment=key, evidence=[], assessment=dict(necessity=25, application=8),
                                        necessity="手順", application="工程管理", rationale="時点",
                                        additional_review=dict(search_pattern="準備・着手", summary="別工程の例のみ")))
    export = dict(learning_ids={k: "construction.next." + k for k in data["採用"]}, rows=rows)

    def check(*, corrupt=False):
        report = summarize(survey, 2026)
        report["yearly"] = evaluate(survey, 2026, 2018)
        if corrupt:
            report["yearly"][0]["observed"] += 1
        (tmp_path / "selection.yaml").write_text(yaml.safe_dump(data, allow_unicode=True))
        return tools.check_selection(tmp_path, export, survey, report)

    return data, survey, check


def test_coverage_and_deferred_topics(audited):
    data, _, check = audited
    assert check()["採用"] == 2
    row = data["その他"]["記録"]
    row["参照先"] = "OTHER-SUBJECT"
    with pytest.raises(ValueError, match="参照先"):
        check()
    row["扱い"] = "保留"
    with pytest.raises(ValueError, match="重要"):
        check()
    row["重要"] = False
    with pytest.raises(ValueError, match="再調査"):
        check()
    row["再調査"] = "適用年を再確認したが個別契約が不明"
    assert check()["その他"]["保留"] == 1
    del data["その他"]["記録"]
    with pytest.raises(ValueError, match="全候補"):
        check()


def test_candidate_cannot_disappear_by_recount_or_be_swapped(audited):
    data, _, check = audited
    note = data["その他"].pop("記録")
    data["候補総数"] = 2
    with pytest.raises(ValueError, match="候補"):
        check()
    data["その他"]["別の判断"] = note
    data["候補総数"] = 3
    with pytest.raises(ValueError, match="候補"):
        check()
    data["その他"]["記録"] = data["その他"].pop("別の判断")
    data["採用"]["C1"]["候補ID"] = "C2"
    with pytest.raises(ValueError, match="候補"):
        check()


def test_judgment_not_both_accepted_and_already_taught(audited):
    data, _, check = audited
    data["採用"]["C1"]["判断"] = "記 録"
    with pytest.raises(ValueError, match="重複"):
        check()


def test_priority_judgments_cannot_change_places(audited):
    _, survey, check = audited
    first, second = survey["decisions"]
    first["item"], second["item"] = second["item"], first["item"]
    with pytest.raises(ValueError, match="判断名"):
        check()


@pytest.mark.parametrize("role", ["正答", "出題範囲", "教材"])
@pytest.mark.parametrize("verdict", ["要修正", "確認待ち", "", None])
def test_every_reviewer_must_sign_off(audited, role, verdict):
    data, _, check = audited
    data["監査"][role]["所見"] = "例外が未解決、公開を保留する"
    data["監査"][role]["判定"] = verdict
    with pytest.raises(ValueError, match=role):
        check()


def test_external_target_plan_must_also_account_for_deferred_candidates(tmp_path, audited):
    data, _, check = audited
    plan = dict(subject="施工", years={"07012": 2025}, decisions=[
        dict(judgment="例外条件", coverage="未確認", sources=["07012"])])
    (tmp_path / "other.yaml").write_text(yaml.safe_dump(plan))
    data["出題計画"]["construction-next"] = "other.yaml"
    with pytest.raises(ValueError, match="候補"):
        check()


def test_preview_without_original_inventory_cannot_pass(tmp_path, tools):
    preview = tools.make_comparison("rc", "構造", [card("A", "判断")], {})
    tools.write_selection(tmp_path, preview)
    audit = yaml.safe_load((tmp_path / "selection.yaml").read_text())
    assert all(entry["判定"] == "確認待ち" for entry in audit["監査"].values())
    audit.update(教材範囲="試作", 候補総数=1, 前10年度="補足", 直近10年度=dict.fromkeys(range(2017, 2027), "調査"))
    for role, note in audit["監査"].items():
        note.update(方法="独立監査", 所見=role, 判定="合格")
    with pytest.raises(ValueError, match="--candidates"):
        tools.check_scope(audit, preview, 2026)


def test_separate_judgments_require_distinct_conditions_in_inventory(tmp_path, tools):
    path = tmp_path / "candidates.yaml"
    path.write_text("章ID: rc\n候補: {total: 梁の全せいＤ, again: 梁の全せいD}")
    with pytest.raises(ValueError, match="重複"):
        tools.candidate_table("rc", path)
    path.write_text("章ID: rc\n候補: {total: せいD, effective: せいd}")
    assert len(tools.candidate_table("rc", path)) == 2
    with pytest.raises(ValueError, match="章ID"):
        tools.candidate_table("loads", path)


@pytest.mark.parametrize("file", ["selection.yaml", "plan.yaml"])
def test_duplicate_nested_keys_are_not_silently_lost(tmp_path, tools, file):
    path = tmp_path / file
    path.write_text("その他:\n  条件:\n    重要: true\n    重要: false\n")
    with pytest.raises(ValueError, match=file):
        tools.read_yaml(path)


@pytest.mark.parametrize(("kind", "title", "locator", "conflict"), [
    ("study_material", "問題集", "問題コード ０５１４１", True),
    ("official_exam", "2023年度", "学科Ⅳ 問14 肢1", True),
    ("official_exam", "令和５年", "学科Ⅳ 問14", True),
    ("official_exam", "2023年", "学科Ⅳ 問14 肢2", False),
    ("official_exam", "令和6年度", "学科Ⅳ 問14 肢1", False),
])
def test_holdouts_also_cover_actual_draft_sources(tmp_path, tools, kind, title, locator, conflict):
    draft = tmp_path / "draft.yaml"
    source = dict(kind=kind, title=title, locator=locator)
    draft.write_text(yaml.safe_dump(dict(sections=[dict(principles=[dict(id="example", sources=[source])])])))
    plan = dict(subject="構造", years={"05141": 2023}, decisions=[dict(reserve=["05141"])])

    def check():
        tools.check_reserves(dict(subject="構造", decisions=[]), [plan], draft_path=draft)

    if conflict:
        with pytest.raises(ValueError, match="初見用"):
            check()
    else:
        check()


@pytest.mark.parametrize("field", ["失う判断", "代替できない理由", "初見での応用", "学習時間を使う理由"])
def test_each_adoption_reason_is_required(audited, field):
    data, _, check = audited
    data["採用"]["C1"][field] = " "
    with pytest.raises(ValueError, match="必要性"):
        check()


def test_recheck_after_final_wording(audited):
    data, _, check = audited
    data["採用"]["C1"]["比較"] = {}
    with pytest.raises(ValueError, match="類似問"):
        check()


def test_do_not_blindly_accept_low_rank_or_drop_real_exam_items(audited):
    data, survey, check = audited
    row = survey["decisions"][0]
    row.update(assessment=dict(necessity=10, application=0),
               evidence=[dict(year=2025, ref="試験 問11 肢2", match="直接", why="同じ時期")])
    data["採用"]["C1"]["採用根拠"] = "直接出題"
    with pytest.raises(ValueError, match="例外理由"):
        check()
    data["採用"]["C1"]["例外理由"] = "単独の判断として出題され他の工程からは導けない"
    assert check()["採用"] == 2
    row["evidence"][0]["match"] = "関連"
    with pytest.raises(ValueError, match="直接出題"):
        check()


def test_reserve_plan_required_across_same_subject(tmp_path, audited):
    data, survey, check = audited
    data["出題計画"]["construction-first"] = "other.yaml"
    plan = dict(subject="施工", years={"07011": 2025}, decisions=[dict(reserve=["07011"])])
    (tmp_path / "other.yaml").write_text(yaml.safe_dump(plan))
    with pytest.raises(ValueError, match="全計画"):
        check()
    data["出題計画"]["construction-next"] = "new.yaml"
    (tmp_path / "new.yaml").write_text(yaml.safe_dump(dict(subject="施工", years={}, decisions=[])))
    survey["decisions"][0]["evidence"] = [dict(year=2025, ref="公式 問1 肢1", match="直接", why="同じ工程")]
    with pytest.raises(ValueError, match="初見用"):
        check()


def test_no_unsearched_provisional_rank_or_stale_yearly_results(audited):
    data, survey, check = audited
    with pytest.raises(ValueError, match="再集計"):
        check(corrupt=True)
    del survey["decisions"][1]["additional_review"]
    with pytest.raises(ValueError, match="再調査"):
        check()
    del data["直近10年度"][2023]
    with pytest.raises(ValueError, match="直近10年度"):
        check()


def test_disclose_self_check_and_record_its_reason(audited):
    data, _, check = audited
    data["監査"]["正答"]["方法"] = "自己点検"
    with pytest.raises(ValueError, match="自己点検"):
        check()
    data["監査"]["正答"]["理由"] = "別の確認者を利用できない"
    assert check()["採用"] == 2


def test_plan_dropped_candidate_cannot_disappear_or_skip_followup(tmp_path, tools):
    plan = dict(subject="施工", years={"07012": 2025}, decisions=[
        dict(judgment="現場代理人の例外", coverage="未確認", sources=["07012"])])
    comparison = tools.make_comparison("construction-next", "施工", [card("C1", "着手日")], {}, plan,
                                       candidates={"C1": "着手日", "exception": "現場代理人の例外"})
    tools.write_selection(tmp_path, comparison)
    data = yaml.safe_load((tmp_path / "selection.yaml").read_text())
    data.update(教材範囲="模擬資料", 候補総数=1, 前10年度="教材索引",
                直近10年度={y: f"{y}年の確認" for y in range(2017, 2027)})
    for role, entry in data["監査"].items():
        entry.update(方法="独立監査", 判定="合格", 所見=role)
    note = data["その他"].pop("現場代理人の例外")
    with pytest.raises(ValueError, match="候補"):
        tools.check_scope(data, comparison, 2026)
    note.update(重要=False, 扱い="対象外", 理由="今回の工種には適用しない")
    data["その他"]["現場代理人の例外"] = note
    data["候補総数"] = 2
    with pytest.raises(ValueError, match="再調査"):
        tools.check_scope(data, comparison, 2026)
    note["再調査"] = "発注条件と適用年度を照合"
    tools.check_scope(data, comparison, 2026)


def test_duplicate_reasoning_is_detected_even_with_distinct_ids(audited):
    data, _, check = audited
    data["採用"]["C2"]["判断"] = "Ｃ １"
    with pytest.raises(ValueError, match="判断が空欄または重複"):
        check()


@pytest.mark.parametrize("problem", ["通し版", "章違い", "主コード", "掲載位置", "ページ漏れ",
                                      "ページ範囲", "根拠不足", "余計な出題", "解説のみ", "初見用"])
def test_structure_source_and_direct_coverage(tools, problem):
    from chapter_scope import check_mapping
    source = dict(title="06_仮教材.pdf", locator="PDF P2（問題コード 04161）",
                  supports=["statement"], kind="study_material")
    item = dict(id="a", sources=[source])
    draft = dict(id="steel-preview", question_edition="K6-R6", sections=[dict(principles=[item])])
    entry = dict(judgment="架空の判断", pages=[2], codes=["04161"])
    scope = dict(material=source["title"], chapter=draft["id"], sha256="a"*64, page_count=2, notes={1: "表紙"},
                 primary=[dict(code="04161", page=2)], decisions={"a": entry})
    candidates = {"a": "架空の判断"}
    audit = {"採用": {"A": {"候補ID": "a"}}, "その他": {}}
    assert check_mapping(scope, draft, candidates, audit)["questions"] == 1
    if problem == "通し版":
        source["title"] = scope["material"] = "2026_構造_文章問題.pdf"
    elif problem == "章違い":
        source["title"] = scope["material"] = "05_別章.pdf"
    elif problem == "主コード":
        entry["codes"] = ["04162"]
    elif problem == "掲載位置":
        source["locator"] = "PDF P159（問題コード 04161）"
    elif problem == "ページ漏れ":
        scope["notes"] = {}
    elif problem == "ページ範囲":
        entry["pages"] = [2, 3]
    elif problem == "根拠不足":
        source["supports"] = ["explanation"]
    elif problem == "余計な出題":
        item["id"] = "b"
    elif problem == "解説のみ":
        audit["その他"]["別の判断"] = {"扱い": "解説", "参照先": "A", "理由": "C"}
    elif problem == "初見用":
        scope["reserved"] = scope["primary"]
    with pytest.raises(ValueError):
        check_mapping(scope, draft, candidates, audit)

def test_structure_rebuild_requires_an_actual_destination_for_every_judgment(tools):
    from chapter_scope import check_mapping
    source = dict(title="06_仮教材.pdf", locator="PDF P2（問題コード 04161）",
                  supports=["statement"], kind="study_material")
    draft = dict(id="steel-preview", question_edition="K6-R6",
                 sections=[dict(principles=[dict(id="a", sources=[source])])])
    rows = {"a": dict(judgment="引張", pages=[2], codes=["04161"]),
            "b": dict(judgment="せん断", pages=[2], codes=[])}
    scope = dict(material=source["title"], chapter=draft["id"], sha256="a"*64, page_count=2,
                 notes={1: "表紙"}, primary=[dict(code="04161", page=2)], decisions=rows)
    candidates = {k: v["judgment"] for k, v in rows.items()}
    for target in (None, "b", "other-chapter"):
        rows["b"].update(also_tested_by=target, reason="両側の負担を比較")
        with pytest.raises(ValueError, match="同じ章"):
            check_mapping(scope, draft, candidates, rebuild=True)
    rows["b"]["also_tested_by"] = "a"
    assert check_mapping(scope, draft, candidates, rebuild=True)["decisions"] == 2
    rows["b"]["pages"] = [1, 2]
    scope["notes"] = {}
    with pytest.raises(ValueError, match="統合先"):
        check_mapping(scope, draft, candidates, rebuild=True)


@pytest.mark.parametrize("rebuild", [False, True])
def test_supplement_pages_must_be_in_the_displayed_source(tools, rebuild):
    from chapter_scope import check_mapping, locator

    host = dict(judgment="梁のせん断", pages=[2], codes=["04161"])
    extra = dict(judgment="補強筋比の上限", pages=[3], codes=[], explained_by="beam",
                 important=False, direct_years=[], excerpt="上限の例", reason="計算の補足")
    source = dict(title="08_仮教材.pdf", locator=locator(host), supports=["statement"], kind="study_material")
    item = dict(id="beam", sources=[source], display_content={"lesson": {"more": extra["excerpt"]}})
    draft = dict(id="src", question_edition="K8-R1", sections=[dict(principles=[item])])
    scope = dict(material=source["title"], chapter="src", sha256="a"*64, page_count=3,
                 notes={1: "章扉"}, primary=[dict(code="04161", page=2)],
                 decisions={"beam": host, "limit": extra}, courses={"初回": ["beam"]})
    candidates = {k: v["judgment"] for k, v in scope["decisions"].items()}
    with pytest.raises(ValueError, match="補足.*P3"):
        check_mapping(scope, draft, candidates, rebuild=rebuild)
    host["pages"].append(3)
    with pytest.raises(ValueError, match="出題根拠"):
        check_mapping(scope, draft, candidates, rebuild=rebuild)
    source["locator"] = locator(host)
    assert check_mapping(scope, draft, candidates, rebuild=rebuild)["questions"] == 1


def test_structure_needs_a_counterexample_and_choice_specific_evidence(tools):
    notes = dict(zip(tools.STRUCTURE_CHECKS, ("荷重一定", "前問の例を変更", "引張に直交"), strict=True))
    why = "二面の短期倍率を区別"
    first = dict(year=2019, question=12, choice=1, ref="問12 肢1", match="直接", why=why)
    other = dict(first, year=2020)
    with pytest.raises(ValueError, match="同文"):
        tools.check_structure_review("q", notes, [first, other])
    other["same_reason"] = "後年は一面の長期値との混同が誤り"
    tools.check_structure_review("q", notes, [first, other])
    for field in tools.STRUCTURE_CHECKS:
        with pytest.raises(ValueError, match=field):
            tools.check_structure_review("q", {**notes, field: "確認済み"}, [first])


def test_trial_order_includes_manual_items_and_must_match_publication(tools):
    from structure_study import check_course_order
    scope = dict(courses={"初回": ["b"], "追加": [], "苦手別": ["a"]})
    sheet = dict(learning_ids={"A": "structure.sample.a", "B": "structure.sample.b"},
                 introduction_order={"A": 2, "B": 1})
    reviews = {"A": dict(planOrder=2, manualOnly=True), "B": dict(planOrder=1, manualOnly=False)}
    check_course_order(scope, sheet, reviews)
    with pytest.raises(ValueError, match="Q列"):
        check_course_order(scope, dict(sheet, introduction_order={"A": 1, "B": 2}))
    reviews["A"]["manualOnly"] = False
    with pytest.raises(ValueError, match="苦手別"):
        check_course_order(scope, sheet, reviews)
