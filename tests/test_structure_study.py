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


def test_earlier_examples_follow_practice_order_and_include_drawings(study):
    # A correct number can be in the sketch, even when the row text is harmless.
    scope = {"courses": {"初回": ["start"], "追加": ["end"], "苦手別": []},
             "tac": {"cards": {"width": {"title": "壁", "rows": [["風", "側面"]],
                                          "sketch": {"labels": [[1, 2, "幅７ｍ、高さ12.00m"]]}}}}}
    items = {
        "end": {"question": {"prompt": "東西12m、南北7mで風が吹く。", "choices": {"A": "12m", "B": "7m"}}},
        "start": {"question": {"prompt": "面積を求める。", "choices": {"A": "床", "B": "立面"}},
                  "reason": "第12条の図で7m²。"},
    }
    links = {"start": {"width"}}
    assert study.earlier_examples(scope, items, links) == [
        {"earlier": "start", "later": "end", "source": "width", "values": ["12", "7"]}
    ]
    scope["courses"].update(初回=["end"], 追加=["start"])
    assert not study.earlier_examples(scope, items, links)


def test_earlier_examples_keep_the_values_in_separate_questions(study):
    scope = {"courses": {"初回": ["one", "two", "next"], "追加": [], "苦手別": []},
             "tac": {"cards": {}}}
    source = {"question": {"prompt": "梁", "choices": {"A": "上", "B": "下"}}}
    items = {"one": {**source, "reason": "厚さ24mm"}, "two": {**source, "reason": "6mm不足"},
             "next": {"question": {"prompt": "24mm厚", "choices": {"A": "6mm不足", "B": "9mm余る"}}}}
    assert not study.earlier_examples(scope, items, {})
    items["one"]["principle"] = "24mm厚の部材に6mm足りない"
    assert study.earlier_examples(scope, items, links={})[0]["source"] == "解説"
    items["one"].pop("principle")
    items["one"]["display_content"] = {"lesson": {"table": [["24mm", "6mm不足"]]}}
    findings = study.earlier_examples(scope, items, {})
    assert len(findings) == 1 and findings[0]["source"] == "解説"


def test_reference_line_does_not_isolate_japanese_punctuation(study):
    from reference_cards import lines

    assert list(lines("算入できる。次の面", 10)) == ["算入できる。", "次の面"]


def test_chapter_revision_requires_an_explicit_check_and_matching_assets(study, tmp_path, extra_chapters):
    import check_chapter
    from principle_catalog.catalog import display_facets
    from principle_catalog.site import _question_revision

    revision = {"local_revision": True, "subject": "構造", "scope": {"chapter": "timber"}}
    for compare, enabled in [(revision, False), ({}, True)]:
        with pytest.raises(ValueError, match="--rebuild"):
            check_chapter.check_rebuild(compare, enabled, None, "timber", None, {})
    chapter = next(c for c in extra_chapters if c.id == "timber")
    review = tmp_path / "assets" / "review-items.json"
    target = review.parent / "timber-r3"
    target.mkdir(parents=True)
    trial = tmp_path / "trial"
    (trial / "reference").mkdir(parents=True)
    image = trial / "reference" / "side.svg"
    image.write_text("visual from trial")
    items = {p.id: {"itemId": p.id, "revision": _question_revision(p, display_facets(chapter, p))}
             for p in chapter.principles}
    with pytest.raises(ValueError, match="side.svg"):
        check_chapter.check_rebuild(revision, True, trial, "timber", review, items)
    (target / image.name).write_bytes(image.read_bytes())
    check_chapter.check_rebuild(revision, True, trial, "timber", review, items)
    items["structure.timber.embed"]["revision"] = "unknown"
    with pytest.raises(ValueError, match="学習版"):
        check_chapter.check_rebuild(revision, True, trial, "timber", review, items)


def test_shared_references_follow_the_course_not_the_mapping_order(study):
    scope = {"courses": {"追加": ["a"], "苦手別": ["c"], "初回": ["b", "d"]}}
    links = {"a": {"chart"}, "b": {"solo", "chart"}, "c": {"chart"}}
    assert study.shared_references(scope, links) == {"chart": ["b", "a", "c"]}


def test_earlier_choice_phrases_distinguish_the_two_options_and_follow_the_course(study):
    scope = {"courses": {"初回": ["first"], "追加": ["later"], "苦手別": []},
             "tac": {"cards": {"table": {"title": "例", "rows": [["条件", "ピーク風力係数を使う"]]}}}}
    items = {
        "first": {"question": {"prompt": "ひび割れ前の初期剛性、屋根の風圧力を求める。",
                               "choices": {"A": "東", "B": "西"}}},
        "later": {"question": {"prompt": "屋根の風圧力を求める。", "choices": {
            "A": "ひび割れ前の初期剛性、ピーク風力係数を使う", "B": "ひび割れ前の初期剛性、屋根の風圧力を求める"}}},
    }
    links = {"first": {"table"}}
    findings = study.earlier_choice_phrases(scope, items, links)
    assert [(r["earlier"], r["source"], r["later"], r["choice"]) for r in findings] == [
        ("first", "table", "later", "A")]
    items["later"]["question"]["choices"]["B"] = "屋根の風圧力を求める"
    assert any(r["source"] == "設問" for r in study.earlier_choice_phrases(scope, items, links))
    scope["courses"].update(初回=["later"], 追加=["first"])
    assert not study.earlier_choice_phrases(scope, items, links)


