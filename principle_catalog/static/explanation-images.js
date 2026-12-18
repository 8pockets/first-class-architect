(() => {
  "use strict";
  const names = new Map([
    ["kentikushi-blog.tac-school.co.jp", "井澤式比較暗記法"],
    ["www.maruhiko.co.jp", "丸彦渡辺建設"],
  ]);
  const cache = new Map();
  async function chapterImages(chapter) {
    const previous = cache.get(chapter);
    if (previous?.expires > Date.now()) return previous.data;
    const data = fetch("/api/v1/explanation-images/" + encodeURIComponent(chapter), {
      credentials: "omit", cache: "no-store",
    })
      .then(response => {
        if (!response.ok) throw new Error("Image list unavailable");
        return response.json();
      })
      .then(({ images, expiresAt }) => {
        cache.set(chapter, { data: images, expires: expiresAt });
        return images;
      })
      .catch(() => {
        cache.delete(chapter);
        return {};
      });
    cache.set(chapter, { data, expires: Date.now() + 300_000 });
    return data;
  }

  function figure({ url, source, caption }, title, number) {
    const frame = document.createElement("figure");
    frame.className = "explanation-image";
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", title + "の画像" + number + "を拡大");
    const img = new Image();
    img.alt = caption || title + "の解説画像";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    const enlarge = document.createElement("button");
    enlarge.type = "button";
    enlarge.setAttribute("aria-haspopup", "dialog");
    enlarge.setAttribute("aria-label", "拡大　" + title + "の画像" + number);
    enlarge.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></svg>拡大';
    button.prepend(img);
    enlarge.onclick = button.onclick = () => view(img, title);
    const info = document.createElement("figcaption");
    const note = document.createElement("p");
    if (caption) {
      note.textContent = caption;
      info.append(note);
    }
    info.append(enlarge);
    if (source) {
      const link = document.createElement("a");
      link.href = source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const name = link.hostname === "plaza.rakuten.co.jp" && link.pathname.startsWith("/mikao/")
        ? "ミカオ建築館" : names.get(link.hostname) || link.hostname;
      link.textContent = "出典　" + name + " ↗";
      info.append(link);
    }
    frame.append(button, info);
    img.onerror = () => {
      if (!source) return frame.remove();
      button.remove();
      note.remove();
      enlarge.remove();
    };
    img.src = url;
    return frame;
  }

  function bindImages(panel) {
    const chapter = panel.dataset.chapter ?? document.body.dataset.chapter;
    const answer = panel.querySelector("[data-answer-disclosure]");
    const after = answer.querySelector(".answer-row");
    const title = answer.querySelector("h4").textContent;
    let rendered;
    async function render() {
      if (!answer.open) return;
      const images = (await chapterImages(chapter))[panel.dataset.studyId];
      if (!answer.open || rendered === images) return;
      rendered = images;
      answer.querySelectorAll(".explanation-image").forEach(node => node.remove());
      if (images?.length) after.after(...images.map((entry, i) => figure(entry, title, i + 1)));
    }
    answer.addEventListener("toggle", render);
    if (answer.open) render();
  }

  const attach = root => root.querySelectorAll(".principle-card[data-study-id]").forEach(bindImages);
  attach(document);
  document.addEventListener("architect:cards", event => attach(event.detail));

  // A single native dialog keeps focus and dismissal independent of quiz actions.
  const modal = document.createElement("dialog");
  modal.className = "image-viewer";
  modal.setAttribute("aria-labelledby", "image-title");
  modal.innerHTML = `
    <header><strong id="image-title"></strong>
      <button type="button" aria-label="閉じる" autofocus>×</button></header>
    <div class="image-stage"><img draggable="false" referrerpolicy="no-referrer"></div>
    <footer>
      <button type="button" aria-label="縮小">−</button>
      <button type="button" aria-label="全体を表示">100%</button>
      <button type="button" aria-label="拡大">＋</button>
    </footer>`;
  document.body.append(modal);
  const stage = modal.querySelector(".image-stage");
  const picture = stage.querySelector("img");
  const [close, minus, reset, plus] = modal.querySelectorAll("button");
  const pointers = new Map();
  let scale = 1, x = 0, y = 0;
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  function paint() {
    x = clamp(x, Math.max(0, (picture.offsetWidth * scale - stage.clientWidth) / 2));
    y = clamp(y, Math.max(0, (picture.offsetHeight * scale - stage.clientHeight) / 2));
    picture.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    reset.textContent = Math.round(scale * 100) + "%";
    minus.disabled = scale <= 1;
    plus.disabled = scale >= 6;
    stage.style.cursor = scale > 1 ? "grab" : "zoom-in";
  }
  function zoom(target, focusX = 0, focusY = 0) {
    const next = Math.max(1, Math.min(6, target));
    x = focusX - (focusX - x) * (next / scale);
    y = focusY - (focusY - y) * (next / scale);
    scale = next;
    paint();
  }
  function fit() {
    if (!modal.open || !picture.naturalWidth) return;
    const ratio = picture.naturalWidth / picture.naturalHeight;
    picture.style.width = Math.min(stage.clientWidth, stage.clientHeight * ratio) + "px";
    paint();
  }
  picture.onload = fit;
  function view(img, title) {
    modal.querySelector("strong").textContent = title;
    picture.alt = img.alt;
    picture.src = img.src;
    modal.showModal();
    fit();
    zoom(1);
  }
  close.onclick = () => modal.close();
  window.addEventListener("hashchange", () => { if (modal.open) modal.close(); });
  modal.onclose = () => {
    pointers.clear();
    picture.removeAttribute("src");
  };
  minus.onclick = () => zoom(scale / 1.5);
  plus.onclick = () => zoom(scale * 1.5);
  reset.onclick = () => zoom(1);
  window.addEventListener("resize", fit);
  function gesture() {
    const [a, b = a] = pointers.values();
    const box = stage.getBoundingClientRect();
    return {
      x: (a.clientX + b.clientX - box.left - box.right) / 2,
      y: (a.clientY + b.clientY - box.top - box.bottom) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  }
  stage.onpointerdown = event => {
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  };
  stage.onpointermove = event => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, event);
    const after = gesture();
    x += after.x - before.x;
    y += after.y - before.y;
    zoom(before.distance ? scale * after.distance / before.distance : scale, after.x, after.y);
  };
  stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = event => pointers.delete(event.pointerId);
  stage.ondblclick = event => {
    const box = stage.getBoundingClientRect();
    zoom(scale > 1 ? 1 : 2, event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
})();
