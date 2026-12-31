"""構造の章別演習と井澤式比較暗記法の照合。正答の意味と画像の読みやすさは人が判断する。"""
import argparse
from collections import Counter
from datetime import date
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urlsplit

from priority import is_text, require


INDEX = "http://kentikushi-blog.tac-school.co.jp/archives/49269464.html"
BASELINE = Path(__file__).resolve().parents[1] / "assets/tac-structure.json"
PHASES = ("初回", "追加", "苦手別")
APPENDIX = "章末"


class Contents(HTMLParser):
    """目次の本文のみを読む。番号のないリンクや施工欄を対象に入れない。"""
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.href = None
        self.chunks = []
        self.links = []

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if tag == "div" and (self.depth or "article-body-inner" in data.get("class", "").split()):
            self.depth += 1
        if self.depth and tag == "a":
            self.href = data.get("href")
            self.label = []

    def handle_endtag(self, tag):
        if self.depth and tag == "div":
            self.depth -= 1
        if tag == "a" and self.href:
            self.links.append((self.href, "".join(self.label)))
            self.href = None

    def handle_data(self, data):
        if self.depth:
            value = re.sub(r"\s+", "", unicodedata.normalize("NFKC", data))
            self.chunks.append(value)
            if self.href:
                self.label.append(value)


def inventory(html):
    parser = Contents()
    parser.feed(html)
    raw = "".join(parser.chunks)
    start = raw.find("■構造設計")
    end = raw.find("■施工計画", start)
    require(0 <= start < end, "構造欄の境界が見つかりません。目次を目視してください")
    section = raw[start:end]
    numbers = re.findall(r"No\.(\d+)", section)
    require(numbers and len(numbers) == len(set(numbers)), "目次の番号が重複または空です")
    entries = dict.fromkeys(numbers)
    for link, label in parser.links:
        matched = re.match(r"No\.(\d+)", label)
        if matched and matched[1] in entries and label in section:
            m = re.fullmatch(r"https?://kentikushi-blog\.tac-school\.co\.jp/archives/([0-9]+)\.html", link)
            require(m and not entries[matched[1]], f"{label} のリンクを確認してください")
            entries[matched[1]] = m[1]
    for n, target in entries.items():
        if not target:
            require(re.search(rf"No\.{n}(?!\d)(?:(?!No\.).)*工事中", section),
                    f"No.{n} の未掲載理由を確認してください")
    return entries


def checklist():
    return json.loads(BASELINE.read_text(encoding="utf-8"))


def verify_courses(scope, items):
    courses = scope.get("courses")
    require(isinstance(courses, dict) and set(courses) == set(PHASES), "初回・追加・苦手別の演習順が必要です")
    require(all(type(courses[p]) is list for p in PHASES) and courses["初回"], "初回を含む演習一覧が必要です")
    order = [key for p in PHASES for key in courses[p]]
    require(len(order) == len(set(order)) and set(order) == set(items), "演習区分に漏れ・重複・別章があります")
    if "units" in scope:
        units = scope["units"]
        require(all(is_text(u.get("title")) and u.get("items") and
                    len(u["items"]) <= 10 and any(set(u["items"]) <= set(courses[p]) for p in PHASES) for u in units)
                and [k for u in units for k in u["items"]] == order, "小セットの順序または演習区分が不一致です")
    require(scope.get("glossary", {}).keys() <= items.keys(), "章内の設問に用語を結び付けてください")
    pos = {key: i for i, key in enumerate(order)}
    for key in order:
        require(all(p in pos and pos[p] < pos[key] for p in items[key].get("prerequisites", [])),
                f"{key} の前提が演習順で後になっています")
        require(is_text(scope["decisions"][key].get("reason")), f"{key} の独立して解く理由が必要です")
    return {p: len(courses[p]) for p in PHASES}


def check_course_order(scope, export, reviews=None):
    """Compare each position and manual flag, even when the same totals would pass."""
    order = [k for phase in PHASES for k in scope["courses"][phase]]
    manual = set(scope["courses"]["苦手別"])
    ids = {v.rsplit(".", 1)[-1]: k for k, v in export["learning_ids"].items()}
    require(len(ids) == len(order) and set(ids) == set(order), "演習順に対応しない設問があります")
    for number, slug in enumerate(order, 1):
        key = ids[slug]
        require(export["introduction_order"][key] == number, f"{slug} の演習順とQ列が不一致です")
        if reviews is not None:
            item = reviews[key]
            require(item.get("planOrder") == number and item.get("manualOnly") is (slug in manual),
                    f"{slug} の公開用演習順・苦手別の設定を確認してください")


