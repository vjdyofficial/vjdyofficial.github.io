const $ = (id) => document.getElementById(id),
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  sg = (n) => (n > 0 ? "+" + n : "" + n),
  f6 = (n) => (+n.toFixed(6)).toString();
async function copyTxt(t, b) {
  const l = b.dataset.l || (b.dataset.l = b.textContent);
  try {
    await navigator.clipboard.writeText(t);
  } catch {
    const a = document.createElement("textarea");
    a.value = t;
    document.body.append(a);
    a.select();
    document.execCommand("copy");
    a.remove();
  }
  b.textContent = "Copied!";
  setTimeout(() => (b.textContent = l), 1300);
}
function saveTxt(n, t, type = "text/plain") {
  const u = URL.createObjectURL(new Blob([t], { type })),
    a = document.createElement("a");
  a.href = u;
  a.download = n;
  a.click();
  URL.revokeObjectURL(u);
}
document.querySelectorAll("#tabs button").forEach(
  (b) =>
    (b.onclick = () => {
      document
        .querySelectorAll("#tabs button")
        .forEach((x) => x.classList.toggle("on", x === b));
      document
        .querySelectorAll(".tool")
        .forEach((t) => t.classList.toggle("on", t.id === "t-" + b.dataset.t));
    }),
);
/* ---------- 1. COLOR MIX ---------- */
const MC = [
  ["Red", 0, "#ed4c4c"],
  ["Orange", 30, "#ed963e"],
  ["Yellow", 60, "#e6d34c"],
  ["Green", 120, "#54b96c"],
  ["Aqua", 180, "#48c4bf"],
  ["Blue", 240, "#548fe0"],
  ["Purple", 270, "#9867d9"],
  ["Magenta", 315, "#d65eae"],
];
const AN = [
  ["Red", 0],
  ["Yellow", 60],
  ["Green", 120],
  ["Aqua", 180],
  ["Blue", 240],
  ["Magenta", 300],
];
const mx = MC.map(() => ({ h: 0, s: 0, l: 0 }));
let mAct = "H";
$("mIn").innerHTML = MC.map(
  (c, i) =>
    `<tr><td><span class="dot" style="background:${c[2]}"></span>${c[0]}</td>${["h", "s", "l"].map((k) => `<td><div class="cell"><input type="range" min="-100" max="100" value="0" data-i="${i}" data-k="${k}" aria-label="${c[0]} ${k}"><input type="number" min="-100" max="100" value="0" data-i="${i}" data-k="${k}" aria-label="${c[0]} ${k} value"></div></td>`).join("")}</tr>`,
).join("");
const cd = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
function mW(a, k) {
  let t = 0,
    s = 0;
  MC.forEach((c, i) => {
    const w =
      Math.pow(Math.max(0, Math.cos((cd(a, c[1]) * Math.PI) / 360)), 4) + 0.015;
    t += w;
    s += w * mx[i][k];
  });
  return s / t;
}
function mComp() {
  const sc = {
      h: $("mh").value / 100,
      s: $("ms").value / 100,
      l: $("mv").value / 100,
    },
    q = (a, k, m) => clamp(Math.round(mW(a, k) * m), -100, 100);
  return AN.map(([n, a]) => ({
    name: n,
    H: q(a, "h", sc.h),
    S: q(a, "s", sc.s),
    V: q(a, "l", sc.l),
  }));
}
function mPts(k, d = mComp()) {
  const h = clamp(+$("mHan").value || 0, 0, 1);
  return d.map((p, i) => ({ I: i / 6, O: 0.5 + p[k] / 200, LT: h, RT: h }));
}
function mCurve(k) {
  const t = $("mType").value;
  return (
    t +
    ";" +
    mPts(k)
      .map((p) =>
        (t === "2" ? [p.I, p.O, p.LT, p.RT] : [p.I, p.O]).map(f6).join(";"),
      )
      .join(";") +
    ";"
  );
}
function mDraw() {
  const d = mComp(),
    x = (i) => 54 + (541 * i) / 5,
    y = (v) => 135 - v * 0.92;
  let h = `<rect x="54" y="25" width="541" height="200" fill="#20242a"/>`;
  [-100, -50, 0, 50, 100].forEach(
    (v) =>
      (h += `<line x1="54" y1="${y(v)}" x2="595" y2="${y(v)}" stroke="${v ? "#414852" : "#89929e"}" ${v ? 'stroke-dasharray="4 5"' : ""}/><text x="43" y="${y(v) + 4}" fill="#aab2bd" font-size="11" text-anchor="end">${v}</text>`),
  );
  d.forEach(
    (p, i) =>
      (h += `<line x1="${x(i)}" y1="25" x2="${x(i)}" y2="225" stroke="#e4c66d" opacity=".42" stroke-dasharray="3 5"/><text x="${x(i)}" y="248" fill="#d9dfe7" font-size="12" text-anchor="middle">${p.name}</text>`),
  );
  h +=
    `<polyline points="${d.map((p, i) => x(i) + "," + y(p[mAct])).join(" ")}" fill="none" stroke="#8bb8ff" stroke-width="3" stroke-linejoin="round"/>` +
    d
      .map(
        (p, i) =>
          `<circle cx="${x(i)}" cy="${y(p[mAct])}" r="6" fill="#8bb8ff" stroke="#e9f2ff" stroke-width="2"/>`,
      )
      .join("");
  $("mG").innerHTML = h;
  $("mOut").innerHTML = d
    .map(
      (p) =>
        `<tr><td>${p.name}</td><td>${sg(p.H)}</td><td>${sg(p.S)}</td><td>${sg(p.V)}</td></tr>`,
    )
    .join("");
  $("mPT").textContent = mAct;
  $("mPts").innerHTML = mPts(mAct, d)
    .map(
      (p, i) =>
        `<tr><td>${d[i].name}</td><td>${f6(p.I)}</td><td>${f6(p.O)}</td><td>${f6(p.LT)}</td><td>${f6(p.RT)}</td></tr>`,
    )
    .join("");
}
$("mIn").addEventListener("input", (e) => {
  const t = e.target;
  if (t.value === "") return;
  const i = +t.dataset.i,
    k = t.dataset.k,
    v = clamp(Math.round(+t.value), -100, 100);
  mx[i][k] = v;
  $("mIn")
    .querySelectorAll(`[data-i="${i}"][data-k="${k}"]`)
    .forEach((x) => {
      if (x !== t) x.value = v;
    });
  mDraw();
});
$("mIn").addEventListener("focusout", (e) => {
  const t = e.target;
  if (t.dataset.i) t.value = mx[+t.dataset.i][t.dataset.k];
});
["mh", "ms", "mv"].forEach(
  (id) =>
    ($(id).oninput = () => {
      $(id + "O").textContent = $(id).value + "%";
      mDraw();
    }),
);
["mType", "mHan"].forEach((id) => ($(id).oninput = mDraw));
$("mPills").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  mAct = b.dataset.c;
  $("mPills")
    .querySelectorAll("button")
    .forEach((x) => x.classList.toggle("on", x === b));
  mDraw();
};
function mSet(v) {
  mx.forEach((o, i) => Object.assign(o, v ? v[i] : { h: 0, s: 0, l: 0 }));
  $("mIn")
    .querySelectorAll("input")
    .forEach((el) => (el.value = mx[+el.dataset.i][el.dataset.k]));
  mDraw();
}
$("mReset").onclick = () => {
  ["mh", "ms", "mv"].forEach((id) => {
    $(id).value = 100;
    $(id + "O").textContent = "100%";
  });
  mSet();
};
$("mEx").onclick = () =>
  mSet([
    { h: 8, s: 15, l: 5 },
    { h: -5, s: 25, l: 10 },
    { h: -10, s: -10, l: 12 },
    { h: 15, s: 30, l: -5 },
    { h: -8, s: 20, l: -8 },
    { h: 5, s: 35, l: -18 },
    { h: 12, s: 10, l: -4 },
    { h: -6, s: 18, l: 3 },
  ]);
