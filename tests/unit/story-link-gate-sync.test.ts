import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PAGES_DIR = join(__dirname, "../../src/pages");

function read(file: string): string {
  return readFileSync(join(PAGES_DIR, file), "utf-8");
}

// story.astro の timeline-item リンクを { href, minChapter } に抽出する。
function extractStoryLinks(source: string) {
  const links: { page: string; id: string; minChapter: number | null }[] = [];
  // 属性順に依存せず、class に timeline-item を含む <a> を列挙する（#419）。
  for (const m of source.matchAll(
    /<a\b(?=[^>]*\bclass="[^"]*\btimeline-item\b[^"]*")[^>]*>/g
  )) {
    const tag = m[0];
    // 章条件付きは初期HTMLで href を持たず data-original-href に保持する（#441）。
    // 属性名は直前の空白まで含めて完全一致させ、data-href などを href と読まない（#470）。
    const min = tag.match(/\sdata-min-chapter="(\d+)"/);
    const attr = min ? "data-original-href" : "href";
    const href = tag.match(new RegExp(`\\s${attr}="/(\\w+)#(\\w+)"`));
    if (!href) {
      throw new Error(`timeline-item の ${attr} を解析できません: ${tag}`);
    }
    links.push({
      page: href[1],
      id: href[2],
      minChapter: min ? Number(min[1]) : null,
    });
  }
  return links;
}

// 遷移先ページの <SpoilerGate id=".." minChapter={N}> を id → N で返す。
function extractGates(source: string): Map<string, number> {
  const gates = new Map<string, number>();
  for (const m of source.matchAll(/<SpoilerGate\b[^>]*>/g)) {
    const id = m[0].match(/\bid="(\w+)"/);
    const min = m[0].match(/minChapter=\{(\d+)\}/);
    if (id && min) gates.set(id[1], Number(min[1]));
  }
  return gates;
}

// 遷移先ソースに id="<id>" が存在するか（ゲートなしリンクの破損検出用）。
// data-id などハイフン付き属性の末尾 id は別属性なので、直前が語文字・ハイフンの場合は除外する（#444）。
// HTML コメントと描画されない <template> 内の ID は遷移先として無効なので除外する（#466）。
function hasAnchor(source: string, id: string): boolean {
  const hidden = [
    ...source.matchAll(
      /<!--[\s\S]*?-->|<template\b[^>]*>[\s\S]*?<\/template>/g
    ),
  ].map((m) => [m.index, m.index + m[0].length] as const);
  return [...source.matchAll(new RegExp(`(?<![\\w-])id="${id}"`, "g"))].some(
    (m) => !hidden.some(([start, end]) => m.index >= start && m.index < end)
  );
}

describe("hasAnchor", () => {
  it("存在する ID は true、存在しない ID は false を返す", () => {
    const src = '<section id="phase01"></section>';
    expect(hasAnchor(src, "phase01")).toBe(true);
    expect(hasAnchor(src, "missing999")).toBe(false);
  });

  it("data-id だけが残った遷移先はアンカーなしとして扱う", () => {
    expect(hasAnchor('<section data-id="phase01"></section>', "phase01")).toBe(
      false
    );
    expect(
      hasAnchor('<section data-id="phase01" id="phase01"></section>', "phase01")
    ).toBe(true);
  });
});

describe("hasAnchor（コメント・template 内の ID）", () => {
  it("HTML コメント内だけの ID はアンカーなしとして扱う", () => {
    expect(
      hasAnchor('<!-- <section id="phase01"></section> -->', "phase01")
    ).toBe(false);
  });

  it("template 内だけの ID はアンカーなしとして扱う", () => {
    expect(
      hasAnchor(
        '<template><section id="phase01"></section></template>',
        "phase01"
      )
    ).toBe(false);
  });

  it("コメントや template の外に ID があれば true を返す", () => {
    expect(
      hasAnchor(
        '<!-- id="phase01" --><template><p id="phase01"></p></template><section id="phase01"></section>',
        "phase01"
      )
    ).toBe(true);
  });
});