def verify_supplement(scope, slug, items, local):
    entry = scope["decisions"][slug]
    target, excerpt = entry["explained_by"], entry.get("excerpt")
    require(entry.get("important") is False and "also_tested_by" not in entry
            and entry.get("direct_years") == [] and is_text(entry.get("reason")) and is_text(excerpt),
            f"{slug} の補足先、重要度または独立させない理由を確認してください")
    if target == APPENDIX:
        require(local and is_text(entry.get("heading")), f"{slug} の章末補足は表示できる再編試作に限ります")
    else:
        require(target in items, f"{slug} の補足先が同じ章にありません")
        lesson = items[target].get("display_content", {}).get("lesson", {})
        require(excerpt in lesson.get("more", ""), f"{slug} の補足が移動先の解説にありません")


def check_memory(scope, items, audit=None):
    """構造欄を記事ごとに照合。出題事実・参考画像は別々に検査する。"""
    tac = scope.get("tac", {})
    require(tac.get("index") == INDEX and is_text(tac.get("checked")), "TAC構造目次と確認日が必要です")
    date.fromisoformat(tac["checked"])
    entries, cards = tac["articles"], tac["cards"]
    expected = checklist()
    require(entries.keys() == expected.keys(), "TAC構造目次の未確認・余分な番号があります")
    totals, used, links = Counter(), set(), {}
    for number, source in expected.items():
        record = entries[number]
        require(record["article"] == source, f"TAC No.{number} の記事URLが目次と不一致です")
        topics = record.get("topics", [])
        if not topics:
            require(is_text(record.get("outside")), f"TAC No.{number} の対象外または未掲載理由が必要です")
            totals["対象外記事" if source else "未掲載"] += 1
            continue
        require(source and "outside" not in record, f"TAC No.{number} の範囲が矛盾しています")
        totals["比較記事"] += 1
        for topic in topics:
            label = topic["point"]
            require(is_text(label) and is_text(topic.get("why")), f"No.{number} の条件と照合理由を記入してください")
            kind = topic["coverage"]
            if kind == "章外":
                require(not any(topic.get(k) for k in ("item", "image", "choices", "evidence")),
                        f"{label} は章外です。章別PDFにない内容は出題・画像へ混入させません")
                totals[kind] += 1
                continue
            slug = topic["item"]
            require(kind in ("直接", "補足") and slug in scope["decisions"], f"{label} の出題先が未確認です")
            origin = scope["decisions"][slug]
            if kind == "直接":
                target = origin.get("also_tested_by", slug)
                require(target in items and "explained_by" not in origin, f"{label} の直接出題先がありません")
                question = items[target]["question"]
                require(topic.get("choices") == [question["choices"][k] for k in "AB"]
                        and topic.get("prompt") == question["prompt"], f"{label} の設問・両肢が変更されています")
            else:
                target = origin.get("explained_by", slug)
                require(target in items and not topic.get("choices") and not topic.get("prompt"),
                        f"{label} の補足を直接出題に含めないでください")
                recall = topic.get("recall", {})
                require(all(is_text(recall.get(k)) for k in ("question", "A", "B", "reason"))
                        and recall["A"] != recall["B"] and recall.get("answer") in ("A", "B"),
                        f"{label} の暗記チェックで条件を変えて答えられるようにしてください")
                lesson = items[target]["display_content"]["lesson"]
                require(is_text(topic.get("excerpt")) and topic["excerpt"] in lesson.get("more", ""),
                        f"{label} は解説への反映を確認できません")
            key = topic["image"]
            require(key in cards and is_text(topic.get("evidence")), f"{label} の参考画像がありません")
            card = cards[key]
            require(any(topic["evidence"] in cell for row in card["rows"] for cell in row),
                    f"{label} の確認箇所が参考画像内にありません")
            used.add(key)
            links.setdefault(target, set()).add(key)
            totals[kind] += 1
    require(used == set(cards), "扱いが不明な参考画像があります")
    totals.update({"参考画像": len(used), "画像付き設問": len(links)})
    for key, card in scope.get("illustrations", {}).items():
        require(key not in cards and card.get("items") and set(card["items"]) <= items.keys(),
                f"{key} の追加図の設問を確認してください")
        for slug in card["items"]:
            links.setdefault(slug, set()).add(key)
    for key, card in reference_cards(scope).items():
        require(re.fullmatch(r"[a-z0-9-]+", key) and is_text(card.get("title")) and is_text(card.get("source"))
                and card["rows"] and all(isinstance(row, list) and len(row) == 2 and all(map(is_text, row))
                                         for row in card["rows"]), f"{key} の画像表・出典が不正です")
        if drawing := card.get("sketch"):
            require(all(re.fullmatch(r"[0-9MLHVZCQAST. ,+-]+", path, re.I) and
                        re.fullmatch("#[0-9a-fA-F]{6}", fill) for path, fill in drawing["paths"])
                    and all(0 <= x < 360 and 0 < y < 132 and is_text(t) for x, y, t in drawing["labels"]),
                    f"{key} の模式図の線・色・説明を確認してください")
    for slug, keys in links.items():
        require(len(keys) <= 2, f"{slug} の参考画像は2枚までです")
    if audit is not None:
        verify_image_review(audit, links)
    return dict(totals), links