$("mRtc").onclick = () =>
  saveTxt(`lightroom-hsv-${mAct}.rtc`, mCurve(mAct) + "\n");
$("mRtcA").onclick = () =>
  ["H", "S", "V"].forEach((k, n) =>
    setTimeout(
      () => saveTxt(`lightroom-hsv-${k}.rtc`, mCurve(k) + "\n"),
      n * 250,
    ),
  );
$("mPp3").onclick = (e) =>
  copyTxt(
    `[HSV Equalizer]\nEnabled=true\nHCurve=${mCurve("H")}\nSCurve=${mCurve("S")}\nVCurve=${mCurve("V")}\n`,
    e.target,
  );
const mPay = () => ({
  source: "Lightroom Color Mix",
  target: "RawTherapee HSV Equalizer",
  curves: mComp(),
  points: { H: mPts("H"), S: mPts("S"), V: mPts("V") },
});
$("mCopy").onclick = (e) => copyTxt(JSON.stringify(mPay(), null, 2), e.target);
$("mJson").onclick = () =>
  saveTxt(
    "lightroom-to-rawtherapee-hsv.json",
    JSON.stringify(mPay(), null, 2),
    "application/json",
  );
/* ---------- 2. TEMP & TINT ---------- */
function link(n, s, cb) {
  $(n).oninput = () => {
    if ($(n).value === "") return;
    $(s).value = $(n).value;
    cb();
  };
  $(s).oninput = () => {
    $(n).value = $(s).value;
    cb();
  };
}
function wCalc() {
  const mr = 1e6 / (+$("wRT").value || 6600),
    dm = -+$("wT").value * (+$("wM").value || 0),
    K = clamp(
      Math.round(1e6 / clamp(mr + dm, 1e6 / 60000, 1e6 / 1500)),
      1500,
      60000,
    ),
    dn = +$("wN").value,
    t = +clamp(
      +$("wRN").value * Math.pow(+$("wK").value || 1, -dn / 100),
      0.2,
      2.5,
    ).toFixed(3);
  return { K, t, dm };
}
function wDraw() {
  const r = wCalc();
  $("wOT").textContent = r.K;
  $("wON").textContent = r.t.toFixed(3);
  $("wBT").style.left = clamp((r.K - 1500) / (30000 - 1500), 0, 1) * 100 + "%";
  $("wBN").style.left = ((r.t - 0.2) / 2.3) * 100 + "%";
  $("wD").innerHTML =
    `Mired shift: <b>${sg(+r.dm.toFixed(1))}</b> · Tint shift: <b>${sg(+$("wN").value)}</b> Lightroom units`;
}
link("wT", "wTs", wDraw);
link("wN", "wNs", wDraw);
["wRT", "wRN", "wM", "wK"].forEach((id) => ($(id).oninput = wDraw));
$("wReset").onclick = () => {
  Object.entries({
    wT: 0,
    wTs: 0,
    wN: 0,
    wNs: 0,
    wRT: 6600,
    wRN: 0.95,
    wM: 2,
    wK: 1.5,
  }).forEach(([k, v]) => ($(k).value = v));
  wDraw();
};
$("wCopy").onclick = (e) => {
  const r = wCalc();
  copyTxt(`Temperature: ${r.K}\nTint: ${r.t.toFixed(3)}`, e.target);
};
$("wPp3").onclick = (e) => {
  const r = wCalc();
  copyTxt(
    `[White Balance]\nEnabled=true\nSetting=Custom\nTemperature=${r.K}\nGreen=${r.t}\nEqual=1\n`,
    e.target,
  );
};
$("wJson").onclick = () => {
  const r = wCalc();
  saveTxt(
    "lightroom-to-rawtherapee-wb.json",
    JSON.stringify(
      {
        source: "Lightroom Temp/Tint",
        target: "RawTherapee White Balance",
        lightroom: { temperature: +$("wT").value, tint: +$("wN").value },
        rawtherapee: { temperature: r.K, tint: r.t },
      },
      null,
      2,
    ),
    "application/json",
  );
};
/* ---------- 3. COLOR GRADING → COLOR TONING ---------- */
const ZN = {
    shadows: "Shadows",
    midtones: "Midtones",
    highlights: "Highlights",
  },
  DEF = {
    shadows: { h: 220, s: 25 },
    midtones: { h: 35, s: 20 },
    highlights: { h: 45, s: 15 },
  };
