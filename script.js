const SVG_NS = "http://www.w3.org/2000/svg";
const VIEW = 500;
const CENTER = VIEW / 2;

let seedValue = Math.floor(Math.random() * 9999);

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function polar(cx, cy, r, angle) {
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

// smooth closed blob via Catmull-Rom -> cubic bezier
function blobPath(points) {
  const n = points.length;
  const get = (i) => points[(i + n) % n];
  let d = `M ${get(0)[0].toFixed(2)} ${get(0)[1].toFixed(2)} `;
  for (let i = 0; i < n; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C ${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)} `;
  }
  return d + "Z";
}

// radius of a superellipse ("squircle") at a given angle — higher n pushes
// the silhouette out toward the corners of its bounding square (chunky/inflated look)
function squircleRadius(angle, a, n) {
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  return a / Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n);
}

function generateBlobPoints(cfg, rng) {
  const { lobes, lobeAmp, irregularity, phase, inflate, growth } = cfg;
  const numPoints = Math.max(lobes * 3, 24);
  const f2 = 2 + Math.floor(rng() * 3);
  const f3 = 5 + Math.floor(rng() * 4);
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  // the base radius here is arbitrary — the point set is renormalized to a
  // target size below, so lobes/lobeAmp/irregularity only ever shape the
  // silhouette's *pattern*, never its final displayed size
  const baseRadius = VIEW * 0.4;
  const points = [];
  for (let i = 0; i < numPoints; i++) {
    const angle = (i / numPoints) * Math.PI * 2;
    let r = squircleRadius(angle, baseRadius, inflate);
    r *= 1 + lobeAmp * Math.cos(angle * lobes + phase);
    r *= 1 + irregularity * 0.6 * Math.sin(angle * f2 + p2);
    r *= 1 + irregularity * 0.4 * Math.sin(angle * f3 + p3);
    points.push(polar(CENTER, CENTER, r, angle));
  }

  // "growth" (0..1) sets how much of the frame the blob fills — 1 means its
  // widest point reaches almost to the edge, however wobbly the outline is
  let maxOffset = 0;
  for (const [x, y] of points) {
    maxOffset = Math.max(maxOffset, Math.abs(x - CENTER), Math.abs(y - CENTER));
  }
  const maxHalfExtent = VIEW / 2 - 6;
  const scale = (maxHalfExtent * growth) / maxOffset;
  for (const p of points) {
    p[0] = CENTER + (p[0] - CENTER) * scale;
    p[1] = CENTER + (p[1] - CENTER) * scale;
  }
  return points;
}

// spiky "explosion" star with concave scalloped valleys, used as a hole
function starPath(cfg) {
  const { spikes, outerR, sharpness, phase } = cfg;
  const valleyR = outerR * sharpness;
  const tips = [];
  for (let i = 0; i < spikes; i++) {
    const angle = (i / spikes) * Math.PI * 2 + phase;
    tips.push(polar(CENTER, CENTER, outerR, angle));
  }
  let d = `M ${tips[0][0].toFixed(2)} ${tips[0][1].toFixed(2)} `;
  for (let i = 1; i <= spikes; i++) {
    const prevAngle = ((i - 1) / spikes) * Math.PI * 2 + phase;
    const curAngle = (i / spikes) * Math.PI * 2 + phase;
    const midAngle = (prevAngle + curAngle) / 2;
    const ctrl = polar(CENTER, CENTER, valleyR, midAngle);
    const tip = tips[i % spikes];
    d += `Q ${ctrl[0].toFixed(2)} ${ctrl[1].toFixed(2)} ${tip[0].toFixed(2)} ${tip[1].toFixed(2)} `;
  }
  return d + "Z";
}

function readControls() {
  return {
    lobes: +document.getElementById("lobes").value,
    lobeAmp: +document.getElementById("lobeAmp").value,
    irregularity: +document.getElementById("irregularity").value,
    spikes: +document.getElementById("spikes").value,
    sharpness: +document.getElementById("sharpness").value,
    centerGrowth: +document.getElementById("centerGrowth").value,
    inflate: +document.getElementById("inflate").value,
    growth: +document.getElementById("growth").value,
    size: +document.getElementById("size").value,
    colorMode: document.getElementById("colorMode").value,
    showFrame: document.getElementById("showFrame").checked,
  };
}

function buildShapeMarkup(params, rngSeed, opts = {}) {
  const rng = mulberry32(rngSeed);
  const blobPts = generateBlobPoints({
    lobes: params.lobes,
    lobeAmp: params.lobeAmp,
    irregularity: params.irregularity,
    phase: 0,
    inflate: params.inflate,
    growth: params.growth,
  }, rng);
  const outerD = blobPath(blobPts);
  // cap the star to the blob's own tightest local radius so "Hinchar centro"
  // can go all the way to 1 without ever poking its spikes past the blob edge
  let blobMinRadius = Infinity;
  for (const [x, y] of blobPts) {
    blobMinRadius = Math.min(blobMinRadius, Math.hypot(x - CENTER, y - CENTER));
  }
  const starOuterR = params.centerGrowth * blobMinRadius * 0.88;
  const innerD = opts.solidStarOnly ? "" : starPath({
    spikes: params.spikes,
    outerR: starOuterR,
    sharpness: params.sharpness,
    phase: rng() * Math.PI * 2,
  });

  const fill = params.colorMode === "light" ? "#f4f2ee" : "#111111";
  const d = opts.solidStarOnly ? outerD : `${outerD} ${innerD}`;
  return `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`;
}

function buildDotClusterMarkup(params, rngSeed) {
  const rng = mulberry32(rngSeed);
  const starOuterR = (VIEW / 2 - 6) * params.growth * params.centerGrowth * 0.65;
  const phase = rng() * Math.PI * 2;
  const dotR = VIEW * 0.09;
  let circles = "";
  const rings = 2;
  for (let ring = 0; ring < rings; ring++) {
    const count = params.spikes;
    const r = starOuterR * (0.35 + ring * 0.65);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + phase + (ring * Math.PI) / count;
      const [x, y] = polar(CENTER, CENTER, r, angle);
      circles += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(dotR * (1 - ring * 0.35)).toFixed(2)}" fill="#111111"/>`;
    }
  }
  circles += `<circle cx="${CENTER}" cy="${CENTER}" r="${(dotR * 0.9).toFixed(2)}" fill="#111111"/>`;
  return circles;
}

