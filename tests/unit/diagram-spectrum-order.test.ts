import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");

/** spectrum 図の SVG 範囲を切り出す */
function spectrumSvg(): string {
  const m = source.match(/kind === 'spectrum'[\s\S]*?<\/svg>/);
  expect(m).not.toBeNull();
  return (m as RegExpMatchArray)[0];
}

function attr(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** 可視光のグラデーションで塗っている区間 */
function visibleRange(svg: string): { start: number; end: number } {
  const tag = [...svg.matchAll(/<rect\b[^>]*>/g)]
    .map((m) => m[0])
    .find((t) => attr(t, "fill") === "url(#spectrumVisible)");
  expect(tag).toBeDefined();
  const start = Number(attr(tag as string, "x"));
  return { start, end: start + Number(attr(tag as string, "width")) };
}

describe("ScienceDiagram spectrum の可視光の並び", () => {
  const svg = spectrumSvg();

  it("短波長側(左)から 紫・青・緑・黄・橙・赤 の順に塗る", () => {
    const gradient = svg.match(
      /<linearGradient id="spectrumVisible"[^>]*>([\s\S]*?)<\/linearGradient>/
    );
    expect(gradient).not.toBeNull();
    const stops = [
      ...(gradient as RegExpMatchArray)[1].matchAll(/<stop\b[^>]*>/g),
    ].map((m) => ({
      offset: Number.parseFloat(attr(m[0], "offset") ?? ""),
      color: attr(m[0], "stop-color"),
    }));
    expect(stops.map((s) => s.color)).toEqual([
      "#8b5cf6", // 紫
      "#3b82f6", // 青
      "#22c55e", // 緑
      "#facc15", // 黄
      "#f97316", // 橙
      "#ef4444", // 赤
    ]);
    const offsets = stops.map((s) => s.offset);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
  });

  it("可視光は帯の一部で、赤外線の線は赤より長波長側(右)にある", () => {
    const { start, end } = visibleRange(svg);
    expect(end - start).toBeLessThan(528 / 2);
    const irLine = [...svg.matchAll(/<line\b[^>]*>/g)]
      .map((m) => m[0])
      .find((t) => attr(t, "class") === "diagram-accent-line");
    expect(irLine).toBeDefined();
    expect(Number(attr(irLine as string, "x1"))).toBeGreaterThan(end);
  });

  it("可視光の区間と波長の両端を図中に示す", () => {
    expect(svg).toContain(">可視光</text>");
    expect(svg).toContain("短波長 / 高エネルギー");
    expect(svg).toContain("長波長 / 低エネルギー");
  });
});
