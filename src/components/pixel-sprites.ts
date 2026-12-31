import type { StatusState } from "@/lib/status";

export const GRID = 48;
const CX = 23.5; // horizontal centre of the grid (between pixels 23 and 24)

type Ch = string;

class Canvas {
  g: Ch[][] = Array.from({ length: GRID }, () => Array<Ch>(GRID).fill("."));
  ox = 0;
  oy = 0;

  px(x: number, y: number, c: Ch) {
    const xx = Math.round(x + this.ox);
    const yy = Math.round(y + this.oy);
    if (xx >= 0 && xx < GRID && yy >= 0 && yy < GRID) this.g[yy][xx] = c;
  }
  at(x: number, y: number): Ch {
    const xx = Math.round(x + this.ox);
    const yy = Math.round(y + this.oy);
    return xx >= 0 && xx < GRID && yy >= 0 && yy < GRID ? this.g[yy][xx] : ".";
  }
  rect(x: number, y: number, w: number, h: number, c: Ch) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Ch) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.px(x, y, c);
      }
    }
  }
  /** Thick line using a square brush. */
  line(x0: number, y0: number, x1: number, y1: number, c: Ch, t = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const y = y0 + ((y1 - y0) * i) / n;
      this.rect(Math.round(x - (t - 1) / 2), Math.round(y - (t - 1) / 2), t, t, c);
    }
  }
  /** Dark outline around the silhouette. */
  outline() {
    const src = this.g.map((r) => [...r]);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (src[y][x] !== ".") continue;
        const n =
          (y > 0 && src[y - 1][x] !== "." && src[y - 1][x] !== "o") ||
          (y < GRID - 1 && src[y + 1][x] !== "." && src[y + 1][x] !== "o") ||
          (x > 0 && src[y][x - 1] !== "." && src[y][x - 1] !== "o") ||
          (x < GRID - 1 && src[y][x + 1] !== "." && src[y][x + 1] !== "o");
        if (n) this.g[y][x] = "o";
      }
    }
    return this;
  }
  rows(): string[] {
    return this.g.map((r) => r.join(""));
  }
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------
export const BASE_PALETTE: Record<string, string> = {
  o: "#0b0b12", // outline
  h: "#201d24", // hair
  H: "#3b3742", // hair highlight
  s: "#c88b62", // skin
  S: "#a96f4b", // skin shadow
  L: "#dca276", // skin light
  u: "#8f6248", // stubble / mustache
  m: "#a05548", // lips
  G: "#0e0e14", // glasses frame
  v: "#cfe4ec", // lens
  V: "#9fc0cc", // lens shade
  e: "#f6f6fa", // eye white / glare / white things
  k: "#15151f", // pupil / dark
  b: "#2a2b33", // hoodie
  B: "#3a3c47", // hoodie highlight
  c: "#9fb8c4", // hood collar
  w: "#f4f4f8", // drawstring / mug / pillow
  z: "#b4bac2", // zipper
  p: "#3b4466", // jeans
  P: "#2c3350", // jeans shade
  j: "#15151f", // shoe
  q: "#e5e7eb", // sole
  r: "#d9534f", // blanket
  R: "#e87d77", // blanket highlight
  d: "#8b5a2b", // wood
  D: "#6a4220", // wood dark
  g: "#9aa0a6", // metal
  K: "#4b5563", // dumbbell plate
  l: "#7fe3ff", // screen
  y: "#ffd84d", // screen glow
  C: "#6b4423", // coffee
};

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------
interface HeadOpts {
  glasses: boolean;
  eyes: "open" | "blink" | "closed" | "sleepy";
  mouth: "smile" | "neutral" | "open";
}

// Highest hair pixel row per column (x = 12..35): a messy fringe.
const HAIRLINE: Record<number, number> = {
  12: 9, 13: 12, 14: 12, 15: 9, 16: 8, 17: 7, 18: 8, 19: 7, 20: 6, 21: 7, 22: 8, 23: 7,
  24: 6, 25: 7, 26: 8, 27: 7, 28: 6, 29: 7, 30: 8, 31: 9, 32: 10, 33: 12, 34: 12, 35: 9,
};

