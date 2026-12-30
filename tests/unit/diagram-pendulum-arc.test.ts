import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");
const block = source.match(
  /kind === 'pendulum' && \(([\s\S]*?)\n {2}\)\}/
)?.[1];

const PIVOT = { x: 220, y: 34 };
const TOLERANCE = 0.5;

function dist(x: number, y: number): number {
  return Math.hypot(x - PIVOT.x, y - PIVOT.y);
}

function parseArc(svg: string) {
  const arc = svg.match(
    /d="M([\d.]+) ([\d.]+) A([\d.]+) ([\d.]+) 0 0 0 ([\d.]+) ([\d.]+)"/
  );
  if (!arc) return null;
  const [, x1, y1, rx, ry, x2, y2] = arc.map(Number);
  return { x1, y1, rx, ry, x2, y2 };
}

function isCircular(arc: ReturnType<typeof parseArc>): boolean {
  return arc !== null && arc.rx === arc.ry;
}

describe("ScienceDiagram の振り子: 破線・おもりが支点中心の同一円弧上にある", () => {
  it("pendulum ブロックを抽出できる", () => {
    expect(block).toBeDefined();
  });

  const svg = block ?? "";
  const arc = parseArc(svg);
  const radius = arc?.rx ?? Number.NaN;

  it("破線は支点から見て下に膨らむ円弧(sweep=0)で、半径と両端距離が一致する", () => {
    expect(arc).not.toBeNull();
    const { x1, y1, x2, y2 } = arc as NonNullable<typeof arc>;
    expect(isCircular(arc)).toBe(true);
    expect(dist(x1, y1)).toBeCloseTo(radius, 0);
    expect(dist(x2, y2)).toBeCloseTo(radius, 0);
  });

  it("縦半径だけが異なる楕円弧は円弧と判定しない", () => {
    const ellipse = svg.replace(/ A([\d.]+) [\d.]+ /, " A$1 100 ");
    expect(ellipse).not.toBe(svg);
    expect(parseArc(ellipse)).not.toBeNull();
    expect(isCircular(parseArc(ellipse))).toBe(false);
  });

  it("おもり(circle)の中心は破線の半径と一致する(静止・アニメーション中立位置含む)", () => {
    const bobs = [
      ...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="(?:11|8)"/g),
    ];
    expect(bobs).toHaveLength(4);
    for (const [, cx, cy] of bobs) {
      expect(Math.abs(dist(Number(cx), Number(cy)) - radius)).toBeLessThan(
        TOLERANCE
      );
    }
  });
});
