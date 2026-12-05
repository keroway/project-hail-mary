import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const PAGES_DIR = join(__dirname, "../../src/pages");

function read(file: string): string {
  return readFileSync(join(PAGES_DIR, file), "utf-8");
}

// .astro ソースを字句に区切る正規表現。属性値は引用符・{式}（入れ子2段まで）を丸ごと読む。
const BRACED = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
const ATTR = String.raw`\s*(?:${BRACED}|[^\s"'<>/={}]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|${BRACED}|[^\s"'<>{}]+))?)`;
const ATTRS = `(?:${ATTR})*`;
const TOKEN = new RegExp(
  [
    // HTML コメント
    String.raw`<!--[\s\S]*?-->`,
    // 中身が描画対象でない要素（#466, #475）
    String.raw`<(script|style)\b${ATTRS}\s*(?:/>|>[\s\S]*?</\1\s*>)`,
    // template の終了タグ（入れ子は renderedTags で数える）
    String.raw`</template\s*>`,
    // 開始タグ（2: 要素名、3: 属性部）
    String.raw`<([A-Za-z][\w.:-]*)(${ATTRS})\s*/?>`,
    // {式} の開閉（4）
    "([{}])",
    // JS のコメント・文字列（{式} の中でだけ意味を持つ。5）
    String.raw`(/\*[\s\S]*?\*/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60)`,
  ].join("|"),
  "g"
);

// 描画対象の開始タグを、要素名と属性（name=value 単位）に分けて列挙する。
// frontmatter・コメント・script・template・本文テキスト・別属性の値は含まない（#475）。
function* renderedTags(source: string) {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
  const token = new RegExp(TOKEN);
  let depth = 0;
  let templates = 0;
  for (let m = token.exec(body); m; m = token.exec(body)) {
    const [raw, , name, attrs, brace, literal] = m;
    if (raw.startsWith("</template")) {
      templates = Math.max(0, templates - 1);
    } else if (name === "template") {
      if (!raw.endsWith("/>")) templates++;
    } else if (brace) {
      depth = Math.max(0, depth + (brace === "{" ? 1 : -1));
    } else if (literal && depth === 0) {
      // 式の外の引用符は本文テキストなので、1文字だけ進めて後続のタグを読む。
      token.lastIndex = m.index + 1;
    } else if (attrs !== undefined && templates === 0) {
      yield {
        name,
        attrs: Array.from(attrs.matchAll(new RegExp(ATTR, "g")), ([attr]) =>
          attr.trim()
        ),
      };
    }
  }
}

