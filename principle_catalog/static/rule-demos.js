(() => {
  "use strict";

  // Pure calculations. The values used by the question stay separate from the experiment.
  const baseline = {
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

  const lessons = {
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
      art: ({ thickness }) => plot({ horizontal: "板厚 t（mm）", vertical: "幅厚比 b/t",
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
        s.faces === 2 ? "摩擦面は2面。係数は一面のときと同じです。" : "摩擦面は1面。ここが比較の出発点です。",
      ],
      table: (s) =>
        comparison([
          ["摩擦面", "二面", facesName(s.faces)],
          ["すべり係数", "0.45", "0.45"],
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
        const label = brace ? fraction(value) : value + " " + (lesson.unit || "mm");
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
