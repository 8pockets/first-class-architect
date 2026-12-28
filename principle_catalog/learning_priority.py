"""Common learning order for the question list and its spreadsheet projection."""

from dataclasses import dataclass
from pathlib import Path

from principle_catalog import catalog as validation
from principle_catalog.models import Principle


PRIORITY_PATH = Path("data/principles/learning-priorities")
RANK_LABELS = {"S": "最重要", "A": "重要", "B": "補完", "C": "低優先"}


@dataclass(frozen=True)
class LearningPriority:
    rank: str
    basis: str
    direct: bool

    @property
    def description(self) -> str:
        return f"学習優先度 {self.detail}"

    @property
    def detail(self) -> str:
        evidence = "直接出題を確認" if self.direct else "直接出題は未確認"
        if self.basis == "出題と理解" and not self.direct:
            evidence = "対象20年度の直接出題なし"
        basis = "理解と応用で暫定評価" if self.basis == "理解と応用" else self.basis
        return f"{self.rank}（{RANK_LABELS[self.rank]}）・{basis}・{evidence}"


def load_priorities(
    chapter_id: str, items: tuple[Principle, ...], *, published_subset: bool = False,
    path: Path | None = None,
) -> dict[str, LearningPriority]:
    path = path or PRIORITY_PATH / f"{chapter_id}.yaml"
    # An additional chapter can be previewed before its first assessment.
    if not path.exists() and chapter_id not in ("steel", "rc"):
        return {}
    entries = validation._load_yaml(path)
    expected = {item.id for item in items}
    # A reduced public projection must never expose ranks for private or retired items.
    if published_subset:
        entries = {key: row for key, row in entries.items() if key in expected}
    if entries.keys() != expected:
        validation._fail(path, f"learning priority IDs differ: {sorted(expected ^ entries.keys())}")
    result = {}
    for key, raw in entries.items():
        row = validation._mapping(raw, path, key)
        validation._exact_keys(row, {"rank", "basis", "direct"}, path, key)
        rank = validation._str(row["rank"], path, f"{key}.rank")
        basis = validation._str(row["basis"], path, f"{key}.basis")
        direct = row["direct"]
        if rank not in RANK_LABELS or type(direct) is not bool:
            validation._fail(path, f"{key}: invalid learning priority or evidence flag")
        if not (
            # With all 20 years checked and no direct hits, at most 35 + 15 points remain.
            (basis == "出題と理解" and (direct or rank in ("B", "C")))
            or (basis == "理解と応用" and not direct and rank != "S")
            or (basis == "不可欠な前提" and rank == "S")
        ):
            validation._fail(path, f"{key}: inconsistent priority basis")
        result[key] = LearningPriority(rank, basis, direct)
    return result
