"""架空の章で、出題・補足・TACの画像と実際の登録先を別々に検査する。"""
from pathlib import Path

import pytest


@pytest.fixture
def study(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / ".agents/skills/architect-questions/scripts"))
    import structure_study

    monkeypatch.setattr(structure_study, "checklist", lambda: {"1": "123", "2": None})
    return structure_study


@pytest.fixture
def example(study):
    items = {"one": {"question": {"prompt": "どちらか", "choices": {"A": "増す", "B": "減る"}},
                     "display_content": {"lesson": {"more": "境界では同じ。"}}},
             "two": {"prerequisites": ["one"]}}
    record = {"point": "長さの伸縮", "why": "方向を選べる", "coverage": "直接", "item": "one",
              "prompt": "どちらか", "choices": ["増す", "減る"], "image": "size", "evidence": "長くなる"}
    extra = {"point": "等号の条件", "why": "両肢で同じ値", "coverage": "補足", "item": "other",
             "excerpt": "境界では同じ。", "image": "size", "evidence": "同じ",
             "recall": {"question": "境界では？", "A": "同じ", "B": "違う", "answer": "A", "reason": "両式が一致"}}
    scope = {"decisions": {"one": {"reason": "判断が必要"}, "two": {"reason": "例外を適用"},
                           "other": {"important": False, "direct_years": [], "explained_by": "one",
                                     "reason": "同じ表に置く", "excerpt": "境界では同じ。"}},
             "courses": {"初回": ["one"], "追加": ["two"], "苦手別": []},
             "tac": {"index": study.INDEX, "checked": "2026-12-30",
                     "articles": {"1": {"article": "123", "topics": [record, extra]},
                                  "2": {"article": None, "outside": "工事中"}},
                     "cards": {"size": {"title": "増減", "source": "架空例 P2",
                                        "rows": [["正", "長くなる"], ["ゼロ", "同じ"]]}}}}
    return scope, items, record, extra


def test_inventory_stays_in_structure_and_detects_missing_links(study):
    page = """<div class="article-body-inner">■構造設計
    <div><a href="http://kentikushi-blog.tac-school.co.jp/archives/123.html">No.１<span> 試験</span></a></div>
    No.２　工事中■施工計画 No.３</div>"""
    assert study.inventory(page) == study.checklist()
    with pytest.raises(ValueError, match="未掲載理由"):
        study.inventory(page.replace("工事中", ""))
    with pytest.raises(ValueError, match="境界"):
        study.inventory(page.replace("■施工計画", ""))


def test_normal_course_and_supplement_have_separate_evidence(study, example):
    scope, items, _, _ = example
    assert study.verify_courses(scope, items) == {"初回": 1, "追加": 1, "苦手別": 0}
    study.verify_supplement(scope, "other", items, False)
    totals, linked = study.check_memory(scope, items)
    assert linked == {"one": {"size"}}
    assert totals == {"比較記事": 1, "直接": 1, "補足": 1, "参考画像": 1, "画像付き設問": 1, "未掲載": 1}
    scope["courses"]["初回"] = ["two", "one"]
    with pytest.raises(ValueError, match="重複"):
        study.verify_courses(scope, items)
    scope["courses"]["追加"] = []
    with pytest.raises(ValueError, match="前提"):
        study.verify_courses(scope, items)


@pytest.mark.parametrize(("edit", "why"), [
    (lambda s, d, x: s["tac"]["articles"].pop("2"), "未確認"),
    (lambda s, d, x: s["tac"]["articles"]["1"].update(article="456"), "記事URL"),
    (lambda s, d, x: d.update(choices=["同じ", "減る"]), "両肢"),
    (lambda s, d, x: d.update(image="other"), "参考画像"),
    (lambda s, d, x: x.update(evidence="長さの伸縮"), "画像内"),
    (lambda s, d, x: x.update(excerpt="解説にない"), "解説"),
    (lambda s, d, x: x.update(coverage="直接"), "直接出題先"),
    (lambda s, d, x: x.pop("recall"), "暗記チェック"),
    (lambda s, d, x: d.update(coverage="章外"), "章外"),
])
def test_incomplete_tac_review_is_rejected(study, example, edit, why):
    scope, items, direct, extra = example
    edit(scope, direct, extra)
    with pytest.raises(ValueError, match=why):
        study.check_memory(scope, items)


@pytest.mark.parametrize("data", [{"direct_years": [2008]}, {"important": True}, {"explained_by": "elsewhere"},
                                  {"excerpt": "欠落"}, {"explained_by": "章末", "heading": "公開時は不可"}])
def test_cannot_hide_required_or_unreachable_decision(study, example, data):
    scope, items, _, _ = example
    scope["decisions"]["other"].update(data)
    with pytest.raises(ValueError):
        study.verify_supplement(scope, "other", items, False)


def test_verify_each_image_with_stored_row(study, example):
    scope, items, _, _ = example
    audit = {"参考画像監査": {}}
    with pytest.raises(ValueError, match="設問ごと"):
        study.check_memory(scope, items, audit)
    image = {"画像URL": "https://example.com/f.png", "出典URL": "https://example.com/page",
             "着目点": "条件と境界", "条件と単位": "長さを比較", "表示と拡大": "320pxで確認", "判定": "確認待ち"}
    audit["参考画像監査"]["one"] = {"size": image}
    with pytest.raises(ValueError, match="未完了"):
        study.check_memory(scope, items, audit)
    image["判定"] = "合格"
    study.check_memory(scope, items, audit)
    comparison = {"candidate_ids": {"K1": "one"}}
    row = [""] * 24
    row[12] = "K1"
    row[20:23] = [image[k] for k in ["画像URL", "出典URL", "着目点"]]
    study.verify_sheet_images(comparison, audit, [[], row])
    row[20] = "https://example.com/different.png"
    with pytest.raises(ValueError, match="R〜W"):
        study.verify_sheet_images(comparison, audit, [[], row])


def test_local_image_is_an_accessible_asset(study, example):
    from reference_cards import comparison_svg, image_block

    card = example[0]["tac"]["cards"]["size"]
    card["title"] = "値 < 境界"
    assert "値 &lt; 境界" in comparison_svg(card)
    block = image_block("size", card)
    assert "data:image/svg+xml;base64," in block and "長くなる" in block and "参考画像を拡大" in block
