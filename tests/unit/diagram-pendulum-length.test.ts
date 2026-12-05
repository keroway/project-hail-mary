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