function drawHead(c: Canvas, o: HeadOpts) {
  // neck
  c.rect(21, 22, 6, 5, "S");

  // hair mass, then face on top
  c.ellipse(CX, 9, 11.5, 9.5, "h");
  c.ellipse(CX, 12.5, 9.5, 11, "s");

  // ears
  c.rect(12, 13, 2, 4, "s");
  c.rect(34, 13, 2, 4, "s");
  c.px(12, 14, "S");
  c.px(35, 14, "S");

  // fringe + sideburns
  for (let x = 12; x <= 35; x++) {
    const hl = HAIRLINE[x];
    for (let y = 0; y <= hl; y++) {
      const dx = (x - CX) / 11.5;
      const dy = (y - 9) / 9.5;
      if (dx * dx + dy * dy <= 1.08) c.px(x, y, "h");
    }
    if (c.at(x, hl + 1) === "s") c.px(x, hl + 1, "S");
  }
  // highlights
  for (const [x, y] of [[18, 3], [19, 3], [27, 2], [28, 2], [22, 5], [31, 4], [16, 6], [24, 1]]) {
    if (c.at(x, y) === "h") c.px(x, y, "H");
  }
  // tufts on top
  for (const [x, y] of [[17, 1], [21, 0], [26, 0], [30, 1]]) c.px(x, y, "h");

  // face shading on the right cheek
  for (let y = 12; y <= 21; y++) {
    if (c.at(32, y) === "s") c.px(32, y, "S");
    if (c.at(33, y) === "s") c.px(33, y, "S");
  }

  // eyebrows
  for (let x = 17; x <= 20; x++) {
    c.px(x, 9, "h");
    c.px(x + 10, 9, "h");
  }
  c.px(16, 10, "h");
  c.px(21, 10, "h");
  c.px(26, 10, "h");
  c.px(31, 10, "h");

  // nose
  c.px(22, 18, "S");
  c.px(25, 18, "S");
  c.rect(22, 19, 4, 1, "S");
  c.px(23, 17, "L");
  c.px(23, 18, "L");

  // stubble on cheeks and chin (dithered)
  for (let y = 17; y <= 23; y++) {
    for (let x = 15; x <= 32; x++) {
      if ((x + y) % 2 !== 0) continue;
      const cheek = (x <= 18 || x >= 29) && y >= 18;
      const chin = y >= 22 && x >= 19 && x <= 28;
      if ((cheek || chin) && (c.at(x, y) === "s" || c.at(x, y) === "S")) c.px(x, y, "u");
    }
  }

  // mustache
  c.rect(19, 19, 10, 2, "u");
  c.px(23, 19, "s");
  c.px(24, 19, "s");
  c.px(23, 20, "s");
  c.px(24, 20, "s");
  // mouth
  if (o.mouth === "open") {
    c.rect(22, 21, 4, 2, "k");
    c.px(23, 22, "m");
    c.px(24, 22, "m");
  } else {
    c.rect(22, 21, 4, 1, "m");
    if (o.mouth === "smile") {
      c.px(21, 20, "S");
      c.px(26, 20, "S");
    }
  }
  c.px(23, 22, c.at(23, 22) === "k" ? "k" : "S");

  // eyes + glasses
  const eyeY = 14;
  if (o.glasses) {
    for (const x0 of [15, 25]) {
      c.rect(x0, 11, 8, 2, "G"); // thick top rim
      c.rect(x0, 13, 1, 4, "G");
      c.rect(x0 + 7, 13, 1, 4, "G");
      c.rect(x0, 17, 8, 1, "G");
      c.rect(x0 + 1, 13, 6, 4, "v");
      c.rect(x0 + 1, 16, 6, 1, "V");
      c.px(x0 + 1, 13, "e");
    }
    c.rect(23, 13, 2, 1, "G");
    c.px(14, 12, "G");
    c.px(33, 12, "G");
    for (const ex of [17, 27]) {
      if (o.eyes === "open") {
        c.rect(ex, eyeY, 4, 2, "e");
        c.rect(ex + 1, eyeY, 2, 2, "k");
      } else if (o.eyes === "sleepy") {
        c.rect(ex, eyeY, 4, 2, "e");
        c.rect(ex, eyeY, 4, 1, "S");
        c.rect(ex + 1, eyeY + 1, 2, 1, "k");
      } else {
        c.rect(ex, eyeY + 1, 4, 1, "k");
      }
    }
  } else {
    for (const ex of [17, 27]) {
      c.rect(ex, eyeY + 1, 4, 1, "k");
      c.px(ex, eyeY, "S");
      c.px(ex + 3, eyeY, "S");
    }
  }
}

