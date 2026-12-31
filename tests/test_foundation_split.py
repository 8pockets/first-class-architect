"""The combined edition keeps its old links but has no active study IDs."""

from principle_catalog.catalog import display_facets
from principle_catalog.chapters import archived_edition
from principle_catalog.foundation_diagrams import FOUNDATION_DIAGRAMS
from principle_catalog.learning_plan import load_plan


def test_split_has_independent_materials_and_fresh_ids(extra_chapters):
    chapters = {c.id: c for c in extra_chapters}
    soil, foundation = chapters["soil"], chapters["foundation"]
    _, old = archived_edition(foundation)
    assert archived_edition(soil) is None
    assert old.question_edition == "K11-R1" and len(old.question_numbers) == 115
    seen = set(old.question_numbers)
    prompts = set()
    for chapter, edition, name, counts in [
        (soil, "K11-R2", "11_地盤・土質.pdf", (57, 28)),
        (foundation, "K12-R1", "12_基礎構造.pdf", (45, 20)),
    ]:
        plan = load_plan(chapter)
        assert plan["source_title"] == name and chapter.question_edition == plan["edition"] == edition
        assert tuple(sum(len(u["items"]) for u in plan["units"] if u["course"] == phase)
                     for phase in ("初回", "追加")) == counts
        assert sorted(chapter.question_numbers.values()) == list(range(1, sum(counts) + 1))
        for item in chapter.principles:
            assert item.id not in seen and item.review_revision is None
            assert item.question.prompt not in prompts
            prompts.add(item.question.prompt)
            seen.add(item.id)
    assert {display_facets(c, p).lesson.diagram for c in (soil, foundation, old)
            for p in c.principles} - {None} == set(FOUNDATION_DIAGRAMS)


def test_old_combined_links_only_on_foundation(public_site, extra_chapters):
    _, old = archived_edition(next(c for c in extra_chapters if c.id == "foundation"))
    pages = {c: (public_site / "chapters" / c / "index.html").read_text() for c in ("soil", "foundation")}
    for key in old.question_numbers:
        assert f'id="{key}" data-unpublished-route' in pages["foundation"]
        assert f'href="../../records/#{key}"' in pages["foundation"]
        assert f'id="{key}"' not in pages["soil"]
        assert all(f'data-study-id="{key}"' not in page for page in pages.values())
