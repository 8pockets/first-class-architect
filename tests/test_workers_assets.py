import re

import pytest

from principle_catalog import site


def test_worker_build_uses_same_origin_and_keeps_catalog_revisions(tmp_path):
    pages = tmp_path / "pages"
    worker = tmp_path / "worker"
    site.build_site(pages, "https://example.invalid/first-class-architect/")
    assert site.build_site(worker, "https://worker.example.invalid/", worker=True) == (311, 311)

    html = (worker / "index.html").read_text()
    assert '<link rel="canonical" href="https://worker.example.invalid/">' in html
    assert '<meta property="og:image" content="https://worker.example.invalid/assets/og.png">' in html
    assert 'src="/assets/catalog.js?' in html
    assert 'href="/learning/"' in html
    assert 'href="/history-transfer/"' in html
    assert (worker / "404.html").read_text() == html
    assert 'href="/#structure.steel.fire-strength-fireproofing"' in (worker / "research/index.html").read_text()

    pattern = r'data-study-id="([^"]+)"\s+data-question-revision="([^"]+)"'
    assert re.findall(pattern, html) == re.findall(pattern, (pages / "index.html").read_text())
    assert {file.relative_to(worker).as_posix() for file in worker.rglob("*") if file.is_file()} == {
        "index.html", "404.html", "research/index.html", "learning/index.html", ".assetsignore",
        ".principle-catalog-output", "assets/learning.js", "assets/answer-history.js", "assets/catalog.js",
        "assets/study-session.js", "assets/study-ui.js", "assets/practice-ui.js", "assets/research.js",
        "assets/styles.css", "assets/og.png",
        "history-transfer/index.html", "assets/history-transfer.js", "assets/history-transfer-ui.js",
        "assets/learning-store.js", "assets/learning-sync.js", "assets/adaptive-learning.js", "assets/learning-dashboard.js",
        "assets/learning.css",
    }
    assert (worker / ".assetsignore").read_text() == "/.principle-catalog-output\n"
    assert not (pages / "learning").exists()
    assert not (pages / "assets/adaptive-learning.js").exists()
    assert not (pages / "history-transfer").exists()


def test_pages_can_opt_into_transfer_without_changing_the_catalog(tmp_path):
    old = tmp_path / "old"
    preview = tmp_path / "preview"
    url = "https://example.invalid/first-class-architect/"
    site.build_site(old, url)
    site.build_site(preview, url, include_history_transfer=True)
    assert (old / "index.html").read_bytes() == (preview / "index.html").read_bytes()
    assert 'src="../assets/history-transfer-ui.js"' in (preview / "history-transfer/index.html").read_text()


def test_worker_build_rejects_provisional_research_before_replacing_assets(tmp_path, monkeypatch):
    output = tmp_path / "worker"
    monkeypatch.setattr(site, "_research_sections", lambda *args: ("", "draft", (object(),)))

    with pytest.raises(ValueError, match="cannot include provisional research cards"):
        site.build_site(output, "https://worker.example.invalid/", worker=True)

    assert not output.exists()
