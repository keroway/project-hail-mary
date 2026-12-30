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

/** 矢印の行(y が ±12 以内)にある行名と、終点のすぐ右に置かれた年数を返す */
function arrowLabels(svg: string, markerId: string) {
  const arrow = [...svg.matchAll(/<line\b[^>]*>/g)]
    .map(([tag]) => tag)
    .find((tag) => tag.includes(`marker-start="url(#${markerId})"`));
  const x2 = Number(arrow?.match(/\bx2="([\d.]+)"/)?.[1]);
  const y = Number(arrow?.match(/\by1="([\d.]+)"/)?.[1]);
  const inRow = [
    ...svg.matchAll(/<text x="(\d+)" y="(\d+)"[^>]*>([^<]*)<\/text>/g),
  ]
    .map((m) => ({ x: Number(m[1]), y: Number(m[2]), text: m[3] }))
    .filter((t) => Math.abs(t.y - y) <= 12);
  return {
    rows: inRow.filter((t) => t.x < 96).map((t) => t.text),
    years: inRow.filter((t) => t.x > x2 && t.x <= x2 + 20).map((t) => t.text),
  };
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
    expect(earth / ship).toBeCloseTo(7, 1);
  });

  it("地球の矢印には約7年、船内の矢印には約1年が表示される", () => {
    expect(arrowLabels(svg, "arrowMeasureRelativity")).toEqual({
      rows: ["地球"],
      years: ["約7年"],
    });
    expect(arrowLabels(svg, "arrowAccentRelativity")).toEqual({
      rows: ["船内"],
      years: ["約1年"],
    });
  });

  it("年数だけを入れ替えると矢印との対応が一致しない", () => {
    const swapped = svg.replace(/約([17])年/g, (_, n) =>
      n === "7" ? "約1年" : "約7年"
    );
    expect(arrowLabels(swapped, "arrowMeasureRelativity").years).toEqual([
      "約1年",
    ]);
    expect(arrowLabels(swapped, "arrowAccentRelativity").years).toEqual([
      "約7年",
    ]);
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
