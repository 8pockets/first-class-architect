"""Shared inputs for read-only checks. Tests that change inputs build their own sites."""

from copy import deepcopy
from pathlib import Path

import pytest

from principle_catalog.edition_history import edition_directory
from principle_catalog.catalog import load_catalog
from principle_catalog.chapters import load_chapters
from principle_catalog.models import Catalog
from principle_catalog.site import build_site
from card_markup import cards_by_code


@pytest.fixture(scope="session")
def catalog_source() -> Catalog:
    return load_catalog()


@pytest.fixture(scope="session")
def steel_r3():
    return load_catalog(edition_directory("K6-R3") / "manifest.yaml")


@pytest.fixture
def catalog(catalog_source) -> Catalog:
    # Frozen dataclasses still contain mutable registries and assignments.
    return deepcopy(catalog_source)


@pytest.fixture(scope="session")
def extra_chapters(catalog_source):
    return load_chapters(catalog_source.taxonomy.display_schema)


@pytest.fixture
def loaded_sheet_chapters(monkeypatch, extra_chapters):
    # The CLI integration and tests with modified input still use the real loader.
    monkeypatch.setattr("principle_catalog.question_sheet.load_chapters", lambda schema: extra_chapters)


@pytest.fixture(scope="session")
def public_build(tmp_path_factory):
    output = tmp_path_factory.mktemp("pages") / "site"
    counts = build_site(output, "https://8pockets.github.io/first-class-architect/")
    return output, counts


@pytest.fixture(scope="session")
def public_site(public_build) -> Path:
    return public_build[0]


@pytest.fixture(scope="session")
def steel_html(public_site) -> str:
    return (public_site / "chapters/steel/index.html").read_text(encoding="utf-8")


@pytest.fixture(scope="session")
def steel_cards(steel_html):
    return cards_by_code(steel_html)


@pytest.fixture(scope="session")
def steel_r5():
    return load_catalog(edition_directory("K6-R5") / "manifest.yaml")