function hand(c: Canvas, x: number, y: number, thumb: "left" | "right") {
  c.rect(x, y, 4, 3, "s");
  c.px(x + 1, y + 2, "S");
  c.px(x + 3, y + 2, "S");
  c.rect(x, y + 3, 4, 1, "S");
  c.px(thumb === "left" ? x - 1 : x + 4, y + 1, "s");
}

function sleeve(c: Canvas, x: number, y: number, w: number, h: number) {
  c.rect(x, y, w, h, "b");
  c.rect(x, y + h - 1, w, 1, "B"); // ribbed cuff
  c.rect(x, y, 1, h - 1, "B");
}

function drawTorso(c: Canvas, y1 = 37) {
  c.rect(15, 26, 18, y1 - 25, "b");
  c.px(15, 26, ".");
  c.px(32, 26, ".");
  c.rect(15, 26, 1, y1 - 26, "B"); // left highlight
  c.rect(15, y1, 18, 1, "B"); // hem
  // hood collar + neck opening
  c.rect(18, 25, 12, 3, "c");
  c.rect(21, 25, 6, 2, "S");
  c.rect(22, 27, 4, 1, "S");
  c.rect(21, 25, 6, 1, "S");
  // zipper teeth
  for (let y = 27; y <= y1; y++) {
    c.px(23, y, y % 2 ? "z" : "B");
    c.px(24, y, y % 2 ? "B" : "z");
  }
  // drawstrings with beads
  for (const x of [21, 26]) {
    c.rect(x, 28, 1, 6, "w");
    c.rect(x, 34, 1, 2, "e");
  }
  // pocket line
  c.rect(18, 33, 3, 1, "B");
  c.rect(27, 33, 3, 1, "B");
}

function drawLegs(c: Canvas, stride: boolean) {
  const legRows = 7; // y 38..44
  for (let i = 0; i < legRows; i++) {
    const shift = stride ? Math.round(i * 0.45) : 0;
    c.rect(17 - shift, 38 + i, 6, 1, "p");
    c.rect(25 + shift, 38 + i, 6, 1, "p");
    c.px(22 - shift, 38 + i, "P");
    c.px(25 + shift, 38 + i, "P");
  }
  const s = stride ? 3 : 0;
  // shoes
  c.rect(15 - s, 45, 8, 2, "j");
  c.rect(25 + s, 45, 8, 2, "j");
  c.rect(15 - s, 47, 8, 1, "q");
  c.rect(25 + s, 47, 8, 1, "q");
  c.px(16 - s, 45, "B");
  c.px(26 + s, 45, "B");
}

function standing(
  c: Canvas,
  o: { stride?: boolean; lDy?: number; rDy?: number; head: HeadOpts; arms?: boolean },
) {
  drawLegs(c, !!o.stride);
  drawTorso(c);
  if (o.arms !== false) {
    const l = o.lDy ?? 0;
    const r = o.rDy ?? 0;
    sleeve(c, 11, 26, 4, 8 + l);
    hand(c, 11, 34 + l, "right");
    sleeve(c, 33, 26, 4, 8 + r);
    hand(c, 33, 34 + r, "left");
  }
  drawHead(c, o.head);
}

// ---------------------------------------------------------------------------
// Poses
// ---------------------------------------------------------------------------
const HEAD_OPEN: HeadOpts = { glasses: true, eyes: "open", mouth: "smile" };
const HEAD_BLINK: HeadOpts = { glasses: true, eyes: "blink", mouth: "smile" };

