"""Index generated card markup once instead of scanning the page for each ID."""


def cards_by_code(html: str, card_class: str = "principle-card") -> dict[str, str]:
    cards = {}
    for chunk in html.split(f'<article class="{card_class}" id="')[1:]:
        code, _, content = chunk.partition('"')
        assert code not in cards, f"duplicate card ID: {code}"
        body, closing, _ = content.partition("</article>")
        assert closing, f"unterminated card: {code}"
        cards[code] = body
    return cards
