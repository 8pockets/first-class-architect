"""新章の試作と掲載照合。教材、個人の学習記録、本番サービスは使わない。"""
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
import unicodedata

import pytest
import yaml

from principle_catalog.catalog import _load_yaml


pytestmark = pytest.mark.fixed_catalog


SCRIPTS = Path(__file__).resolve().parents[1] / ".agents/skills/architect-questions/scripts"
BASE = "https://example.invalid/"
resolve_pdf = runpy.run_path(str(SCRIPTS / "index_material.py"))["resolve_pdf"]
stage = runpy.run_path(str(SCRIPTS / "review.py"))["stage"]
checks = runpy.run_path(str(SCRIPTS / "check_chapter.py"))


def test_resolve_material_by_name_or_explicit_path(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.chdir(tmp_path)
    folder = tmp_path / "Documents/一級建築士勉強教材/合格ロケット_2026.py/download.py/構造/項目別ファイル_文章問題"
    folder.mkdir(parents=True)
    name = "98_テストページ.pdf"
    source = folder / unicodedata.normalize("NFD", name)
    source.touch()
    construction = folder.parent.parent / "施工" / "項目別ファイル"
    construction.mkdir(parents=True)
    (construction / "01_施工計画.pdf").touch()
    assert resolve_pdf("01_施工計画.pdf").parent == construction
    assert resolve_pdf(name).samefile(source)
    with pytest.raises(ValueError, match="見つかりません"):
        resolve_pdf("./" + name)
    other = tmp_path / name
    other.touch()
    with pytest.raises(ValueError, match="複数"):
        resolve_pdf(name)
    assert resolve_pdf(str(other)).samefile(other)
    with pytest.raises(ValueError, match="ありません"):
        resolve_pdf("別の資料.pdf")


@pytest.mark.parametrize(("info", "status", "pages"), [
    ("Pages:    1", 0, 1), ("Title: 仮章\nPages: 42\nPage size: A4", 0, 42),
    ("Pages: 0", 0, None), ("Pages: unknown", 0, None), ("Page size: A4", 0, None), ("Pages: 1", 1, None),
])
def test_inspect_pdf_command(tmp_path, monkeypatch, info, status, pages):
    # CI に Poppler がなくても、PDFの破損とページ数の解析失敗を別々に再現する。
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("PATH", str(tmp_path) + os.pathsep + os.environ["PATH"])
    monkeypatch.setenv("INFO", info)
    pdf = tmp_path / "98_確認 用.pdf"
    pdf.write_bytes(b"%PDF-1.4\nexample")
    tool = tmp_path / "pdfinfo"
    tool.write_text('#!/bin/sh\n[ "$LC_ALL" = C ] && [ -f "$1" ] || exit 2\necho "$INFO"\n'
                    f'exit {status}\n')
    tool.chmod(0o755)
    run = subprocess.run([sys.executable, str(SCRIPTS / "index_material.py"), pdf.name, "--inspect"],
                         cwd=tmp_path, text=True, capture_output=True)
    if pages is None:
        assert run.returncode != 0 and not run.stdout
    else:
        assert run.returncode == 0, run.stderr
        assert json.loads(run.stdout) == dict(material=pdf.name, path=str(pdf.resolve()),
                                              page_count=pages,
                                              sha256=hashlib.sha256(pdf.read_bytes()).hexdigest())


def example_chapter():
    rc = yaml.safe_load(Path("data/principles/chapters/rc.yaml").read_text())
    section = rc["sections"][0]
    by_id = {item["id"]: item for item in section["principles"]}
    first, second = by_id["beam-flexure-shear"], by_id["beam-shear-reserve"]
    second.update(number=2, tier=1)
    second["prerequisites"] = [first["id"]]
    for item in (first, second):
        item["display_content"]["lesson"].pop("related", None)
    return dict(version=1, id="test-topic", title="動作検証用の仮章", order=90, question_edition="K98-R1",
                sections=[{**section, "principles": [first, second]}])


@pytest.fixture
def draft():
    return example_chapter()


def test_full_chapter_draft_is_isolated_and_reviewable(tmp_path, draft):
    source, out = tmp_path / "draft.yaml", tmp_path / "out"
    source.write_text(yaml.safe_dump(draft, allow_unicode=True))
    target = Path("data/principles/chapters/test-topic.yaml")
    assert not target.exists()
    subprocess.run([sys.executable, str(SCRIPTS / "review.py"), "--repo", str(Path.cwd()),
                    "--draft", str(source), "--out", str(out)], check=True)
    assert not target.exists()
    assert _load_yaml(out / "draft.yaml") == draft
    result = json.loads((out / "export.json").read_text())
    assert len(result["headers"]) == 24
    assert [row[0] for row in result["rows"]] == ["K98-R1 Q001", "K98-R1 Q002"]
    assert result["prerequisites"]["TEST-TOPIC-K98-BEAM-SHEAR-RESERVE"] == ["K98-R1 Q001"]
    report = json.loads((out / "report.json").read_text())
    assert report["trial"]["total"] == 2
    assert report["overlap"] == [] and report["chapters"] == {}
    assert json.loads((out / "comparison.json").read_text())["prior"] == {}
    blind = (out / "questions.md").read_text()
    preview = (out / "author-preview.html").read_text()
    priorities = yaml.safe_load((out / "priority.yaml").read_text())
    assert len(priorities["decisions"]) == 2
    for row in result["rows"]:
        assert row[4] in blind and row[4] in preview
        assert row[0] in (out / "answer-checks.md").read_text()
        assert row[0] in (out / "lesson-checks.md").read_text()
        assert result["learning_ids"][row[12]] in preview
    assert "<span>正解</span>" in preview and "正解" not in blind


def test_new_chapter_cannot_overwrite_existing_data_or_use_partial_input(tmp_path, monkeypatch, draft):
    monkeypatch.chdir(tmp_path)
    target = Path("data/principles/chapters/test-topic.yaml")
    target.parent.mkdir(parents=True)
    with pytest.raises(ValueError, match="新章"):
        stage({k: draft[k] for k in ("id", "question_edition", "sections")}, None, set(), _load_yaml)
    with pytest.raises(ValueError, match="連続"):
        draft["sections"][0]["principles"][1]["number"] = 3
        stage(draft, None, set(), _load_yaml)
    assert not target.exists()
    original = yaml.safe_dump(draft, allow_unicode=True)
    target.write_text(original)
    with pytest.raises(ValueError, match="既存章"):
        stage(draft, None, set(), _load_yaml)
    assert target.read_text() == original


def test_new_chapter_cannot_reuse_existing_short_sheet_title(tmp_path, draft):
    draft["title"] = "ＲＣ造"
    source, out = tmp_path / "draft.yaml", tmp_path / "out"
    source.write_text(yaml.safe_dump(draft, allow_unicode=True))
    run = subprocess.run([sys.executable, str(SCRIPTS / "review.py"), "--repo", str(Path.cwd()),
                          "--draft", str(source), "--out", str(out)], capture_output=True, text=True)
    assert run.returncode != 0 and "同名の章" in run.stderr
    assert not out.exists()


@pytest.fixture
def issued():
    from principle_catalog.question_sheet import QUESTION_SHEET_HEADERS

    export = dict(headers=list(QUESTION_SHEET_HEADERS), rows=[], priorities={}, prerequisites={},
                  introduction_order={}, learning_ids={})
    reviews, sheet = [], [export["headers"]]
    for i in (1, 2):
        key, item = f"TEST-K98-ITEM-{i}", f"structure.test.item-{i}"
        number = f"K98-R1 Q00{i}"
        row = [number, "仮章", "小項目", "骨格", f"設問{i}", "甲", "乙", "A", "解説", "出典", "",
               f"{BASE}chapters/test/#{item}", key]
        export["rows"].append(row)
        export["priorities"][key] = {"rank": "B", "note": "判定の根拠"}
        export["prerequisites"][key] = [] if i == 1 else ["K98-R1 Q001"]
        export["introduction_order"][key] = i
        export["learning_ids"][key] = item
        reviews.append(dict(chapter="test", title="仮章", sectionTitle="小項目", number=number,
                            itemId=item, questionId=key, prompt=row[4], anchor=item, revision=f"v{i}"))
        sheet.insert(1, [*row, "", "B", "" if i == 1 else "Q001", i, *([""] * 6), item])
    return export, reviews, sheet


@pytest.fixture(scope="module")
def built_chapter(tmp_path_factory):
    root = tmp_path_factory.mktemp("new-chapter")
    trial = root / "trial"
    draft = example_chapter()
    # Card order and the computed learning order deliberately differ.
    draft["sections"][0]["principles"].reverse()
    pdf = root / "98_仮章.pdf"
    pdf.write_bytes(b"sample")
    for tool, line in (("pdfinfo", "Pages: 2"), ("pdftotext", "05141 1 仮章")):
        program = root / tool
        program.write_text(f"#!/bin/sh\necho '{line}'\n")
        program.chmod(0o755)
    for item in draft["sections"][0]["principles"]:
        item["sources"] = [dict(kind="study_material", title=pdf.name, locator="PDF P2（問題コード 05141）",
                                supports=["statement", "conditions", "explanation"])]
        item["question"]["prompt"] = "試験用の架構を考える。" + item["question"]["prompt"]
    source = root / "input.yaml"
    source.write_text(yaml.safe_dump(draft, allow_unicode=True))
    candidates = {p["id"]: f'判断例 {p["principle"]}' for p in draft["sections"][0]["principles"]}
    candidates["variant"] = "試算値だけを変える"
    scope = dict(chapter=draft["id"], material=pdf.name, sha256=hashlib.sha256(pdf.read_bytes()).hexdigest(),
                 page_count=2, table=[2, 2], primary=[dict(code="05141", page=2)], notes={1: "表紙"},
                 decisions={k: dict(judgment=v, pages=[2], codes=["05141"]) for k, v in candidates.items()})
    scope["decisions"]["variant"].update(also_tested_by=next(iter(candidates)), reason="同じ判断を繰り返す")
    for entry in scope["decisions"].values():
        entry.setdefault("reason", "この条件の違いを単独で確認する")
    inventory = json.loads((SCRIPTS.parent / "assets/tac-structure.json").read_text())
    scope.update(courses={"初回": list(reversed(list(candidates)[:-1])), "追加": [], "苦手別": []},
                 glossary={"beam-flexure-shear": "試作用の説明 <補足>"},
                 tac={"index": "http://kentikushi-blog.tac-school.co.jp/archives/49269464.html",
                      "checked": "2026-12-30", "cards": {},
                      "articles": {n: {"article": a, "outside": "架空のテスト教材につき対象外"}
                                   for n, a in inventory.items()}})
    (root / "scope.yaml").write_text(yaml.safe_dump(scope))
    (root / "candidates.yaml").write_text(yaml.safe_dump({"章ID": draft["id"], "候補": candidates}))
    subprocess.run([sys.executable, str(SCRIPTS / "review.py"), "--repo", str(Path.cwd()),
                    "--candidates", str(root / "candidates.yaml"),
                    "--scope", str(root / "scope.yaml"), "--material", str(pdf),
                    "--draft", str(source), "--out", str(trial)], check=True,
                   env={**os.environ, "PATH": str(root) + os.pathsep + os.environ["PATH"]})
    for name in ("data/principles", "principle_catalog"):
        shutil.copytree(name, root / name, ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copy("data/public_progress.yaml", root / "data")
    shutil.copy(source, root / "data/principles/chapters/test-topic.yaml")
    ids = json.loads((trial / "export.json").read_text())["learning_ids"]
    plan = dict(edition="K98-R1", source_title=pdf.name, last_page=2, notes=[], recalls=[],
                glossary={f"structure.test-topic.{k}": v for k, v in scope["glossary"].items()},
                units=[dict(course="初回", title="架構", items=list(reversed(ids.values())))])
    dest = root / "data/principles/chapters/learning-plans/test-topic/learning-plan.yaml"
    dest.parent.mkdir(parents=True)
    dest.write_text(yaml.safe_dump(plan))
    survey = _load_yaml(trial / "priority.yaml")
    assert all(d["judgment"] == candidates[d["item"]] for d in survey["decisions"])
    survey["checked_years"] = list(range(2007, 2027))
    for decision in survey["decisions"]:
        decision.update(necessity="前提", application="応用", rationale="根拠",
                        additional_review={"search_pattern": "別章の類題", "summary": "支持条件が異なる"},
                        assessment={"necessity": 25, "application": 15})
    (trial / "priority.yaml").write_text(yaml.safe_dump(survey))
    subprocess.run([sys.executable, str(SCRIPTS / "priority.py"), "--input", str(trial / "priority.yaml"),
                    "--through", "2026", "--require-all", "--validate-from", "2018",
                    "--out", str(trial / "priority.json")], check=True)
    scores = {item: dict(rank="B", basis="出題と理解", direct=False) for item in ids.values()}
    (root / "data/principles/learning-priorities/test-topic.yaml").write_text(yaml.safe_dump(scores))
    cli = [sys.executable, "-m", "principle_catalog"]
    subprocess.run([*cli, "build", "--target", "workers", "--base-url", BASE], cwd=root, check=True)
    export = json.loads(subprocess.check_output([*cli, "export-question-sheet", "--chapter", "test-topic",
                                                 "--base-url", BASE], cwd=root))
    (root / "export.json").write_text(json.dumps(export))
    sheet = [export["headers"]]
    answers = (trial / "answer-checks.md").read_text()
    lessons = (trial / "lesson-checks.md").read_text()
    for row in export["rows"]:
        number, key = row[0], row[12]
        deps = "、".join(ref.split()[-1] for ref in export["prerequisites"][key])
        sheet.insert(1, [*row, "", "B", deps, export["introduction_order"][key], *([""] * 6), ids[key]])
        # Fixtures only. Fill the genuine blank templates for this two-question test chapter.
        answers = answers.replace(f"| {number} |" + "  |" * 5,
                                  f"| {number} | 条件 | 理由A | 理由B | 境界 | 採用 {row[7]} 仮資料 |")
        observations = "".join(f" ○ {number}のテスト所見{i} |" for i in range(8))
        lessons = lessons.replace(f"| {number} |" + "  |" * 8, f"| {number} |" + observations)
        lessons = lessons.replace(f"| {number} |" + "  |" * 5, f"| {number} | 疑問 | 理由 | 条件 | 出典 | |")
    (trial / "answer-checks.md").write_text(answers)
    (trial / "lesson-checks.md").write_text(lessons)
    selection = _load_yaml(trial / "selection.yaml")
    selection.update(教材範囲="試験データ全3件", 前10年度="模擬資料を確認",
                     直近10年度={year: f"模擬資料{year}年" for year in range(2017, 2027)})
    selection["出題計画"] = dict.fromkeys(selection["出題計画"], "初見候補なし")
    selection["その他"]["試算値だけを変える"].update(
        重要=False, 扱い="統合", 参照先=next(iter(selection["採用"])), 理由="同じ判断を繰り返す")
    for role, audit in selection["監査"].items():
        audit.update(方法="自己点検", 理由="テスト用の仮章", 判定="合格", 所見=f"{role}のテスト")
    for key, notes in selection["採用"].items():
        notes.update(一つの判断と反例="梁の断面を固定", 見出しと先行解説="架構だけでは選べない",
                     **{"図の向き・軸・単位": "梁の両端の比較"})
        notes.update(採用根拠="独立した判断", 失う判断=key, 代替できない理由="判断が逆転",
                     初見での応用="他の架構", 学習時間を使う理由="取り違えを防ぐ",
                     比較={other: f"{key}と{other}の仮の条件差" for other in notes["比較"]})
    (trial / "selection.yaml").write_text(yaml.safe_dump(selection, allow_unicode=True))
    subprocess.run([sys.executable, str(SCRIPTS / "selection.py"), str(trial)], check=True)
    (root / "sheet.json").write_text(json.dumps({"values": sheet}))
    return root


@pytest.fixture
def release(built_chapter, tmp_path):
    build = built_chapter / "_site-worker"
    for name in ("index.html", "assets/review-items.json", "chapters/test-topic/index.html"):
        target = tmp_path / "published" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(build / name, target)
    for chapter in json.loads((built_chapter / "trial/comparison.json").read_text())["prior"]:
        peer = Path("chapters") / chapter / "index.html"
        (tmp_path / "published" / peer).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(build / peer, tmp_path / "published" / peer)
    shutil.copytree(built_chapter / "trial", tmp_path / "trial")
    for directory in ("chapters", "learning-priorities"):
        path = Path("data/principles") / directory / "test-topic.yaml"
        (tmp_path / path.parent).mkdir(parents=True)
        shutil.copy(built_chapter / path, tmp_path / path)
    (tmp_path / "principle_catalog").symlink_to(built_chapter / "principle_catalog", target_is_directory=True)
    return [sys.executable, str(SCRIPTS / "check_chapter.py"), "--chapter", "test-topic", "--base-url", BASE,
            "--trial", "trial", "--export", str(built_chapter / "export.json"),
            "--reviews", str(build / "assets/review-items.json"), "--sheet", str(built_chapter / "sheet.json"),
            "--published", "published/assets/review-items.json"]


def test_reconcile_reordered_sheet_and_detect_stale_release(tmp_path, release):
    assert json.loads(subprocess.check_output(release, cwd=tmp_path)) == {
        "chapter": "test-topic", "build": 2, "sheet_values": 2, "published_items": 2}
    path = tmp_path / "published/assets/review-items.json"
    reviews = json.loads(path.read_text())
    next(r for r in reviews if r["chapter"] == "test-topic")["revision"] = "stale"
    path.write_text(json.dumps(reviews))
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and "配信された章" in result.stderr


def test_retrial_keeps_dropped_candidates_and_allows_new_ones(tmp_path, built_chapter):
    previous = built_chapter / "trial"
    original = _load_yaml(built_chapter / "candidates.yaml")
    path = tmp_path / "candidates.yaml"
    draft = _load_yaml(previous / "draft.yaml")
    removed = draft["sections"][0]["principles"].pop(0)
    assert removed["number"] == 2
    source = tmp_path / "draft.yaml"
    source.write_text(yaml.safe_dump(draft, allow_unicode=True))
    out = tmp_path / "new"
    cmd = [sys.executable, str(SCRIPTS / "review.py"), "--repo", str(Path.cwd()), "--previous-trial", str(previous),
           "--candidates", str(path), "--draft", str(source), "--out", str(out)]
    original["候補"]["extra"] = "適用除外の例外"
    removed_label = original["候補"].pop(removed["id"])
    path.write_text(yaml.safe_dump(original))
    result = subprocess.run(cmd, capture_output=True, text=True)
    assert result.returncode != 0 and "元の候補ID" in result.stderr and not out.exists()
    original["候補"][removed["id"]] = removed_label
    path.write_text(yaml.safe_dump(original))
    subprocess.run(cmd, check=True)
    audit = _load_yaml(out / "selection.yaml")
    assert audit["候補総数"] == 4 and len(audit["採用"]) == 1
    assert audit["その他"][removed_label]["候補ID"] == removed["id"]
    assert audit["その他"]["適用除外の例外"]["候補ID"] == "extra"


@pytest.mark.parametrize("change", ["choice", "figure", "revision"])
def test_other_structure_chapter_drift_does_not_invalidate_comparison(tmp_path, release, change):
    site = tmp_path / "published"
    if change == "revision":
        path = site / "assets/review-items.json"
        manifest = json.loads(path.read_text())
        next(r for r in manifest if r["chapter"] == "rc")["revision"] = "stale"
        path.write_text(json.dumps(manifest))
    else:
        path = site / "chapters/rc/index.html"
        marker = '<span class="choice-text">' if change == "choice" else '<ul class="binary-choices">'
        new = marker + "別条件" if change == "choice" else '<figure>変更</figure>' + marker
        assert not path.exists()
        path.parent.mkdir(parents=True)
        html = (Path(release[release.index("--reviews") + 1]).parents[1] / "chapters/rc/index.html").read_text()
        assert marker in html
        path.write_text(html.replace(marker, new, 1))
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    # The exact same checks must run on the build before saving to Sheets.
    command = release[:release.index("--sheet")]
    command[command.index("--reviews") + 1] = "published/assets/review-items.json"
    result = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr


def test_rejects_duplicate_yaml_key_in_both_gates(tmp_path, release):
    path = tmp_path / "trial/selection.yaml"
    path.write_text("その他:\n  必須の例外: {重要: true, 扱い: 保留}\n" + path.read_text())
    for command in ([sys.executable, str(SCRIPTS / "selection.py"), "trial"], release):
        result = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True)
        assert result.returncode != 0 and "selection.yaml" in result.stderr and "Traceback" not in result.stderr


def test_other_chapter_reserve_in_actual_citation_stops_both_gates(tmp_path, release):
    trial = tmp_path / "trial"
    path = trial / "selection.yaml"
    selection = _load_yaml(path)
    assert "05141" in (trial / "draft.yaml").read_text()
    plan = dict(subject="構造", years={"05141": 2023}, decisions=[dict(reserve=["05141"])])
    selection["初見照合用の所在表"] = ["reserved.yaml"]
    (trial / "reserved.yaml").write_text(yaml.safe_dump(plan))
    path.write_text(yaml.safe_dump(selection))
    for command in ([sys.executable, str(SCRIPTS / "selection.py"), "trial"], release):
        result = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True)
        assert result.returncode != 0 and "初見用" in result.stderr and "05141" in result.stderr