function svgWrap(inner, viewBox = `0 0 ${VIEW} ${VIEW}`) {
  return `<svg xmlns="${SVG_NS}" viewBox="${viewBox}">${inner}</svg>`;
}

function render() {
  const p = readControls();

  document.getElementById("val-lobes").textContent = p.lobes;
  document.getElementById("val-lobeAmp").textContent = p.lobeAmp.toFixed(2);
  document.getElementById("val-irregularity").textContent = p.irregularity.toFixed(2);
  document.getElementById("val-spikes").textContent = p.spikes;
  document.getElementById("val-sharpness").textContent = p.sharpness.toFixed(2);
  document.getElementById("val-centerGrowth").textContent = Math.round(p.centerGrowth * 100) + "%";
  document.getElementById("val-inflate").textContent = p.inflate.toFixed(1);
  document.getElementById("val-growth").textContent = Math.round(p.growth * 100) + "%";
  document.getElementById("val-size").textContent = p.size + "px";

  const stageCard = document.getElementById("stageCard");
  stageCard.classList.toggle("frame-hidden", !p.showFrame);
  stageCard.classList.toggle("light-mode", p.colorMode === "light");
  stageCard.style.width = p.size + "px";
  stageCard.style.margin = "0 auto";

  document.getElementById("colorLabel").textContent =
    p.colorMode === "light" ? "PURE LIGHT — WHITE" : "NO LIGHT — BLACK";
  document.getElementById("hexLabel").textContent =
    p.colorMode === "light" ? "#F4F2EE" : "#111111";
  document.getElementById("seedLabel").textContent =
    "SEED — " + String(seedValue).padStart(4, "0");

  const mainSvg = document.getElementById("mainSvg");
  mainSvg.innerHTML = buildShapeMarkup(p, seedValue);

  document.getElementById("variantDots").innerHTML =
    svgWrap(buildDotClusterMarkup(p, seedValue));

  document.getElementById("variantInvert").innerHTML =
    svgWrap(buildShapeMarkup({ ...p, colorMode: "light" }, seedValue));

  document.getElementById("variantSolid").innerHTML =
    svgWrap(buildShapeMarkup({ ...p, colorMode: "dark" }, seedValue, { solidStarOnly: true }));
}