function mug(c: Canvas) {
  c.rect(29, 28, 5, 6, "w");
  c.rect(29, 28, 5, 1, "C");
  c.rect(33, 28, 1, 6, "e");
  c.px(34, 29, "w");
  c.px(35, 30, "w");
  c.px(35, 31, "w");
  c.px(34, 32, "w");
  c.px(30, 25, "g");
  c.px(31, 24, "g");
  c.px(30, 23, "g");
}

function idlePose(blink: boolean): string[] {
  const c = new Canvas();
  drawLegs(c, false);
  drawTorso(c);
  // left arm hangs
  sleeve(c, 11, 26, 4, 8);
  hand(c, 11, 34, "right");
  // right arm bent, holding a mug
  sleeve(c, 33, 26, 4, 5);
  c.rect(29, 30, 8, 3, "b");
  c.rect(29, 30, 1, 3, "B");
  mug(c);
  hand(c, 29, 31, "left");
  drawHead(c, blink ? HEAD_BLINK : HEAD_OPEN);
  return c.outline().rows();
}

function walkPose(a: boolean): string[] {
  const c = new Canvas();
  standing(c, { stride: a, lDy: a ? -2 : 1, rDy: a ? 1 : -2, head: HEAD_OPEN });
  return c.outline().rows();
}

function dumbbell(c: Canvas, cx: number, cy: number) {
  c.rect(cx - 5, cy - 3, 3, 7, "K");
  c.rect(cx + 3, cy - 3, 3, 7, "K");
  c.rect(cx - 5, cy - 3, 3, 1, "g");
  c.rect(cx + 3, cy - 3, 3, 1, "g");
  c.rect(cx - 2, cy, 5, 2, "g");
}

function workoutPose(curl: boolean): string[] {
  const c = new Canvas();
  drawLegs(c, false);
  drawTorso(c);
  const head: HeadOpts = { glasses: true, eyes: "open", mouth: curl ? "open" : "neutral" };
  if (!curl) {
    sleeve(c, 11, 26, 4, 8);
    sleeve(c, 33, 26, 4, 8);
    dumbbell(c, 12, 36);
    dumbbell(c, 35, 36);
    hand(c, 11, 34, "right");
    hand(c, 33, 34, "left");
  } else {
    // biceps curl: upper arm out, forearm up
    c.rect(7, 26, 8, 4, "b");
    c.rect(33, 26, 8, 4, "b");
    sleeve(c, 6, 18, 4, 11);
    sleeve(c, 38, 18, 4, 11);
    dumbbell(c, 8, 13);
    dumbbell(c, 40, 13);
    hand(c, 6, 14, "right");
    hand(c, 38, 14, "left");
  }
  drawHead(c, head);
  return c.outline().rows();
}

function wakingPose(armsUp: boolean): string[] {
  const c = new Canvas();
  // bed + blanket
  c.rect(0, 44, 48, 4, "d");
  c.rect(0, 47, 48, 1, "D");
  c.rect(0, 36, 48, 8, "r");
  c.rect(0, 36, 48, 1, "R");
  c.rect(0, 40, 48, 1, "R");
  // torso sitting up
  c.rect(15, 26, 18, 11, "b");
  c.px(15, 26, ".");
  c.px(32, 26, ".");
  c.rect(15, 26, 1, 10, "B");
  c.rect(18, 25, 12, 3, "c");
  c.rect(21, 25, 6, 2, "S");
  c.rect(22, 27, 4, 1, "S");
  for (let y = 27; y <= 35; y++) {
    c.px(23, y, y % 2 ? "z" : "B");
    c.px(24, y, y % 2 ? "B" : "z");
  }
  for (const x of [21, 26]) {
    c.rect(x, 28, 1, 6, "w");
    c.rect(x, 34, 1, 2, "e");
  }
  if (armsUp) {
    c.rect(9, 24, 6, 4, "b");
    c.rect(33, 24, 6, 4, "b");
    sleeve(c, 6, 9, 4, 17);
    sleeve(c, 38, 9, 4, 17);
    hand(c, 6, 5, "right");
    hand(c, 38, 5, "left");
  } else {
    c.line(13, 27, 6, 22, "b", 4);
    c.line(35, 27, 42, 22, "b", 4);
    hand(c, 2, 17, "right");
    hand(c, 42, 17, "left");
  }
  drawHead(c, { glasses: true, eyes: armsUp ? "blink" : "sleepy", mouth: armsUp ? "open" : "smile" });
  return c.outline().rows();
}