def test_comparison_rows_show_actual_evidence_and_shared_values_for_each_exercise(study, example):
    scope, _, record, extra = example
    record["choices"] = ["積雪0.35Sと0を比べる", "積雪０．３５０Ｓで代表"]
    extra["recall"].update(A="1,800N/m²", B="1800.0N/m²")
    direct, recall = study.comparison_rows(scope)
    assert direct["rows"] == [["正", "長くなる"]] and direct["common_values"] == ["0.35"]
    assert recall["rows"] == [["ゼロ", "同じ"]] and recall["common_values"] == ["1800"]
    assert recall["prompt"] == extra["recall"]["question"]


def test_reference_line_keeps_thousands_and_unit_exponents_together(study):
    from reference_cards import lines

    assert list(lines("通常は2,900N/m²", 12)) == ["通常は", "2,900N/m²"]
    assert list(lines("係数V₀²", 6)) == ["係数", "V₀²"]

    assert list(lines("2階500m²・平家3,000m²", 20)) == ["2階500m²・平家", "3,000m²"]


def test_earlier_examples_and_phrases_include_recalls_at_the_host_question(study):
    scope = {
        "courses": {"初回": ["host"], "追加": ["next"], "苦手別": []},
        "decisions": {"limit": {"explained_by": "host"}},
        "tac": {"cards": {}, "articles": {"388": {"topics": [
            {"coverage": "直接"},
            {"coverage": "補足", "item": "limit", "recall": {
                "question": "長期の上限は？", "A": "215", "B": "195",
                "reason": "SD345の主筋には径の上限を当てる",
            }},
        ]}}},
    }
    items = {
        "host": {"question": {"prompt": "鉄筋の種類", "choices": {"A": "甲", "B": "乙"}}},
        "next": {"question": {"prompt": "SD345", "choices": {
            "A": "主筋には径の上限を当てると215", "B": "鋼種だけで決まる"}}},
    }
    for check in (study.earlier_examples, study.earlier_choice_phrases):
        finding, = check(scope, items, {})
        assert (finding["earlier"], finding["later"], finding["source"]) == (
            "host", "next", "暗記チェック 388-2")
    scope["courses"].update(初回=["next"], 追加=["host"])
    assert not study.earlier_examples(scope, items, {})
    assert not study.earlier_choice_phrases(scope, items, {})


def test_lesson_base_compares_issued_version_and_both_choices(study, tmp_path, monkeypatch):
    import json
    import check_chapter

    base = tmp_path / "review-items.json"
    row = {"chapter": "planning", "number": "K5-R3 Q001", "questionId": "q", "itemId": "item", "revision": "current"}
    base.write_text(json.dumps([row]))
    question = '<p class="practice-question-text">いつ</p><figure>図1</figure><ul class="binary-choices">初期・最大時</ul>'
    monkeypatch.setattr(check_chapter, "check_pages", lambda *args: {"q": question + "以前の解説"})

    def check(card, **changes):
        return check_chapter.check_lesson_base(base, "planning", {}, {}, {"q": {**row, **changes}}, {"q": card})

    assert check(question + "新しい解説") == {"item": "current"}
    for changed in ({"revision": "previous"}, {"number": "K5-R2 Q001"}, {"itemId": "other"}):
        with pytest.raises(ValueError, match="学習版"):
            check(question, **changed)
    for field in ("いつ", "図1", "初期", "最大時"):
        with pytest.raises(ValueError, match="設問図"):
            check(question.replace(field, "変更"))


def test_lesson_mapping_requires_same_edition_and_exact_content(study, tmp_path, extra_chapters, monkeypatch):
    from dataclasses import replace

    import check_chapter
    from principle_catalog import chapters
    from principle_catalog.catalog import display_facets
    from principle_catalog.models import ReviewRevision
    from principle_catalog.site import _content_revision

    chapter = next(c for c in extra_chapters if c.id == "planning")
    first = chapter.principles[0]
    content = _content_revision(first, display_facets(chapter, first))
    prior = "1" * 64
    change = replace(first, review_revision=ReviewRevision(content=content, revision=prior))
    active = replace(chapter, principles=(change, *chapter.principles[1:]))
    underlying = chapters._load_chapter

    def load(path, schema):
        if path == Path("data/principles/chapters/planning.yaml"):
            return active
        return underlying(path, schema)

    monkeypatch.setattr(chapters, "_load_chapter", load)
    items = {p.id: {"itemId": p.id, "revision": p.review_revision.revision if p.review_revision else
                    _content_revision(p, display_facets(active, p))} for p in active.principles}
    baseline = {k: p["revision"] for k, p in items.items()}
    comparison = {"local_revision": True, "subject": "構造", "scope": {"chapter": "planning"}}
    args = (comparison, True, tmp_path, chapter.id, tmp_path / "review-items.json", items)
    check_chapter.check_rebuild(*args, baseline)
    for old in (None, {**baseline, first.id: "unrelated"}):
        with pytest.raises(ValueError, match="学習版"):
            check_chapter.check_rebuild(*args, old)
    changed = replace(change, review_revision=ReviewRevision(content="2" * 64, revision=prior))
    active = replace(active, principles=(changed, *active.principles[1:]))
    with pytest.raises(ValueError, match="学習版"):
        check_chapter.check_rebuild(*args, baseline)
