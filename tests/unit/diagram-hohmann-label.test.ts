import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");
const block =
  source.match(/kind === 'hohmann' && \(([\s\S]*?)\n {2}\)\}/)?.[1] ?? "";

describe("ScienceDiagram のホーマン遷移図: 「遷移軌道」が遷移楕円の弧を指す", () => {
  const label = block.match(
    /<text x="([\d.]+)" y="([\d.]+)" class="diagram-caption">遷移軌道</
  );
  const outer = block.match(
    /<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" class="diagram-muted-circle"/
  );
  // 上側の半楕円: M x1 y A rx ry 0 0 0 x2 y
  const arc = block.match(
    /<path d="M([\d.]+) ([\d.]+) A([\d.]+) ([\d.]+) 0 0 0 ([\d.]+) [\d.]+" class="diagram-dashed-accent"/
  );

  it("ラベル・外側の円・遷移楕円の弧を抽出できる", () => {
    expect(label).not.toBeNull();
    expect(outer).not.toBeNull();
    expect(arc).not.toBeNull();
  });

  it("文字の開始点が外側の円の内側にあり、外側の円より弧に近い", () => {
    const [x, y] = [Number(label?.[1]), Number(label?.[2])];
    const [cx, cy, r] = [1, 2, 3].map((i) => Number(outer?.[i]));
    const [x1, arcY, rx, ry, x2] = [1, 2, 3, 4, 5].map((i) => Number(arc?.[i]));
    const fromCenter = Math.hypot(x - cx, y - cy);
    const toArc = Math.min(
      ...Array.from({ length: 1001 }, (_, i) => {
        const t = (Math.PI * i) / 1000;
        return Math.hypot(
          x - ((x1 + x2) / 2 + rx * Math.cos(t)),
          y - (arcY - ry * Math.sin(t))
        );
      })
    );

    expect(fromCenter).toBeLessThan(r);
    expect(toArc).toBeLessThan(r - fromCenter);
  });
});