function busyPose(typingUp: boolean): string[] {
  const c = new Canvas();
  drawTorso(c, 36);
  // arms resting forward to the keyboard
  sleeve(c, 11, 26, 4, 9);
  sleeve(c, 33, 26, 4, 9);
  const dy = typingUp ? -1 : 0;
  hand(c, 12, 35 + dy, "right");
  hand(c, 32, 35 - dy, "left");
  drawHead(c, { glasses: true, eyes: "open", mouth: "neutral" });
  // laptop lid (back faces us) in front of the chest
  c.rect(14, 30, 20, 8, "g");
  c.rect(14, 30, 20, 1, "z");
  c.rect(14, 30, 1, 8, "z");
  c.rect(23, 33, 2, 2, typingUp ? "y" : "e");
  c.rect(12, 38, 24, 1, "K");
  // desk
  c.rect(0, 39, 48, 2, "d");
  c.rect(0, 41, 48, 7, "D");
  c.rect(0, 39, 48, 1, "d");
  // mug on the desk
  c.rect(40, 33, 5, 6, "w");
  c.rect(40, 33, 5, 1, "C");
  c.px(45, 34, "w");
  c.px(46, 35, "w");
  c.px(46, 36, "w");
  c.px(45, 37, "w");
  return c.outline().rows();
}

function sleepPose(rise: boolean): string[] {
  const c = new Canvas();
  // nightstand with folded glasses
  c.rect(37, 36, 10, 12, "d");
  c.rect(37, 36, 10, 1, "z");
  c.rect(37, 47, 10, 1, "D");
  for (const x0 of [38, 43]) {
    c.rect(x0, 31, 4, 1, "G");
    c.rect(x0, 33, 4, 1, "G");
    c.px(x0, 32, "G");
    c.px(x0 + 3, 32, "G");
    c.rect(x0 + 1, 32, 2, 1, "v");
  }
  c.px(42, 32, "G");
  // bed frame
  c.rect(0, 44, 36, 4, "d");
  c.rect(0, 47, 36, 1, "D");
  // pillow + head
  c.ellipse(15, 37, 15, 4, "w");
  c.rect(2, 34, 26, 1, "e");
  c.ox = -8;
  c.oy = 14;
  c.rect(0, 0, 0, 0, ".");
  drawHead(c, { glasses: false, eyes: "closed", mouth: "neutral" });
  c.ox = 0;
  c.oy = 0;
  // blanket up to the shoulders
  const top = rise ? 37 : 38;
  c.rect(0, top, 36, 7, "r");
  c.rect(0, top, 36, 1, "R");
  c.rect(0, top + 4, 36, 1, "R");
  c.ellipse(24, top, 12, 3, "r");
  c.rect(14, top - 1, 16, 1, "R");
  return c.outline().rows();
}

export type SpriteMode = "blink" | "walk" | "slow";

export const SPRITES: Record<StatusState, { frames: string[][]; mode: SpriteMode; shirt: string }> = {
  sleeping: { frames: [sleepPose(false), sleepPose(true)], mode: "slow", shirt: "#2a2b33" },
  waking: { frames: [wakingPose(true), wakingPose(false)], mode: "slow", shirt: "#2a2b33" },
  active: { frames: [walkPose(true), walkPose(false)], mode: "walk", shirt: "#2a2b33" },
  workout: { frames: [workoutPose(false), workoutPose(true)], mode: "slow", shirt: "#2a2b33" },
  resting: { frames: [idlePose(false), idlePose(true)], mode: "blink", shirt: "#2a2b33" },
  busy: { frames: [busyPose(false), busyPose(true)], mode: "slow", shirt: "#2a2b33" },
};