function exportSvg() {
  const p = readControls();
  const bg = p.colorMode === "light" ? "#111111" : "#f4f2ee";
  const markup = svgWrap(
    `<rect width="${VIEW}" height="${VIEW}" fill="${bg}"/>` + buildShapeMarkup(p, seedValue)
  );
  const blob = new Blob([markup], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `explosion-${seedValue}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportPng() {
  const p = readControls();
  const bg = p.colorMode === "light" ? "#111111" : "#f4f2ee";
  const markup = svgWrap(
    `<rect width="${VIEW}" height="${VIEW}" fill="${bg}"/>` + buildShapeMarkup(p, seedValue)
  );
  const svgBlob = new Blob([markup], { type: "image/svg+xml" });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    const scale = 2;
    canvas.width = VIEW * scale;
    canvas.height = VIEW * scale;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    canvas.toBlob((pngBlob) => {
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = `explosion-${seedValue}.png`;
      a.click();
      URL.revokeObjectURL(pngUrl);
    });
  };
  img.src = url;
}

function randomize() {
  seedValue = Math.floor(Math.random() * 9999);
  render();
}

function isBig() {
  return !!document.fullscreenElement || document.getElementById("stageCard").classList.contains("big-mode");
}

function escListener(e) {
  if (e.key === "Escape") exitBig();
}

function enableBigFallback() {
  document.getElementById("stageCard").classList.add("big-mode");
  document.body.classList.add("no-scroll");
  document.addEventListener("keydown", escListener);
  updateFullscreenLabel();
}

function exitBig() {
  if (document.fullscreenElement) document.exitFullscreen();
  document.getElementById("stageCard").classList.remove("big-mode");
  document.body.classList.remove("no-scroll");
  document.removeEventListener("keydown", escListener);
  updateFullscreenLabel();
}

function toggleFullscreen() {
  const stageCard = document.getElementById("stageCard");
  if (isBig()) {
    exitBig();
    return;
  }
  if (stageCard.requestFullscreen) {
    stageCard.requestFullscreen().catch(() => enableBigFallback());
  } else {
    enableBigFallback();
  }
}

function updateFullscreenLabel() {
  const btn = document.getElementById("fullscreenBtn");
  btn.textContent = isBig() ? "SALIR DE PANTALLA COMPLETA ⛶" : "PANTALLA COMPLETA ⛶";
}

window.addEventListener("DOMContentLoaded", () => {
  const defaults = {
    lobes: 7, lobeAmp: 0.22, irregularity: 0.06,
    spikes: 11, sharpness: 0.28, centerGrowth: 0.5, inflate: 4.5, growth: 0.85,
    size: 320, colorMode: "dark", showFrame: true,
  };
  for (const [id, val] of Object.entries(defaults)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = val;
    else el.value = val;
  }

  document.querySelectorAll("input, select").forEach((el) => {
    el.addEventListener("input", render);
  });
  document.getElementById("randomizeBtn").addEventListener("click", randomize);
  document.getElementById("exportSvgBtn").addEventListener("click", exportSvg);
  document.getElementById("exportPngBtn").addEventListener("click", exportPng);
  document.getElementById("fullscreenBtn").addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", updateFullscreenLabel);

  render();
});
