"use client";

import { useMemo } from "react";
import type { StatusState } from "@/lib/status";
import { BASE_PALETTE, GRID, SPRITES } from "./pixel-sprites";

interface PixelCharacterProps {
  state: StatusState;
  size?: number;
}

function rects(rows: string[], palette: Record<string, string>) {
  const out: Array<{ x: number; y: number; w: number; fill: string }> = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      const fill = palette[ch];
      if (!fill) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < row.length && row[x + w] === ch) w++;
      out.push({ x, y, w, fill });
      x += w;
    }
  });
  return out;
}

export function PixelCharacter({ state, size = 176 }: PixelCharacterProps) {
  const sprite = SPRITES[state];

  const frames = useMemo(() => {
    const palette = { ...BASE_PALETTE, b: sprite.shirt };
    return sprite.frames.map((rows) => rects(rows, palette));
  }, [sprite]);

  const cls = (i: number) => {
    const ab = i === 0 ? "a" : "b";
    if (sprite.mode === "walk") return `px-frame-${ab} px-walk-${ab}`;
    if (sprite.mode === "blink") return `px-frame-${ab} px-blink-${ab}`;
    return `px-frame-${ab} px-slow-${ab}`;
  };

  // The sleeping scene only uses the lower part of the grid, so crop the empty sky above it.
  const cropTop = state === "sleeping" ? 10 : 0;
  const viewH = GRID - cropTop;

  return (
    <svg
      viewBox={`0 ${cropTop} ${GRID} ${viewH}`}
      width={size}
      height={(size * viewH) / GRID}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Pixel character: ${state}`}
      className={state === "active" ? "px-bob" : state === "sleeping" ? "px-breathe" : undefined}
      style={{ imageRendering: "pixelated" }}
    >
      {frames.map((rs, i) => (
        <g key={i} className={cls(i)}>
          {rs.map((r, j) => (
            <rect key={j} x={r.x} y={r.y} width={r.w} height={1.02} fill={r.fill} />
          ))}
        </g>
      ))}
    </svg>
  );
}
