import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { diagramFontScales } from "./diagram-scale";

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

describe("ScienceDiagram のホーマン遷移図: 「内側軌道」の文字に円の線が重ならない", () => {
  const css = readFileSync("src/styles/global.css", "utf8");
  const { standard, large } = diagramFontScales(css);
  const scales = [standard, large];
  const basePx = Number(
    source.match(
      /\.diagram-caption \{\s*font-size: calc\(([\d.]+)px \* var\(--diagram-font-scale/
    )?.[1]
  );
  const label = block.match(
    /<text x="([\d.]+)" y="([\d.]+)" class="diagram-caption">内側軌道</
  );
  const circles = [
    ...block.matchAll(
      /<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" class="diagram-(?:accent-strong|muted-circle)"/g
    ),
  ].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);

  it("ラベル・2つの軌道円・文字サイズを抽出できる", () => {
    expect(label).not.toBeNull();
    expect(circles).toHaveLength(2);
    expect(basePx).toBeGreaterThan(0);
    expect(large).toBeGreaterThan(standard);
  });

  it.each(scales)("拡大率 %s で4文字分の領域が円周と交差しない", (scale) => {
    const [x, y] = [Number(label?.[1]), Number(label?.[2])];
    const em = basePx * scale;
    // ベースラインから上に 1em、下に 0.25em を文字の領域とする
    const [left, right, top, bottom] = [x, x + 4 * em, y - em, y + em / 4];
    for (const [cx, cy, r] of circles) {
      const nearest = Math.hypot(
        Math.max(left - cx, 0, cx - right),
        Math.max(top - cy, 0, cy - bottom)
      );
      const farthest = Math.hypot(
        Math.max(cx - left, right - cx),
        Math.max(cy - top, bottom - cy)
      );
      // 線幅 2 の半分だけ余白を取る
      expect(farthest < r - 1 || nearest > r + 1).toBe(true);
    }
  });

  // 軌道名以外の caption は図の説明文(複数行可)
  const description = [
    ...block.matchAll(
      /<text x="([\d.]+)" y="([\d.]+)" class="diagram-caption">([^<]+)</g
    ),
  ]
    .filter((m) => !m[3].endsWith("軌道"))
    .map((m) => ({ x: Number(m[1]), y: Number(m[2]), text: m[3] }));

  it.each(scales)(
    "拡大率 %s で説明文が円周と交差せず viewBox 内に収まる",
    (scale) => {
      const viewBox = block.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
      const [width, height] = [Number(viewBox?.[1]), Number(viewBox?.[2])];
      const em = basePx * scale;
      expect(description.map((line) => line.text).join("")).toBe(
        "2回だけ速度を変えて、燃料を節約しながら円軌道を乗り換える"
      );
      for (const { x, y, text } of description) {
        // 数字も含め全文字を 1em 幅として安全側に見積もる
        const [left, right] = [x, x + [...text].length * em];
        const [top, bottom] = [y - em, y + em / 4];
        expect(left).toBeGreaterThanOrEqual(0);
        expect(right).toBeLessThanOrEqual(width);
        expect(top).toBeGreaterThanOrEqual(0);
        expect(bottom).toBeLessThanOrEqual(height);
        for (const [cx, cy, r] of circles) {
          const nearest = Math.hypot(
            Math.max(left - cx, 0, cx - right),
            Math.max(top - cy, 0, cy - bottom)
          );
          const farthest = Math.hypot(
            Math.max(cx - left, right - cx),
            Math.max(cy - top, bottom - cy)
          );
          expect(farthest < r - 1 || nearest > r + 1).toBe(true);
        }
      }
    }
  );
});
