// Cuts the app's icon out of the designer's picture of it: a coloured tile with
// rounded corners and a shadow, drawn on a plain backdrop. iOS wants the tile
// as a full square with no corners cut (it rounds them itself), so the tile is
// lifted out as it is and only what lay outside its rounded edge is drawn in,
// by carrying its background on into the four corners.
//
//   npx tsx scripts/build-app-icon.ts "D:\AVENAS\Logo\Final App Logo Design\iphone-icon-vivid.png"
//
// It writes assets/images/icon.png (app.json's icon) and the website's two
// copies of it. A picture that's already a full square is only resized.

// The app has no Node type definitions (see ./harness/db.ts), so the little of
// Node and sharp used here is typed here.
declare const __dirname: string;
/* eslint-disable @typescript-eslint/no-require-imports -- an `import` would need @types/node, see above */
const path = require("node:path") as {
  resolve(...parts: string[]): string;
  relative(from: string, to: string): string;
};
type Raw = { data: Uint8Array; info: { width: number; height: number; channels: number } };
type Sharp = {
  flatten(options: { background: string }): Sharp;
  toColourspace(space: "srgb"): Sharp;
  raw(): Sharp;
  resize(width: number, height: number, options: { kernel: "lanczos3" }): Sharp;
  png(options: { compressionLevel: number }): Sharp;
  toBuffer(options: { resolveWithObject: true }): Promise<Raw>;
  toFile(file: string): Promise<unknown>;
};
const sharp = require("sharp") as (
  input: string | Uint8Array,
  options?: { raw: { width: number; height: number; channels: 3 } },
) => Sharp;
/* eslint-enable @typescript-eslint/no-require-imports */

const ROOT = path.resolve(__dirname, "..");
/** The app's icon, then the website's copies of it (its tab icon and its Add to Home Screen one). */
const OUT = ["assets/images/icon.png", "web/app/icon.png", "web/app/apple-icon.png"];
/** The side Apple asks for. */
const SIZE = 1024;

/** How far a pixel's strongest colour is from its weakest: the tile is coloured, its backdrop and shadow grey. */
const COLOURED = 90;
/** Pixels in from the tile's edge that are drawn in with the corners: the edge is blended into the backdrop. */
const EDGE = 5;
/** How far round the mark its shadow reaches, as a part of the tile's side: left out of the background's fit. */
const MARK_SHADOW = 0.08;

/** u and v from -1 to 1 across the tile; the background is fitted as a curve of the second order in them. */
function terms(u: number, v: number): number[] {
  return [1, u, v, u * u, u * v, v * v];
}

/** Solves `a x = b` (a square, symmetric and positive) by elimination, for each column of `b`. */
function solve(a: number[][], b: number[][]): number[][] {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(m[row][col]) > Math.abs(m[pivot][col])) pivot = row;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const by = m[row][col] / m[col][col];
      for (let k = col; k < m[row].length; k++) m[row][k] -= by * m[col][k];
    }
  }
  return m.map((row, i) => row.slice(n).map((value) => value / row[i]));
}