@pytest.mark.parametrize(("field", "value"), [
    ("correct-choice", None), ("learning-priority", "A"), ("prerequisites", ""),
    ("coverage-tier", "2"), ("introduction-order", "2"),
])
def test_rejects_stale_card_even_if_manifest_matches(tmp_path, release, field, value):
    path = tmp_path / "published/chapters/test-topic/index.html"
    html = path.read_text()
    old = re.search(f'data-{field}="([^"]*)"', html)[1]
    if value is None:
        value = "A" if old == "B" else "B"
    assert value != old
    path.write_text(html.replace(f'data-{field}="{old}"', f'data-{field}="{value}"', 1))
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and f"data-{field}" in result.stderr


def test_rejects_stale_home_even_if_cards_match(tmp_path, release):
    path = tmp_path / "published/index.html"
    html = path.read_text()
    index = html.index('"test-topic":[')
    path.write_text(html[:index] + html[index:].replace('"learningPriority":"B"', '"learningPriority":"A"', 1))
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and "TOP学習データ" in result.stderr


@pytest.mark.parametrize("element", ["practice-question-text", "choice-text", "answer-key", "answer-content"])
def test_rejects_stale_card_body_with_unchanged_attributes(tmp_path, release, element):
    path = tmp_path / "published/chapters/test-topic/index.html"
    html = path.read_text()
    tag = f'class="{element}">'
    assert tag in html
    path.write_text(html.replace(tag, tag + "別の内容", 1))
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and "配信カード本文" in result.stderr


