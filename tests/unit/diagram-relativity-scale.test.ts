import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");

/** relativity 図の SVG 範囲を切り出す */
function relativitySvg(): string {
  const m = source.match(/kind === 'relativity'[\s\S]*?<\/svg>/);
  expect(m).not.toBeNull();
  return (m as RegExpMatchArray)[0];
}

function arrowLength(svg: string, markerId: string): number {
  for (const [tag] of svg.matchAll(/<line\b[^>]*>/g)) {
    if (!tag.includes(`marker-start="url(#${markerId})"`)) continue;
    const x1 = Number(tag.match(/\bx1="([\d.]+)"/)?.[1]);
    const x2 = Number(tag.match(/\bx2="([\d.]+)"/)?.[1]);
    return x2 - x1;
  }
  throw new Error(`${markerId} の矢印が見つからない`);
}

/** 地球側の中間目盛り(1〜6年)の x 座標。7年目は矢印の終点が示す */
const EARTH_TICKS = [166, 236, 306, 376, 446, 516];

function earthTicks(svg: string): number[] {
  return [...svg.matchAll(/<line x1="(\d+)" y1="72"/g)].map((m) =>
    Number(m[1])
  );
}

describe("ScienceDiagram relativity の時間矢印の縮尺", () => {
  const svg = relativitySvg();

  it("地球(約7年)と船内(約1年)の矢印長の比が 7:1 になる", () => {
    const earth = arrowLength(svg, "arrowMeasureRelativity");
    const ship = arrowLength(svg, "arrowAccentRelativity");
    expect(svg).toContain("約7年");
    expect(svg).toContain("約1年");
    expect(earth / ship).toBeCloseTo(7, 1);
  });

  it("船内の終点に目盛りがあり、地球側は 1 年ごとの目盛りが同じ間隔で並ぶ", () => {
    const ship = arrowLength(svg, "arrowAccentRelativity");
    const start = 96;
    expect(EARTH_TICKS).toEqual(
      EARTH_TICKS.map((_, i) => start + ship * (i + 1))
    );
    expect(earthTicks(svg)).toEqual(EARTH_TICKS);
    expect(svg).toContain(`<line x1="${start + ship}" y1="148"`);
  });

  it("末尾の目盛りが欠けると期待する並びと一致しない", () => {
    const broken = svg.replace(/<line x1="516" y1="72"[^>]*>/, "");
    expect(broken).not.toBe(svg);
    expect(earthTicks(broken)).not.toEqual(EARTH_TICKS);
  });
});
