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

  function figure({ url, caption }, title, number) {
    const frame = document.createElement("figure");
    frame.className = "explanation-image";
    if (caption) {
      const note = document.createElement("figcaption");
      note.textContent = caption;
      frame.append(note);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", title + "の画像" + number + "を拡大");
    const img = new Image();
    img.alt = caption || title + "の解説画像";
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    button.append(img);
    button.onclick = () => {
      document.dispatchEvent(new CustomEvent("architect:zoom", { detail: { img, title } }));
    };
    frame.append(button);
    img.onerror = () => {
      const section = frame.closest(".lesson-images");
      frame.remove();
      if (section && !section.querySelector(".explanation-image")) section.hidden = true;
    };
    img.src = url;
    return frame;
  }

  function appendSources(answer, images) {
    const sources = answer.querySelector(".lesson-sources");
    const list = document.createElement(sources ? "div" : "details");
    list.className = "image-sources";
    images.forEach(({ source }, index) => {
      if (!source) return;
      const link = document.createElement("a");
      link.href = source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      const name = link.hostname === "plaza.rakuten.co.jp" && link.pathname.startsWith("/mikao/")
        ? "ミカオ建築館" : names.get(link.hostname) || link.hostname;
      const number = images.length > 1 ? index + 1 : "";
      link.textContent = "参考画像" + number + "　" + name + " ↗";
      list.append(link);
    });
    if (!list.childElementCount) return;
    if (sources) return sources.append(list);

    // A card without authored sources still needs a home for image credits.
    list.classList.add("lesson-sources");
    const summary = document.createElement("summary");
    summary.textContent = "根拠・出典";
    list.prepend(summary);
    const footer = answer.querySelector(".lesson-footer");
    if (footer) footer.prepend(list);
    else answer.querySelector(".three-point").after(list);
  }

  function bindImages(panel) {
    const chapter = panel.dataset.chapter ?? document.body.dataset.chapter;
    const answer = panel.querySelector("[data-answer-disclosure]");
    const explanation = answer.querySelector(".three-point");
    const supplement = answer.querySelector(".lesson-images");
    if (!supplement && answer.querySelector(".rule-lesson")) return;
    const title = answer.querySelector("h4").textContent;
    let rendered;
    let pending = false;
    async function render() {
      if (!answer.open) return;
      const images = (await chapterImages(chapter))[panel.dataset.studyId];
      if (!answer.open) return;
      if (rendered !== images) {
        rendered = images;
        answer.querySelectorAll(".explanation-image, .image-sources").forEach(node => node.remove());
        pending = Boolean(images?.length);
        if (supplement) supplement.hidden = !pending;
        if (pending) appendSources(answer, images);
      }
      // Credits are available even when the learner has collapsed the images.
      if (!pending || supplement?.open === false) return;
      pending = false;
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
