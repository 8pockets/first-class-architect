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
    enlarge.onclick = button.onclick = () => {
      document.dispatchEvent(new CustomEvent("architect:zoom", { detail: { img, title } }));
    };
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
    const explanation = answer.querySelector(".three-point");
    const supplement = answer.querySelector(".lesson-images");
    if (!supplement && answer.querySelector(".rule-lesson")) return;
    const title = answer.querySelector("h4").textContent;
    let rendered;
    async function render() {
      if (!answer.open) return;
      const images = (await chapterImages(chapter))[panel.dataset.studyId];
      if (!answer.open) return;
      if (supplement) {
        supplement.hidden = !images?.length;
        if (!supplement.open) return;
      }
      if (rendered === images) return;
      rendered = images;
      answer.querySelectorAll(".explanation-image").forEach(node => node.remove());
      if (!images?.length) return;
      const frames = images.map((entry, i) => figure(entry, title, i + 1));
      if (supplement) supplement.append(...frames);
      else explanation.after(...frames);
    }
    answer.addEventListener("toggle", render);
    supplement?.addEventListener("toggle", render);
    if (answer.open) render();
  }

  const attach = root => root.querySelectorAll(".principle-card[data-study-id]").forEach(bindImages);
  attach(document);
  document.addEventListener("architect:cards", event => attach(event.detail));
})();
