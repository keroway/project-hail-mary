import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");
const css = readFileSync("src/styles/global.css", "utf8");
const block =
  source.match(/kind === 'centrifuge' && \(([\s\S]*?)\n {2}\)\}/)?.[1] ?? "";

const scale = Math.max(
  ...[...css.matchAll(/--diagram-font-scale:\s*([\d.]+)/g)].map((m) =>
    Number(m[1])
  )
);
const baseSize = (className: string) =>
  Number(
    source.match(
      new RegExp(
        `\\.${className} \\{\\s*font-size: calc\\(([\\d.]+)px \\* var\\(--diagram-font-scale`
      )
    )?.[1]
  );
// letter-spacing は .diagram-label のみ(0.04em)
const sizes = {
  "diagram-label": { px: baseSize("diagram-label"), advance: 1.04 },
  "diagram-caption": { px: baseSize("diagram-caption"), advance: 1 },
};

const texts = [
  ...block.matchAll(
    /<text x="([\d.]+)" y="[\d.]+" class="(diagram-label|diagram-caption)[^"]*">([^<]*)<\/text>/g
  ),
].map((m) => ({
  x: Number(m[1]),
  size: sizes[m[2] as keyof typeof sizes],
  body: m[3].trim(),
}));

describe("ScienceDiagram の回転式人工重力: 図の文字が大きめでも viewBox に収まる", () => {
  it("図内のすべての text と最大の拡大率を抽出できる", () => {
    expect(texts.length).toBe(block.match(/<text /g)?.length);
    expect(scale).toBeGreaterThan(1);
  });

  it.each(texts)("「$body」の右端が 680 以下", ({ x, size, body }) => {
    // 半角文字も全角幅とみなす(実際の幅以上になる側の見積もり)
    const width = [...body].length * size.px * scale * size.advance;
    expect(x + width).toBeLessThanOrEqual(680);
  });
});