def reference_cards(scope):
    return {**scope["tac"]["cards"], **scope.get("illustrations", {})}


def shared_references(scope, links):
    """複数問に表示する画像を、暗記チェックを含む実際の演習順で点検する。"""
    uses = {}
    for phase in PHASES:
        for slug in scope["courses"][phase]:
            for picture in sorted(links.get(slug, ())):
                uses.setdefault(picture, []).append(slug)
    return {key: ids for key, ids in uses.items() if len(ids) > 1}


def _explanation_texts(item, cards, images):
    lesson = item.get("display_content", {}).get("lesson", {})
    parts = [item.get("principle", ""), item.get("conclusion", ""), item.get("reason", ""), *item.get("conditions", []),
             *(lesson.get(k, "") for k in ("heading", "takeaway", "mistake", "more", "more_title")),
             *(v for row in lesson.get("table", []) for v in row)]
    yield "解説", " ".join(parts)
    for key in sorted(images):
        card = cards[key]
        cells = [cell for row in card["rows"] for cell in row]
        labels = [text for _, _, text in card.get("sketch", {}).get("labels", [])]
        yield key, " ".join([card["title"], *cells, *labels])


def _recall_texts(scope):
    """補足の解答と理由も、掲載先の演習を終えた時点で読める。"""
    result = {}
    for number, article in scope["tac"].get("articles", {}).items():
        for i, topic in enumerate(article.get("topics", []), 1):
            if topic.get("coverage") != "補足":
                continue
            slug = topic["item"]
            target = scope["decisions"][slug].get("explained_by", slug)
            recall = topic["recall"]
            text = " ".join(recall[key] for key in ("question", "A", "B", "reason"))
            result.setdefault(target, []).append((f"暗記チェック {number}-{i}", text))
    return result


def earlier_choice_phrases(scope, items, links):
    """片方の肢に固有の連続7文字が、それ以前の設問や解説に出ていないか。"""
    def spans(text):
        text = unicodedata.normalize("NFKC", text)
        return {part[i:i+7] for part in re.split(r"[、。，,！？?\s]+", text)
                for i in range(len(part) - 6)}

    cards = reference_cards(scope)
    recalls = _recall_texts(scope)
    seen, results = {}, []
    for phase in PHASES:
        for slug in scope["courses"][phase]:
            item = items[slug]
            question = item["question"]
            prompt = spans(question["prompt"])
            choices = {k: spans(v) for k, v in question["choices"].items()}
            for side, other in (("A", "B"), ("B", "A")):
                matches = {}
                for phrase in sorted(choices[side] - choices[other] - prompt):
                    for origin in seen.get(phrase, ()):
                        matches.setdefault(origin, []).append(phrase)
                for (earlier, source), phrases in matches.items():
                    results.append(dict(earlier=earlier, later=slug, source=source,
                                        choice=side, phrases=phrases))
            sources = {"設問": prompt | choices["A"] | choices["B"]}
            for source, text in _explanation_texts(item, cards, links.get(slug, ())):
                sources[source] = spans(text)
            for source, text in recalls.get(slug, ()):
                sources[source] = spans(text)
            for source, phrases in sources.items():
                for phrase in phrases:
                    seen.setdefault(phrase, []).append((slug, source))
    return results