@pytest.mark.parametrize(("file", "error"), [
    ("data/principles/chapters/test-topic.yaml", "正式YAML"),
    ("data/principles/learning-priorities/test-topic.yaml", "優先度YAML"),
    ("trial/priority.yaml", "再集計"),
    ("trial/answer-checks.md", "再判定"),
    ("trial/lesson-checks.md", "解説監査"),
    ("trial/export.json", "試作物"),
    ("trial/questions.md", "試作物"),
    ("trial/author-preview.html", "試作物"),
    ("trial/comparison.json", "試作物"),
])
def test_rejects_changes_after_review(tmp_path, release, file, error):
    path = tmp_path / file
    if "learning-priorities" in file:
        path.write_text(path.read_text().replace("rank: B", "rank: C"))
    elif file == "trial/priority.yaml":
        path.write_text(path.read_text().replace("necessity: 25", "necessity: 10"))
    elif file.endswith(".yaml"):
        chapter = _load_yaml(path)
        question = chapter["sections"][0]["principles"][0]["question"]
        question["correct"] = "B" if question["correct"] == "A" else "A"
        path.write_text(yaml.safe_dump(chapter))
    elif "checks.md" in file:
        path.write_text(path.read_text().replace("採用 ", "保留 ").replace("○ ", "× "))
    else:
        path.write_text(path.read_text() + "変更")
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and error in result.stderr