const cg = {
  Z: structuredClone(DEF),
  zone: "shadows",
  st: 50,
  blend: 50,
  bal: 0,
  m: "lab",
};
const METH = [
  ["lab", "L*a*b* blending"],
  ["rgbs", "RGB – Sliders"],
  ["rgbc", "RGB – Curves"],
  ["smh", "Color Balance (S/M/H)"],
  ["sat2", "Saturation 2 Colors"],
  ["grid", "L*a*b* Color Correction Grid"],
  ["reg", "Color Correction Regions"],
];
const NOTE = {
  lab: "Blending method. Standard chroma shown: a hue-vs-luminance color curve plus an opacity curve (X = luminance 0–1, Y = hue 0–1 / opacity 0–1). Special chroma, Special a*b* and 2 colors are other modes of the same method. Leave Automatic saturation on.",
  rgbs: "Blending method with Lightroom-like sliders. Hue and Strength for highlights and shadows, plus Balance (RawTherapee: negative = more highlights, so Lightroom Balance is inverted). Midtones unused.",
  rgbc: "Same RGB blending algorithm as RGB – Sliders, but driven by a color curve and an opacity curve (X = luminance 0–1).",
  smh: "Addition method, close to Photoshop Color Balance. Each slider pushes a color and pulls its complement. Strength under 50 = color-balance tweak, about 50 = toning, higher = B&W toning. Enable Preserve Luminance.",
  sat2: "Addition-style method closest to Lightroom: Hue and Strength for highlights and shadows, plus Balance and overall Strength. Enable Preserve Luminance. Midtones unused.",
  grid: "Drag the black (shadows) and white (highlights) nodes on the a*/b* grid. a*: green − / magenta +, b*: blue − / yellow +. Shown as normalized −1…+1 positions; double-click a node in RawTherapee to reset. Midtones unused.",
  reg: "Regions (ASC CDL). One region per tonal range with a luminance mask. Offset/Slope/Power are estimated lift/gain/gamma-style from the hue; lightness left at 0.",
};
function rgbH(h, s) {
  const c = s / 100,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = 1 - c,
    v =
      h < 60
        ? [c, x, 0]
        : h < 120
          ? [x, c, 0]
          : h < 180
            ? [0, c, x]
            : h < 240
              ? [0, x, c]
              : h < 300
                ? [x, 0, c]
                : [c, 0, x];
  return v.map((n) => n + m);
}
function opp(h, s) {
  const [r, g, b] = rgbH(h, s);
  return {
    r: Math.round((2 * r - 1) * s),
    g: Math.round((2 * g - 1) * s),
    b: Math.round((2 * b - 1) * s),
  };
}
function cgGroups() {
  const Z = cg.Z,
    k = cg.blend / 50,
    r = (n) => Math.round(n),
    o = (z) => +Math.min(1, (Z[z].s / 100) * k).toFixed(2),
    m = cg.m,
    g = [],
    bal = -cg.bal;
  const tw = (z) => ({
    t: ZN[z],
    rows: [
      ["Hue", Z[z].h + "°"],
      ["Strength", clamp(r(Z[z].s * k), 0, 100)],
    ],
  });
  if (m === "lab" || m === "rgbc") {
    const X = { shadows: 0.15, midtones: 0.5, highlights: 0.85 };
    g.push({
      t: "Color curve (X → hue)",
      rows: Object.keys(ZN).map((z) => [
        ZN[z] + " X " + X[z],
        f6(Z[z].h / 360),
      ]),
    });
    g.push({
      t: "Opacity curve (X → opacity)",
      rows: Object.keys(ZN).map((z) => [ZN[z] + " X " + X[z], o(z)]),
    });
    g.push({
      t: "Settings",
      rows: [
        ["Mode", m === "lab" ? "Standard chroma" : "RGB curves"],
        ["Saturation", "Automatic"],
      ],
    });
  } else if (m === "rgbs" || m === "sat2") {
    g.push(tw("highlights"), tw("shadows"));
    const rows = [["Balance", bal]];
    if (m === "sat2")
      rows.push(["Strength", cg.st], ["Preserve luminance", "on"]);
    g.push({ t: "Overall", rows });
  } else if (m === "smh") {
    ["shadows", "midtones", "highlights"].forEach((z) => {
      const v = opp(Z[z].h, Z[z].s);
      g.push({
        t: ZN[z],
        rows: [
          ["Cyan ↔ Red", sg(v.r)],
          ["Magenta ↔ Green", sg(v.g)],
          ["Yellow ↔ Blue", sg(v.b)],
        ],
      });
    });
    g.push({
      t: "Overall",
      rows: [
        ["Strength", cg.st],
        ["Preserve luminance", "on"],
      ],
    });
  } else if (m === "grid") {
    [
      ["shadows", "Black node (shadows)"],
      ["highlights", "White node (highlights)"],
    ].forEach(([z, n]) => {
      const [R, G, B] = rgbH(Z[z].h, Z[z].s);
      g.push({
        t: n,
        rows: [
          ["a* (green − / magenta +)", sg(+(R - G).toFixed(2))],
          ["b* (blue − / yellow +)", sg(+((R + G) / 2 - B).toFixed(2))],
        ],
      });
    });
  } else {
    const rg = {
      shadows: ["0–33%", "Offset"],
      midtones: ["33–66%", "Power"],
      highlights: ["66–100%", "Slope"],
    };
    Object.keys(ZN).forEach((z) => {
      const v = opp(Z[z].h, Z[z].s),
        a = [v.r, v.g, v.b].map((n) => n / 100),
        p = (m) => m.map((n) => +n.toFixed(3)).join(" / ");
      const val =
        z === "shadows"
          ? p(a.map((n) => n * 0.05))
          : z === "midtones"
            ? p(a.map((n) => 1 - n * 0.3))
            : p(a.map((n) => 1 + n * 0.3));
      g.push({
        t: "Region: " + ZN[z],
        rows: [
          ["Luminance mask", rg[z][0]],
          ["Hue", Z[z].h + "°"],
          ["Saturation", r(Z[z].s * k)],
          ["Lightness", 0],
          [rg[z][1] + " R/G/B", val],
        ],
      });
    });
  }
  return g;
}
function cgDraw() {
  const z = cg.Z[cg.zone];
  $("cH").value = $("cHs").value = z.h;
  $("cS").value = $("cSs").value = z.s;
  $("cB").value = $("cBs").value = cg.blend;
  $("cL").value = $("cLs").value = cg.bal;
  $("cSt").value = cg.st;
  $("cStO").textContent = cg.st;
  $("cZones")
    .querySelectorAll("button")
    .forEach((b) => b.classList.toggle("on", b.dataset.z === cg.zone));
  $("cM").innerHTML = METH.map(
    ([k, n], i) =>
      `<button data-m="${k}" class="${k === cg.m ? "on" : ""}">${i + 1}. ${n}</button>`,
  ).join("");
  $("cOut").innerHTML = cgGroups()
    .map(
      (g) =>
        `<div class="box"><h4>${g.t}</h4><table>${g.rows.map((r) => `<tr><td>${r[0]}</td><td style="text-align:right;font-weight:650">${r[1]}</td></tr>`).join("")}</table></div>`,
    )
    .join("");
  $("cNote").textContent = NOTE[cg.m];
  wheel();
}
function cgText() {
  return (
    METH.find((m) => m[0] === cg.m)[1] +
    "\n" +
    cgGroups()
      .map(
        (g) =>
          g.t + "\n" + g.rows.map((r) => "  " + r[0] + ": " + r[1]).join("\n"),
      )
      .join("\n")
  );
}
function wheel() {
  const ctx = $("cW").getContext("2d"),
    cx = 180,
    cy = 180,
    R = 153;
  ctx.clearRect(0, 0, 360, 360);
  for (let a = 0; a < 360; a++) {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, ((a - 1) * Math.PI) / 180, ((a + 1) * Math.PI) / 180);
    ctx.closePath();
    ctx.fillStyle = `hsl(${(360 - a) % 360},100%,50%)`;
    ctx.fill();
  }
  const z = cg.Z[cg.zone],
    rad = (z.s / 100) * R,
    an = ((360 - z.h) * Math.PI) / 180;
  ctx.beginPath();
  ctx.arc(cx, cy, R + 1, 0, 7);
  ctx.strokeStyle = "#ffffff99";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + rad * Math.cos(an), cy + rad * Math.sin(an), 9, 0, 7);
  ctx.fillStyle = `hsl(${z.h} 100% 50%)`;
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 3;
  ctx.stroke();
}
let drag = false;
function wp(e) {
  const r = $("cW").getBoundingClientRect(),
    k = 360 / r.width,
    x = (e.clientX - r.left) * k - 180,
    y = (e.clientY - r.top) * k - 180,
    z = cg.Z[cg.zone];
  z.h = Math.round(
    (360 - (((Math.atan2(y, x) * 180) / Math.PI + 360) % 360)) % 360,
  );
  z.s = Math.round((Math.min(153, Math.hypot(x, y)) / 153) * 100);
  cgDraw();
}
$("cW").onpointerdown = (e) => {
  drag = true;
  $("cW").setPointerCapture(e.pointerId);
  wp(e);
};
$("cW").onpointermove = (e) => {
  if (drag) wp(e);
};
$("cW").onpointerup = $("cW").onpointercancel = () => (drag = false);
const cz = () => cg.Z[cg.zone];
link("cH", "cHs", () => {
  cz().h = clamp(+$("cH").value, 0, 359);
  cgDraw();
});
link("cS", "cSs", () => {
  cz().s = clamp(+$("cS").value, 0, 100);
  cgDraw();
});
link("cB", "cBs", () => {
  cg.blend = clamp(+$("cB").value, 0, 100);
  cgDraw();
});
link("cL", "cLs", () => {
  cg.bal = clamp(+$("cL").value, -100, 100);
  cgDraw();
});
$("cSt").oninput = () => {
  cg.st = +$("cSt").value;
  cgDraw();
};
$("cZones").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) {
    cg.zone = b.dataset.z;
    cgDraw();
  }
};
$("cM").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) {
    cg.m = b.dataset.m;
    cgDraw();
  }
};
$("cReset").onclick = () => {
  cg.Z = structuredClone(DEF);
  cg.zone = "shadows";
  cg.st = 50;
  cg.blend = 50;
  cg.bal = 0;
  cgDraw();
};
$("cCopy").onclick = (e) => copyTxt(cgText(), e.target);
$("cJson").onclick = () =>
  saveTxt(
    "lightroom-to-rawtherapee-color-toning.json",
    JSON.stringify(
      {
        source: "Lightroom Color Grading",
        target: "RawTherapee Color Toning",
        method: METH.find((m) => m[0] === cg.m)[1],
        lightroom: { wheels: cg.Z, blending: cg.blend, balance: cg.bal },
        rawtherapee: cgGroups(),
      },
      null,
      2,
    ),
    "application/json",
  );
mDraw();
wDraw();
cgDraw();
