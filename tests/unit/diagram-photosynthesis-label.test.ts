import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { diagramFontScales } from "./diagram-scale";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");
const css = readFileSync("src/styles/global.css", "utf8");
const block =
  source.match(/kind === 'photosynthesis' && \(([\s\S]*?)\n {2}\)\}/)?.[1] ??
  "";

const { large: scale } = diagramFontScales(css);
const fontSize =
  Number(
    source.match(
      /\.diagram-caption \{\s*font-size: calc\(([\d.]+)px \* var\(--diagram-font-scale/
    )?.[1]
  ) * scale;
const labelY = Number(
  block.match(/<text x="[\d.]+" y="([\d.]+)"[^>]*>ATP \/ NADPH<\/text>/)?.[1]
);
const boxTops = [
  ...block.matchAll(/<rect x="[\d.]+" y="([\d.]+)"[^>]*class="diagram-panel"/g),
].map((m) => Number(m[1]));

describe("ScienceDiagram の光合成図: ATP / NADPH が箱の枠線に重ならない", () => {
  it("ラベルと左右の箱を抽出できる", () => {
    expect(boxTops.length).toBe(2);
    expect(labelY).toBeGreaterThan(0);
    expect(fontSize).toBeGreaterThan(0);
  });

  // ラベルは箱の隙間より広いので、箱の上側に置く
  it("大きめでも文字の下端が箱の上辺より上にある", () => {
    // ベースラインより下に出る分は文字サイズの 0.3 倍と見積もる
    expect(labelY + fontSize * 0.3).toBeLessThan(Math.min(...boxTops));
  });

  it("大きめでも文字の上端が viewBox に収まる", () => {
    expect(labelY - fontSize).toBeGreaterThanOrEqual(0);
  });
});