@pytest.mark.parametrize("failure", ["validate", "pytest", "build", "export-question-sheet",
                                     "assets/review-items.json", "/index.html", "/chapters/test-topic/"])
def test_release_commands_stop_on_failure_even_with_old_files(tmp_path, failure):
    guide = (SCRIPTS.parent / "references/chapter-release.md").read_text()
    blocks = re.findall(r"```sh\n(.*?)```", guide, re.S)
    download = "/" in failure
    block, = [b for b in blocks if ("curl " if download else "python -m pytest") in b]
    (tmp_path / "published.json").write_text("[]")
    stub = """
    uv() {
        echo "$*"
        case "$*" in *"$FAIL"*) return 42 ;; esac
    }
    curl() {
        echo "$*"
        case "$*" in *"$FAIL"*) return 42 ;; esac
    }
    """
    result = subprocess.run(["sh", "-c", stub + block], cwd=tmp_path, text=True, capture_output=True,
                            env={**os.environ, "WORK": str(tmp_path), "BASE": BASE, "SKILL": str(SCRIPTS.parent),
                                 "CHAPTER": "test-topic", "TRIAL": "trial", "FAIL": failure})
    assert result.returncode == 42 and "check_chapter.py" not in result.stdout, result.stderr


def test_published_command_checks_all_peer_pages_offline(built_chapter):
    guide = (SCRIPTS.parent / "references/chapter-release.md").read_text()
    block, = [b for b in re.findall(r"```sh\n(.*?)```", guide, re.S) if "curl " in b]
    # The URL layout and file inputs are the real ones. Never connect to the site.
    stubs = r"""
    uv() { shift 3; "$PYTHON" "$@"; }
    curl() {
        path=${2#"$BASE"}
        case "$path" in ""|*/) path="${path}index.html" ;; esac
        cp "_site-worker/$path" "$4"
    }
    """
    result = subprocess.check_output(["sh", "-c", stubs + block], cwd=built_chapter, text=True,
                                     env={**os.environ, "WORK": str(built_chapter), "BASE": BASE,
                                          "CHAPTER": "test-topic", "TRIAL": "trial",
                                          "PYTHON": sys.executable, "SKILL": str(SCRIPTS.parent)})
    assert json.loads(result)["published_items"] == 2


