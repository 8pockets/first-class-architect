(() => {
  "use strict";

  // Pure calculations. The values used by the question stay separate from the experiment.
  const baseline = {
    "construction-join": { days: 4 },
    "construction-delay": { late: 5 },
    "construction-contract": { amount: 8000 },
    "construction-scaffold": { days: 59 },
    "construction-removal": { area: 80 },
    "planning-limit": { drift: 20 },
    "planning-center": { east: 2 },
    "planning-pdelta": { delta: 30 },
    "planning-length": { length: 2 },
    "loads-speed": { speed: 36 },
    "loads-rt": { period: 1.2 },
    "loads-brace-share": { share: 50 },
    "loads-site-gain": { period: 0.8 },
    "loads-depth": { depth: 24 },
    "foundation-soil-spring": { multiplier: 1 },
    "foundation-rigidity": { multiplier: 1 },
    "timber-quantity": { length: 13 },
    "timber-balance": { smaller: 0.8 },
    "rc-order": { limit: 0.8 },
    "rc-slab": { span: 2800 },
    "rc-vibration": { thickness: 150 },
    "rc-modulus": { strength: 48 },
    "rc-span": { span: 4 },
    "rc-spacing": { distance: 800 },
    "rc-moment": { depth: 50 },
    "rc-pitch": { depth: 440 },
    "yield-ratio": { stress: 325 },
    slenderness: { length: 4000 },
    plate: { thickness: 12 },
    uplift: { load: 20 },
    damper: { support: 3 },
    slip: { faces: 2 },
    bolts: { faces: 2, period: "long" },
    "edge-min": { diameter: 20, finish: "cut" },
    "edge-max": { thickness: 9 },
    brace: { sevenths: 6 },
  };
  const minimum = { 12: [22, 18], 16: [28, 22], 20: [34, 26], 22: [38, 28], 24: [44, 32], 27: [49, 36] };
  const facesName = (m) => (m === 2 ? "二面" : "一面");
  const periodName = (p) => (p === "long" ? "長期" : "短期");
  const finishName = (f) => (f === "cut" ? "せん断切断縁" : "圧延縁");
  const digit = (n) => String(+n.toFixed(3));
  const fraction = (n) => (n === 0 ? "0" : n === 7 ? "1" : n + "/7");
  function capacity({ faces, period }) {
    const coefficient = ((period === "long" ? 30 : 45) * faces) / 100;
    const perBolt = coefficient * 200;
    return { coefficient, perBolt, count: Math.ceil(300 / perBolt) };
  }
  function edgeMin({ diameter, finish }) {
    if (!Object.hasOwn(minimum, diameter)) throw Error("表にない軸径");
    return minimum[diameter][finish === "cut" ? 0 : 1];
  }
  function edgeMax({ thickness }) {
    return Math.min(12 * thickness, 150);
  }
  // Integer steps make the exact boundary selectable. n represents β = n/7.
  const factor = (n) => (n <= 5 ? (10 + n) / 10 : 1.5);
  const numberLabel = (n) => (n === 1 ? "1.0" : digit(n));
  const measure = (text, unit) => `<span class="measure">${text}<small>${unit}</small></span>`;
  const strong = (s) => `<strong>${s}</strong>`;
  const td = (v, on = false) => `<td${on ? ' class="mark"' : ""}>${v}</td>`;
  function dataTable(head, rows, extra = "") {
    return `<table class="matrix ${extra}"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(([key, ...cells]) => `<tr><th scope="row">${key}</th>${cells.map((cell) => (Array.isArray(cell) ? td(...cell) : td(cell))).join("")}</tr>`).join("")}</tbody></table>`;
  }
  function comparison(rows, original = "今回の問題") {
    return dataTable(
      ["項目", original, "試した条件"],
      rows.map((r, i) => (i === rows.length - 1 ? [r[0], strong(r[1]), [strong(r[2]), true]] : r)),
      "compareTable",
    );
  }
  function control(name, label, options, state) {
    return `<div class="ctrl"><span>${label}</span><div class="options" role="group" aria-label="${label}">${options
      .map(
        ([value, desc]) =>
          `<button type="button" data-param="${name}" data-value="${value}" aria-pressed="${state[name] === value}">${desc}</button>`,
      )
      .join("")}</div></div>`;
  }
  function track(name, label, min, max, step, stops, state, format) {
    return `<div class="rangeControl">
      <label for="demo-track">${label}<output for="demo-track">${format(state[name])}</output></label>
      <input type="range" id="demo-track" data-param="${name}" min="${min}" max="${max}" step="${step}" value="${state[name]}" aria-valuetext="${format(state[name])}">
      <div class="stops" role="group" aria-label="例を選ぶ">${stops.map((v) => `<button type="button" data-param="${name}" data-value="${v}" aria-pressed="${state[name] === v}">${format(v)}</button>`).join("")}</div>
    </div>`;
  }
  function controls(kind, s) {
    const friction = () =>
      control(
        "faces",
        "摩擦面",
        [
          [1, "一面"],
          [2, "二面"],
        ],
        s,
      );
    switch (kind) {
      case "construction-scaffold":
        return track("days", "組立てから解体まで", 40, 80, 1, [40, 59, 60, 80], s, v => v + "日");
      case "construction-removal":
        return track("area", "解体面積", 1, 100, 1, [10, 11, 79, 80], s, v => v + "㎡");
      case "construction-contract":
        return track("amount", "下請契約の総額", 6000, 10000, 100, [6000, 7900, 8000, 10000], s, v => v + "万");
      case "construction-join":
        return track("days", "アの所要日数", 2, 10, 1, [2, 4, 6, 8, 10], s, v => v + "日");
      case "construction-delay":
        return track("late", "当初7日の経路の遅れ", 0, 7, 1, [0, 2, 3, 5, 7], s, v => v + "日");
      case "planning-limit":
        return track("drift", "上下の床のずれ", 0, 30, 1, [15, 20, 25, 26], s, v => v + " mm");
      case "planning-center":
        return track("east", "東壁の硬さ（補強前を1）", 1, 4, 0.5, [1, 1.5, 2, 3, 4], s, digit);
      case "planning-pdelta":
        return track("delta", "柱頭のずれ", 0, 60, 1, [0, 15, 30, 60], s, v => v + " mm");
      case "planning-length":
        return track("length", "座屈長さ", 2, 8, 0.5, [2, 3, 4, 8], s, v => v + " m");
      case "loads-speed":
        return track("speed", "基準風速", 30, 46, 1, [30, 33, 36, 45], s, lessons[kind].format);
      case "loads-rt":
        return track("period", "設計用一次固有周期", 0.1, 2.4, 0.1, [0.4, 0.6, 0.9, 1.2, 1.6], s, lessons[kind].format);
      case "loads-brace-share":
        return track("share", "筋かいの負担割合", 1, 100, 1, [30, 31, 50, 70, 71], s, lessons[kind].format);
      case "loads-site-gain":
        return track("period", "建物の固有周期", 0.16, 1.12, 0.008, [0.4, 0.64, 0.8, 0.864, 1], s, lessons[kind].format);
      case "loads-depth":
        return track("depth", "地盤面からの深さ", 0, 32, 1, [0, 10, 20, 24, 32], s, lessons[kind].format);
      case "foundation-soil-spring":
      case "foundation-rigidity":
        return track("multiplier", kind === "foundation-rigidity" ? "杭の曲げ剛性" : "水平地盤反力係数",
          0.5, 4, 0.5, [0.5, 1, 2, 4], s, lessons[kind].format);
      case "timber-quantity":
        return track("length", "存在壁量", 10, 18, 1, [11, 13, 14, 15], s, lessons[kind].format);
      case "timber-balance":
        return track("smaller", "小さい側の充足率", 0.4, 1.6, 0.1, [0.4, 0.7, 0.8, 0.9, 1.6], s, lessons[kind].format);
      case "rc-order":
        return track("limit", "せん断の限界（倍率）", 0.5, 1.5, 0.1, [0.5, 0.8, 1, 1.2, 1.5], s, lessons[kind].format);
      case "rc-slab":
        return track("span", "短辺の長さ", 2000, 4800, 200, [2800, 3200, 3400, 4800], s, mm);
      case "rc-vibration":
        return track("thickness", "床版の厚さ", 140, 160, 1, [149, 150, 151], s, mm);
      case "rc-modulus":
        return track("strength", "設計基準強度", 24, 60, 6, [24, 36, 48, 60], s, v => v + " N/mm²");
      case "rc-span":
        return track("span", "内法スパン", 3, 8, 1, [3, 4, 6, 8], s, v => v + " m");
      case "rc-spacing":
        return track("distance", "梁面からの距離", 0, 1800, 1, [800, 1000, 1001, 1500], s, mm);
      case "rc-moment":
        return track("depth", "下縁から重心まで", 40, 100, 5, [40, 50, 75, 100], s, mm);
      case "rc-pitch":
        return track("depth", "梁の全せい", 300, 700, 20, [440, 480, 500, 520], s, mm);
      case "yield-ratio":
        return control("stress", "鋼材", [[325, "X"], [450, "Y"]], s);
      case "slenderness":
        return track("length", "座屈長さ Lk", 1000, 6000, 200, [1000, 2000, 4000, 6000], s, v => v + " mm");
      case "plate":
        return track("thickness", "板厚 t", 4, 16, 1, [4, 6, 8, 12, 16], s, v => v + " mm");
      case "uplift":
        return track("load", "積載荷重", 0, 30, 1, [0, 10, 20, 30], s, v => v + " kN");
      case "damper":
        return track("support", "支持部の変形", 0, 10, 1, [0, 3, 5, 7, 10], s, v => v + " mm");
      case "slip":
        return friction();
      case "bolts":
        return `<div class="paired">${friction()}${control(
          "period",
          "荷重期間",
          [
            ["long", "長期"],
            ["short", "短期"],
          ],
          s,
        )}</div>`;
      case "edge-min":
        return (
          `<div class="ctrl"><label for="demo-diam">軸径</label><div class="selectWrap"><select id="demo-diam" data-param="diameter">${Object.keys(
            minimum,
          )
            .map((d) => `<option value="${d}" ${+d === s.diameter ? "selected" : ""}>${d} mm</option>`)
            .join("")}</select></div></div>` +
          control(
            "finish",
            "縁の加工",
            [
              ["cut", "せん断切断縁"],
              ["rolled", "圧延縁"],
            ],
            s,
          )
        );
      case "edge-max":
        return track("thickness", "板厚 t", 6, 25, 0.5, [6, 9, 12.5, 16, 25], s, (v) => v + " mm");
      case "brace":
        return track("sevenths", "筋かいの分担率 β", 0, 7, 1, [0, 4, 5, 6, 7], s, fraction);
    }
  }

  const ink = "#263b50",
    secondary = "#50657a",
    orange = "#eb750b",
    accent = "#a74a00",
    blue = "#146bd5";
  const stroke = (x, y, a, b, c = ink, w = 1.3, extra = "") =>
    `<line x1="${x}" y1="${y}" x2="${a}" y2="${b}" stroke="${c}" stroke-width="${w}" ${extra}/>`;
  const path = (d, c = ink, w = 1.4, fill = "none", extra = "") =>
    `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="${fill}" stroke-linejoin="round" ${extra}/>`;
  const words = (x, y, t, c = ink, anchor = "middle", size = 13, weight = 600) =>
    `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${c}">${t}</text>`;
  const dot = (x, y, r, c, edge = "none", w = 1) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${edge}" stroke-width="${w}"/>`;
  const box = (x, y, w, h, c, border = "none", radius = 0) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="${radius}" stroke="${border}"/>`;
  const dash = 'stroke-dasharray="4 3"';
  function metric(x1, x2, y, text, dy = -8) {
    return (
      stroke(x1, y, x2, y, orange, 1.5) +
      path(`M${x1} ${y}l6 -3v6z M${x2} ${y}l-6 -3v6z`, orange, 1, orange) +
      words((x1 + x2) / 2, y + dy, text, accent, "middle", 14, 680)
    );
  }
  function drawing(id, title, h, content) {
    return `<svg class="draft" role="img" data-diagram="${id}" aria-label="${title}" viewBox="0 0 354 ${h}">
    <defs>
    <linearGradient id="${id}plate" x2="0" y2="1"><stop stop-color="#e9eff5"/><stop offset="1" stop-color="#b6c6d9"/></linearGradient>
    <linearGradient id="${id}steel"><stop stop-color="#8195aa"/><stop offset=".36" stop-color="#e9eff7"/><stop offset=".7" stop-color="#c6d2df"/><stop offset="1" stop-color="#7b92aa"/></linearGradient>
    <pattern id="${id}hatch" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M-1 1L1 -1M0 5L5 0M4 6L6 4" stroke="#8396aa" opacity=".49" stroke-width=".65"/></pattern>
    </defs>${content}</svg>`;
  }
  function boltSection(faces) {
    const twin = faces === 2,
      center = 175,
      mid = twin ? 98 : 108,
      top = mid - 36,
      bottom = mid + (twin ? 36 : 12);
    let a = "";
    const plate = (x, y, w) =>
      box(x, y, w, 24, "url(#boltplate)", ink, 1) + box(x + 1, y + 1, w - 2, 22, "url(#bolthatch)");
    const pull = (x, y, sign) =>
      stroke(x, y, x + sign * 36, y, blue, 2.25) +
      path(`M${x + sign * 36} ${y}l${-sign * 8} -4v8Z`, blue, 1, blue);
    a += plate(62, top, 180) + pull(56, top + 12, -1);
    a += plate(109, mid - 12, 183) + pull(298, mid, 1);
    if (twin) a += plate(62, mid + 12, 180) + pull(56, mid + 24, -1);
    [mid - 12, ...(twin ? [mid + 12] : [])].forEach((y, i) => {
      a +=
        stroke(109, y, 242, y, orange, 4) +
        dot(230, y, 3.5, orange) +
        path(`M230 ${y}L259 ${i ? y + 43 : y - 44}H267`, orange, 1.6) +
        words(272, i ? y + 48 : y - 39, "摩擦面" + (twin ? i + 1 : ""), accent, "start", 13, 700);
    });
    a +=
      box(161, top, 28, bottom - top, "white", ink) +
      box(164, top - 8, 22, bottom - top + 36, "url(#boltsteel)", ink, 1);
    a += box(148, top - 6, 54, 6, "#bccadb", ink, 1) + box(148, bottom, 54, 6, "#bccadb", ink, 1);
    function hex(y, h) {
      return (
        path(`M152 ${y + h}v-${h - 4}l5-4h36l5 4v${h - 4}z`, ink, 1.3, "url(#boltsteel)") +
        stroke(161, y + 1, 161, y + h, secondary, 1) +
        stroke(189, y + 1, 189, y + h, secondary, 1)
      );
    }
    a += hex(top - 23, 17) + hex(bottom + 6, 16);
    for (let v = 0; v < 3; v++)
      a += stroke(164, bottom + 24 + v * 2, 186, bottom + 22 + v * 2, secondary, 0.95);
    a += path(`M153 ${top - 14}L127 24H111`, secondary, 1.1) + words(106, 28, "高力ボルト", ink, "end", 12);
    a +=
      words(33, mid + 5, "引張力", blue, "middle", 11) + words(317, mid + 23, "引張力", blue, "middle", 11);
    const y = twin ? 184 : 168;
    a += words(177, y, twin ? "鋼板 3 枚　／　摩擦面 2 面" : "鋼板 2 枚　／　摩擦面 1 面", ink, "middle", 13);
    return drawing(
      "bolt",
      `${facesName(faces)}摩擦の断面。鋼板が${faces + 1}枚、ボルトを挟んで摩擦面が${faces}面。青い矢印は引張力。`,
      y + 10,
      a,
    );
  }
  function edgePlan(s) {
    const d = s.diameter,
      min = edgeMin(s),
      left = 38,
      cx = left + min * 3.25,
      r = (d * 3.25) / 2,
      y = 108;
    const cut = s.finish === "cut";
    let a = box(left, 55, 295, 104, "url(#edgeplate)");
    a += box(left, 55, cx - left, 104, "#ffe4be") + stroke(left, 55, left, 159, orange, 3);
    a += path("M38 55H333 M38 159H333", ink, 1.3);
    a += dot(cx, y, r + 3, "#fff", ink, 1.1) + dot(cx, y, r, "url(#edgesteel)", ink, 1.3);
    a +=
      stroke(cx, 17, cx, y + r + 8, secondary, 1, dash) +
      stroke(cx - r - 8, y, cx + r + 8, y, secondary, 1, dash);
    a += stroke(left, 30, left, 55, orange, 1.1) + metric(left, cx, 35, min + " mm");
    a +=
      dot(cx, y, 3, ink) +
      path(`M${cx} ${y}l${243 - cx} -35h14`, ink, 1.2) +
      words(260, 78, "孔の中心", ink, "start", 12);
    a +=
      path(`M${cx + r * 0.72} ${y + r * 0.7}L239 144h18`, ink, 1.2) +
      words(261, 149, "軸径 " + d, ink, "start", 12);
    a +=
      path("M38 148v33h12", orange) +
      words(55, 185, cut ? "せん断切断縁" : "圧延縁", accent, "start", 13) +
      words(329, 185, "平面図・単位 mm", secondary, "end", 11, 450);
    return drawing(
      "edge",
      `軸径${d} mm、${finishName(s.finish)}。孔の中心から板の縁まで最低${min} mm必要です。`,
      199,
      a,
    );
  }
  function localBuckling(thickness) {
    // The section changes with the slider. The adjacent sketch illustrates a mode,
    // not a buckling load or a computed deflection.
    const section = (y, t, name) =>
      words(84, y - 15, name + "  " + t + " mm", ink) +
      box(24, y - t / 2, 120, t, "url(#webplate)", ink);
    const red = "#b63133";
    return drawing("web", "幅120mmの板の断面。最初は12mm、試算は" + thickness +
      "mm。右は長さ方向に押されて板の一部が面外に波打つ模式図。", 168,
      metric(24, 144, 28, "板幅 120 mm") +
      section(73, 12, "最初") + section(126, thickness, "選択中") +
      stroke(169, 10, 169, 143, "#c9d8e7") +
      words(261, 21, "長さ方向に圧縮", ink) +
      path("M214 82H308", secondary, 1.5, "none", dash) +
      path("M214 82C230 82 232 48 247 48S267 115 283 115S295 82 308 82", accent, 4) +
      path("M181 82h30m-9 -5 9 5-9 5M341 82h-30m9 -5-9 5 9 5", red, 2.5) +
      words(261, 138, "一部が面外に曲がる", accent) +
      words(177, 160, "右は局部座屈の形を横から見た例（変形を誇張）", secondary, "middle", 12)
    );
  }
  function plateSide(s) {
    const e = edgeMax(s),
      t = s.thickness,
      cx = 56 + e * 1.47,
      h = t * 1.47,
      y = 74 - h / 2;
    let a = box(56, y, 253, h, "url(#sideplate)", ink) + box(56, y, 253, h, "url(#sidehatch)");
    a +=
      box(cx - 7, y - 13, 14, h + 27, "url(#sidesteel)", ink) +
      box(cx - 13, y - 11, 26, 11, "url(#sidesteel)", ink, 2) +
      box(cx - 13, y + h, 26, 10, "url(#sidesteel)", ink, 2);
    a +=
      stroke(cx, 23, cx, 101, secondary, 1, dash) +
      stroke(56, 24, 56, y + h, orange, 1.6) +
      metric(56, cx, 31, e + " mm");
    a +=
      stroke(52, y, 30, y, ink, 1) +
      stroke(52, y + h, 30, y + h, ink, 1) +
      stroke(37, y - 6, 37, y + h + 6) +
      path(`M33 ${y + 3}l8 -6M33 ${y + h + 3}l8 -6`) +
      words(47, 113, "板厚 " + t + " mm", ink, "middle", 12) +
      words(313, 113, "側面図", secondary, "end", 11, 500);
    return drawing("side", `板厚は縦方向に${t} mm、最大縁端距離は孔の中心から横に${e} mm。`, 120, a);
  }
  function graph(s, brace = false) {
    const x0 = 43,
      x1 = 326,
      y0 = 168,
      y1 = 44;
    const max = brace ? 7 : 25,
      knee = brace ? 5 : 12.5;
    const v = brace ? s.sevenths : s.thickness;
    const measureAt = (n) => (brace ? factor(n) : edgeMax({ thickness: n }));
    const fmt = brace ? fraction : digit;
    const x = (n) => x0 + ((x1 - x0) * n) / max;
    const y = (n) => y0 - (y0 - y1) * (brace ? (n - 1) / 0.5 : n / 150);
    const pos = x(v),
      val = measureAt(v),
      yy = y(val);
    const label = brace ? "割増しの下限（倍）" : "最大縁端距離（mm）";
    const axis = brace ? "水平力分担率 β" : "板厚 t（mm）";
    let a = words(8, 19, label, ink, "start", 12.5);
    const ticks = brace ? [1, 1.1, 1.2, 1.3, 1.4, 1.5] : [0, 50, 100, 150];
    for (const n of ticks) {
      a +=
        stroke(x0, y(n), x1, y(n), "#c8d4df", 1, dash) +
        words(x0 - 8, y(n) + 4, numberLabel(n), secondary, "end", 12, 500);
    }
    for (const n of brace ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 5, 9, 12.5, 16, 20, 25]) {
      a +=
        stroke(x(n), y0, x(n), y0 + 4, secondary, 1) +
        words(x(n), y0 + 19, fmt(n), n === knee ? accent : secondary, "middle", 12, n === knee ? 700 : 500);
    }
    a += path(`M${x0} 33V${y0}H${x1 + 4}`, ink, 1.25) + words(328, 209, axis, secondary, "end", 12.5);
    a += stroke(x(knee), y1, x(knee), y0, orange, 1.25, dash);
    a += path(`M${x0} ${y0}L${x(knee)} ${y1}H${x1}`, ink, 3.2);
    a += dot(x(knee), y1, 4, "#fff", orange, 2);
    a += words(x(knee), 32, brace ? "5/7 で 1.5 倍" : "12.5 mm で 150 mm", accent, "middle", 12.5, 690);
    a += words(54, 82, brace ? "1 ＋ 0.7β" : "12 × t", ink, "start", 12);

    if (v !== knee) a += stroke(pos, yy, pos, y0, orange, 1.6, dash);
    a += dot(pos, yy, 9, "#ffa43f55") + dot(pos, yy, 5.8, orange, "#fff", 2);
    const name = brace
      ? "βが5/7まで増えると割増しの下限は1.5倍に達し、そこからは一定。"
      : "板厚12.5 mmまでは板厚の12倍、その先は150 mmで一定。";
    return drawing(
      "plot",
      name + fmt(v) + " のとき " + (brace ? numberLabel(val) + " 倍" : val + " mm"),
      218,
      a,
    );
  }
  function forceBars({ sevenths: n }) {
    let a = "";
    for (let i = 0; i < 7; i++) a += box(17 + i * 46, 12, 42, 13, i < n ? orange : "#aebfd2", "none", 3);
    a +=
      words(17, 45, "筋かい " + n + "/7", accent, "start", 13) +
      words(335, 45, "柱・梁の架構 " + (7 - n) + "/7", ink, "end", 13);
    return drawing(
      "ratio",
      `階に加わる水平力を7等分したイメージ。筋かいが${n}、柱と梁の架構が${7 - n}を負担。`,
      56,
      a,
    );
  }

  // Quantities partitioned along the same axis. Keep labels outside short segments.
  function splitBar(title, total, first, unit, left, right) {
    const x = 18 + (318 * first) / total;
    return drawing("split", title, 111,
      words(177, 19, title, ink, "middle", 15, 650) +
      box(18, 34, 318, 22, "#ffcc81") + box(18, 34, x - 18, 22, blue) +
      stroke(x, 28, x, 62, ink, 2) +
      words(18, 81, left, blue, "start") + words(336, 81, right, accent, "end") +
      words(18, 102, first + unit, blue, "start", 16, 650) +
      words(336, 102, (total - first) + unit, accent, "end", 16, 650));
  }

  // Examples that vary a single quantity. The marked point uses the same function
  // as the answer box and comparison table. The horizontal scale starts at min.
  function plot({ horizontal, vertical, ticks, ceiling, value, result, format = n => digit(result(n)) }) {
    const min = ticks[0], max = ticks.at(-1);
    const x = (n) => 44 + ((n - min) / (max - min)) * 274;
    const y = (n) => 147 - (n / ceiling) * 107;
    const points = Array.from({ length: 121 }, (_, i) => {
      const n = min + (max - min) * i / 120;
      return (i ? "L" : "M") + x(n).toFixed(2) + " " + y(result(n)).toFixed(2);
    });
    const px = x(value), py = y(result(value));
    return drawing("trial", `${horizontal}が${value}のとき、${vertical}は${format(value)}`, 201,
      words(18, 19, vertical, ink, "start", 14, 650) +
      [0, ceiling / 2, ceiling].map(n => words(36, y(n) + 4, n, secondary, "end") +
        stroke(44, y(n), 318, y(n), "#c8d3e1")).join("") +
      ticks.map(n => words(x(n), 166, n, secondary) + stroke(x(n), 147, x(n), 151, ink)).join("") +
      path("M44 34V147H324") + words(184, 191, horizontal) +
      path(points.join(""), blue, 3) + path(`M44 ${py}H${px}V147`, accent, 1.6, "none", dash) +
      dot(px, py, 5, orange, ink) + words(318, 19, "現在 " + format(value), accent, "end", 15, 650));
  }

  const slenderness = length => length / 40;
  const widthRatio = thickness => 120 / thickness;
  const roundedRatio = t => Number(digit(widthRatio(t))) !== widthRatio(t);
  const ratioText = t => (roundedRatio(t) ? "約" : "") + digit(widthRatio(t));
  const uplift = load => 80 - 50 - load;
  const damper = support => 10 - support;

  // RC limits depend on the assumptions in each question. Compare with the
  // original values on every trial, including the equality at each boundary.
  const mm = value => value + " mm";
  const shearFirst = limit => limit < 1 ? "せん断が先" : limit > 1 ? "曲げが先" : "同時に到達";
  const slabMinimum = span => Math.max(80, span / 40);
  const serviceCheck = thickness => thickness > 150 ? "省略できる" : "検討が必要";
  const modulusRatio = strength => Math.cbrt(strength / 24);
  const modulusText = strength => modulusRatio(strength).toFixed(2) + "倍";
  const beamShear = span => 600 / span;
  const columnSpacing = distance => distance <= 1000 ? 100 : 150;
  const moment = depth => 0.9 * 2000 * 300 * (650 - depth) / 1e6;
  const beamSpacing = depth => Math.min(depth * 3 / 4, depth / 2, 250);

  function boundary(title, low, high, cutoff, value, left, right) {
    const x = n => 33 + 288 * (n - low) / (high - low);
    const split = x(cutoff);
    return drawing("limit", title + "。現在 " + mm(value), 132,
      words(177, 21, title, ink, "middle", 15) +
      box(33, 61, split - 33, 14, "#b6d9fc") + box(split, 61, 321 - split, 14, "#ffcc81") +
      stroke(split, 52, split, 85, ink, 2) + dot(x(value), 68, 6, ink, "white", 1) +
      words((33 + split) / 2, 48, left, blue) + words((split + 321) / 2, 48, right, accent) +
      [low, cutoff, high].map(n => words(x(n), 101, n, secondary)).join("") +
      words(177, 123, "● 現在 " + mm(value), ink));
  }
  function limits(limit) {
    const row = (name, value, y, color) =>
      words(12, y + 5, name, ink, "start") + box(90, y - 9, value * 135, 18, color) +
      words(340, y + 5, value.toFixed(1), color, "end");
    return drawing("loads", "曲げ降伏は1.0、せん断の限界は" + limit.toFixed(1), 110,
      row("曲げ降伏", 1, 25, blue) + row("せん断", limit, 62, accent) +
      stroke(225, 8, 225, 81, ink, 1, dash) + words(180, 100, "荷重の倍率（曲げ降伏を1.0とする）", ink));
  }

  function wallBars(title, rows, max) {
    return drawing("walls", title, rows.length * 38 + 10,
      rows.map(([label, value, color], i) => {
        const y = 24 + i * 38;
        return words(12, y + 4, label, ink, "start") +
          box(94, y - 10, 184 * value / max, 20, color) +
          words(339, y + 4, value, ink, "end");
      }).join(""));
  }

  const wallMargin = length => length === 14 ? "過不足なし" :
    length < 14 ? (14 - length) + "m不足" : (length - 14) + "m余裕";
  const wallBalance = smaller => smaller >= 0.8 ? "満たす" : "満たさない";
  // In tenths, the larger side is 16. All selectable ratios are exact multiples of 1/16.
  const wallRatio = smaller => Math.round(smaller * 10) / 16;

  const pressureRatio = v => (v / 30) ** 2;
  const pressureText = v => Number(pressureRatio(v).toFixed(3)) + "倍";
  const rt = t => t <= 0.6 ? 1 : t < 1.2 ? 1 - 0.2 * (t / 0.6 - 1) ** 2 : 0.96 / t;
  // 告示1792号第3第四号（柱・梁A、筋かいB）と1457号第10第1項（第二種地盤）。
  const braceDs = share => share <= 30 ? "0.25" : share <= 70 ? "0.30" : "0.35";
  const siteGain = t => Math.min(2.025, 1.5 * Math.max(1, t / 0.64));
  const siteGainText = t => siteGain(t).toFixed(3);
  const rtText = t => rt(t).toFixed(3);
  const underground = d => 0.1 * (1 - Math.min(d, 20) / 40);
  const intensityText = d => underground(d).toFixed(4);

  const driftLimit = d => d <= 15 ? "原則以内" : d <= 25 ? "緩和で適合" : "緩和後も超過";
  const center = east => 12 * east / (2 + east);
  const additionalMoment = delta => 1000 * delta / 1000; // 1,000 kN × displacement in m
  const columnRatio = length => (4 / length) ** 2;
  const columnText = length => digit(columnRatio(length)) + "倍";

  function wallPlan(east) {
    const x = 45 + 22 * center(east);
    return drawing("wall-plan", "東壁を補強したときの剛心と重心の平面図", 174,
      words(45, 23, "西壁 2") + words(309, 23, "東壁 " + east) +
      box(45, 39, 264, 80, "#edf4fc", ink) +
      stroke(45, 46, 45, 112, ink, 10) + stroke(309, 46, 309, 112, ink, 5 * east) +
      stroke(177, 32, 177, 130, blue, 1.5, dash) + words(177, 23, "重心", blue) +
      dot(x, 81, 6, orange, ink) + words(x, 66, "剛心", accent) +
      metric(45, 309, 143, "12 m", 20));
  }

  function displacedColumn(delta) {
    const x = 98 + delta * 2;
    return drawing("pdelta", "柱頭に作用する鉛直荷重と柱脚からの距離。横ずれは誇張", 187,
      stroke(98, 62, 98, 136, secondary, 1.5, dash) + stroke(98, 136, x, 62, ink, 8) +
      stroke(58, 137, 264, 137, ink, 3) + stroke(x, 62, x, 155, orange, 2, dash) +
      path("M" + x + " 14v40m-5 -9l5 9 5 -9", blue, 3) + words(x + 10, 31, "1,000 kN", blue, "start") +
      words(65, 129, "柱脚") + words(265, 96, "荷重の作用線", accent) +
      (delta ? metric(98, x, 156, delta + " mm", 20) : words(98, 176, "0 mm", accent)));
  }

  function parallelSchedule(first, second, next) {
    const end = Math.max(first, second);
    const x = n => 56 + n * 19;
    const bar = (name, n, y) =>
      words(30, y + 5, name) + box(x(0), y - 13, 19 * n, 26, "#cae3ff", blue, 3) +
      words(x(n / 2), y + 5, n + "日") +
      (n < end ? stroke(x(n), y, x(end), y, secondary, 2, 'stroke-dasharray="4 3"') : "");
    const title = next ? "アとイの合流は" + end + "日、ウの終了は" + (end + next) + "日"
      : "変えた経路は" + first + "日、固定した経路は10日。工期" + end + "日";
    return drawing("schedule", title, next ? 166 : 137,
      words(x(0), 20, "0日") + words(x(end), 20, end + "日", accent) +
      stroke(x(0), 27, x(0), 105) + bar(next ? "ア" : "変更", first, 47) +
      bar(next ? "イ" : "固定", second, 88) +
      stroke(x(end), 26, x(end), next ? 140 : 106, accent, 2) +
      (next ? box(x(end), 118, next * 19, 26, "#ffe4b8", accent, 3) +
        words(x(end + next / 2), 136, "ウ 3日") + words(x(end + next), 162, (end + next) + "日") :
        words(177, 128, "工期を決めるのは" + (first === second ? "両経路" : first > second ? "変更した経路" : "固定した経路"))));
  }

  const siteEngineer = amount => amount >= 8000 ? "監理技術者" : "主任技術者";
  const scaffoldFiling = days => days < 60 ? "期間で除外" : "届出が必要";
  const removalFiling = area => area > 10 ? "必要" : "不要";
  const recyclingFiling = area => area >= 80 ? "必要" : "不要";
  function pileResponse(soil) {
    const factor = v => Number(v.toFixed(2)) + "倍";
    // For constant head load and width, M ∝ (EI / kh)^(1/4), y ∝ (EI kh³)^(-1/4).
    const ratios = v => [v ** (soil ? -0.25 : 0.25), v ** (soil ? -0.75 : -0.25)];
    const label = soil ? "地盤の係数" : "杭の曲げ剛性";
    return {
      lab: label + "を変えると、杭頭の曲げと移動はどう変わる？",
      prompt: "回転を固定した長い杭で、杭幅と水平力は一定です。初めの値を1倍とします。",
      format: factor,
      art: ({ multiplier }) => {
        const [moment, shift] = ratios(multiplier);
        return wallBars("杭頭曲げ" + factor(moment) + "、水平変位" + factor(shift),
          [["基準", 1, ink], ["曲げ", +moment.toFixed(2), blue], ["水平変位", +shift.toFixed(2), accent]], 1.8);
      },
      result: ({ multiplier }) => {
        const [moment, shift] = ratios(multiplier);
        return ["杭頭の曲げモーメント", factor(moment), "水平変位は" + factor(shift) + "です。" +
          (multiplier === 1 ? "倍率を変えて比べましょう。" :
            soil ? "地盤の係数を上げると曲げも変位も減ります。" : "杭を硬くすると曲げは増し、変位は減ります。")];
      },
      table: ({ multiplier }) => {
        const [moment, shift] = ratios(multiplier);
        return comparison([[label, "1倍", factor(multiplier)], ["曲げ", "1倍", factor(moment)],
          ["水平変位", "1倍", factor(shift)]]);
      },
    };
  }

  const lessons = {
    "foundation-soil-spring": pileResponse(true),
    "foundation-rigidity": pileResponse(false),
    "construction-scaffold": {
      lab: "59日の計画を1日延ばすと？",
      format: v => v + "日",
      prompt: "通常の枠組足場で高さは12mのままです。免除の認定はありません。組立てから解体までの期間を変えてみましょう。",
      art: ({ days }) => drawing("scaffold", days + "日、" + scaffoldFiling(days), 133,
        words(177, 20, "60日から届出の対象") +
        box(27, 45, 150, 28, "#cae3ff") + box(177, 45, 150, 28, "#ffe4b8") +
        stroke(177, 32, 177, 83, accent, 2) + dot(27 + (days - 40) * 7.5, 59, 5, ink) +
        words(27, 98, "40日") + words(177, 98, "60日") + words(327, 98, "80日") +
        words(177, 124, "高さ12m　10m以上の条件を満たす", secondary)),
      result: ({ days }) => ["高さ12mの枠組足場", scaffoldFiling(days),
        days < 60 ? "60日未満なので設置計画の届出から外れます。" : "60日以上です。設置工事開始日の30日前までに届け出ます。"],
      table: ({ days }) => comparison([
        ["期間", "59日", days + "日"],
        ["判定", scaffoldFiling(59), scaffoldFiling(days)],
      ]),
    },
    "construction-removal": {
      lab: "解体面積で二つの届出を比べる",
      format: v => v + "㎡",
      prompt: "民間の建物を取り壊すだけの例です。特定建設資材があり、条例の引下げや特例はありません。10㎡と11㎡、79㎡と80㎡を比べましょう。",
      art: ({ area }) => drawing("removal", "解体面積" + area + "㎡。除却届は" + removalFiling(area) +
        "、建設リサイクル法の届出は" + recyclingFiling(area), 149,
        words(177, 19, "取り壊す部分の床面積") +
        box(27, 43, 300, 25, "#e3eaf0") + box(27, 43, area * 3, 25, "#abd4ff") +
        stroke(57, 35, 57, 76, accent, 2) + stroke(267, 35, 267, 76, accent, 2) +
        dot(27 + area * 3, 55, 5, ink) +
        words(72, 95, "10㎡を超える") + words(266, 95, "80㎡以上") +
        words(72, 120, "建築物除却届", secondary) + words(266, 120, "建設リサイクル法", secondary)),
      result: ({ area }) => ["この二つのうち", area >= 80 ? "2件の届出" : area > 10 ? "除却届のみ" : "届出なし",
        "除却届は施工者、建設リサイクル法の届出は発注者が行います。石綿の手続は別に確認します。"],
      table: ({ area }) => comparison([
        ["解体面積", "80㎡", area + "㎡"],
        ["除却届", removalFiling(80), removalFiling(area)],
        ["再資源化の届出", recyclingFiling(80), recyclingFiling(area)],
      ]),
    },
    "construction-contract": {
      lab: "下請総額が変わると役職は？",
      format: v => v + "万円",
      prompt: "令和8年1月の建築一式工事。専任の対象となる診療所を元請が1億2,000万円で受注した例です。特例は使わず、税込の下請総額だけを変えます。",
      art: ({ amount }) => drawing("contract", "下請総額" + amount + "万円、専任の" + siteEngineer(amount), 142,
        words(177, 19, "下請総額 8,000万円が境目") +
        box(27, 45, 150, 28, "#cae3ff") + box(177, 45, 150, 28, "#ffe4b8") +
        stroke(177, 28, 177, 84, accent, 2) + dot(27 + (amount - 6000) * 0.075, 59, 6, ink) +
        words(99, 98, "主任技術者") + words(253, 98, "監理技術者") +
        words(177, 130, "請負額は固定　専任のまま", accent)),
      result: ({ amount }) => ["配置する人", siteEngineer(amount),
        "下請総額が8,000万円" + (amount >= 8000 ? "以上です。" : "未満です。") +
        "元請の請負額は9,000万円以上なので、専任の要件は変わりません。"],
      table: ({ amount }) => comparison([
        ["下請総額", "8,000万円", amount.toLocaleString("ja-JP") + "万円"],
        ["専任", "必要", "必要"],
        ["役職", siteEngineer(8000), siteEngineer(amount)],
      ], "例の初期値"),
    },
    "construction-join": {
      lab: "合流する時刻を動かす",
      format: v => v + "日",
      prompt: "イを6日、ウを3日に固定します。アを6日より長くして、ウが動き始める時刻を見てみましょう。破線は待ち時間です。",
      art: ({ days }) => parallelSchedule(days, 6, 3),
      result: ({ days }) => ["最短工期", Math.max(days, 6) + 3 + "日",
        "アとイがそろう" + Math.max(days, 6) + "日後から、ウに3日かかります。"],
      table: ({ days }) => comparison([
        ["ア", "4日", days + "日"], ["合流", "6日", Math.max(days, 6) + "日"],
        ["工期", "9日", Math.max(days, 6) + 3 + "日"],
      ]),
    },
    "construction-delay": {
      lab: "どこまで遅れを吸収できる？",
      format: v => v + "日",
      prompt: "片方の経路は10日で固定します。もう一方の遅れを3日の前後で動かして、待ち時間を示す破線を見比べましょう。",
      art: ({ late }) => parallelSchedule(7 + late, 10, 0),
      result: ({ late }) => ["工期の延び", Math.max(0, late - 3) + "日",
        late <= 3 ? "もう一方も10日以内に終わるので、工期は変わりません。" :
          "3日の余裕を超えた分だけ遅れ、工期は" + (7 + late) + "日です。"],
      table: ({ late }) => comparison([
        ["遅れ", "5日", late + "日"], ["工期", "12日", Math.max(10, 7 + late) + "日"],
        ["延び", "2日", Math.max(0, late - 3) + "日"],
      ]),
    },
    "planning-limit": {
      lab: "横ずれはどこまで許される？",
      prompt: "例として階高3,000mmに固定し、著しい損傷のおそれがない場合の緩和と原則を比べます。",
      art: ({ drift }) => drawing("drift-limit", "原則15mm、緩和時25mmに対する横ずれ", 125,
        box(27, 47, 150, 23, "#cde7ff") + box(177, 47, 100, 23, "#ffe2a6") +
        box(277, 47, 50, 23, "#ffd0cc") + words(177, 32, "原則 15") + words(277, 32, "緩和 25") +
        [15, 25].map(n => stroke(27 + n * 10, 36, 27 + n * 10, 75)).join("") +
        dot(27 + drift * 10, 58, 6, ink) + words(177, 105, "上下の床のずれ　" + drift + " mm", accent)),
      result: ({ drift }) => ["層間変形角", driftLimit(drift),
        drift + " ÷ 3,000 を原則の1/200と緩和後の1/120に照らします。どちらも等号を含みます。"],
      table: ({ drift }) => comparison([
        ["ずれ", "20mm", drift + "mm"], ["判定", driftLimit(20), driftLimit(drift)],
      ]),
    },
    "planning-center": {
      lab: "東の壁をさらに硬くすると？",
      format: digit,
      prompt: "例として壁の間隔12m、西壁の硬さ2、重心は中央です。東壁を1から2へ補強した状態で始めます。",
      art: ({ east }) => wallPlan(east),
      result: ({ east }) => ["西壁から剛心まで", measure(digit(center(east)), "m"),
        "西端を0m、東端を12mとして、12 × " + east + " ÷ (2 ＋ " + east + ") で求めます。"],
      table: ({ east }) => comparison([
        ["東の硬さ", "2", digit(east)], ["剛心の位置", "6m", digit(center(east)) + "m"],
      ]),
    },
    "planning-pdelta": {
      lab: "柱頭がずれると付加曲げはどうなる？",
      prompt: "鉛直荷重は1,000kNで一定です。横ずれは拡大して描いています。",
      art: ({ delta }) => displacedColumn(delta),
      result: ({ delta }) => ["付加曲げ", measure(additionalMoment(delta), "kN・m"),
        "ずれをmに直して、1,000 kN × " + (delta / 1000).toFixed(3) + " m を計算します。"],
      table: ({ delta }) => comparison([
        ["横ずれ", "30mm", delta + "mm"], ["付加曲げ", "30kN・m", additionalMoment(delta) + "kN・m"],
      ]),
    },
    "planning-length": {
      lab: "長さを2倍にすると？",
      unit: "m",
      prompt: "EとIを固定し、4mでの弾性座屈荷重を1倍とします。倍率は小数第4位を四捨五入します。",
      art: ({ length }) => plot({ horizontal: "座屈長さ（m）", vertical: "荷重の倍率",
        ticks: [2, 3, 4, 5, 6, 7, 8], ceiling: 4, value: length, result: columnRatio, format: columnText }),
      result: ({ length }) => ["4mに対して", columnText(length),
        "(4 ÷ " + length + ")² で、短くするほど曲線が急に立ち上がります。"],
      table: ({ length }) => comparison([
        ["座屈長さ", "2m", length + "m"], ["倍率", "4倍", columnText(length)],
      ]),
    },
    "loads-speed": {
      lab: "風速が1.5倍なら、速度圧は？",
      prompt: "Eを固定し、30m/sのときを1倍とします。倍率は小数第4位を四捨五入します。",
      format: v => v + " m/s",
      art: ({ speed }) => plot({ horizontal: "基準風速（m/s）", vertical: "速度圧の倍率",
        ticks: [30, 34, 38, 42, 46], ceiling: 2.4, value: speed, result: pressureRatio, format: pressureText }),
      result: ({ speed }) => ["30m/sのときの", pressureText(speed),
        "風速の比を2回掛けます。(" + speed + " ÷ 30)² で求めた値です。"],
      table: ({ speed }) => comparison([
        ["基準風速", "36m/s", speed + "m/s"], ["倍率", pressureText(36), pressureText(speed)],
      ]),
    },
    "loads-rt": {
      lab: "Rtが1から下がり始めるのは？",
      prompt: "第二種地盤のTcを0.6秒に固定します。Rtは小数第4位を四捨五入します。",
      format: t => t.toFixed(1) + " 秒",
      art: ({ period }) => plot({ horizontal: "設計用一次固有周期（秒）", vertical: "振動特性係数 Rt",
        ticks: [0, 0.6, 1.2, 1.8, 2.4], ceiling: 1, value: period, result: rt, format: rtText }),
      result: ({ period }) => ["振動特性係数 Rt", rtText(period), period <= 0.6 ?
        "Tcまでは横ばいです。" : period < 1.2 ? "Tcを超え、2Tcに向かって曲線を描いて下がります。" :
        "2Tc以上では、0.96を周期の秒数で割ります。"],
      table: ({ period }) => comparison([
        ["周期", "1.2秒", period.toFixed(1) + "秒"], ["Rt", rtText(1.2), rtText(period)],
      ]),
    },
    "loads-brace-share": {
      lab: "どこまで同じ下限になる？",
      prompt: "柱・梁はA、筋かいはBに固定し、階の水平耐力を100％として負担の内訳を変えます。",
      format: v => v + "％",
      art: ({ share }) => wallBars("水平耐力の内訳。筋かい" + share + "％、柱・梁" + (100 - share) + "％",
        [["筋かい（％）", share, accent], ["柱・梁（％）", 100 - share, blue]], 100),
      result: ({ share }) => ["Dsの下限", braceDs(share), share <= 30 ?
        "30％まで、純ラーメンと同じ下限です。" : share <= 70 ?
        "30％を超え、70％まではこの値です。" : "70％を超えると、もう一段大きくなります。"],
      table: ({ share }) => comparison([
        ["筋かい", "50％", share + "％"], ["Ds下限", braceDs(50), braceDs(share)],
      ]),
    },
    "loads-site-gain": {
      lab: "周期を延ばすと、いつ増幅率が変わる？",
      prompt: "第二種地盤の略算法で、建物の周期を変えます。Gsは小数第3位まで表示します。",
      format: t => t + " 秒",
      art: ({ period }) => plot({ horizontal: "建物の固有周期（秒）", vertical: "増幅率 Gs",
        ticks: [0.16, 0.4, 0.64, 0.864, 1.12], ceiling: 2.4, value: period, result: siteGain, format: siteGainText }),
      result: ({ period }) => ["増幅率 Gs", siteGainText(period), period < 0.64 ?
        "0.64秒未満は1.5です。" : period < 0.864 ?
        "1.5に周期の秒数を掛けて0.64で割ります。" : "0.864秒からは上限の2.025です。"],
      table: ({ period }) => comparison([
        ["周期", "0.80秒", period + "秒"], ["Gs", siteGainText(0.8), siteGainText(period)],
      ]),
    },
    "loads-depth": {
      lab: "深くすると、どこまで下がる？",
      prompt: "地震地域係数Zを1に固定し、実際の深さと式に入るHを比べます。",
      format: d => d + " m",
      art: ({ depth }) => plot({ horizontal: "地盤面からの深さ（m）", vertical: "水平震度の下限",
        ticks: [0, 8, 16, 20, 24, 32], ceiling: 0.1, value: depth, result: underground, format: intensityText }),
      result: ({ depth }) => ["水平震度の下限", intensityText(depth), depth < 20 ?
        "実際の深さをそのまま使います。" : "深さ20mから先は、Hを20に保ちます。"],
      table: ({ depth }) => comparison([
        ["深さ", "24m", depth + "m"], ["H", "20", Math.min(20, depth)],
        ["下限", intensityText(24), intensityText(depth)],
      ]),
    },
    "timber-quantity": {
      lab: "両方の必要量に届くのは何mから？",
      prompt: "地震11m、風14mを固定して、用意した壁の量を変えます。",
      format: n => n + " m",
      art: ({ length }) => wallBars("地震11m、風14m、存在壁量" + length + "m",
        [["地震（m）", 11, blue], ["風（m）", 14, blue], ["存在（m）", length, accent]], 18),
      result: ({ length }) => ["壁量の過不足", wallMargin(length),
        length < 11 ? "地震にも風にも不足します。" : length < 14 ?
          "地震には足りますが、風に必要な14mに届きません。" : "地震と風の両方に必要な長さを確保できました。"],
      table: ({ length }) => comparison([
        ["存在壁量", "13m", length + "m"], ["過不足", wallMargin(13), wallMargin(length)],
      ]),
    },
    "timber-balance": {
      lab: "大きい側の半分に届く？",
      prompt: "大きい側の充足率を1.6に固定し、小さい側を変えて壁率比0.5の境目を調べます。",
      format: n => n.toFixed(1),
      art: ({ smaller }) => wallBars("壁量充足率は" + smaller + "と1.6",
        [["小さい側", smaller, accent], ["大きい側", 1.6, blue]], 1.6),
      result: ({ smaller }) => ["壁率比の基準", wallBalance(smaller),
        smaller.toFixed(1) + " ÷ 1.6 ＝ " + wallRatio(smaller) + "。基準は0.5以上です。"],
      table: ({ smaller }) => comparison([
        ["小さい側", "0.8", smaller.toFixed(1)], ["壁率比", "0.5", wallRatio(smaller)],
        ["判定", wallBalance(0.8), wallBalance(smaller)],
      ]),
    },
    "rc-order": {
      lab: "どちらの限界が先に来る？",
      prompt: "曲げ降伏の荷重を1.0に固定し、せん断の限界を変えます。",
      format: v => v.toFixed(1),
      art: ({ limit }) => limits(limit),
      result: ({ limit }) => ["到達順", shearFirst(limit),
        limit === 1 ? "両方とも1.0です。この比較では先後を決められません。" :
          `${limit.toFixed(1)} は1.0より${limit < 1 ? "小さいため、曲げ降伏に届く前にせん断の限界に達します" : "大きいため、先に曲げ降伏に達します"}。`],
      table: ({ limit }) => comparison([
        ["せん断の限界", "0.8", limit.toFixed(1)], ["到達順", shearFirst(0.8), shearFirst(limit)],
      ]),
    },
    "rc-slab": {
      lab: "短辺を延ばすと必要な厚さは？",
      prompt: "もう一方の辺を4800 mmに固定します。3200 mmの前後を比べましょう。",
      art: ({ span }) => plot({ horizontal: "短辺の有効張り間長さ（mm）", vertical: "厚さの下限（mm）",
        ticks: [2000, 2800, 3200, 4000, 4800], ceiling: 120, value: span, result: slabMinimum }),
      result: ({ span }) => ["厚さの下限", measure(slabMinimum(span), "mm"),
        `${span} ÷ 40 ＝ ${span / 40} mm。${span === 3200 ? "二つの下限がともに80 mmです。" : "80 mmと比べて大きい方を採ります。"}`],
      table: ({ span }) => comparison([
        ["短辺", mm(2800), mm(span)], ["短辺の1/40", mm(70), mm(span / 40)], ["下限", mm(80), mm(slabMinimum(span))],
      ]),
    },
    "rc-vibration": {
      lab: "150 mmちょうどなら？",
      prompt: "短辺の有効長さは4500 mm。厚さを1 mmずつ変え、変形・振動の検討を省ける範囲を確認します。",
      art: ({ thickness }) => boundary("厚さ（mm）", 140, 160, 150, thickness, "150以下", "150を超える"),
      result: ({ thickness }) => ["厚さによる判定", serviceCheck(thickness),
        `4500 ÷ 30 ＝ 150 mm。${thickness} mmは150 mmを${thickness > 150 ? "超えています" : "超えていません"}。`],
      table: ({ thickness }) => comparison([
        ["厚さ", mm(150), mm(thickness)], ["判定", serviceCheck(150), serviceCheck(thickness)],
      ]),
    },
    "rc-modulus": {
      lab: "強度とヤング係数の増え方を比べる",
      prompt: "単位容積質量などは同じとし、24 N/mm²のときのヤング係数を1とします。",
      unit: "N/mm²",
      art: ({ strength }) => plot({ horizontal: "設計基準強度（N/mm²）", vertical: "ヤング係数の比",
        ticks: [24, 30, 36, 42, 48, 54, 60], ceiling: 2, value: strength, result: modulusRatio, format: modulusText }),
      result: ({ strength }) => ["ヤング係数", modulusText(strength),
        `強度は${strength} ÷ 24 ＝ ${strength / 24}倍。その立方根を小数第2位まで表示します。`],
      table: ({ strength }) => comparison([
        ["強度の比", "2倍", strength / 24 + "倍"], ["係数の比", modulusText(48), modulusText(strength)],
      ]),
    },
    "rc-span": {
      lab: "同じ両端の曲げでスパンを変える",
      prompt: "両端の曲げモーメントの絶対値の和は600 kN・mです。6 mと4 mを比べましょう。",
      unit: "m",
      art: ({ span }) => plot({ horizontal: "内法スパン（m）", vertical: "せん断力（kN）",
        ticks: [3, 4, 5, 6, 7, 8], ceiling: 200, value: span, result: beamShear }),
      result: ({ span }) => ["せん断力", measure(digit(beamShear(span)), "kN"),
        `600 ÷ ${span} ${600 % span === 0 ? "＝" : "≒"} ${digit(beamShear(span))} kN。スパンが短いほど大きくなります。`],
      table: ({ span }) => comparison([
        ["内法スパン", "4 m", span + " m"], ["せん断力", "150 kN", digit(beamShear(span)) + " kN"],
      ]),
    },
    "rc-spacing": {
      lab: "柱のどこから帯筋の間隔が変わる？",
      prompt: "小径は500 mm、主筋径は20 mm。上と下のうち、近い方の梁面までの距離を動かします。",
      art: ({ distance }) => boundary("梁面からの距離（mm）", 0, 1800, 1000, distance, "1000以内", "1000を超える"),
      result: ({ distance }) => ["間隔の上限", measure(columnSpacing(distance), "mm"),
        `${distance} mmは柱端の範囲${distance <= 1000 ? "内" : "外"}です。位置から決まる${columnSpacing(distance)} mmは、主筋径の15倍の300 mmより小さい値です。`],
      table: ({ distance }) => comparison([
        ["梁面から", mm(800), mm(distance)], ["上限", mm(100), mm(columnSpacing(distance))],
      ]),
    },
    "rc-moment": {
      lab: "鉄筋の位置で曲げの強さはどう変わる？",
      prompt: "全せいは650 mm。下縁から引張筋の重心までの距離を変えて略算します。",
      art: ({ depth }) => splitBar("全せい 650 mm", 650, 650 - depth, " mm", "有効せい", "重心から下縁"),
      result: ({ depth }) => ["曲げ終局強度", measure(digit(moment(depth)), "kN・m"),
        `有効せいは650 − ${depth} ＝ ${650 - depth} mm。0.9 × 2000 × 300 × ${650 - depth} を100万で割ります。`],
      table: ({ depth }) => comparison([
        ["有効せい", mm(600), mm(650 - depth)], ["強度", "324 kN・m", digit(moment(depth)) + " kN・m"],
      ]),
    },
    "rc-pitch": {
      lab: "梁せいを変えて三つの上限を比べる",
      prompt: "施行令の条件に、この設問の設計条件を加えます。全せい500 mmの前後に注目してください。",
      art: ({ depth }) => plot({ horizontal: "梁の全せい（mm）", vertical: "間隔の上限（mm）",
        ticks: [300, 400, 500, 600, 700], ceiling: 300, value: depth, result: beamSpacing }),
      result: ({ depth }) => ["間隔の上限", measure(beamSpacing(depth), "mm"),
        `全せいの3/4は${depth * 3 / 4} mm、1/2は${depth / 2} mm。250 mmも加えた三つのうち、最小値を採ります。`],
      table: ({ depth }) => comparison([
        ["全せいの3/4", mm(330), mm(depth * 3 / 4)], ["全せいの1/2", mm(220), mm(depth / 2)],
        ["固定の上限", mm(250), mm(250)], ["採用値", mm(220), mm(beamSpacing(depth))],
      ]),
    },
    "yield-ratio": {
      lab: "降伏点から引張強さまでの差を比べる",
      prompt: "XとYを切り替えます。引張強さは同じ500 N/mm²です。",
      art: ({ stress }) => splitBar("引張強さ 500 N/mm²", 500, stress, " N/mm²", "降伏点", "強さの差"),
      result: ({ stress }) => ["降伏比", measure(stress / 5, "％"),
        `${stress} ÷ 500 × 100 ＝ ${stress / 5}％。降伏点が低いXの方が、降伏後の強さの差が大きくなります。`],
      table: ({ stress }) => comparison([
        ["鋼材", "X", "Y"], ["降伏点", "325 N/mm²", stress + " N/mm²"], ["降伏比", "65％", stress / 5 + "％"],
      ], "初期表示"),
    },
    slenderness: {
      lab: "曲がれる長さを変えてみる",
      prompt: "例として断面二次半径 i を40 mmに固定します。",
      example: "例　座屈長さ 4000 mm",
      art: ({ length }) => plot({ horizontal: "座屈長さ Lk（mm）", vertical: "細長比 λ",
        ticks: [1000, 2000, 3000, 4000, 5000, 6000], ceiling: 150, value: length, result: slenderness }),
      result: ({ length }) => ["細長比 λ", slenderness(length),
        `${length} mm ÷ 40 mm ＝ ${slenderness(length)}。長さが半分なら、細長比も半分です。`],
      table: ({ length }) => comparison([
        ["座屈長さ", "4000 mm", length + " mm"], ["細長比", "100", slenderness(length)],
      ], "最初の例"),
    },
    plate: {
      lab: "同じ幅で板を薄くすると？",
      prompt: "例として板幅 b を120 mmに固定します。板厚を変えて比を読みましょう。",
      example: "例　板厚 12 mm",
      art: ({ thickness }) => localBuckling(thickness) + plot({ horizontal: "板厚 t（mm）", vertical: "幅厚比 b/t",
        ticks: [4, 6, 8, 10, 12, 14, 16], ceiling: 30, value: thickness, result: widthRatio, format: ratioText }),
      result: ({ thickness }) => ["幅厚比 b/t", ratioText(thickness),
        `120 mm ÷ ${thickness} mm ${roundedRatio(thickness) ? "≒" : "＝"} ${digit(widthRatio(thickness))}。板厚が小さいほど、幅厚比が大きくなります。`],
      table: ({ thickness }) => comparison([
        ["板厚", "12 mm", thickness + " mm"], ["幅厚比", "10", ratioText(thickness)],
      ], "最初の例"),
    },
    uplift: {
      lab: "荷物がなくなると引抜きはどう変わる？",
      prompt: "1本の柱脚で考える例です。風による上向きの力80 kN、固定荷重による下向きの力50 kNは一定です。",
      example: "例　積載荷重 20 kN",
      unit: "kN",
      art: ({ load }) => splitBar("上向きの力 80 kN", 80, 50 + load, " kN", "押さえる重さ", "柱脚の引抜き"),
      result: ({ load }) => ["引抜き力", measure(uplift(load), "kN"),
        `80 − 50 − ${load} ＝ ${uplift(load)} kN。積載荷重が0 kNのとき、引抜き力は最大の30 kNになります。`],
      table: ({ load }) => comparison([
        ["積載荷重", "20 kN", load + " kN"], ["引抜き力", "10 kN", uplift(load) + " kN"],
      ], "最初の例"),
    },
    damper: {
      lab: "10 mmのずれをどこで使う？",
      prompt: "層間変位は10 mmのまま、支持部の変形を変えてみましょう。",
      art: ({ support }) => splitBar("層間変位 10 mm", 10, support, " mm", "支持部の変形", "ダンパーの変形"),
      result: ({ support }) => ["有効変形", measure(damper(support), "mm"),
        `10 − ${support} ＝ ${damper(support)} mm。全体の${damper(support) * 10}％がダンパー自身の変形です。`],
      table: ({ support }) => comparison([
        ["支持部", "3 mm", support + " mm"], ["ダンパー", "7 mm", damper(support) + " mm"],
      ]),
    },
    slip: {
      lab: "摩擦面を数えてみよう",
      prompt: "オレンジの線が摩擦面です。一面と二面を切り替えて、線の数と係数を比べましょう。",
      art: (s) => boltSection(s.faces),
      result: (s) => [
        "通常面のすべり係数",
        "0.45",
        s.faces === 2
          ? "張力200 kNの例では、一面の長期許容耐力は60 kN。二面なら60 × 2 ＝ 120 kNで、すべり係数は同じです。"
          : "張力200 kNの例では、一面の長期許容耐力は0.45 × 200 ÷ 1.5 ＝ 60 kNです。",
      ],
      table: (s) =>
        comparison([
          ["摩擦面", "二面", facesName(s.faces)],
          ["すべり係数", "0.45", "0.45"],
          ["1本の長期許容耐力", "120 kN", 60 * s.faces + " kN"],
        ]),
    },
    bolts: {
      lab: "条件から係数を選ぼう",
      prompt: "ボルト張力は 200 kN、負担する力は合計 300 kN に固定します。",
      art: (s) => coeffTable(s) + boltSection(s.faces),
      result: (s) => {
        const a = capacity(s);
        const division =
          300 % a.perBolt === 0
            ? a.count + " 本です。"
            : (3000 % a.perBolt === 0 ? 300 / a.perBolt : Math.floor(300000 / a.perBolt) / 1000 + "…") +
              " なので、切り上げます。";
        return [
          "必要本数",
          measure(a.count, "本以上"),
          `${digit(a.coefficient)} × 200 ＝ ${a.perBolt} kN/本。300 ÷ ${a.perBolt} ＝ ${division}`,
        ];
      },
      table: (s) =>
        comparison([
          ["条件", "二面・長期", facesName(s.faces) + "・" + periodName(s.period)],
          ["1本あたり", "120 kN", capacity(s).perBolt + " kN"],
          ["必要本数", "3本", capacity(s).count + "本"],
        ]),
    },
    "edge-min": {
      lab: "どこからどこまで測る？",
      prompt: "まず軸径を 20 mm にしたまま、縁の加工方法を切り替えてみましょう。",
      art: edgePlan,
      result: (s) => [
        "最小縁端距離",
        measure(edgeMin(s), "mm 以上"),
        `軸径 ${s.diameter} mm・${finishName(s.finish)}。孔の中心から測ります。`,
      ],
      table: (s) =>
        comparison([
          ["軸径", "20 mm", s.diameter + " mm"],
          ["加工方法", "せん断切断縁", finishName(s.finish)],
          ["最小値", "34 mm", edgeMin(s) + " mm"],
        ]),
    },
    "edge-max": {
      lab: "板厚を変えると上限はどうなる？",
      prompt: "下の図で、板厚は縦方向、縁端距離は孔の中心から板の縁までの横方向です。",
      art: (s) => plateSide(s) + graph(s),
      result: (s) => {
        const bound = 12 * s.thickness;
        return [
          "最大縁端距離",
          measure(edgeMax(s), "mm 以下"),
          `12 × ${s.thickness} ＝ ${bound} mm。${bound === 150 ? "2つの上限が一致します。" : bound < 150 ? "板厚の12倍の方が小さくなります。" : "150 mm の方が小さくなります。"}`,
        ];
      },
      table: (s) =>
        comparison([
          ["板厚", "9 mm", s.thickness + " mm"],
          ["板厚の12倍", "108 mm", 12 * s.thickness + " mm"],
          ["固定上限", "150 mm", "150 mm"],
          ["最大値", "108 mm", edgeMax(s) + " mm"],
        ]),
    },
    brace: {
      lab: "境目の前後を比べよう",
      prompt:
        "水平力を7等分して考えます。まずは設問の条件を満たす例として、筋かいが 6/7 を負担する場合を見てみましょう。",
      art: (s) => forceBars(s) + graph(s, true),
      result: (s) => {
        const n = s.sevenths;
        return [
          "割増しの下限",
          measure(numberLabel(factor(n)), "倍"),
          n > 5
            ? "5/7 を超えるので、倍率の下限は一定です。"
            : `1 ＋ 0.7 × ${fraction(n)} ＝ ${numberLabel(factor(n))}${n === 5 ? "。ここが境目です。" : "。"}`,
        ];
      },
      table: (s) =>
        comparison([
          ["分担率 β", "5/7 超", fraction(s.sevenths)],
          ["倍率の下限", "1.5 倍", numberLabel(factor(s.sevenths)) + " 倍"],
        ]),
    },
  };
  function coeffTable(s) {
    return dataTable(
      ["摩擦面", "長期", "短期"],
      [1, 2].map((f) => [
        facesName(f),
        ...["long", "short"].map((p) => [
          digit(capacity({ faces: f, period: p }).coefficient) + "T",
          s.faces === f && s.period === p,
        ]),
      ]),
      "coefs",
    );
  }

  // Each card owns its experiment. No answer, storage or network handlers are involved.
  let serial = 0;

  function mount(root) {
    const kind = root.dataset.demo;
    const lesson = lessons[kind];
    if (!lesson || root.childElementCount) return;
    const initial = baseline[kind];
    const state = { ...initial };
    const prefix = "lesson-" + ++serial + "-";
    const brace = kind === "brace";
    const example = brace ? "例　β ＝ 6/7" : lesson.example;
    const inputs = controls(kind, state).replaceAll('"demo-', '"' + prefix);
    root.innerHTML = `
      <h5>${lesson.lab}</h5>
      <p class="demo-instructions">${lesson.prompt.replace(/(\d) (?=mm|kN)/g, "$1\u00a0")}</p>
      <div class="demo-controls">${inputs}</div>
      <div class="demo-drawing"></div>
      <div class="demo-result" role="status" aria-atomic="true"></div>
      <div class="demo-comparison" hidden></div>
      <div class="demo-footer">
        <span></span>
        <button type="button" data-demo-reset>${example ? "最初の例に戻す" : "元の条件に戻す"}</button>
      </div>`;
    const drawing = root.querySelector(".demo-drawing");
    const compare = root.querySelector(".demo-comparison");
    const reset = root.querySelector("[data-demo-reset]");
    const track = root.querySelector("input");
    const diameter = root.querySelector("select");
    const switches = root.querySelectorAll("button[data-param]");
    const lookup = root.closest(".rule-lesson").querySelector(".lesson-table tbody");

    function refresh() {
      const changed = Object.keys(initial).some((key) => state[key] !== initial[key]);
      for (const button of switches) {
        const selected = String(state[button.dataset.param]) === button.dataset.value;
        button.setAttribute("aria-pressed", String(selected));
      }
      if (diameter) diameter.value = state.diameter;
      // Highlight the trial in the reference table without altering its values.
      if (lookup && (diameter || brace)) {
        const row = brace ? Number(state.sevenths > 5) : diameter.selectedIndex;
        const column = state.finish === "rolled" ? 2 : 1;
        lookup.querySelector(".mark")?.classList.remove("mark");
        lookup.rows[row]?.cells[column]?.classList.add("mark");
      }
      if (track) {
        const value = state[track.dataset.param];
        track.value = value;
        const label = lesson.format ? lesson.format(value) : brace ? fraction(value) : value + " " + (lesson.unit || "mm");
        track.setAttribute("aria-valuetext", label);
        root.querySelector("output").textContent = label;
      }
      // The same section drawing can appear in several cards at once.
      drawing.innerHTML = lesson
        .art(state)
        .replaceAll(' id="', ' id="' + prefix)
        .replaceAll("url(#", "url(#" + prefix);
      for (const svg of drawing.querySelectorAll("svg")) {
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-haspopup", "dialog");
        button.setAttribute("aria-label", "図を拡大　" + svg.getAttribute("aria-label"));
        svg.replaceWith(button);
        button.append(svg);
      }
      const [label, result, reason] = lesson.result(state);
      root.querySelector(".demo-result").innerHTML =
        `<div><b>${changed ? "試算　" : ""}${label}</b><strong>${result}</strong></div><p>${reason}</p>`;
      compare.hidden = !changed;
      compare.innerHTML = changed ? lesson.table(state) : "";
      reset.disabled = !changed;
      root.querySelector(".demo-footer span").textContent = changed
        ? "条件を変更中"
        : example || "今回の問題と同じ条件";
    }
    function change(input) {
      const key = input.dataset.param;
      const value = input.dataset.value ?? input.value;
      state[key] = typeof initial[key] === "number" ? Number(value) : value;
      refresh();
    }
    for (const button of switches) button.onclick = () => change(button);
    if (track) track.oninput = () => change(track);
    if (diameter) diameter.onchange = () => change(diameter);
    reset.onclick = () => {
      Object.assign(state, initial);
      refresh();
    };
    drawing.onclick = (event) => {
      const svg = event.target.closest("button")?.querySelector("svg");
      if (!svg) return;
      const img = svg.cloneNode(true);
      for (const node of img.querySelectorAll("[id]")) node.id = "zoom-" + node.id;
      for (const node of img.querySelectorAll('[fill^="url(#"]')) {
        node.setAttribute("fill", node.getAttribute("fill").replace("#", "#zoom-"));
      }
      document.dispatchEvent(new CustomEvent("architect:zoom", { detail: { img, title: lesson.lab } }));
    };
    refresh();
    root.hidden = false;
  }

  // Capture non-bubbling toggles, including cards added later by the favorites page.
  document.addEventListener(
    "toggle",
    (event) => {
      if (!event.target.matches("[data-answer-disclosure][open]")) return;
      const root = event.target.querySelector(".rule-demo");
      if (root) mount(root);
    },
    true,
  );
  document.querySelectorAll("[data-answer-disclosure][open] .rule-demo").forEach(mount);
})();
