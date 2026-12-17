// Builds levels.json (crossword layouts + guess budgets) and words.txt (valid guesses).
// Usage: node src/gen.js [path-to-enable1.txt]   (defaults to ./enable1.txt)
const fs = require("fs");
const path = require("path");
const themes = require("./themes");
const out = path.join(__dirname, "..", "game");
fs.mkdirSync(out, { recursive: true });

// ---------- seeded RNG ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- layout ----------
function tryLayout(words, n, rand, maxDim) {
  const grid = new Map(); // "r,c" -> {ch, A:bool, D:bool}
  const placed = [];
  const key = (r, c) => r + "," + c;
  const at = (r, c) => grid.get(key(r, c));

  function canPlace(w, r, c, d) {
    const dr = d === "D" ? 1 : 0, dc = d === "A" ? 1 : 0;
    if (at(r - dr, c - dc) || at(r + dr * w.length, c + dc * w.length)) return -1;
    let cross = 0;
    for (let i = 0; i < w.length; i++) {
      const rr = r + dr * i, cc = c + dc * i, cell = at(rr, cc);
      if (cell) {
        if (cell.ch !== w[i] || cell[d]) return -1;
        cross++;
      } else {
        // side neighbours must be empty so no accidental words form
        if (at(rr + dc, cc + dr) || at(rr - dc, cc - dr)) return -1;
      }
    }
    return cross;
  }
  function place(w, r, c, d) {
    const dr = d === "D" ? 1 : 0, dc = d === "A" ? 1 : 0;
    for (let i = 0; i < w.length; i++) {
      const k = key(r + dr * i, c + dc * i);
      const cell = grid.get(k) || { ch: w[i] };
      cell[d] = true;
      grid.set(k, cell);
    }
    placed.push({ a: w, r, c, d });
  }
  function bounds(extra) {
    let r0 = 1e9, r1 = -1e9, c0 = 1e9, c1 = -1e9;
    const pts = [...grid.keys()].map((k) => k.split(",").map(Number));
    if (extra) pts.push(...extra);
    for (const [r, c] of pts) { r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
    return { r0, r1, c0, c1, h: r1 - r0 + 1, w: c1 - c0 + 1 };
  }

  const pool = words.slice();
  place(pool.shift(), 0, 0, rand() < 0.5 ? "A" : "D");
  while (placed.length < n && pool.length) {
    let best = null;
    for (const w of pool) {
      for (const [k, cell] of grid) {
        const [r, c] = k.split(",").map(Number);
        for (let i = 0; i < w.length; i++) {
          if (w[i] !== cell.ch) continue;
          for (const d of ["A", "D"]) {
            if (cell[d]) continue;
            const sr = d === "D" ? r - i : r, sc = d === "A" ? c - i : c;
            const x = canPlace(w, sr, sc, d);
            if (x < 1) continue;
            const end = d === "A" ? [sr, sc + w.length - 1] : [sr + w.length - 1, sc];
            const b = bounds([[sr, sc], end]);
            if (b.h > maxDim || b.w > maxDim) continue;
            const score = x * 6 - b.h * b.w * 0.08 - Math.abs(b.h - b.w) * 0.6 + rand() * 3;
            if (!best || score > best.score) best = { w, sr, sc, d, score };
          }
        }
      }
    }
    if (!best) break;
    place(best.w, best.sr, best.sc, best.d);
    pool.splice(pool.indexOf(best.w), 1);
  }
  if (placed.length < n) return null;
  const b = bounds();
  let crosses = 0;
  for (const cell of grid.values()) if (cell.A && cell.D) crosses++;
  return {
    rows: b.h, cols: b.w, crosses,
    words: placed.map((p) => ({ ...p, r: p.r - b.r0, c: p.c - b.c0 })),
    score: crosses * 5 - b.h * b.w * 0.15 - Math.abs(b.h - b.w),
  };
}

function number(L) {
  // NYT-style numbering: scan cells row by row; a cell gets a number if any word starts there.
  const starts = new Map();
  for (const w of L.words) starts.set(w.r + "," + w.c, true);
  const keys = [...starts.keys()].map((k) => k.split(",").map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const num = new Map(keys.map((k, i) => [k.join(","), i + 1]));
  for (const w of L.words) w.n = num.get(w.r + "," + w.c);
  L.words.sort((a, b) => (a.d === b.d ? a.n - b.n : a.d === "A" ? -1 : 1));
}

// ---------- dictionary ----------
const enable = fs.readFileSync(process.argv[2] || path.join(__dirname, "..", "enable1.txt"), "utf8").split(/\r?\n/).filter((w) => /^[a-z]{3,12}$/.test(w));
const dict = new Set(enable.map((w) => w.toUpperCase()));
// Every answer must be a real dictionary word exactly as it appears in the grid: stop the build otherwise.
const notInDict = themes.flatMap((th) => th.w.split(" ").filter((w) => !dict.has(w)).map((w) => `${w} (${th.t})`));
if (notInDict.length) { console.error("Not in the ENABLE dictionary: " + notInDict.join(", ")); process.exit(1); }
const byLen = {};
for (const w of dict) (byLen[w.length] ||= []).push(w);

// ---------- difficulty check: a bot that guesses random dictionary words consistent with what it knows ----------
function feedback(guess, ans) {
  const res = Array(ans.length).fill("b"), left = {};
  for (let i = 0; i < ans.length; i++) if (guess[i] === ans[i]) res[i] = "g"; else left[ans[i]] = (left[ans[i]] || 0) + 1;
  for (let i = 0; i < ans.length; i++) if (res[i] !== "g" && left[guess[i]]) { res[i] = "y"; left[guess[i]]--; }
  return res;
}
function simulate(L, rand) {
  const locked = new Map(); // "r,c" -> ch
  const cells = (w) => [...w.a].map((_, i) => (w.d === "A" ? w.r + "," + (w.c + i) : w.r + i + "," + w.c));
  const hist = L.words.map(() => []);
  const solved = L.words.map(() => false);
  let guesses = 0;
  while (solved.some((s) => !s)) {
    // work on the unsolved word with the most known letters
    let wi = -1, bestK = -1;
    L.words.forEach((w, i) => { if (!solved[i]) { const k = cells(w).filter((c) => locked.has(c)).length / w.a.length; if (k > bestK) { bestK = k; wi = i; } } });
    const w = L.words[wi], cs = cells(w);
    const cand = byLen[w.a.length].filter((g) => cs.every((c, i) => !locked.has(c) || locked.get(c) === g[i]) && hist[wi].every(([pg, fb]) => feedback(pg, g).join("") === fb));
    const g = cand[Math.floor(rand() * cand.length)];
    guesses++;
    const fb = feedback(g, w.a);
    hist[wi].push([g, fb.join("")]);
    fb.forEach((f, i) => f === "g" && locked.set(cs[i], g[i]));
    L.words.forEach((x, i) => { if (!solved[i] && cells(x).every((c) => locked.has(c))) solved[i] = true; });
  }
  return guesses;
}

// ---------- build ----------
const levels = themes.map((th, li) => {
  const words = th.w.split(" ");
  const maxDim = li < 8 ? 11 : li < 20 ? 13 : 15;
  let best = null;
  const rand = rng(1000 + li * 7919);
  for (let a = 0; a < 600; a++) {
    const order = words.slice().sort(() => rand() - 0.5);
    order.sort((x, y) => (y.length - x.length) * (rand() < 0.7 ? 1 : 0)); // usually start long
    const L = tryLayout(order, th.n, rand, maxDim);
    if (L && (!best || L.score > best.score)) best = L;
  }
  if (!best) throw new Error("No layout for " + th.t);
  number(best);
  const sims = Array.from({ length: 40 }, () => simulate(best, rand)).sort((a, b) => a - b);
  const median = sims[20], p75 = sims[30];
  // Humans get the theme as a hint but are less systematic than the bot. Early boards give slack above the
  // bot's 75th percentile; the slack shrinks as levels go on so later boards ask for sharper play.
  const budget = Math.max(best.words.length + 4, Math.round(p75 * (1.15 - 0.2 * li / (themes.length - 1))));
  console.log(`${String(li + 1).padStart(2)} ${th.t.padEnd(26)} ${best.rows}x${best.cols} words=${best.words.length} crosses=${best.crosses} bot med=${median} p75=${p75} budget=${budget}`);
  return { t: th.t, rows: best.rows, cols: best.cols, budget, words: best.words.map(({ a, r, c, d, n }) => ({ a, r, c, d, n })) };
});

fs.writeFileSync(path.join(out, "levels.json"), JSON.stringify(levels));
const list = [...dict].sort();
fs.writeFileSync(path.join(out, "words.txt"), list.join("\n"));
console.log("dictionary words:", list.length);

// ASCII preview of a couple of boards
for (const li of [0, 29]) {
  const L = levels[li], g = Array.from({ length: L.rows }, () => Array(L.cols).fill("."));
  for (const w of L.words) for (let i = 0; i < w.a.length; i++) g[w.r + (w.d === "D" ? i : 0)][w.c + (w.d === "A" ? i : 0)] = w.a[i];
  console.log("\n" + L.t + "\n" + g.map((r) => r.join(" ")).join("\n"));
}