async function main() {
  const source = (process as unknown as { argv: string[] }).argv[2];
  if (!source) throw new Error('Which picture? npx tsx scripts/build-app-icon.ts "<the icon\'s picture>"');

  const { data, info } = await sharp(source)
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  if (channels !== 3) throw new Error(`Expected a colour picture, got ${channels} channels`);
  const coloured = (x: number, y: number) => {
    const i = (y * width + x) * 3;
    return Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > COLOURED;
  };

  // The tile: the square the coloured pixels fill.
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!coloured(x, y)) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  const n = right - left + 1;
  if (right < 0 || Math.abs(n - (bottom - top + 1)) > 2 || n < 256) {
    throw new Error(`No square coloured tile found in ${source} (${width}x${height})`);
  }

  // The tile alone, and how far along each row and column it's coloured.
  const tile = new Uint8Array(n * n * 3);
  for (let y = 0; y < n; y++) {
    const from = ((top + y) * width + left) * 3;
    tile.set(data.subarray(from, from + n * 3), y * n * 3);
  }
  const tileColoured = (x: number, y: number) => coloured(left + x, top + y);
  const rowFrom = new Int32Array(n).fill(n), rowTo = new Int32Array(n).fill(-1);
  const colFrom = new Int32Array(n).fill(n), colTo = new Int32Array(n).fill(-1);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!tileColoured(x, y)) continue;
      if (x < rowFrom[y]) rowFrom[y] = x;
      if (x > rowTo[y]) rowTo[y] = x;
      if (y < colFrom[x]) colFrom[x] = y;
      if (y > colTo[x]) colTo[x] = y;
    }
  }
  // A full square already (coloured to all four corners) has nothing to draw in.
  const fullSquare = tileColoured(0, 0) && tileColoured(n - 1, 0) && tileColoured(0, n - 1) && tileColoured(n - 1, n - 1);
  const kept = (x: number, y: number) =>
    fullSquare ||
    (x >= rowFrom[y] + EDGE && x <= rowTo[y] - EDGE && y >= colFrom[x] + EDGE && y <= colTo[x] - EDGE);

  const todo: number[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!kept(x, y)) todo.push(y * n + x);

  if (todo.length > 0) {
    // The mark: what's kept and isn't coloured, with room round it for its shadow.
    let markLeft = n, markRight = -1, markTop = n, markBottom = -1;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!kept(x, y) || tileColoured(x, y)) continue;
        if (x < markLeft) markLeft = x;
        if (x > markRight) markRight = x;
        if (y < markTop) markTop = y;
        if (y > markBottom) markBottom = y;
      }
    }
    const room = Math.round(n * MARK_SHADOW);
    const onMark = (x: number, y: number) =>
      x >= markLeft - room && x <= markRight + room && y >= markTop - room && y <= markBottom + room;

    // The background as a smooth curve, fitted to every other kept pixel off the mark.
    const count = terms(0, 0).length;
    const a = Array.from({ length: count }, () => new Array<number>(count).fill(0));
    const b = Array.from({ length: count }, () => [0, 0, 0]);
    const unit = (at: number) => (2 * at) / (n - 1) - 1;
    let fitted = 0;
    for (let y = 0; y < n; y += 2) {
      for (let x = 0; x < n; x += 2) {
        if (!kept(x, y) || onMark(x, y)) continue;
        const t = terms(unit(x), unit(y));
        const i = (y * n + x) * 3;
        for (let r = 0; r < count; r++) {
          for (let c = 0; c < count; c++) a[r][c] += t[r] * t[c];
          for (let ch = 0; ch < 3; ch++) b[r][ch] += t[r] * tile[i + ch];
        }
        fitted++;
      }
    }
    if (fitted < n * 20) throw new Error("Too little plain background round the mark to carry on into the corners");
    const curve = solve(a, b);
    const background = (x: number, y: number, ch: number) => {
      const t = terms(unit(x), unit(y));
      let value = 0;
      for (let r = 0; r < count; r++) value += curve[r][ch] * t[r];
      return value;
    };

    // What the curve misses is carried from the tile's edge across what's drawn
    // in, evenly (each pixel the mean of its neighbours), so the two meet with
    // no seam; the picture's own edges count as nothing beyond them.
    let worst = 0;
    for (let ch = 0; ch < 3; ch++) {
      const off = new Float32Array(n * n);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          if (kept(x, y)) off[y * n + x] = tile[(y * n + x) * 3 + ch] - background(x, y, ch);
        }
      }
      for (let pass = 0; pass < 6000; pass++) {
        let moved = 0;
        for (let k = 0; k < todo.length; k++) {
          const p = todo[pass % 2 ? todo.length - 1 - k : k];
          const x = p % n, y = (p - x) / n;
          let sum = 0, near = 0;
          if (x > 0) { sum += off[p - 1]; near++; }
          if (x < n - 1) { sum += off[p + 1]; near++; }
          if (y > 0) { sum += off[p - n]; near++; }
          if (y < n - 1) { sum += off[p + n]; near++; }
          const step = 1.9 * (sum / near - off[p]);
          off[p] += step;
          if (Math.abs(step) > moved) moved = Math.abs(step);
        }
        if (moved < 0.002) break;
      }
      for (const p of todo) {
        const x = p % n, y = (p - x) / n;
        if (Math.abs(off[p]) > worst) worst = Math.abs(off[p]);
        tile[p * 3 + ch] = Math.max(0, Math.min(255, Math.round(background(x, y, ch) + off[p])));
      }
    }
    console.log(
      `tile ${n}x${n} at ${left},${top} of ${width}x${height}: drew in ${todo.length} pixels ` +
        `(${((100 * todo.length) / (n * n)).toFixed(1)}%), the fitted background within ${worst.toFixed(1)} of 255 of the tile's edge`,
    );
  } else {
    console.log(`${source} is a full square already: only resized`);
  }

  const drawn = sharp(tile, { raw: { width: n, height: n, channels: 3 } });
  const sized = n === SIZE ? drawn : drawn.resize(SIZE, SIZE, { kernel: "lanczos3" });
  const first = path.resolve(ROOT, OUT[0]);
  await sized.png({ compressionLevel: 9 }).toFile(first);
  console.log(path.relative(ROOT, first));
  for (const copy of OUT.slice(1)) {
    const file = path.resolve(ROOT, copy);
    await sharp(first).png({ compressionLevel: 9 }).toFile(file);
    console.log(path.relative(ROOT, file));
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
