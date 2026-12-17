import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");
const block =
  source.match(/kind === 'pendulum' && \(([\s\S]*?)\n {2}\)\}/)?.[1] ?? "";

describe("ScienceDiagram の振り子: 長さ L の寸法線が支点からおもりの中心まで", () => {
  const pivot = block.match(
    /<circle cx="[\d.]+" cy="([\d.]+)" r="4" class="diagram-fill-accent"/
  );
  const bob = block.match(
    /<circle cx="[\d.]+" cy="([\d.]+)" r="11" class="diagram-fill-accent"/
  );
  const dimension = block.match(
    /<line x1="[\d.]+" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)" class="diagram-measure-line"/
  );

  it("支点・静止時のおもり・寸法線を抽出できる", () => {
    expect(pivot).not.toBeNull();
    expect(bob).not.toBeNull();
    expect(dimension).not.toBeNull();
  });

  it("寸法線の端点が支点と静止時のおもりの中心の高さに一致する", () => {
    expect(Number(dimension?.[1])).toBe(Number(pivot?.[1]));
    expect(Number(dimension?.[2])).toBe(Number(bob?.[1]));
  });
});

describe("ScienceDiagram の振り子: 記号 L が寸法線の隣にあり g の矢印に重ならない", () => {
  const dimensionX = Number(
    block.match(
      /<line x1="([\d.]+)" y1="[\d.]+" x2="\1" y2="[\d.]+" class="diagram-measure-line"/
    )?.[1]
  );
  const gravityX = Number(
    block.match(
      /<line x1="([\d.]+)" y1="[\d.]+" x2="\1" y2="[\d.]+" class="diagram-warm-line"/
    )?.[1]
  );
  const label = block.match(
    /<text x="([\d.]+)" y="[\d.]+"(?: text-anchor="(start|end)")? class="diagram-label">L<\/text>/
  );
  const labelX = Number(label?.[1]);
  const anchor = label?.[2] ?? "start";
  // 図の文字「特大」でも収まるよう、実際の文字幅より広い 20 を見込む
  const labelWidth = 20;
  const labelStart = anchor === "end" ? labelX - labelWidth : labelX;
  const labelEnd = anchor === "end" ? labelX : labelX + labelWidth;

  it("寸法線・g の矢印・L を抽出できる", () => {
    expect(Number.isNaN(dimensionX)).toBe(false);
    expect(Number.isNaN(gravityX)).toBe(false);
    expect(label).not.toBeNull();
  });

  it("L の範囲が g の矢印の線 x と重ならない", () => {
    expect(gravityX < labelStart || gravityX > labelEnd).toBe(true);
  });

  it("L の端が g の矢印より寸法線に近い", () => {
    const nearestEdge = Math.min(
      Math.abs(labelStart - dimensionX),
      Math.abs(labelEnd - dimensionX)
    );
    const nearestEdgeToGravity = Math.min(
      Math.abs(labelStart - gravityX),
      Math.abs(labelEnd - gravityX)
    );
    expect(nearestEdge).toBeLessThan(nearestEdgeToGravity);
  });
});
