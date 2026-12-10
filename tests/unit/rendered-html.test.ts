import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import { citations } from "../../src/data/citations";
import NotFound from "../../src/pages/404.astro";
import Biology from "../../src/pages/biology.astro";
import Chemistry from "../../src/pages/chemistry.astro";
import Index from "../../src/pages/index.astro";
import MathPage from "../../src/pages/math.astro";
import Notes from "../../src/pages/notes.astro";
import Physics from "../../src/pages/physics.astro";
import Story from "../../src/pages/story.astro";
import FalseConditional from "./fixtures/FalseConditional.astro";

// ソースの字句解析では {false && ...} のような描画されない分岐を区別できないため、
// 生成した HTML で遷移先アンカーと出典一覧を検証する（#506）。

const PAGES = {
  "404": NotFound,
  index: Index,
  biology: Biology,
  chemistry: Chemistry,
  math: MathPage,
  notes: Notes,
  physics: Physics,
  story: Story,
};

const TOKEN =
  /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<\/template\s*>|<([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;

// 生成 HTML の開始タグを列挙する。SpoilerGate の中身は <template> に入るので、
// inTemplate は「解放前の文書ツリーに現れない」ことを表す。
function* htmlTags(html: string) {
  let templates = 0;
  for (const [raw, , name, rest] of html.matchAll(TOKEN)) {
    if (raw.startsWith("</template")) templates--;
    if (!name) continue;
    const attrs = new Map<string, string>();
    for (const [, key, value] of rest.matchAll(
      /([^\s"'=/]+)(?:\s*=\s*(?:"([^"]*)"|'[^']*'|[^\s"']+))?/g
    )) {
      attrs.set(key, value ?? "");
    }
    yield { name, attrs, inTemplate: templates > 0 };
    if (name === "template") templates++;
  }
}

// 解放前から存在するアンカー（ゲート外の id）。
function anchorsOf(html: string): Set<string> {
  const ids = new Set<string>();
  for (const { attrs, inTemplate } of htmlTags(html)) {
    const id = attrs.get("id");
    if (!inTemplate && id) ids.add(id);
  }
  return ids;
}

// 描画される出典一覧のキー。解放後に現れるゲート内の一覧も含む。
function citationKeysOf(html: string): Set<string> {
  const keys = new Set<string>();
  for (const { attrs } of htmlTags(html)) {
    const key = attrs.get("data-citation-key");
    if (key) keys.add(key);
  }
  return keys;
}

// 解放前に読める部分。<template> の中身と data-encoded-* 属性だけを除く。
function lockedHtmlOf(html: string): string {
  let depth = 0;
  let start = 0;
  let out = "";
  for (const match of html.matchAll(TOKEN)) {
    const [raw, , name] = match;
    if (raw.startsWith("</template")) {
      depth--;
      if (depth === 0) start = match.index;
    } else if (name === "template") {
      if (depth === 0) out += html.slice(start, match.index + raw.length);
      depth++;
    }
  }
  out += html.slice(start);
  // 本文の同じ文字列は残すため、開始タグの中だけを置換する。
  return out.replace(TOKEN, (token, _rawTag, name) =>
    name ? token.replace(/\sdata-encoded(?:-[\w-]+)?="[^"]*"/g, "") : token
  );
}

const PROPER_NOUN_TERMS = [
  "ロッキー",
  "タウメーバ",
  "エリディアン",
  "キセノナイト",
];

const rendered = new Map<string, string>();
let fixture = "";

beforeAll(async () => {
  // BaseLayout が canonical URL の生成に Astro.site を使う。
  const container = await AstroContainer.create({
    astroConfig: { site: "https://example.com" },
  });
  for (const [page, component] of Object.entries(PAGES)) {
    rendered.set(page, await container.renderToString(component));
  }
  fixture = await container.renderToString(FalseConditional);
}, 60_000);

describe("生成 HTML のストーリー順リンク", () => {
  it("すべての遷移先アンカーがゲートの外に描画される", () => {
    const links: string[] = [];
    for (const { attrs } of htmlTags(rendered.get("story") ?? "")) {
      if (!attrs.get("class")?.split(/\s+/).includes("timeline-item")) continue;
      links.push(attrs.get("data-original-href") ?? attrs.get("href") ?? "");
    }
    expect(links.length).toBeGreaterThan(0);

    const broken = links.filter((link) => {
      const [, page, id] = link.match(/^\/(\w+)#(\w+)$/) ?? [];
      return !anchorsOf(rendered.get(page) ?? "").has(id);
    });
    expect(broken).toEqual([]);
  });
});

describe("生成 HTML の出典一覧", () => {
  it("citations.ts の全キーが対応ページに描画される", () => {
    const keys = new Set(citations.map((c) => `${c.page}:${c.phaseId}`));
    const orphans = [...keys].filter((key) => {
      const [page] = key.split(":");
      return !citationKeysOf(rendered.get(page) ?? "").has(key);
    });
    expect(orphans).toEqual([]);
  });
});

// alt の有無は axe が見るが、内容が画像と合っているかは見ないため固定する（#564）。
describe("生成 HTML の hero 画像の代替テキスト", () => {
  it.each([
    ["math", "ma04-growth", "X 線などで観測した太陽の合成画像"],
    ["math", "ma03-orbits", "太陽と 8 つの惑星の大きさを並べた図"],
    ["chemistry", "ch03-air", "打ち上がるロケット"],
    ["biology", "bi02-brain", "らせん状に並ぶ青と紫の板の抽象画像"],
    ["physics", "ph05-waves", "DJ 機材を操作する手"],
  ])("%s の %s は画像の内容を説明する", (page, file, alt) => {
    const alts = [...htmlTags(rendered.get(page) ?? "")]
      .filter(
        ({ name, attrs }) => name === "img" && attrs.get("src")?.includes(file)
      )
      .map(({ attrs }) => attrs.get("alt"));
    expect(alts).toEqual([alt]);
  });
});

// ソース検査（spoiler-gate.test.ts）は教科ページだけなので、共通レイアウトや
// コンポーネントを含む描画結果を全ページ分検査する（#562）。
describe("生成 HTML の固有名詞のネタバレ露出", () => {
  it.each(Object.keys(PAGES))(
    "%s は解放前に読める本文・属性値に固有名詞を含まない",
    (page) => {
      const html = lockedHtmlOf(rendered.get(page) ?? "");
      expect(html).toContain("</html>");
      expect(PROPER_NOUN_TERMS.filter((term) => html.includes(term))).toEqual(
        []
      );
    }
  );

  it("template の中身と data-encoded-* 属性だけを除く", () => {
    const html =
      '<p title="a" data-encoded-title="b">c</p><template><template>d</template>e</template><p>f</p>';
    expect(lockedHtmlOf(html)).toBe(
      '<p title="a">c</p><template></template><p>f</p>'
    );
  });

  it("本文にある data-encoded-* と同じ形の文字列は残す", () => {
    const html = '<span> data-encoded-title="a"</span>';
    expect(lockedHtmlOf(html)).toBe(html);
  });
});

describe("描画されない条件分岐の回帰ケース", () => {
  it("定数 false の分岐はアンカーにも出典一覧にも数えない", () => {
    expect(anchorsOf(fixture).has("phase01")).toBe(false);
    expect(citationKeysOf(fixture).has("physics:phase01")).toBe(false);
  });

  it("ゲート内はアンカーに数えず、出典一覧には数える", () => {
    expect(anchorsOf(fixture).has("gate")).toBe(true);
    expect(anchorsOf(fixture).has("inside-gate")).toBe(false);
    expect(citationKeysOf(fixture).has("physics:phase02")).toBe(true);
  });
});
