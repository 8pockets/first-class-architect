"""Subject routing shared by the catalog, authoring tools and Worker."""
import json
from pathlib import Path

SUBJECTS = json.loads(Path(__file__).with_name("subjects.json").read_text(encoding="utf-8"))


def subject_for(chapter: str) -> str:
    prefix, sep, _ = chapter.partition("-")
    # Keep all existing chapter URLs, including 構造計画 ('planning').
    return prefix if sep and prefix in SUBJECTS else "structure"


def item_prefix(chapter: str) -> str:
    subject = subject_for(chapter)
    slug = chapter if subject == "structure" else chapter.removeprefix(subject + "-")
    return f"{subject}.{slug}."


def home_path(subject: str) -> str:
    return "" if subject == "structure" else f"subjects/{subject}/"
