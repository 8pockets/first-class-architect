(() => {
  "use strict";

  // A single native dialog keeps focus and dismissal independent of quiz actions.
  const modal = document.createElement("dialog");
  modal.className = "image-viewer";
  modal.setAttribute("aria-labelledby", "image-title");
  modal.innerHTML = `
    <header><strong id="image-title"></strong>
      <button type="button" aria-label="閉じる" autofocus>×</button></header>
    <div class="image-stage"><div class="image-picture"></div></div>
    <footer>
      <button type="button" aria-label="縮小">−</button>
      <button type="button" aria-label="全体を表示">100%</button>
      <button type="button" aria-label="拡大">＋</button>
    </footer>`;
  document.body.append(modal);
  const stage = modal.querySelector(".image-stage");
  const picture = stage.querySelector(".image-picture");
  const [close, minus, reset, plus] = modal.querySelectorAll("button");
  const pointers = new Map();
  let pinch = null;
  let fittedWidth = 0, fittedHeight = 0;
  let scale = 1, x = 0, y = 0;
  const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
  function paint() {
    // Lay out the visible image directly instead of scaling a clipped layer in Safari.
    const width = fittedWidth * scale, height = fittedHeight * scale;
    const left = (stage.clientWidth - width) / 2;
    const top = (stage.clientHeight - height) / 2;
    x = clamp(x, Math.max(0, -left));
    y = clamp(y, Math.max(0, -top));
    picture.style.width = width + "px";
    picture.style.height = height + "px";
    picture.style.left = left + x + "px";
    picture.style.top = top + y + "px";
    reset.textContent = Math.round(scale * 100) + "%";
    minus.disabled = scale <= 1;
    plus.disabled = scale >= 6;
    stage.style.cursor = scale > 1 ? "grab" : "zoom-in";
  }
  function imagePoint(focusX, focusY) {
    return { x: (focusX - x) / scale, y: (focusY - y) / scale };
  }
  function zoom(target, focusX = 0, focusY = 0, anchor = imagePoint(focusX, focusY)) {
    scale = Math.max(1, Math.min(6, target));
    x = focusX - anchor.x * scale;
    y = focusY - anchor.y * scale;
    paint();
  }
  function fit() {
    if (!modal.open) return;
    const img = picture.firstElementChild;
    const size = img.viewBox?.baseVal;
    const width = size?.width || img.naturalWidth;
    const height = size?.height || img.naturalHeight;
    if (!width || !height) return;
    const ratio = Math.min(stage.clientWidth / width, stage.clientHeight / height);
    fittedWidth = width * ratio;
    fittedHeight = height * ratio;
    paint();
  }
  function view(img, title) {
    modal.querySelector("strong").textContent = title;
    const copy = img instanceof HTMLImageElement ? new Image() : img.cloneNode(true);
    if (copy instanceof HTMLImageElement) {
      copy.alt = img.alt;
      copy.referrerPolicy = img.referrerPolicy;
      copy.draggable = false;
      copy.onload = fit;
      copy.src = img.currentSrc || img.src;
    } else if (copy.hasAttribute("aria-labelledby")) {
      // Supplemental diagrams use a named title in the original card.
      copy.querySelector("title")?.removeAttribute("id");
      copy.removeAttribute("aria-labelledby");
      copy.setAttribute("aria-label", diagramLabel(img));
    }
    picture.replaceChildren(copy);
    modal.showModal();
    fit();
    zoom(1);
  }

  document.addEventListener("architect:zoom", ({ detail }) => view(detail.img, detail.title));
  function diagramLabel(svg) {
    return svg.getAttribute("aria-label") || svg.querySelector("title")?.textContent || "問題の図";
  }
  function bindDiagrams(root) {
    for (const svg of root.querySelectorAll(".question-figure > svg, .practice-figure > svg, .lesson-figure > svg")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "figure-zoom";
      button.setAttribute("aria-label", "図を拡大　" + diagramLabel(svg));
      button.setAttribute("aria-haspopup", "dialog");
      const title = svg.closest(".lesson-figure") ? "解説の図"
        : svg.closest(".practice-figure") ? "追加資料の図" : "問題の図";
      button.onclick = () => view(svg, title);
      svg.replaceWith(button);
      button.append(svg);
    }
  }
  bindDiagrams(document);
  document.addEventListener("architect:cards", event => bindDiagrams(event.detail));
  close.onclick = () => modal.close();
  window.addEventListener("hashchange", () => { if (modal.open) modal.close(); });
  modal.onclose = () => {
    pointers.clear();
    pinch = null;
    fittedWidth = fittedHeight = 0;
    picture.replaceChildren();
  };
  minus.onclick = () => zoom(scale / 1.5);
  plus.onclick = () => zoom(scale * 1.5);
  reset.onclick = () => zoom(1);
  if (typeof ResizeObserver === "function") new ResizeObserver(fit).observe(stage);
  else window.addEventListener("resize", fit);
  function updatePinch() {
    const [a, b] = pointers.values();
    const box = stage.getBoundingClientRect();
    const focusX = (a.x + b.x - box.left - box.right) / 2;
    const focusY = (a.y + b.y - box.top - box.bottom) / 2;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    // Keep the original distance and image point even when zoom or pan hits a limit.
    if (!pinch) {
      if (distance) pinch = { distance, scale, anchor: imagePoint(focusX, focusY) };
      return;
    }
    zoom(pinch.scale * distance / pinch.distance, focusX, focusY, pinch.anchor);
  }
  stage.onpointerdown = event => {
    if (pointers.size >= 2) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) updatePinch();
  };
  stage.onpointermove = event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 2) return updatePinch();
    x += event.clientX - previous.x;
    y += event.clientY - previous.y;
    paint();
  };
  stage.onpointerup = stage.onpointercancel = stage.onlostpointercapture = event => {
    if (pointers.delete(event.pointerId)) pinch = null;
  };
  stage.ondblclick = event => {
    const box = stage.getBoundingClientRect();
    zoom(scale > 1 ? 1 : 2, event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
})();