def comparison_rows(scope):
    """暗記事項・二択・画像の該当行を並べ、条件違いと両肢に共通の値を目視できるようにする。"""
    def numbers(text):
        text = re.sub("[₀-₉²³]", "", text)
        text = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", unicodedata.normalize("NFKC", text))
        return {n.rstrip("0").rstrip(".") if "." in n else n for n in re.findall(r"\d+(?:\.\d+)?", text)}

    cards = scope["tac"]["cards"]
    results = []
    for number, record in scope["tac"]["articles"].items():
        for topic in record.get("topics", []):
            if topic["coverage"] == "章外":
                continue
            if topic["coverage"] == "直接":
                prompt, (a, b) = topic["prompt"], topic["choices"]
            else:
                recall = topic["recall"]
                prompt, a, b = recall["question"], recall["A"], recall["B"]
            rows = [row for row in cards[topic["image"]]["rows"]
                    if any(topic["evidence"] in cell for cell in row)]
            results.append(dict(article=number, point=topic["point"], item=topic["item"],
                                coverage=topic["coverage"], prompt=prompt, A=a, B=b,
                                common_values=sorted(numbers(a) & numbers(b)),
                                image=topic["image"], rows=rows))
    return results


def earlier_examples(scope, items, links):
    """先に開く解説・図の例と、後で選ぶ数値の重なりを列挙する。正誤の判定は行わない。"""
    def numbers(value):
        # 数式・寸法の積を分け、m²の2や「第45条」の45を値として扱わない。
        value = unicodedata.normalize("NFKC", value.replace("²", "").replace("³", ""))
        value = re.sub(r"第?\d+(?:年|月|条|項|号|階|枚|本)", "", value)
        values = {v.rstrip("0").rstrip(".") if "." in v else v
                  for v in re.findall(r"\d+(?:\.\d+)?", value)}
        return values - {"0", "1", "2"}

    order = [key for phase in PHASES for key in scope["courses"][phase]]
    cards = reference_cards(scope)
    recalls = _recall_texts(scope)
    examples, results = [], []
    for slug in order:
        item = items[slug]
        question = item["question"]
        prompt = numbers(question["prompt"])
        choices = numbers(" ".join(question["choices"].values()))
        for earlier, source, values in examples:
            overlap = values & (prompt | choices)
            if len(overlap) >= 2 and overlap & prompt and overlap & choices:
                results.append({"earlier": earlier, "later": slug, "source": source, "values": sorted(overlap)})
        examples.extend((slug, source, numbers(text)) for source, text in
                        _explanation_texts(item, cards, links.get(slug, ())))
        examples.extend((slug, source, numbers(text)) for source, text in recalls.get(slug, ()))
    return results


def verify_image_review(audit, links):
    checks = audit.get("参考画像監査", {})
    require(checks.keys() == links.keys(), "TACの参考画像を設問ごとに確認してください")
    for slug, keys in links.items():
        require(set(checks[slug]) == keys, f"{slug} の画像と設問の対応が変わっています")
        for key in keys:
            row = checks[slug][key]
            require(all(is_text(row.get(field)) for field in ("着目点", "条件と単位", "表示と拡大"))
                    and row.get("判定") == "合格", f"{slug} の {key} は画像の確認が未完了です")


def verify_sheet_images(comparison, audit, values):
    """画像のない本番行・別ID・別画像・着目点だけの空登録を見逃さない。"""
    rows = {r[12]: r for r in values[1:] if len(r) == 24}
    keys = {slug: key for key, slug in comparison["candidate_ids"].items()}
    for slug, references in audit["参考画像監査"].items():
        require(slug in keys and keys[slug] in rows, f"{slug} の画像を照合する問題行がありません")
        cells = rows[keys[slug]]
        consumed = set()
        for key, check in references.items():
            image, source = check.get("画像URL"), check.get("出典URL")
            require(is_text(image) and urlsplit(image).scheme == "https" and urlsplit(image).hostname
                    and is_text(source) and urlsplit(source).scheme in ("http", "https") and urlsplit(source).hostname,
                    f"{slug} の {key} の画像・出典URLを確認してください")
            triple = [image, source, check["着目点"]]
            require(image not in consumed and triple in (cells[17:20], cells[20:23]),
                    f"{slug} の {key} が実際のR〜W列にありません")
            consumed.add(image)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("index", type=Path, help="取得したTAC目次のHTML")
    args = parser.parse_args()
    observed = inventory(args.index.read_text(encoding="utf-8"))
    if observed != checklist():
        parser.error("目次が変わりました。リンクと未掲載理由を再確認してください\n"+json.dumps(observed))
    print(f"構造欄 {len(observed)}件、うちリンクあり {sum(bool(v) for v in observed.values())}件")