describe("extractStoryLinks", () => {
  it("正しいリンクを page / id / minChapter に抽出する", () => {
    const src =
      '<a class="timeline-item" data-original-href="/biology#bio02" data-min-chapter="9">x</a>';
    expect(extractStoryLinks(src)).toEqual([
      { page: "biology", id: "bio02", minChapter: 9 },
    ]);
  });

  it("アンカーが欠けた href はスキップせず対象タグを示して失敗する", () => {
    const src = '<a class="timeline-item" href="/biology#">x</a>';
    expect(() => extractStoryLinks(src)).toThrow(
      /href を解析できません.*\/biology#/
    );
  });

  it("href が class より前にあるリンクも抽出する", () => {
    const src =
      '<a data-original-href="/biology#bio02" data-min-chapter="9" class="timeline-item">x</a>';
    expect(extractStoryLinks(src)).toEqual([
      { page: "biology", id: "bio02", minChapter: 9 },
    ]);
  });

  it("href が先頭で壊れたアンカーでも失敗として検出する", () => {
    const src = '<a href="/physics#" class="timeline-item">x</a>';
    expect(() => extractStoryLinks(src)).toThrow(/href を解析できません/);
  });

  it("class が複数でも timeline-item を含めば抽出し、無関係な a は無視する", () => {
    const src =
      '<a href="/x#y" class="nav">n</a><a class="card timeline-item" href="/physics#ph01">x</a>';
    expect(extractStoryLinks(src)).toEqual([
      { page: "physics", id: "ph01", minChapter: null },
    ]);
  });

  it("href 自体が無い項目も失敗する", () => {
    const src = '<a class="timeline-item">x</a>';
    expect(() => extractStoryLinks(src)).toThrow(/href を解析できません/);
  });

  it("章条件なしで data-href しか無い項目は失敗する（#470）", () => {
    const src = '<a class="timeline-item" data-href="/physics#phase01">x</a>';
    expect(() => extractStoryLinks(src)).toThrow(/href を解析できません/);
  });

  it("章条件なしで data-original-href しか無い項目は失敗する", () => {
    const src =
      '<a class="timeline-item" data-original-href="/physics#phase01">x</a>';
    expect(() => extractStoryLinks(src)).toThrow(/href を解析できません/);
  });

  it("章条件ありで href しか無い項目は失敗する", () => {
    const src =
      '<a class="timeline-item" href="/biology#bio02" data-min-chapter="9">x</a>';
    expect(() => extractStoryLinks(src)).toThrow(
      /data-original-href を解析できません/
    );
  });
});

// ストーリー順リンクの章ロックが遷移先 SpoilerGate と一致することを検証する
// （#356 の回帰防止）。
describe("story.astro のリンクと遷移先 SpoilerGate の章条件の一致", () => {
  const links = extractStoryLinks(read("story.astro"));
  const gatesByPage = new Map<string, Map<string, number>>();
  for (const page of new Set(links.map((l) => l.page))) {
    gatesByPage.set(page, extractGates(read(`${page}.astro`)));
  }

  it("リンクを抽出できている", () => {
    expect(links.length).toBeGreaterThan(0);
  });

  it("章条件付き項目は初期HTMLで href を持たず aria-disabled を付ける（#441）", () => {
    const tags = [
      ...read("story.astro").matchAll(
        /<a\b(?=[^>]*\bclass="[^"]*\btimeline-item\b)[^>]*\bdata-min-chapter="\d+"[^>]*>/g
      ),
    ].map((m) => m[0]);
    expect(tags.length).toBe(links.filter((l) => l.minChapter !== null).length);
    for (const tag of tags) {
      expect(tag).not.toMatch(/(?<!-)\bhref=/);
      expect(tag).toMatch(/data-original-href="\/\w+#\w+"/);
      expect(tag).toMatch(/aria-disabled="true"/);
    }
  });

  const sources = new Map<string, string>();
  for (const page of new Set(links.map((l) => l.page))) {
    sources.set(page, read(`${page}.astro`));
  }

  it.each(links.map((l) => [`${l.page}#${l.id}`, l] as const))(
    "%s の遷移先アンカーが存在する",
    (_name, link) => {
      expect(hasAnchor(sources.get(link.page) ?? "", link.id)).toBe(true);
    }
  );

  it.each(links.map((l) => [`${l.page}#${l.id}`, l] as const))(
    "%s のリンク側 data-min-chapter が遷移先ゲートと一致する",
    (_name, link) => {
      const gate = gatesByPage.get(link.page)?.get(link.id) ?? null;
      expect(link.minChapter).toBe(gate);
    }
  );
});
