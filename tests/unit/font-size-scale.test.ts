import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * font-size が固定値(px・rem・clamp など)のままだと、表示設定の文字サイズ
 * 「大」「特大」で拡大されない。固定値を足したら失敗させ、拡大しない理由は
 * 下の除外一覧に書かせる。SVG 内の文字は --diagram-font-scale を使う。
 */
const SCALE_VARS = ["--font-scale", "--diagram-font-scale"];

/** 文字サイズに追従させない(絵文字アイコン・装飾)セレクタと理由 */
const EXEMPT_SELECTORS: Record<string, string> = {
  ".cc-icon": "絵文字アイコン。文字ではなく装飾",
  ".og-icon": "絵文字アイコン。文字ではなく装飾",
  ".cs-status-icon": "状態を示す絵文字アイコン",
  ".person-icon": "絵文字アイコン",
  ".link-icon": "絵文字アイコン",
  ".spoiler-gate-icon": "ロックの絵文字アイコン",
  ".tl-lock": "ロックの絵文字アイコン",
  ".scroll-mascot": "装飾のマスコット絵文字",
  ".accessibility-toggle": "表示設定ボタン(固定サイズの丸ボタン内の記号)",
};

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(path);
    return /\.(astro|css)$/.test(entry.name) ? [path] : [];
  });
}

function isScaled(value: string): boolean {
  const v = value.trim();
  return (
    v === "inherit" || SCALE_VARS.some((name) => v.includes(`var(${name}`))
  );
}

/** 固定指定の font-size を「場所: セレクタ → 値」の文字列で返す */
function findFixedFontSizes(file: string, source: string): string[] {
  const found: string[] = [];

  for (const [, rawSelector, body] of source.matchAll(
    /([^{}]+)\{([^{}]*)\}/g
  )) {
    const selectors = rawSelector
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(",")
      .map((s) => s.trim());
    for (const [, value] of body.matchAll(
      /(?:^|[\s;])font-size\s*:\s*([^;]+)/g
    )) {
      if (isScaled(value)) continue;
      if (selectors.every((s) => s in EXEMPT_SELECTORS)) continue;
      found.push(`${file}: ${selectors.join(", ")} → ${value.trim()}`);
    }
  }

  for (const [, style] of source.matchAll(/style="([^"]*)"/g)) {
    for (const [, value] of style.matchAll(
      /(?:^|[\s;])font-size\s*:\s*([^;]+)/g
    )) {
      if (!isScaled(value))
        found.push(`${file}: style="${style}" → ${value.trim()}`);
    }
  }

  return found;
}

describe("font-size の固定指定", () => {
  it("src の .astro / .css に文字サイズ設定に追従しない font-size がない", () => {
    const violations = listFiles("src").flatMap((file) =>
      findFixedFontSizes(file, readFileSync(file, "utf8"))
    );
    expect(violations).toEqual([]);
  });

  it("検査自体が固定値を検出し、倍率つき・除外セレクタは通す", () => {
    expect(findFixedFontSizes("x.css", ".a { font-size: 10px; }")).toHaveLength(
      1
    );
    expect(
      findFixedFontSizes("x.css", ".a { font-size: clamp(26px, 5vw, 44px); }")
    ).toHaveLength(1);
    expect(
      findFixedFontSizes("x.astro", '<p style="font-size: 12px;">a</p>')
    ).toHaveLength(1);
    expect(
      findFixedFontSizes(
        "x.css",
        ".a { font-size: calc(10px * var(--font-scale)); }"
      )
    ).toEqual([]);
    expect(
      findFixedFontSizes("x.css", ".scroll-mascot { font-size: 22px; }")
    ).toEqual([]);
  });
});
