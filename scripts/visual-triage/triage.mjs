// Triage a failed screenshot: say what kind of change it is, with the evidence,
// so a reviewer knows where to look before opening the images.
//
//   imperceptible  every changed pixel moved by less than a person can see
//   color          one set of colors was swapped for another, shapes unchanged
//                  (and whether text lost contrast against its background)
//   shift          content moved: the same pixels, a few px further along
//   size           the page got taller or shorter
//   content        anything else: text, shapes or images changed
//
// No model: each verdict comes from measurements a person can check.
//
//   node scripts/visual-triage/triage.mjs expected.png actual.png
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";

const VISIBLE = 24; // a channel difference below this is invisible next to its neighbors
const debug = (line) => process.env.TRIAGE_DEBUG && console.log(`  [triage] ${line}`);
const CHANGED = 8; // below this a pixel counts as unchanged (encoder noise)
const CELL = 8; // changed pixels are grouped into regions on this grid

export function load(path) {
  return PNG.sync.read(readFileSync(path));
}

const at = (img, x, y) => {
  const i = (img.width * y + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};
const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const delta = (a, b) =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

function luminance([r, g, b]) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Changed pixels, grouped into regions on a coarse grid (connected cells).
function regions(expected, actual) {
  const w = expected.width;
  const h = expected.height;
  const cols = Math.ceil(w / CELL);
  const rows = Math.ceil(h / CELL);
  const hot = new Uint8Array(cols * rows);
  let changed = 0;
  let maxDelta = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = delta(at(expected, x, y), at(actual, x, y));
      if (d > CHANGED) {
        changed += 1;
        hot[Math.floor(y / CELL) * cols + Math.floor(x / CELL)] = 1;
        if (d > maxDelta) maxDelta = d;
      }
    }
  }
  const seen = new Uint8Array(cols * rows);
  const boxes = [];
  for (let start = 0; start < hot.length; start++) {
    if (!hot[start] || seen[start]) continue;
    const box = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const c = stack.pop();
      const cx = c % cols;
      const cy = Math.floor(c / cols);
      box.x0 = Math.min(box.x0, cx * CELL);
      box.y0 = Math.min(box.y0, cy * CELL);
      box.x1 = Math.min(w - 1, Math.max(box.x1, cx * CELL + CELL - 1));
      box.y1 = Math.min(h - 1, Math.max(box.y1, cy * CELL + CELL - 1));
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ]) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const n = ny * cols + nx;
        if (hot[n] && !seen[n]) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    boxes.push(box);
  }
  return { changed, maxDelta, boxes };
}

// Is the change a color swap? Then the shapes are where they were: every
// changed pixel is ink (not the background) in both images. A shape change
// turns background into ink or back. Works on anti-aliased text, whose edge
// pixels are many blends of ink and background.
function colorSwap(expected, actual, boxes) {
  let total = 0;
  let inkBoth = 0;
  const solid = new Map();
  for (const box of boxes) {
    const bg = background(expected, box, actual);
    if (!bg) continue;
    const bgColor = rgb(bg);
    for (let y = box.y0; y <= box.y1; y++) {
      for (let x = box.x0; x <= box.x1; x++) {
        const e = at(expected, x, y);
        const a = at(actual, x, y);
        if (delta(e, a) <= CHANGED) continue;
        total += 1;
        if (delta(e, bgColor) > CHANGED && delta(a, bgColor) > CHANGED) inkBoth += 1;
        // The ink itself, far from the background: the color that was swapped.
        if (delta(e, bgColor) > 96) {
          const key = `${hex(e)} ${hex(a)} ${bg}`;
          solid.set(key, (solid.get(key) ?? 0) + 1);
        }
      }
    }
  }
  // Edge pixels are blends of ink and background, and a blend's contrast says
  // nothing about the text's. For each background, keep the swap of its
  // solid ink: the color farthest from it, among swaps of real weight.
  const all = [...solid].map(([key, pixels]) => {
    const [from, to, on] = key.split(" ");
    return { from, to, on, pixels };
  });
  const heaviest = Math.max(0, ...all.map((x) => x.pixels));
  const byBackground = new Map();
  for (const x of all.filter((x) => x.pixels >= heaviest * 0.05)) {
    const kept = byBackground.get(x.on);
    if (!kept || contrast(rgb(x.from), rgb(x.on)) > contrast(rgb(kept.from), rgb(kept.on))) {
      byBackground.set(x.on, x);
    }
  }
  const swaps = [...byBackground.values()].sort((p, q) => q.pixels - p.pixels).slice(0, 3);
  debug(
    `swap: ${inkBoth}/${total} ink in both (${(inkBoth / Math.max(1, total)).toFixed(3)}); swaps ${JSON.stringify(swaps)}`,
  );
  return { consistent: total > 0 && inkBoth / total >= 0.85 && swaps.length > 0, swaps };
}

