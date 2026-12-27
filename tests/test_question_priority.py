"""試験対策の優先度は作問時にローカルで算出する。テストは架空の判断だけで行う。"""
import importlib.util
import json
import re
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
import yaml

from principle_catalog import learning_priority
from principle_catalog.catalog import CatalogError

SKILL = Path(__file__).resolve().parents[1] / ".agents/skills/architect-questions"


def load_module(name):
    spec = importlib.util.spec_from_file_location(name, SKILL / "scripts" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


priority = load_module("priority")
review = load_module("review")


def evidence(year, match="直接", ref=None):
    return dict(year=year, match=match, ref=ref or str(year), why="同じ二つの条件を比較")


def decision(name, years=(), *, need=25, use=15, supports=()):
    return dict(item=name, judgment=name, evidence=[evidence(y) for y in years],
                necessity="先に必要", application="図と計算", rationale="成立条件を区別する",
                assessment=dict(necessity=need, application=use,
                                supports=[dict(id=k, why=f"{k}の前提") for k in supports]))


def summarize(*rows, **kwargs):
    return priority.summarize(dict(subject="構造", decisions=list(rows), **kwargs), 2026)["decisions"]


@pytest.mark.parametrize(("checked", "hits", "need", "rank", "basis", "label"), [
    (19, [], 35, "A", "理解と応用", "直接出題は未確認"),
    (20, [], 35, "B", "出題と理解", "対象20年度の直接出題なし"),
    (20, [], 10, "C", "出題と理解", "対象20年度の直接出題なし"),
    (20, [2021], 35, "A", "出題と理解", "直接出題を確認"),
])
def test_scored_priorities_can_be_registered(tmp_path, monkeypatch, checked, hits, need, rank, basis, label):
    monkeypatch.setattr(learning_priority, "PRIORITY_PATH", tmp_path)
    item = SimpleNamespace(id="structure.test.sample")
    score, = summarize(decision("sample", hits, need=need), checked_years=list(range(2027 - checked, 2027)))
    data = dict(rank=score["learning_priority"], basis=score["priority_basis"], direct=score["direct"])
    assert data == dict(rank=rank, basis=basis, direct=bool(hits))
    (tmp_path / "test.yaml").write_text(yaml.safe_dump({item.id: data}))
    saved = learning_priority.load_priorities("test", (item,))[item.id]
    assert label in saved.description


@pytest.mark.parametrize("rank", ["A", "S"])
def test_no_direct_hits_cannot_earn_more_than_fifty_points(tmp_path, monkeypatch, rank):
    monkeypatch.setattr(learning_priority, "PRIORITY_PATH", tmp_path)
    (tmp_path / "test.yaml").write_text(f"sample: {{rank: {rank}, basis: 出題と理解, direct: false}}")
    with pytest.raises(CatalogError, match="inconsistent priority basis"):
        learning_priority.load_priorities("test", (SimpleNamespace(id="sample"),))


def test_windows_and_confirmed_absence():
    d = decision("x", [2006, 2007, 2016, 2017, 2026])
    d["evidence"].extend([evidence(2017, ref="別資料"), evidence(2019, "関連"),
                          evidence(2020, "対象外"), evidence(2021, "未確認")])
    r, = summarize(d, checked_years=list(range(2007, 2027)))
    assert r["recent"] == dict(direct_years=[2017, 2026], unknown_years=[2021], count=None)
    assert r["older"] == dict(direct_years=[2007, 2016], unknown_years=[], count=2)
    assert r["points"] == dict(recent=30, older=10, necessity=25, application=15)
    assert r["incomplete"] and r["score_floor"] == 80
    d = decision("y", need=10, use=0)
    r, = summarize(d)
    assert r["frequency_status"] == "直接未確認" and r["learning_priority"] == "C"
    assert r["points"]["recent"] is r["points"]["older"] is r["score_floor"] is None
    r, = summarize(d, checked_years=list(range(2007, 2027)))
    assert r["trial_priority"] == "C" and r["recent"]["count"] == 0
    assert r["frequency_status"] == "全期間確認" and r["score_floor"] == 10
    assert r["points"]["recent"] == r["points"]["older"] == 0
    d["evidence"].append(evidence(None, "未確認", "年度不明"))
    assert summarize(d, checked_years=list(range(2007, 2027)))[0]["base_priority"] is None


@pytest.mark.parametrize("need,use,level", [(35, 15, "A"), (35, 8, "B"), (25, 15, "B"),
                                           (25, 0, "B"), (10, 15, "B"), (10, 8, "C"), (0, 0, "C")])
def test_provisional_learning_order_does_not_fabricate_exam_counts(need, use, level):
    d = decision("x", need=need, use=use)
    d["evidence"] = [evidence(2022, "関連"), evidence(2025, "未確認"), evidence(2006)]
    r, = summarize(d)
    assert r["learning_priority"] == r["trial_priority"] == level
    assert r["understanding_points"] == need + use and r["priority_basis"] == "理解と応用"
    assert r["frequency_status"] == "直接未確認" and r["base_priority"] is None
    assert priority.sensitivity([r]) == {"45": [], "55": []}
    d["evidence"].append(evidence(2016))
    updated, = summarize(d)
    assert updated["frequency_status"] == "直接確認あり" and updated["priority_basis"] == "出題と理解"
    assert updated["score_floor"] == need + use + 5
    assert updated["points"]["recent"] is None and updated["points"]["older"] == 5
    assert "SABC".index(updated["learning_priority"]) <= "SABC".index(level)


@pytest.mark.parametrize("points,level", [(29, "C"), (30, "B"), (54, "B"),
                                          (55, "A"), (74, "A"), (75, "S")])
def test_grades(points, level):
    assert priority.grade(points) == level


def test_tier_and_personal_history_do_not_change_score():
    r = decision("基準", [2007, 2009, 2012, 2017, 2020, 2022, 2026], need=35)
    for tier in (1, 2, 3):
        row, = summarize(dict(r, tier=tier, correct_rate=tier / 3))
        assert row["tier"] == tier and row["score_floor"] == 100 and row["trial_priority"] == "S"


def test_prerequisite_exception_is_explicit_and_does_not_cascade():
    a, b = decision("a", [2022]), decision("b", [2024])
    p = decision("p", need=35, supports=["a", "b"])
    r, s, low, *_ = summarize(p, decision("s", need=35, supports=["p", "a"]),
                             decision("low", supports=["a", "b"]), b, a)
    assert r["promoted"] and r["base_priority"] is None and r["trial_priority"] == "S"
    assert r["qualified_supports"] == ["a", "b"] and r["recent"]["count"] is None
    assert r["priority_basis"] == "不可欠な前提" and r["frequency_status"] == "直接未確認"
    assert s["qualified_supports"] == ["a"] and s["learning_priority"] == "A"
    assert low["learning_priority"] == "B"
    result, *_ = summarize(decision("c", need=35, supports=["a", "tentative"]),
                           a, decision("tentative", need=35))
    assert result["learning_priority"] == "A" and not result["promoted"]


def test_reject_ambiguous_or_circular_supports():
    a = dict(decision("a", [2017]), existing_ids=["other"])
    for ids in [["a", "other"], ["not-in-file"], ["b"]]:
        with pytest.raises(ValueError):
            summarize(a, decision("b", need=35, supports=ids))
    with pytest.raises(ValueError, match="循環"):
        summarize(decision("x", supports=["y"]), decision("y", supports=["x"]))
    with pytest.raises(ValueError):
        summarize(a, dict(decision("b"), existing_ids=["other"]))
    with pytest.raises(ValueError):
        summarize(a, decision("ａ"))
    b = decision("b", supports=["a"])
    b["assessment"]["supports"][0]["why"] = " "
    with pytest.raises(ValueError):
        summarize(a, b)


def test_unverified_or_invalid_scores_are_rejected():
    for d in [decision("x", need=30), decision("x", use=False),
              dict(decision("x"), trial_priority="A"), dict(decision("x"), rationale=" ")]:
        with pytest.raises(ValueError):
            summarize(d)
    for e in [evidence(None), evidence(2027), evidence(2022, "初見"),
              dict(evidence(2022), why=""), evidence(2022, "関連")]:
        d = decision("x", [2022])
        d["evidence"].append(e)
        with pytest.raises(ValueError):
            summarize(d)


def test_hold_out_and_draft_templates():
    index = dict(subject="構造", sha256="example",
                 rows=[dict(code="01111", page=1), dict(code="02111", page=2)])
    plan = dict(subject="構造", sha256="example", years={"01111": 2019, "02111": 2020},
                decisions=[dict(judgment="比較", item="a", coverage="未出題",
                                sources=["01111"], reserve=["02111"])])
    report, _, held = review.check_plan(index, plan, set())
    assert held == {"02111"} and report["judgments"][0]["years"] == [2019]
    items = {"a": dict(tier=2, principle="比較")}
    template = review.priority_template(plan, index, [], items)
    assert "02111" not in str(template)
    d, = priority.summarize(template, 2026)["decisions"]
    assert d["pending_sources"] == 1 and d["recent"]["count"] is None
    assert d["trial_priority"] is None and d["tier"] == 2 and d["item"] == "a"
    draft = review.priority_template(None, None, [], items)
    assert draft["decisions"][0]["evidence"] == []
    plan["decisions"][0]["sources"].append("02111")
    with pytest.raises(ValueError):
        review.check_plan(index, plan, set())


def test_reserves_across_chapters_and_publications():
    plans = [dict(subject="構造", decisions=[dict(reserve=["05112"])], years={"05112": 2023})]
    row = decision("別の章")
    data = dict(subject="構造", decisions=[row])
    for ref in ("公式 問１１ 肢２", "教材 05112", "掲載コード 05112", "問11 全体"):
        row["evidence"] = [evidence(2023, ref=ref)]
        with pytest.raises(ValueError, match="初見用"):
            priority.check_reserves(data, plans)
    row["evidence"] = [evidence(2022, ref="問11 肢2"), evidence(2023, ref="問11 肢1")]
    priority.check_reserves(data, plans)
    row["evidence"] = [evidence(2023, ref="別媒体")]
    with pytest.raises(ValueError, match="問番号"):
        priority.check_reserves(data, plans)
    row["evidence"][0].update(question=11, choice=2)
    with pytest.raises(ValueError, match="初見用"):
        priority.check_reserves(data, plans)


def test_figure_code_is_a_locator_and_only_the_actual_choice_matches_a_reserve():
    row = decision("図の比較")
    data = dict(subject="構造", decisions=[row])
    source = dict(evidence(2023, ref="例示資料 p.10（問11 肢2）"),
                  figure_code="05111", question=11, choice=2)
    row["evidence"] = [source]
    plan = dict(subject="構造", decisions=[dict(reserve=["05111"])], years={"05111": 2023})
    priority.check_reserves(data, [plan])
    plan = dict(subject="構造", decisions=[dict(reserve=["05112"])], years={"05112": 2023})
    with pytest.raises(ValueError, match="初見用"):
        priority.check_reserves(data, [plan])
    source.update(ref="例示資料 p.10（問11 全体）", choice=None)
    with pytest.raises(ValueError, match="初見用"):
        priority.check_reserves(data, [plan])


@pytest.mark.parametrize("change", [
    {"figure_code": 5111}, {"figure_code": "5111"}, {"figure_code": "05121"},
    {"question": 12}, {"choice": 3}, {"choice": None}, {"ref": "掲載コード 05112"},
])
def test_figure_code_requires_consistent_explicit_location(change):
    source = dict(ref="例示資料 問11 肢2", figure_code="05111", question=11, choice=2)
    with pytest.raises(ValueError, match="図"):
        priority.evidence_location({**source, **change})


@pytest.mark.parametrize("missing", ["question", "choice"])
def test_figure_code_cannot_infer_a_missing_location_from_text(missing):
    source = dict(ref="例示資料 問11 肢2", figure_code="05111", question=11, choice=2)
    del source[missing]
    with pytest.raises(ValueError, match="図"):
        priority.evidence_location(source)


def test_reserves_use_structured_numbers_and_ignore_year_in_title():
    plan = dict(subject="構造", decisions=[dict(reserve=["05112"])], years={"05112": 2023})
    row = decision("比較")
    data = dict(subject="構造", decisions=[row])
    for ref in ("過去問2023 問１１ 肢２", "過去問2023 教材 05112"):
        row["evidence"] = [evidence(2023, ref=ref)]
        with pytest.raises(ValueError, match="初見用"):
            priority.check_reserves(data, [plan])
    # The title's numbers can refer to the book's own exercise.
    row["evidence"] = [dict(evidence(2023, ref="演習 問3 肢1"), question=11, choice=2)]
    with pytest.raises(ValueError, match="初見用"):
        priority.check_reserves(data, [plan])
    row["evidence"][0]["choice"] = 3
    priority.check_reserves(data, [plan])
    for ref in ("公式 問11-3", "問11 肢3 / 2023年度"):
        row["evidence"] = [dict(evidence(2023, ref=ref), question=11, choice=3)]
        priority.check_reserves(data, [plan])


@pytest.mark.parametrize("ref", ["問11 肢1・肢2", "問11 肢1、2", "教材 05111・05112",
                                 "問11 肢1 / 問12 肢1", "問11 肢1、教材 05112"])
def test_combined_evidence_must_be_split_even_with_explicit_fields(ref):
    row = decision("比較")
    row["evidence"] = [dict(evidence(2023, ref=ref), question=11, choice=1)]
    plan = dict(subject="構造", decisions=[dict(reserve=["05112"])], years={"05112": 2023})
    with pytest.raises(ValueError, match="分け"):
        priority.check_reserves(dict(subject="構造", decisions=[row]), [plan])


def test_every_plan_is_checked_against_all_other_plans_even_without_scored_evidence():
    data = dict(subject="構造", decisions=[decision("比較")])
    held = dict(subject="構造", decisions=[dict(reserve=["05112"])], years={"05112": 2023})
    # Two different publications can reference the same exam choice.
    for key in ("sources", "reserve"):
        other = dict(subject="構造", decisions=[{key: ["23112"]}], years={"23112": 2023})
        for plans in ([held, other], [other, held]):
            with pytest.raises(ValueError, match="初見用"):
                priority.check_reserves(data, plans)
        other["years"]["23112"] = 2022
        priority.check_reserves(data, [held, other])
    shared = dict(subject="構造", decisions=[dict(sources=["05113"])] * 2, years={"05113": 2023})
    priority.check_reserves(data, [held, shared])
    unknown = dict(subject="構造", decisions=[dict(sources=["23112"])], years={"23112": None})
    with pytest.raises(ValueError, match="初見用"):
        priority.check_reserves(data, [held, unknown])


def test_backtest_hides_current_and_future_evidence_and_recomputes_promotions():
    data = dict(subject="構造", decisions=[
        decision("a", [2024, 2025, 2026]), decision("b", [2025, 2026]),
        decision("prior", need=35, supports=["a", "b"]),
        decision("other", [2025], need=10, use=0)])
    first, second = priority.evaluate(data, 2026, 2025)
    assert (first["selected"], first["captured"], first["observed"]) == (2, 1, 3)
    assert first["repeat"] == first["repeat_captured"] == 1
    assert first["frequency_only_expected"] == 1.667 and first["provisional_selected"] == 1
    assert second["selected"] == 3 and second["captured"] == 2
    assert second["provisional_selected"] == second["provisional_captured"] == 0
    assert data["decisions"][1]["evidence"][1]["year"] == 2026
    del data["decisions"][1]["assessment"]
    with pytest.raises(ValueError):
        priority.evaluate(data, 2026, 2025)


def test_tied_frequency_comparison_and_sensitivity():
    rows = summarize(decision("a", [2021]), decision("b", [2021], need=10))
    assert priority.frequency_only(rows, {0}, 1) == 0.5
    assert priority.sensitivity(rows) == {
        "45": [], "55": [{"judgment": "a", "from": "A", "to": "B"}]}
    assert rows[0]["trial_priority"] == "A"


def test_documented_example_and_protected_output(tmp_path):
    docs = (SKILL / "references/exam-priority.md").read_text(encoding="utf-8")
    example = re.search(r"\x60{3}yaml\n(.*?)\n\x60{3}", docs, flags=re.S)[1]
    source, target = tmp_path / "priority.yaml", tmp_path / "result.json"
    source.write_text(example, encoding="utf-8")
    command = [sys.executable, priority.__file__, "--input", source, "--out", target,
               "--through", "2026", "--validate-from", "2021"]
    subprocess.run(command, check=True, capture_output=True)
    before = target.read_bytes()
    r, = json.loads(before)["decisions"]
    assert r["score_floor"] == 55 and r["trial_priority"] == "A"
    assert len(r["recent"]["unknown_years"]) == 9
    assert subprocess.run(command, capture_output=True).returncode != 0
    assert target.read_bytes() == before


def test_require_all_reports_missing_assessments_but_allows_incomplete_frequency(tmp_path):
    source, target = tmp_path / "input.json", tmp_path / "result.json"
    d = decision("候補", need=35)
    a = d.pop("assessment")
    command = [sys.executable, priority.__file__, "--input", source, "--out", target,
               "--through", "2026", "--require-all"]
    source.write_text(json.dumps({"subject": "構造", "decisions": [d]}))
    assert subprocess.run(command, capture_output=True).returncode != 0 and not target.exists()
    d["assessment"] = a
    source.write_text(json.dumps({"subject": "構造", "decisions": [d]}))
    subprocess.run(command, check=True, capture_output=True)
    assert json.loads(target.read_bytes())["decisions"][0]["learning_priority"] == "A"
