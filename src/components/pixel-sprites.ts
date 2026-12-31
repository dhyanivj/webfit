import type { StatusState } from "@/lib/status";

const SIZE = 16;
type Grid = string[][];

const blank = (): Grid => Array.from({ length: SIZE }, () => Array<string>(SIZE).fill("."));

function paste(grid: Grid, rows: string[], r0: number, c0: number) {
  rows.forEach((row, i) => {
    [...row].forEach((ch, j) => {
      if (ch === "." || ch === " ") return;
      const y = r0 + i;
      const x = c0 + j;
      if (y >= 0 && y < SIZE && x >= 0 && x < SIZE) grid[y][x] = ch;
    });
  });
}

function put(grid: Grid, ch: string, r: number, c: number) {
  if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) grid[r][c] = ch;
}

const toRows = (grid: Grid): string[] => grid.map((r) => r.join(""));

// Palette keys:
// o outline   h hair   H hair highlight   s skin   u stubble/mustache
// G glasses frame   v lens   k pupil/dark   b hoodie   c hood collar
// w drawstring   z zipper   p jeans   r blanket   d wood   g metal   l/y screen
//
// Head is 12px wide, torso/legs 10px wide, 16px tall in total.
const HEAD_OPEN = [
  ".ohhHhhhHho.",
  "ohhhhhhhhhho",
  "ohhsssssshho",
  "oGGGGGGGGGGo",
  "oGvkvGGvkvGo",
  "osssuuuussso",
  ".osssuussso.",
  "..oooooooo..",
];
const HEAD_BLINK = [
  ".ohhHhhhHho.",
  "ohhhhhhhhhho",
  "ohhsssssshho",
  "oGGGGGGGGGGo",
  "oGGGGGGGGGGo",
  "osssuuuussso",
  ".osssuussso.",
  "..oooooooo..",
];
// Black zip hoodie: grey-blue collar, white drawstrings, zipper, hands at the cuffs.
const TORSO = [".occcczcco.", "obbwbzbwbo", "obbwbzbwbo", "osbbbzbbso"].map((r) => r.slice(0, 10));
const LEGS_STAND = ["..oppppo..", ".oppo.oppo", ".oppo.oppo", ".okko.okko"];
const LEGS_STRIDE = ["..oppppo..", ".oppo.oppo", "oppo..oppo", "okko..okko"];

const character = (head: string[], legs: string[]): string[] => {
  const g = blank();
  paste(g, head, 0, 2);
  paste(g, TORSO, 8, 3);
  paste(g, legs, 12, 3);
  return toRows(g);
};

function withMug(rows: string[]): string[] {
  const g = rows.map((r) => [...r]);
  paste(g, ["ww", "ww"], 10, 13);
  put(g, "o", 10, 12);
  put(g, "g", 8, 14);
  return toRows(g);
}

function idle(): string[][] {
  return [withMug(character(HEAD_OPEN, LEGS_STAND)), withMug(character(HEAD_BLINK, LEGS_STAND))];
}

function walking(): string[][] {
  return [character(HEAD_OPEN, LEGS_STRIDE), character(HEAD_OPEN, LEGS_STAND)];
}

function sleeping(): string[][] {
  // Glasses off, eyes closed, light stubble, under a red blanket on a wooden bed.
  const base = [
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "................",
    "..oooooo........",
    ".ohhHhhhooooooo.",
    ".ohsuuskorrrrrro",
    ".owwwwwwwrrrrrro",
    ".dddddddddddddd.",
    ".d............d.",
    "................",
  ];
  const g = base.map((r) => [...r.padEnd(SIZE, ".").slice(0, SIZE)]);
  // slow breathing: the blanket rises a little on the second frame
  const up = g.map((r) => [...r]);
  put(up, "r", 10, 9);
  put(up, "r", 10, 10);
  put(up, "r", 10, 11);
  // glasses folded on the bedside
  put(g, "G", 12, 14);
  put(up, "G", 12, 14);
  return [toRows(g), toRows(up)];
}

