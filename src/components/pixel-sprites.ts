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

// Parts are 10 px wide. o=outline h=hair s=skin k=dark b=shirt p=pants w=white
// r=blanket d=wood g=metal l=screen y=glow
const HEAD_OPEN = [
  ".oooooooo.",
  "ohhhhhhhho",
  "ohhhhhhhho",
  "ohssssssho",
  "osskssksso",
  "osssssssso",
  ".osssssso.",
  "..oooooo..",
];
const HEAD_BLINK = [
  ".oooooooo.",
  "ohhhhhhhho",
  "ohhhhhhhho",
  "ohssssssho",
  "ossossosso",
  "osssssssso",
  ".osssssso.",
  "..oooooo..",
];
const TORSO = [".obbbbbbo.", "osbbbbbbso", "osbbbbbbso", ".obbbbbbo."];
const LEGS_STAND = ["..oppppo..", ".oppo.oppo", ".oppo.oppo", ".okko.okko"];
const LEGS_STRIDE = ["..oppppo..", ".oppo.oppo", "oppo..oppo", "okko..okko"];

const character = (head: string[], legs: string[], bobRow = 0): string[] => {
  const g = blank();
  paste(g, head, bobRow, 3);
  paste(g, TORSO, 8 + bobRow, 3);
  paste(g, legs, 12 + bobRow, 3);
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
  return [character(HEAD_OPEN, LEGS_STRIDE), character(HEAD_OPEN, LEGS_STAND, 0)];
}

function sleeping(): string[][] {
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
    ".ohhhhhhooooooo.",
    ".ohsssskorrrrrro",
    ".owwwwwwwrrrrrro",
    ".dddddddddddddd.",
    ".d............d.",
    "................",
  ];
  const g = base.map((r) => [...r.padEnd(SIZE, ".").slice(0, SIZE)]);
  // slow breathing: blanket rises one row on the second frame
  const up = g.map((r) => [...r]);
  put(up, "r", 10, 9);
  put(up, "r", 10, 10);
  put(up, "r", 10, 11);
  return [toRows(g), toRows(up)];
}

function waking(): string[][] {
  const make = (armsUp: boolean) => {
    const g = blank();
    paste(g, HEAD_OPEN, 2, 3);
    paste(g, TORSO.slice(0, 2), 10, 3);
    // arms
    const top = armsUp ? 0 : 5;
    for (let r = top; r <= 10; r++) {
      put(g, "s", r, 2);
      put(g, "s", r, 13);
    }
    // blanket + bed
    paste(g, ["oooooooooooooooo", "orrrrrrrrrrrrrro"], 12, 0);
    paste(g, ["dddddddddddddddd", "d..............d"], 14, 0);
    return toRows(g);
  };
  return [make(true), make(false)];
}

function working(): string[][] {
  const make = (screen: string) => {
    const g = blank();
    paste(g, HEAD_OPEN, 3, 1);
    paste(g, TORSO.slice(0, 2), 11, 1);
    // laptop: bordered screen + base
    paste(g, ["gggggg", "g" + screen.repeat(4) + "g", "g" + screen.repeat(4) + "g", "g" + screen.repeat(4) + "g", "gggggg"], 7, 10);
    paste(g, ["gggggggg"], 12, 8);
    // desk
    paste(g, ["dddddddddddddddd", "d..............d", "d..............d"], 13, 0);
    return toRows(g);
  };
  return [make("l"), make("y")];
}

function workout(): string[][] {
  const up = (() => {
    const g = blank();
    paste(g, ["kkgggggggggggkkk".slice(0, 16)], 0, 0);
    paste(g, HEAD_OPEN, 2, 3);
    for (let r = 1; r <= 10; r++) {
      put(g, "s", r, 2);
      put(g, "s", r, 13);
    }
    paste(g, TORSO, 10, 3);
    paste(g, [LEGS_STAND[0], LEGS_STAND[3]], 14, 3);
    return toRows(g);
  })();
  const down = (() => {
    const g = blank();
    paste(g, HEAD_OPEN, 0, 3);
    paste(g, TORSO, 8, 3);
    paste(g, LEGS_STAND, 12, 3);
    for (let r = 9; r <= 12; r++) {
      put(g, "s", r, 2);
      put(g, "s", r, 13);
    }
    paste(g, ["gg", "gg", "gg"], 11, 0);
    paste(g, ["gg", "gg", "gg"], 11, 14);
    return toRows(g);
  })();
  return [up, down];
}

export type SpriteMode = "blink" | "walk" | "slow";

export const SPRITES: Record<StatusState, { frames: string[][]; mode: SpriteMode; shirt: string }> = {
  sleeping: { frames: sleeping(), mode: "slow", shirt: "#6d7cff" },
  waking: { frames: waking(), mode: "slow", shirt: "#ffb454" },
  active: { frames: walking(), mode: "walk", shirt: "#34d399" },
  workout: { frames: workout(), mode: "slow", shirt: "#f87171" },
  resting: { frames: idle(), mode: "blink", shirt: "#4f7cff" },
  busy: { frames: working(), mode: "slow", shirt: "#a78bfa" },
};

export const BASE_PALETTE: Record<string, string> = {
  o: "#15151f",
  h: "#5b3a29",
  s: "#f2c9a0",
  k: "#15151f",
  p: "#3b3f66",
  w: "#f4f4f8",
  r: "#d9534f",
  d: "#8b5a2b",
  g: "#9aa0a6",
  l: "#7fe3ff",
  y: "#ffd84d",
};
