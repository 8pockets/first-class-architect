import json
import re
import struct
from copy import deepcopy
from pathlib import Path
from xml.etree import ElementTree

import pytest
import yaml

from principle_catalog import site
from principle_catalog.foundation_tables import FOUNDATION_TABLES
from principle_catalog.subjects import home_path, subject_for
from principle_catalog.catalog import display_principles
from principle_catalog.research import google_search_url


def test_worker_build_uses_same_origin_and_keeps_catalog_revisions(tmp_path, catalog, extra_chapters):
    chapters = {"steel": display_principles(catalog, published_only=True)}
    chapters.update({chapter.id: chapter.principles for chapter in extra_chapters})
    chapter_pages = [f"chapters/{chapter_id}/index.html" for chapter_id in chapters]
    total = sum(len(items) for items in chapters.values())
    pages = tmp_path / "pages"
    worker = tmp_path / "worker"
    site.build_site(pages, "https://example.invalid/first-class-architect/")
    records = []
    assert site.build_site(worker, "https://worker.example.invalid/", worker=True, records=records) == (total, total)
    assert not any(row["archive"] in {"k4-r1", "k4-r2", "k5-r1", "k5-r2"} for row in records)
    assert any(row["chapter"] == "foundation" for row in records)
    redirects = (worker / "_redirects").read_text()
    for edition in ("k5-r1", "k5-r2"):
        assert f"/chapters/planning/{edition}/ /records/?chapter=planning 302" in redirects
    for edition in ("k4-r1", "k4-r2"):
        assert f"/chapters/loads/{edition}/ /records/?chapter=loads 302" in redirects

    top = (worker / "index.html").read_text()
    html = (worker / "chapters/steel/index.html").read_text()
    assert '<link rel="canonical" href="https://worker.example.invalid/">' in top
    assert '<link rel="canonical" href="https://worker.example.invalid/chapters/steel/">' in html
    assert 'href="/chapters/rc/"' in top
    assert '<meta property="og:image" content="https://worker.example.invalid/assets/og.png">' in html
    assert 'id="steel-login"' in top
    assert 'id="steel-login"' in html
    for path in ("index.html", *chapter_pages):
        for build, home in ((worker, "/"), (pages, "https://example.invalid/first-class-architect/")):
            content = (build / path).read_text()
            assert "使い方・履歴の管理" not in content
            assert "学習データの引き継ぎ・バックアップ" not in content
            assert 'id="steel-transfer"' not in content
            assert 'type="file"' not in content
            if build == worker:
                assert 'id="steel-sync-status"' in content
                assert 'id="steel-conflicts"' in content
            if path.startswith("chapters/"):
                for asset in ("explanation-images.js", "explanation-images.css"):
                    assert (f"/assets/{asset}?v=" in content) == (build == worker)
                assert 'id="priority-filter"' in content
                assert content.count('class="priority-badge"') == content.count('class="principle-card"')
                assert content.count('class="card-priority"') == content.count('class="principle-card"')
                assert 'value="SA"' in content
                assert "確認問題（自作・2択）" not in content
                assert content.count("2択問題は台帳の内容から作成した自作です。") == 1
                home += home_path(subject_for(path.split("/")[1]))
                assert f'<a class="chapter-back" href="{home}" aria-label="ホームに戻る"' in content
                assert 'data-icon="home"' in content
                assert f'<a class="chapter-menu-link" href="{home}"><svg' in content
                assert '</svg>ホームに戻る</a>' in content
    assert html.count("追加資料：") == 4
    assert "data-practice-choice" not in html
    assert (worker / "404.html").read_text() == top
    assert 'href="/records/#structure.steel.f-value-definition"' in (worker / "research/index.html").read_text()

    subjects = {subject_for(key) for key in chapters}
    subject_pages = {home_path(key) + name + "index.html" for key in subjects for name in ("", "favorites/", "mastery/", "records/")}
    pattern = r'data-study-id="([^"]+)"\s+data-question-revision="([^"]+)"'
    assert {file.relative_to(worker).as_posix() for file in worker.rglob("*") if file.is_file()} == {
        *subject_pages, "index.html", "404.html", "research/index.html", ".assetsignore",
        "assets/steel-r6/limit.svg", "assets/rc-r3/elastic.svg", "assets/rc-r3/reserve.svg",
        *chapter_pages, "_redirects", "assets/records.js", "assets/records.css",
        *(f"assets/steel-r7/{p.name}" for p in Path("data/principles/steel/reference").glob("*.svg")),
        *(f"assets/planning-r3/{p.name}" for p in Path("data/principles/chapters/learning-plans/planning/reference").glob("*.svg")),
        *(f"assets/loads-r3/{p.name}" for p in Path("data/principles/chapters/learning-plans/loads/reference").glob("*.svg")),
        *(f"assets/timber-r3/{p.name}" for p in Path("data/principles/chapters/learning-plans/timber/reference").glob("*.svg")),
        *(f"assets/soil-r2/{p.name}" for p in Path("data/principles/chapters/learning-plans/soil/reference").glob("*.svg")),
        *(f"assets/foundation-r1/{p.name}" for p in Path("data/principles/chapters/learning-plans/foundation/reference").glob("*.svg")),
        *(f"assets/rc-r4/{p.name}" for p in Path("data/principles/chapters/learning-plans/rc/reference").glob("*.svg")),
        "favorites/index.html", "mastery/index.html", "assets/favorites.js", "assets/favorite-page.js",
        "assets/chapter-legacy.js", "assets/chapter-home.js", "assets/review-items.json",
        ".principle-catalog-output", "assets/answer-history.js", "assets/catalog.js",
        "assets/study-session.js", "assets/study-navigation.js", "assets/study-ui.js",
        "assets/practice-ui.js", "assets/research.js",
        "assets/heroui.css", "assets/styles.css", "assets/figure-viewer.js", "assets/og.png",
        "manifest.webmanifest", "apple-touch-icon.png", "icon-192.png", "icon-512.png",
        "history-transfer/index.html", "assets/history-transfer.js", "assets/history-transfer-ui.js",
        "assets/explanation-images.js", "assets/explanation-images.css",
        "assets/rule-demos.js", "assets/rule-lessons.css",
        *(f"assets/{name}" for name in FOUNDATION_TABLES),
        "assets/steel-app.js", "assets/steel-journal.js", "assets/steel-store.js",
    }
    for name, svg in FOUNDATION_TABLES.items():
        for build in (worker, pages):
            assert (build / "assets" / name).read_text() == svg
        root = ElementTree.fromstring(svg)
        assert root.get("role") == "img"
        assert root.findtext("{http://www.w3.org/2000/svg}title")
        assert all(node.tag.rsplit("}", 1)[-1] in {"svg", "rect", "text", "title"} for node in root.iter())
    manifest = json.loads((worker / "assets/review-items.json").read_text())
    home_items = {}
    for subject in subjects:
        subject_top = (worker / home_path(subject) / "index.html").read_text()
        grouped = json.loads(re.search(r'id="chapter-items">(.+?)</script>', subject_top).group(1))
        assert set(grouped) == {key for key in chapters if subject_for(key) == subject}
        home_items.update(grouped)
    assert home_items.keys() == chapters.keys()
    assert list(dict.fromkeys(q["chapter"] for q in manifest)) == list(chapters)
    anchors = {}
    revisions = set()
    for chapter_id, items in chapters.items():
        path = f"chapters/{chapter_id}/index.html"
        chapter_html = (worker / path).read_text()
        pairs = re.findall(pattern, chapter_html)
        assert pairs == re.findall(pattern, (pages / path).read_text())
        assert [key for key, _ in pairs] == [item.id for item in items]
        revisions.update(pairs)
        anchors[chapter_id] = set(re.findall(r'\sid="([^"]+)"', chapter_html))
        cards = re.findall(
            pattern + r'[^>]*data-section="([^"]+)"[^>]*data-introduction-order="(\d+)"'
            r'[^>]*data-prerequisites="([^"]*)"[^>]*data-coverage-tier="(\d)"[^>]*data-learning-priority="([SABC])"',
            chapter_html,
        )
        assert [
            (q["itemId"], q["revision"], q["section"], str(q["order"]), " ".join(q["prerequisites"]),
             str(q["tier"]), q["learningPriority"])
            for q in home_items[chapter_id]
        ] == cards
        assert 'id="study-progress"' in chapter_html
    assert 'id="overall-progress"' in top
    assert len(manifest) == len({q["questionId"] for q in manifest}) == total
    assert {(q["itemId"], q["revision"]) for q in manifest} == revisions
    series = {chapter.id: chapter.question_series for chapter in extra_chapters}
    for q in manifest:
        chapter_id = q["chapter"]
        expected = q["itemId"]
        if chapter_id != "steel":
            expected = f'{chapter_id.upper()}-{series[chapter_id]}-{q["anchor"].split(".")[-1].upper()}'
        assert q["questionId"] == expected
        assert q["prompt"] and q["sectionTitle"]
        assert q["anchor"] in anchors[chapter_id]
    for build, home in ((worker, "/"), (pages, "https://example.invalid/first-class-architect/")):
        for path in build.rglob("*.html"):
            page = path.read_text()
            assert page.index('<script id="appearance">') < page.index('rel="stylesheet"')
            assert page.count('<meta name="theme-color"') == 1
            assert page.count('class="appearance-button"') == (2 if "chapters" in path.relative_to(build).parts else 1)
        assert f'href="{home}favorites/"' in (build / "index.html").read_text()
        assert f'href="{home}favorites/?chapter=rc"' in (build / "chapters/rc/index.html").read_text()
        favorites = (build / "favorites/index.html").read_text()
        assert f'<a class="chapter-back" href="{home}" aria-label="ホームに戻る"' in favorites
        assert 'data-icon="home"' in favorites
        assert 'id="understanding-note-editor"' in favorites
        assert 'id="toggle-visible-answers"' in favorites
        assert 'class="principle-card"' not in favorites
        assert ('id="steel-login"' in favorites) == (build == worker)
    assert (worker / ".assetsignore").read_text() == "/.principle-catalog-output\n"
    assert not (pages / "learning").exists()
    assert not (pages / "assets/adaptive-learning.js").exists()
    assert not (pages / "history-transfer").exists()
    assert not (pages / "manifest.webmanifest").exists()
    for path in ("index.html", *chapter_pages):
        assert 'rel="manifest"' not in (pages / path).read_text()
        page = (worker / path).read_text()
        assert 'id="study-module" href="/assets/steel-app.js?v=' in page
        assert 'await import(document.getElementById("study-module").href)' in page
        assert '<link rel="manifest" href="/manifest.webmanifest">' in page
        assert '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">' in page
        assert 'name="apple-mobile-web-app-title" content="一級建築士"' in page