def test_release_requires_review_of_the_whole_chapter(tmp_path, release):
    path = tmp_path / "trial/selection.yaml"
    data = _load_yaml(path)
    data["その他"]["試算値だけを変える"].update(重要=True, 扱い="保留", 参照先="", 理由="例外の適用範囲", 再調査="規準も確認")
    path.write_text(yaml.safe_dump(data, allow_unicode=True))
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and "重要な判断" in result.stderr
    path.unlink()
    result = subprocess.run(release, cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode != 0 and "selection.yaml" in result.stderr


@pytest.mark.parametrize("field", ["learning_id", "number", "answer"])
def test_selection_rejects_edited_trial_before_registration(tmp_path, built_chapter, field):
    trial = tmp_path / "trial"
    shutil.copytree(built_chapter / "trial", trial)
    path = trial / "export.json"
    data = json.loads(path.read_text())
    first = data["rows"][0]
    if field == "learning_id":
        data["learning_ids"][first[12]] = "construction.topic." + data["learning_ids"][first[12]].split(".")[-1]
    elif field == "number":
        first[0] = first[0].replace("K98", "C98")
    else:
        first[7] = "B" if first[7] == "A" else "A"
    path.write_text(json.dumps(data))
    result = subprocess.run([sys.executable, str(SCRIPTS / "selection.py"), str(trial)], text=True, capture_output=True)
    assert result.returncode != 0 and "試作物" in result.stderr


def test_priority_command_uses_final_trial(tmp_path):
    guide = (SCRIPTS.parent / "references/exam-priority.md").read_text()
    block, = [b for b in re.findall(r"```sh\n(.*?)```", guide, re.S) if "scripts/priority.py" in b]
    final = tmp_path / "final"
    for folder, points in ((tmp_path / "trial", 25), (final, 35)):
        folder.mkdir()
        decision = dict(judgment="仮の評価", item="sample", evidence=[], necessity="前提", application="応用",
                        rationale="根拠", assessment={"necessity": points, "application": 15})
        (folder / "priority.yaml").write_text(yaml.safe_dump(dict(subject="構造", decisions=[decision])))
    subprocess.run(["sh", "-c", 'uv() { shift 3; "$PYTHON" "$@"; }\n' + block], cwd=tmp_path, check=True,
                   env={**os.environ, "PYTHON": sys.executable, "SKILL": str(SCRIPTS.parent),
                        "TRIAL": str(final), "WORK": str(tmp_path)})
    report = json.loads((final / "priority.json").read_text())
    assert report["yearly"] and report["decisions"][0]["learning_priority"] == "A"


@pytest.mark.parametrize(("col", "bad"), [(7, "B"), (12, "TEST-K98-ITEM-1"), (14, "A"),
                                        (15, ""), (16, "2"), (23, "structure.test.item-1")])
def test_sheet_rejects_drift_by_question_id(issued, col, bad):
    export, reviews, sheet = issued
    rows = checks["check_export"](export, checks["chapter_items"](reviews, "test"), BASE)
    sheet[1][col] = bad
    with pytest.raises(ValueError):
        checks["check_sheet"](export, rows, sheet)


def test_preview_without_priorities_cannot_pass_release_checks(issued):
    export, reviews, _ = issued
    export["priorities"] = {}
    with pytest.raises(ValueError, match="priorities"):
        checks["check_export"](export, checks["chapter_items"](reviews, "test"), BASE)


def test_preview_link_is_rejected_even_when_sheet_and_export_agree(issued):
    export, reviews, _ = issued
    with pytest.raises(ValueError, match="リンク"):
        checks["check_export"](export, checks["chapter_items"](reviews, "test"), "https://different.invalid/")


def test_local_structure_rebuild_preserves_registered_edition(tmp_path, built_chapter):
    root = built_chapter
    out = tmp_path / "preview"
    src = _load_yaml(root / "input.yaml")
    src["question_edition"] = "K98-R2"
    draft = tmp_path / "revision.yaml"
    draft.write_text(yaml.safe_dump(src))
    subprocess.run([sys.executable, str(SCRIPTS / "review.py"), "--repo", str(root),
                    "--rebuild", "--draft", str(draft), "--candidates", str(root / "candidates.yaml"),
                    "--ranks", str(root / "data/principles/learning-priorities/test-topic.yaml"),
                    "--scope", str(root / "scope.yaml"), "--material", str(root / "98_仮章.pdf"),
                    "--out", str(out)], check=True,
                   env={**os.environ, "PATH": str(root) + os.pathsep + os.environ["PATH"]})
    assert _load_yaml(root / "data/principles/chapters/test-topic.yaml")["question_edition"] == "K98-R1"
    result = json.loads((out / "export.json").read_text())
    comparison = json.loads((out / "comparison.json").read_text())
    assert comparison["local_revision"] and not comparison["prior"]
    assert len(result["priorities"]) == len(result["introduction_order"]) == 2
    assert all(row[0].startswith("K98-R2 Q") for row in result["rows"])
    practice = (out / "practice-preview.html").read_text()
    assert 'data-number="Q001"' in practice and 'data-number="Q002"' in practice
    assert practice.count('class="choice-button"') == 4 and "98_仮章.pdf" in practice
    cards = practice.split('<article class="exercise"')[1:]
    for item, card in zip(src["sections"][0]["principles"], cards, strict=True):
        question, answer = card.split("data-answer-disclosure hidden>", 1)
        heading = f'<h3>{item["principle"]}</h3>'
        assert heading not in question and heading in answer
        if item["id"] == "beam-flexure-shear":
            assert "用語を確認" not in question
            term = "<dt>用語を確認</dt><dd><p>試作用の説明 &lt;補足&gt;</p></dd>"
            assert answer.index(term) < answer.index("<dt>答えの決め手</dt>")
        else:
            assert "用語を確認" not in card
    assert "試作用の説明" not in (out / "questions.md").read_text()
    assert (out / "author-preview.html").read_text().count("試作用の説明 &lt;補足&gt;") == 1
    assert "<script src=" not in practice and "localStorage" not in practice
    report = json.loads((out / "report.json").read_text())
    assert "practice-preview.html" in report["trial"]["files"]
    assert report["study_order"]["test-topic"]["order_checked"]


def test_append_uses_revised_learning_plan_without_touching_the_original(tmp_path, built_chapter):
    root = built_chapter
    original = root / "data/principles/chapters/learning-plans/test-topic/learning-plan.yaml"
    src = _load_yaml(root / "input.yaml")
    section = src["sections"][0]
    card = section["principles"][-1]
    card.update(id="append-example", number=3)
    card["question"]["prompt"] = "追加分の別の架構について。" + card["question"]["prompt"]
    section["principles"] = [card]
    draft = tmp_path / "append.yaml"
    draft.write_text(yaml.safe_dump({k: src[k] for k in ("id", "question_edition", "sections")}))
    plan = _load_yaml(original)
    key = "structure.test-topic.append-example"
    plan["units"][-1]["items"].append(key)
    revised = tmp_path / "plan.yaml"
    revised.write_text(yaml.safe_dump(plan))
    cmd = [sys.executable, str(SCRIPTS / "review.py"), "--repo", str(root), "--draft", str(draft)]
    missing = subprocess.run([*cmd, "--out", str(tmp_path / "missing")], capture_output=True, text=True)
    assert missing.returncode and "--learning-plan" in missing.stderr + missing.stdout
    out = tmp_path / "trial"
    subprocess.run([*cmd, "--learning-plan", str(revised), "--out", str(out)], check=True)
    result = json.loads((out / "export.json").read_text())
    assert list(result["learning_ids"].values()) == [key]
    assert [row[0] for row in result["rows"]] == ["K98-R1 Q003"]
    assert key not in original.read_text()