// The color most of a box's unchanged pixels have: what the change sits on.
function background(img, box, other) {
  const counts = new Map();
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      if (delta(at(img, x, y), at(other, x, y)) > CHANGED) continue;
      const k = hex(at(img, x, y));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const top = [...counts].sort((p, q) => q[1] - p[1])[0];
  return top ? top[0] : null;
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// Does the box's content appear in the other image, moved by (dx, dy)?
function shiftOf(expected, actual, box, reach = 12) {
  let best = null;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      if (!dx && !dy) continue;
      let same = 0;
      let n = 0;
      for (let y = box.y0; y <= box.y1; y += 2) {
        for (let x = box.x0; x <= box.x1; x += 2) {
          const sx = x + dx;
          const sy = y + dy;
          if (sx < 0 || sy < 0 || sx >= actual.width || sy >= actual.height) continue;
          n += 1;
          if (delta(at(expected, x, y), at(actual, sx, sy)) <= CHANGED) same += 1;
        }
      }
      if (n && (!best || same / n > best.match)) best = { dx, dy, match: same / n };
    }
  }
  return best && best.match >= 0.9 ? best : null;
}

// Runs of ink along one axis: [start, end] for each item in a row (or column).
function runs(img, box, axis) {
  const bg = rgb(background(img, box, img) ?? "#ffffff");
  const [from, to] = axis === "x" ? [box.x0, box.x1] : [box.y0, box.y1];
  const out = [];
  let start = null;
  for (let i = from; i <= to; i++) {
    let ink = false;
    const [a0, a1] = axis === "x" ? [box.y0, box.y1] : [box.x0, box.x1];
    for (let j = a0; j <= a1 && !ink; j++) {
      const p = axis === "x" ? at(img, i, j) : at(img, j, i);
      if (delta(p, bg) > CHANGED) ink = true;
    }
    if (ink && start === null) start = i;
    if (!ink && start !== null) {
      out.push([start, i - 1]);
      start = null;
    }
  }
  if (start !== null) out.push([start, to]);
  return out;
}

// The same items (same count, same widths), with different gaps between them.
function spacingOf(expected, actual, box) {
  for (const axis of ["x", "y"]) {
    const grow =
      axis === "x"
        ? { ...box, x1: Math.min(expected.width - 1, box.x1 + 64) }
        : { ...box, y1: Math.min(expected.height - 1, box.y1 + 64) };
    const e = runs(expected, grow, axis);
    const a = runs(actual, grow, axis);
    debug(
      `spacing ${axis} box ${box.x0},${box.y0}-${box.x1},${box.y1}: e ${JSON.stringify(e)} a ${JSON.stringify(a)}`,
    );
    if (e.length < 3 || e.length !== a.length) continue;
    // Anti-aliasing can widen or narrow an item by a pixel or two.
    const sameWidths = e.every(([s0, e0], i) => Math.abs(e0 - s0 - (a[i][1] - a[i][0])) <= 2);
    const gap = (r) =>
      r.length > 1
        ? Math.round(
            (r[r.length - 1][0] -
              r[0][0] -
              r.slice(0, -1).reduce((n, [s0, e0]) => n + e0 - s0 + 1, 0)) /
              (r.length - 1),
          )
        : 0;
    if (sameWidths && gap(e) !== gap(a)) {
      return {
        axis: axis === "x" ? "row" : "column",
        items: e.length,
        before: gap(e),
        after: gap(a),
      };
    }
  }
  return null;
}