// data-id などは属性名が異なるので一致しない（#444）。
function idOf(attrs: string[]): string | undefined {
  for (const attr of attrs) {
    const value = attr.match(/^id\s*=\s*(["'])(.*)\1$/);
    if (value) return value[2];
  }
}

// 属性名が完全一致する属性の値を返す（引用符の種類は問わない）。
function attrOf(attrs: string[], name: string): string | undefined {
  for (const attr of attrs) {
    const m = attr.match(
      /^([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'{}]+))$/
    );
    if (m?.[1] === name) return m[2] ?? m[3] ?? m[4];
  }
}

// 描画対象の <a> のうち、class に timeline-item を持つものを属性順に依存せず列挙する（#419, #493）。
function timelineItems(source: string): string[][] {
  return Array.from(renderedTags(source))
    .filter(
      ({ name, attrs }) =>
        name === "a" &&
        attrOf(attrs, "class")?.split(/\s+/).includes("timeline-item")
    )
    .map(({ attrs }) => attrs);
}

// story.astro の timeline-item リンクを { href, minChapter } に抽出する。
function extractStoryLinks(source: string) {
  return timelineItems(source).map((attrs) => {
    // 章条件付きは初期HTMLで href を持たず data-original-href に保持する（#441）。
    // 属性名は完全一致させ、data-href などを href と読まない（#470）。
    const min = attrOf(attrs, "data-min-chapter")?.match(/^\d+$/);
    const attr = min ? "data-original-href" : "href";
    const href = attrOf(attrs, attr)?.match(/^\/(\w+)#(\w+)$/);
    if (!href) {
      throw new Error(
        `timeline-item の ${attr} を解析できません: <a ${attrs.join(" ")}>`
      );
    }
    return {
      page: href[1],
      id: href[2],
      minChapter: min ? Number(min[0]) : null,
    };
  });
}

// 描画対象の要素が id="<id>" 属性を持つか（ゲートなしリンクの破損検出用）。
function hasAnchor(source: string, id: string): boolean {
  for (const tag of renderedTags(source)) {
    if (idOf(tag.attrs) === id) return true;
  }
  return false;
}

// 遷移先ページの描画対象の <SpoilerGate id=".." minChapter={N}> を id → N で返す。
// コメントなどに残った旧タグは数えない（#478）。
function extractGates(source: string): Map<string, number> {
  const gates = new Map<string, number>();
  for (const { name, attrs } of renderedTags(source)) {
    if (name !== "SpoilerGate") continue;
    const id = idOf(attrs);
    const min = attrs
      .map((attr) => attr.match(/^minChapter\s*=\s*\{(\d+)\}$/))
      .find((m) => m !== null);
    if (id && min) gates.set(id, Number(min[1]));
  }
  return gates;
}

describe("extractGates（描画対象外の SpoilerGate, #478）", () => {
  const stale = '<SpoilerGate id="phase05" minChapter={9}>';

  it.each([
    ["HTML コメント", `<!-- ${stale} -->`],
    ["式内コメント", `{/* ${stale} */}`],
    ["template", `<template>${stale}</SpoilerGate></template>`],
    ["script", `<script>const s = '${stale}';</script>`],
    [
      "入れ子の template",
      `<template><template></template>${stale}</SpoilerGate></template>`,
    ],
  ])("%s の旧タグで実際の閾値を上書きしない", (_name, rest) => {
    const src = `<SpoilerGate id="phase05" minChapter={10}></SpoilerGate>${rest}`;
    expect(extractGates(src).get("phase05")).toBe(10);
  });

  it("コメント内だけの SpoilerGate はゲートとして扱わない", () => {
    expect(extractGates(`<!-- ${stale} -->`).size).toBe(0);
  });
});

describe("hasAnchor（文字列にだけ残る ID, #475）", () => {
  it.each([
    ["frontmatter", "---\nconst s = '<p id=\"phase01\">';\n---\n<p></p>"],
    ["script", "<script>const s = '<p id=\"phase01\">';</script>"],
    ["style", '<style>/* <p id="phase01"> */</style>'],
    ["式内の文字列", "<p>{'<b id=\"phase01\">'}</p>"],
    ["本文テキスト", '<code>id="phase01"</code>'],
    ["別属性の値", "<p title='例: id=\"phase01\"'>x</p>"],
    ["別属性の値内のタグ", "<p title='<b id=\"phase01\">'>x</p>"],
  ])("%s だけならアンカーなしとして扱う", (_name, src) => {
    expect(hasAnchor(src, "phase01")).toBe(false);
  });

  it("引用符を含む本文や式属性があっても実際の id は検出する", () => {
    const src =
      '<p>Grace\'s "log"</p><div data-x={{ a: 1 }} class="phase" id="phase01"></div>';
    expect(hasAnchor(src, "phase01")).toBe(true);
  });

  it("実ページの id を data-id に置換すると、文字列が残っていても false", () => {
    const src = read("physics.astro").replace(
      'id="phase01"',
      'data-id="phase01"'
    );
    expect(
      hasAnchor(`${src}<script>'<p id="phase01">'</script>`, "phase01")
    ).toBe(false);
  });
});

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

  it("class が単一引用符でも壊れたアンカーのリンクを検査対象にする（#493）", () => {
    const src = "<a class='timeline-item' href='/physics#missing999'>x</a>";
    expect(extractStoryLinks(src)).toEqual([
      { page: "physics", id: "missing999", minChapter: null },
    ]);
    expect(hasAnchor(read("physics.astro"), "missing999")).toBe(false);
  });

  it("コメント内や別属性の値内の timeline-item は抽出しない", () => {
    const src =
      '<!-- <a class="timeline-item" href="/physics#old">x</a> --><a title="class=\'timeline-item\'" href="/x#y">n</a>';
    expect(extractStoryLinks(src)).toEqual([]);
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
    const tags = timelineItems(read("story.astro")).filter(
      (attrs) => attrOf(attrs, "data-min-chapter") !== undefined
    );
    expect(tags.length).toBe(links.filter((l) => l.minChapter !== null).length);
    for (const attrs of tags) {
      expect(attrOf(attrs, "href")).toBeUndefined();
      expect(attrOf(attrs, "data-original-href")).toMatch(/^\/\w+#\w+$/);
      expect(attrOf(attrs, "aria-disabled")).toBe("true");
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
