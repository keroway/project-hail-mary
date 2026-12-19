import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/ScienceDiagram.astro", "utf8");

/** marker-start と marker-end の両方を持つ線が参照するマーカー ID を重複なく集める */
function dimensionMarkerIds(): string[] {
  const ids = new Set<string>();
  for (const [tag] of source.matchAll(/<line\b[^>]*>/g)) {
    const start = tag.match(/marker-start="url\(#([^)]+)\)"/);
    const end = tag.match(/marker-end="url\(#([^)]+)\)"/);
    if (start && end) {
      ids.add(start[1]);
      ids.add(end[1]);
    }
  }
  return [...ids];
}

describe("ScienceDiagram の両端矢印(寸法線)", () => {
  const ids = dimensionMarkerIds();

  it("両端矢印の線が存在する", () => {
    expect(ids.length).toBeGreaterThan(0);
  });

  it.each(ids)("%s は始点側を反転し、先端が線方向(+x)を向く", (id) => {
    const marker = source.match(
      new RegExp(`<marker id="${id}"[^>]*>([\\s\\S]*?)</marker>`)
    );
    expect(marker).not.toBeNull();
    const [open, body] = marker as RegExpMatchArray;
    expect(open).toContain('orient="auto-start-reverse"');
    // 先端 (8,4) が +x 側にあり、回転で向きを変えていない
    expect(body).toContain("L8,4");
    expect(body).not.toContain("rotate(");
  });

  // 基準点が先端より手前だと、矢印が線分の端点(目盛り)の外へ突き出る
  it.each(ids)("%s は先端が線分の端点に一致する", (id) => {
    const marker = source.match(
      new RegExp(`<marker id="${id}"[^>]*>([\\s\\S]*?)</marker>`)
    );
    expect(marker).not.toBeNull();
    const [open, body] = marker as RegExpMatchArray;
    const tip = body.match(/L([\d.]+),([\d.]+)/);
    expect(tip).not.toBeNull();
    const [, tipX, tipY] = tip as RegExpMatchArray;
    expect(open).toContain(`refX="${tipX}"`);
    expect(open).toContain(`refY="${tipY}"`);
  });
});