function sleeve(g: Grid, col: number, from: number, to: number, hand: "top" | "bottom") {
  for (let r = from; r <= to; r++) put(g, "b", r, col);
  put(g, "s", hand === "top" ? from : to, col);
}

function waking(): string[][] {
  const make = (armsUp: boolean) => {
    const g = blank();
    paste(g, HEAD_OPEN, 2, 2);
    paste(g, TORSO.slice(0, 2), 10, 3);
    const top = armsUp ? 0 : 5;
    sleeve(g, 1, top, 11, "top");
    sleeve(g, 14, top, 11, "top");
    put(g, "b", 11, 2);
    put(g, "b", 11, 13);
    paste(g, ["oooooooooooooooo", "orrrrrrrrrrrrrro"], 12, 0);
    paste(g, ["dddddddddddddddd", "d..............d"], 14, 0);
    return toRows(g);
  };
  return [make(true), make(false)];
}

function working(): string[][] {
  const make = (screen: string) => {
    const g = blank();
    paste(g, HEAD_OPEN, 3, 0);
    paste(g, TORSO.slice(0, 2), 11, 1);
    paste(g, ["ggggg", "g" + screen.repeat(3) + "g", "g" + screen.repeat(3) + "g", "g" + screen.repeat(3) + "g", "ggggg"], 7, 11);
    paste(g, ["ggggggg"], 12, 9);
    paste(g, ["dddddddddddddddd", "d..............d", "d..............d"], 13, 0);
    return toRows(g);
  };
  return [make("l"), make("y")];
}

function workout(): string[][] {
  const up = (() => {
    const g = blank();
    paste(g, ["kkgggggggggggkkk".slice(0, 16)], 0, 0);
    paste(g, HEAD_OPEN, 2, 2);
    sleeve(g, 1, 1, 11, "top");
    sleeve(g, 14, 1, 11, "top");
    put(g, "b", 11, 2);
    put(g, "b", 11, 13);
    paste(g, TORSO.slice(0, 3), 10, 3);
    paste(g, [LEGS_STAND[0], LEGS_STAND[3]], 14, 3);
    return toRows(g);
  })();
  const down = (() => {
    const g = blank();
    paste(g, HEAD_OPEN, 0, 2);
    paste(g, TORSO, 8, 3);
    paste(g, LEGS_STAND, 12, 3);
    sleeve(g, 2, 9, 12, "bottom");
    sleeve(g, 13, 9, 12, "bottom");
    paste(g, ["gg", "gg", "gg"], 11, 0);
    paste(g, ["gg", "gg", "gg"], 11, 14);
    return toRows(g);
  })();
  return [up, down];
}

export type SpriteMode = "blink" | "walk" | "slow";

// The hoodie is always black; only the scene around the character changes.
const HOODIE = "#2a2b33";

export const SPRITES: Record<StatusState, { frames: string[][]; mode: SpriteMode; shirt: string }> = {
  sleeping: { frames: sleeping(), mode: "slow", shirt: HOODIE },
  waking: { frames: waking(), mode: "slow", shirt: HOODIE },
  active: { frames: walking(), mode: "walk", shirt: HOODIE },
  workout: { frames: workout(), mode: "slow", shirt: HOODIE },
  resting: { frames: idle(), mode: "blink", shirt: HOODIE },
  busy: { frames: working(), mode: "slow", shirt: HOODIE },
};

export const BASE_PALETTE: Record<string, string> = {
  o: "#0b0b12",
  h: "#201d24",
  H: "#3b3742",
  s: "#c88b62",
  u: "#8f6248",
  G: "#0e0e14",
  v: "#cfe4ec",
  k: "#15151f",
  c: "#9fb8c4",
  w: "#f4f4f8",
  z: "#b4bac2",
  p: "#3b4466",
  r: "#d9534f",
  d: "#8b5a2b",
  g: "#9aa0a6",
  l: "#7fe3ff",
  y: "#ffd84d",
};
