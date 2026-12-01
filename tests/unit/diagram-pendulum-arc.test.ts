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

describe("ScienceDiagram の振り子: 破線・おもりが支点中心の同一円弧上にある", () => {
  it("pendulum ブロックを抽出できる", () => {
    expect(block).toBeDefined();
  });

  const svg = block ?? "";
  const arc = svg.match(
    /d="M([\d.]+) ([\d.]+) A([\d.]+) ([\d.]+) 0 0 0 ([\d.]+) ([\d.]+)"/
  );
  const radius = Number(arc?.[3]);

  it("破線は支点から見て下に膨らむ円弧(sweep=0)で、半径と両端距離が一致する", () => {
    expect(arc).not.toBeNull();
    const [, x1, y1, , , x2, y2] = (arc as RegExpMatchArray).map(Number);
    expect(dist(x1, y1)).toBeCloseTo(radius, 0);
    expect(dist(x2, y2)).toBeCloseTo(radius, 0);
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
