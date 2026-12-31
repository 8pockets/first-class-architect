"""出題原典をもとに作った比較表を、解答後に開く拡大可能な参考画像にする。"""
from base64 import b64encode
from html import escape
import re
import unicodedata


def lines(value, width):
    line, length = "", 0
    for part in re.findall(r"\d{1,3}(?:,\d{3})+(?:\.\d+)?(?:[a-zA-Z]+(?:/[a-zA-Z]+[²³]?)?)?|[A-Za-z0-9₀₁₂₃]+(?:[./][A-Za-z0-9]+)*[²³]?|.", value):
        size = sum(2 if unicodedata.east_asian_width(c) in "WFA" else 1 for c in part)
        if length and size + length > width and part not in "、。）」":
            yield line
            line, length = "", 0
        line += part
        length += size
    if line:
        yield line


def comparison_svg(card):
    def label(x, y, text, fill="#173846", size=15, weight=500):
        return (f'<text x="{x}" y="{y}" fill="{fill}" font-size="{size}" font-weight="{weight}">'
                f'{escape(text)}</text>')

    title = list(lines(card["title"], 35))
    y = len(title)*25+23
    body = [f'<rect width="360" height="{y}" fill="#194354"/>']
    body.extend(label(15, 30+i*25, line, "#ffffff", 17, 650) for i, line in enumerate(title))
    if drawing := card.get("sketch"):
        body.append(f'<g transform="translate(0,{y})"><rect width="360" height="132" fill="white"/>')
        body.extend(f'<path d="{escape(path)}" fill="{escape(fill)}"/>' for path, fill in drawing["paths"])
        body.extend(label(x, dy, name) for x, dy, name in drawing["labels"])
        body.append("</g>")
        y += 132
    for n, (left, right) in enumerate(card["rows"]):
        a, b = list(lines(left, 13)), list(lines(right, 26))
        height = max(len(a), len(b))*22 + 22
        fill = "#eff6f4" if n % 2 == 0 else "#ffffff"
        body.append(f'<rect width="360" height="{height}" y="{y}" fill="{fill}"/>')
        body.extend(label(11, y+25+i*22, line, "#075e51", 15, 650) for i, line in enumerate(a))
        body.extend(label(131, y+25+i*22, line) for i, line in enumerate(b))
        y += height
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="{y}" viewBox="0 0 360 {y}" '
            f'font-family="sans-serif" lang="ja"><title>{escape(card["title"])}</title>{"".join(body)}</svg>')


def image_block(key, card):
    data = b64encode(comparison_svg(card).encode()).decode()
    alt = "。".join([card["title"], *("、".join(row) for row in card["rows"])])
    return (f'<figure class="study-image" data-reference="{escape(key)}"><figcaption>参考画像　'
            f'{escape(card["title"])}</figcaption><button type="button" aria-label="参考画像を拡大">'
            f'<img alt="{escape(alt)}" width="360" src="data:image/svg+xml;base64,{data}"></button>'
            f'<small>{escape(card["source"])}</small></figure>')


VIEWER = """
<style>
.study-image{margin:16px 0;background:#f5f9f8;padding:12px;border-radius:12px;line-height:1.6}
.study-image figcaption{font-weight:bold;font-size:15px}
.study-image small{display:block;color:#41616b;font-size:12px}
.study-image button{display:block;background:transparent;border:none;cursor:zoom-in;margin:8px auto;padding:0;max-width:100%}
.study-image img{max-width:100%;display:block;height:auto}
#memory-viewer{padding:12px;border:0;border-radius:12px;max-width:94vw;max-height:92vh}
#memory-viewer::backdrop{background:#0d2539ac}
#memory-viewer button{position:sticky;top:0;left:0;display:block;min-height:44px;margin:0 0 8px auto}
#memory-viewer img{display:block;width:620px;max-width:none;height:auto}
</style>
<dialog id="memory-viewer" aria-label="参考画像の拡大">
<button type="button">閉じる</button><img alt=""></dialog>
<script>
(()=>{
 const view=document.getElementById('memory-viewer'), img=view.querySelector('img');
 view.querySelector('button').onclick=()=>view.close();
 document.addEventListener('click', ev=>{
   const src=ev.target.closest('.study-image button')?.querySelector('img');
   if(!src)return;
   img.src=src.src; img.alt=src.alt; view.showModal();view.scrollTo(0,0);
 });
})();
</script>
"""