export function triage(expected, actual) {
  if (expected.width !== actual.width || expected.height !== actual.height) {
    return {
      kind: "size",
      summary: `The page went from ${expected.width}x${expected.height} to ${actual.width}x${actual.height}: something above the fold grew or shrank.`,
    };
  }
  const { changed, maxDelta, boxes } = regions(expected, actual);
  const where = boxes
    .slice(0, 5)
    .map((b) => `(${b.x0},${b.y0})-(${b.x1},${b.y1})`)
    .join(", ");
  if (!changed) return { kind: "identical", summary: "No pixel changed." };
  if (maxDelta < VISIBLE) {
    return {
      kind: "imperceptible",
      summary: `${changed} pixels changed, none by more than ${maxDelta} of 255 in any channel: too little to see.`,
    };
  }
  const swap = colorSwap(expected, actual, boxes);
  if (swap.consistent) {
    // Text can sit on the swapped color (white on a button) or be the swapped
    // color (a red error), so each main swap is checked against what it's on.
    const checked = swap.swaps.map((s) => ({
      ...s,
      before: contrast(rgb(s.from), rgb(s.on)),
      after: contrast(rgb(s.to), rgb(s.on)),
    }));
    const worst = checked.find((s) => s.before >= 4.5 && s.after < 4.5);
    const main = worst ?? checked[0];
    const bg = main.on;
    const { before, after } = main;
    const lost = Boolean(worst);
    return {
      kind: "color",
      regression: lost ? "contrast" : null,
      summary:
        `${main.from} became ${main.to} in ${changed} pixels, shapes unchanged` +
        (bg ? `; on ${bg}, contrast ${before.toFixed(2)} → ${after.toFixed(2)}` : "") +
        (lost ? ", below the 4.5:1 text needs (WCAG AA)" : "") +
        `. Regions: ${where}.`,
      swaps: swap.swaps.slice(0, 3),
    };
  }
  // A layout shift moves every region the same way. Small regions (a card's
  // corner) can match a 1px nudge by chance, so they don't count as evidence.
  const big = boxes.filter((b) => b.x1 - b.x0 >= 31 && b.y1 - b.y0 >= 15);
  const vectors = big.map((b) => shiftOf(expected, actual, b)).filter(Boolean);
  const counts = new Map();
  for (const v of vectors) counts.set(`${v.dx},${v.dy}`, (counts.get(`${v.dx},${v.dy}`) ?? 0) + 1);
  const [common, agree] = [...counts].sort((p, q) => q[1] - p[1])[0] ?? [null, 0];
  if (common && big.length && agree >= big.length * 0.6) {
    const [dx, dy] = common.split(",").map(Number);
    return {
      kind: "shift",
      summary: `Content moved${dx ? ` ${dx}px across` : ""}${dx && dy ? " and" : ""}${dy ? ` ${dy}px down` : ""} in ${agree} of ${big.length} changed regions: the same content, placed differently. Regions: ${where}.`,
    };
  }
  debug(`boxes ${boxes.length}, big ${big.length}, vectors ${JSON.stringify([...counts])}`);
  const spaced = big.map((b) => spacingOf(expected, actual, b)).filter(Boolean);
  if (spaced.length && spaced.length >= big.length * 0.6) {
    const s = spaced[0];
    return {
      kind: "shift",
      summary: `The same ${s.items} items, spaced differently along the ${s.axis} (gaps ${s.before}px → ${s.after}px) in ${spaced.length} of ${big.length} changed regions. Regions: ${where}.`,
    };
  }
  return {
    kind: "content",
    summary: `${changed} pixels changed in ${boxes.length} region(s) that aren't a color swap or a move: text, shapes or images differ. Regions: ${where}.`,
  };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  const [e, a] = process.argv.slice(2);
  const verdict = triage(load(e), load(a));
  console.log(
    `${verdict.kind}${verdict.regression ? ` (regression: ${verdict.regression})` : ""}: ${verdict.summary}`,
  );
}