@pytest.mark.fixed_catalog
def test_installable_study_app_opens_at_chapter_home(tmp_path):
    site.build_site(tmp_path / "app", "https://worker.example.invalid/", worker=True)
    root = tmp_path / "app"
    manifest = json.loads((root / "manifest.webmanifest").read_text())
    assert manifest["name"] == manifest["short_name"] == "一級建築士"
    assert manifest["display"] == "standalone"
    assert manifest["id"] == manifest["start_url"] == manifest["scope"] == "/"
    assert manifest["icons"] == [
        {"src": f"/icon-{size}.png", "sizes": f"{size}x{size}", "type": "image/png"}
        for size in (192, 512)
    ]
    for filename, size in (("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)):
        png = (root / filename).read_bytes()
        assert png.startswith(b"\x89PNG\r\n\x1a\n")
        assert struct.unpack(">II", png[16:24]) == (size, size)


@pytest.mark.fixed_catalog
def test_pages_can_opt_into_transfer_without_changing_the_catalog(tmp_path):
    old = tmp_path / "old"
    preview = tmp_path / "preview"
    url = "https://example.invalid/first-class-architect/"
    site.build_site(old, url)
    site.build_site(preview, url, include_history_transfer=True)
    for name in ("index.html", "chapters/steel/index.html", "chapters/rc/index.html"):
        assert (old / name).read_bytes() == (preview / name).read_bytes()
    assert 'src="../assets/history-transfer-ui.js"' in (preview / "history-transfer/index.html").read_text()
    assert 'class="appearance-button"' in (preview / "history-transfer/index.html").read_text()


@pytest.mark.fixed_catalog
def test_worker_build_rejects_provisional_research_before_replacing_assets(tmp_path, monkeypatch):
    output = tmp_path / "worker"
    monkeypatch.setattr(site, "_research_sections", lambda *args: ("", "draft", (object(),)))

    with pytest.raises(ValueError, match="cannot include provisional research cards"):
        site.build_site(output, "https://worker.example.invalid/", worker=True)

    assert not output.exists()


@pytest.mark.fixed_catalog
def test_chapter_data_alone_adds_a_chapter_to_the_top_and_build(tmp_path, monkeypatch):
    directory = tmp_path / "data"
    directory.mkdir()
    rc_data = Path("data/principles/chapters/rc.yaml").read_text()
    (directory / "rc.yaml").write_text(rc_data)
    first_section = yaml.safe_load(rc_data)["sections"][0]
    # The one-question example has no second card for the RC lesson's link.
    first_section["principles"][0]["display_content"]["lesson"].pop("related", None)
    example = {
        "version": 1,
        "id": "example",
        "title": "追加章",
        "order": 30,
        "question_edition": "K13-R1",
        "sections": [{**first_section, "principles": first_section["principles"][:1]}],
    }
    (directory / "example.yaml").write_text(yaml.safe_dump(example, allow_unicode=True))
    # A lower textbook number can be added after steel, RC and even K13.
    early = {**example, "id": "early", "title": "先の章", "order": 40, "question_edition": "K4-R2"}
    (directory / "early.yaml").write_text(yaml.safe_dump(early, allow_unicode=True))
    unnumbered = {**deepcopy(example), "id": "draft", "title": "番号未定", "order": 1}
    del unnumbered["question_edition"]
    del unnumbered["sections"][0]["principles"][0]["number"]
    (directory / "draft.yaml").write_text(yaml.safe_dump(unnumbered, allow_unicode=True))
    construction = {**example, "id": "construction-example", "title": "施工計画", "question_edition": "C1-R1"}
    (directory / "construction-example.yaml").write_text(yaml.safe_dump(construction, allow_unicode=True))
    load_chapters = site.load_chapters
    monkeypatch.setattr(site, "load_chapters", lambda schema: load_chapters(schema, directory))
    output = tmp_path / "worker"
    site.build_site(output, "https://worker.example.invalid/", worker=True)
    top = (output / "index.html").read_text()
    chapter = (output / "chapters/example/index.html").read_text()
    favorites = (output / "favorites/index.html").read_text()
    mastery = (output / "mastery/index.html").read_text()
    construction_top = (output / "subjects/construction/index.html").read_text()
    assert 'data-subject-link="construction"' in top
    assert 'data-chapter-link="construction-example"' in construction_top
    assert 'data-chapter-link="steel"' not in construction_top
    assert 'construction.example.' not in favorites + mastery + top
    for page in ["favorites", "mastery"]:
        listing = (output / f"subjects/construction/{page}/index.html").read_text()
        assert "construction.example.beam-flexure-shear" in listing
        assert "structure.example." not in listing
    order = ["early", "steel", "rc", "example", "draft"]
    assert re.findall(r'data-chapter-link="([^"]+)"', top) == order
    assert re.findall(r'<span class="chapter-number">(\d+)</span>', top) == ["04", "06", "07", "13"]
    for collection in (favorites, mastery):
        assert re.findall(r'data-favorite-chapter="([^"]*)"', collection) == ["", *order]
        assert list(json.loads(re.search(r'id="favorite-items">(.+?)</script>', collection).group(1))) == order
    assert 'id="mastery-filter"' in mastery and 'id="study-mastery"' in chapter
    assert 'id="overall-mastery"' in top and 'id="mastery-list-link"' in top
    metadata = json.loads(re.search(r'id="mastery-items">(.+?)</script>', mastery).group(1))
    item_id, revision = re.search(r'data-study-id="([^"]+)"\s+data-question-revision="([^"]+)"', chapter).groups()
    assert metadata[item_id]["revision"] == revision
    assert '"example":["structure.example.beam-flexure-shear"]' in favorites
    assert 'href="/favorites/?chapter=example"' in chapter
    assert 'href="/chapters/example/"' in top
    assert '"itemId":"structure.example.beam-flexure-shear"' in top
    items = json.loads(re.search(r'id="chapter-items">(.+?)</script>', top).group(1))
    assert items["example"][0]["learningPriority"] is None
    assert '<option value="1" selected>骨格のみ</option>' in chapter
    assert chapter.count('class="principle-card"') == 1
    assert "確認問題（自作・2択）" not in chapter
    assert 'data-study-id="structure.example.beam-flexure-shear"' in chapter
    assert '<p class="card-id">K13-R1 Q001</p>' in chapter
    assert 'data-chapter="example"' in chapter
    assert '/assets/explanation-images.js?v=' in chapter
    manifest = json.loads((output / "assets/review-items.json").read_text())
    assert [q["questionId"] for q in manifest if q["chapter"] == "example"] == ["EXAMPLE-K13-BEAM-FLEXURE-SHEAR"]
    assert 'data-learning-priority=' not in chapter
    assert 'id="priority-filter"' not in chapter
    assert 'id="study-plan"' in chapter and 'id="study-next-set"' in chapter
    assert items["example"][0]["tier"] == 1
    assert chapter.count('data-research-search="explanation">さらに調べる</a>') == 1
    query = f"追加章 {first_section['title']} {first_section['principles'][0]['principle']} 解説"
    assert f'href="{google_search_url(query)}"' in chapter
