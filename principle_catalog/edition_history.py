"""Read historical teaching materials from immutable Git commits, outside the site."""
from __future__ import annotations

from functools import cache
from io import BytesIO
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

# The first nine editions already had dedicated folders in this commit.
# New editions can refer directly to the previous release's normal data tree.
_BASE = "bb2c4660b230656a92da7db369929dd78fdd8d70"
_ORIGINAL = {"K6-R3", "K6-R5", "K6-R6", "K7-R1", "K7-R2", "K7-R3", "K4-R1", "K5-R1", "K10-R1"}
_RELEASES: dict[str, str] = {
    "K5-R2": "075b83857e13157a0bd7606e62cd8fc4d1e874bb",
    "K4-R2": "f4532e1308c7ca3e773b996c04a04d164ee4cec4",
    "K10-R2": "caa89d96bec02aa33c5f35ab8f4e9f39ece2f8dc",
    "K11-R1": "27001ebe4e87a4d62923e88172c4c6f59b4c1ede",
}


# Retain link redirects and the source history for audits, but never include
# these withdrawn editions in the private record viewer or its sheet.
WITHDRAWN_EDITIONS = frozenset({"K4-R1", "K4-R2", "K5-R1", "K5-R2"})


@cache
def _snapshot(commit: str) -> TemporaryDirectory:
    repo = Path(__file__).resolve().parents[1]
    folders = ("steel/archive", "chapters/archive") if commit == _BASE else ("steel", "chapters", "learning-priorities")
    try:
        bundle = subprocess.check_output(
            ["git", "-C", str(repo), "archive", "--format=zip", f"{commit}:data/principles", *folders],
            stderr=subprocess.PIPE,
        )
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(f"教材の保存版 {commit} が必要です。Gitの履歴を含む作業フォルダで実行してください。") from exc
    temp = TemporaryDirectory(prefix="architect-editions-")
    with ZipFile(BytesIO(bundle)) as source:
        source.extractall(temp.name)
    return temp


def saved_editions() -> set[str]:
    return _ORIGINAL | _RELEASES.keys()


def edition_directory(edition: str) -> Path:
    group = "steel" if edition.startswith("K6-") else "chapters"
    if edition in _ORIGINAL:
        return Path(_snapshot(_BASE).name) / group / "archive" / edition.lower()
    return Path(_snapshot(_RELEASES[edition]).name) / group
