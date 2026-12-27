import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { diagramFontScales } from "./diagram-scale";

const css = readFileSync("src/styles/global.css", "utf8");

const enlarges = (source: string) => {
  const { standard, large } = diagramFontScales(source);
  return large > standard;
};

describe("図の文字の「大きめ」設定と SVG の文字倍率", () => {
  it("現行の CSS は「大きめ」の倍率が標準より大きい", () => {
    expect(enlarges(css)).toBe(true);
  });

  it("倍率を残してセレクターだけを変えた入力は失敗と判定する", () => {
    const renamed = css.replace(
      "html[data-diagram-scale=",
      "html[data-figure-scale="
    );
    expect(renamed).not.toBe(css);
    expect(enlarges(renamed)).toBe(false);
  });

  it("両倍率が等しい入力は失敗と判定する", () => {
    const { standard } = diagramFontScales(css);
    // 倍率の書式(1.30 など)に依存しないよう、宣言の数値部分を置き換える
    const equal = css.replace(
      /(data-diagram-scale=[^{]*\{[^}]*?--diagram-font-scale:\s*)[\d.]+/,
      (_, declaration) => `${declaration}${standard}`
    );
    expect(equal).not.toBe(css);
    expect(enlarges(equal)).toBe(false);
  });
});
