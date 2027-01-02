import { readdirSync, readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { type Citation, citations } from "../../src/data/citations";
import NotFound from "../../src/pages/404.astro";
import Biology from "../../src/pages/biology.astro";
import Chemistry from "../../src/pages/chemistry.astro";
import Index from "../../src/pages/index.astro";
import MathPage from "../../src/pages/math.astro";
import Notes from "../../src/pages/notes.astro";
import Physics from "../../src/pages/physics.astro";
import Story from "../../src/pages/story.astro";
import { diffPaths, pagePathsFromFiles } from "../playwright/pages";
import { attrOf, renderedTags } from "./astro-tags";
import FalseConditional from "./fixtures/FalseConditional.astro";
import { MISSION_TERMS, PROPER_NOUN_TERMS } from "./spoiler-terms";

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

// PAGES に登録されていないページと、src/pages に無い登録を差分で返す（#649）。
function pageListDiff(keys: string[], files: string[]) {
  const toPath = (key: string) => (key === "index" ? "/" : `/${key}/`);
  const notFound = files.includes("404.astro") ? [toPath("404")] : [];
  return diffPaths(keys.map(toPath), [
    ...pagePathsFromFiles(files),
    ...notFound,
  ]);
}

const TOKEN =
  /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<\/(?:template|div)\s*>|<([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;

// 生成 HTML の開始タグを列挙する。SpoilerGate の中身は <template> に入るので、
// inTemplate は「解放前の文書ツリーに現れない」ことを表す。
// citationKey は、そのタグを囲む出典一覧のキー。
// sectionId は、そのタグを囲む div のうち id を持つ最も内側のもの（節）の id。
function* htmlTags(html: string) {
  let templates = 0;
  const divs: { key?: string; id?: string }[] = [];
  for (const { 0: raw, 2: name, 3: rest, index } of html.matchAll(TOKEN)) {
    if (raw.startsWith("</template")) templates--;
    if (raw.startsWith("</div")) divs.pop();
    if (!name) continue;
    const attrs = new Map<string, string>();
    for (const [, key, value] of rest.matchAll(
      /([^\s"'=/]+)(?:\s*=\s*(?:"([^"]*)"|'[^']*'|[^\s"']+))?/g
    )) {
      attrs.set(key, value ?? "");
    }
    if (name === "div") {
      divs.push({ key: attrs.get("data-citation-key"), id: attrs.get("id") });
    }
    const citationKey = divs.find((div) => div.key)?.key;
    const sectionId = divs.findLast((div) => div.id)?.id;
    const inTemplate = templates > 0;
    yield { name, attrs, inTemplate, citationKey, sectionId, index };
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

// アンカー内の link-title の表示文字列。start はアンカーの開始位置。
function linkTitleAt(html: string, start: number): string | undefined {
  const anchor = html.slice(start, html.indexOf("</a>", start));
  const title = anchor.match(
    /<span\b[^>]*\bclass="link-title"[^>]*>([^<]*)<\/span>/
  )?.[1];
  return title === undefined ? undefined : decodeText(title);
}

// <br> の区切りは残し、行ごとの前後の空白と改行の違いは無視する。
const descLines = (lines: string[]) =>
  lines.map((line) => line.replace(/\s+/g, " ").trim()).join("\n");

// アンカー内の link-desc の表示文字列。
function linkDescAt(html: string, start: number): string | undefined {
  const anchor = html.slice(start, html.indexOf("</a>", start));
  const desc = anchor.match(
    /<span\b[^>]*\bclass="link-desc"[^>]*>([\s\S]*?)<\/span>/
  )?.[1];
  return desc === undefined
    ? undefined
    : descLines(desc.split(/<br\b[^>]*>/).map(decodeText));
}

// データから期待する説明欄。著者と年を 1 行目、注記を 2 行目に出す。
const citationDesc = ({ authors, year, note }: Citation) =>
  descLines([
    [authors, year].filter(Boolean).join(" · "),
    ...(note ? [note] : []),
  ]);

// citations.ts のうち、対応する節の出典一覧に、URL・表示タイトル・説明欄
// （著者・年・注記）の組が同じアンカーとして描画されていないもの（#783, #788）。
function missingCitationLinks(
  htmlOf: (page: string) => string,
  list: readonly Citation[] = citations
): string[] {
  return list.flatMap((c) => {
    const key = `${c.page}:${c.phaseId}`;
    const html = htmlOf(c.page);
    const linked = [...htmlTags(html)].some(
      ({ name, attrs, citationKey, index }) =>
        name === "a" &&
        citationKey === key &&
        decodeText(attrs.get("href") ?? "") === c.url &&
        linkTitleAt(html, index) === c.title &&
        linkDescAt(html, index) === citationDesc(c)
    );
    return linked ? [] : [`${key} ${c.url}`];
  });
}

// キーと異なるページ・節に置かれた出典一覧（#745）。
function misplacedCitationLists(page: string, html: string): string[] {
  return [...htmlTags(html)].flatMap(({ attrs, sectionId }) => {
    const key = attrs.get("data-citation-key");
    return !key || key === `${page}:${sectionId}`
      ? []
      : [`${key} の掲載先: ${page}:${sectionId}`];
  });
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

const SPOILER_TERMS = [...PROPER_NOUN_TERMS, ...MISSION_TERMS];

function leakedTerms(html: string): string[] {
  const locked = lockedHtmlOf(html);
  return SPOILER_TERMS.filter((term) => locked.includes(term));
}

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

// ストーリー順の各項目の遷移先。章条件付きの項目は data-original-href を見る。
function storyLinks(html: string): string[] {
  return [...htmlTags(html)].flatMap(({ attrs }) =>
    attrs.get("class")?.split(/\s+/).includes("timeline-item")
      ? [attrs.get("data-original-href") ?? attrs.get("href") ?? ""]
      : []
  );
}

// ストーリー順の各項目の表示コードと遷移先の組。
function storyItems(html: string): { code?: string; href?: string }[] {
  return [...html.matchAll(/<!--[\s\S]*?-->|<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, attrs = ""]) => /\bclass="timeline-item["\s]/.test(attrs))
    .map(([, attrs, body]) => ({
      code: body.match(/class="tl-code"[^>]*>([^<]*)</)?.[1].trim(),
      href: (attrs.match(/\sdata-original-href="([^"]*)"/) ??
        attrs.match(/\shref="([^"]*)"/))?.[1],
    }));
}

// 「PHYSICS · PHASE 01」の遷移先は /physics/#phase01（#778）。
function storyCodeMismatches(html: string): string[] {
  return storyItems(html).flatMap(({ code, href }) => {
    const [, page, prefix, num] = code?.match(/^(\w+) · (\w+) (\d+)$/) ?? [];
    return page && href === `/${page}/#${prefix}${num}`.toLowerCase()
      ? []
      : [`${code}: ${href}`];
  });
}

describe("生成 HTML の検査対象ページ", () => {
  it("src/pages の通常ページと 404 が PAGES と一致する", () => {
    const files = readdirSync("src/pages", { recursive: true }).map(String);
    expect(pageListDiff(Object.keys(PAGES), files)).toEqual({
      onlyInActual: [],
      onlyInExpected: [],
    });
  });

  it("片側だけにあるページを差分として示す", () => {
    expect(
      pageListDiff(
        ["404", "index", "removed"],
        ["index.astro", "404.astro", "added.astro"]
      )
    ).toEqual({
      onlyInActual: ["/removed/"],
      onlyInExpected: ["/added/"],
    });
    expect(pageListDiff(["index"], ["index.astro", "404.astro"])).toEqual({
      onlyInActual: [],
      onlyInExpected: ["/404/"],
    });
  });
});

describe("生成 HTML のストーリー順リンク", () => {
  it("すべての遷移先アンカーがゲートの外に描画される", () => {
    const links = storyLinks(rendered.get("story") ?? "");
    expect(links.length).toBeGreaterThan(0);

    const broken = links.filter((link) => {
      const [, page, id] = link.match(/^\/(\w+)\/#(\w+)$/) ?? [];
      return !anchorsOf(rendered.get(page) ?? "").has(id);
    });
    expect(broken).toEqual([]);
  });

  it("各項目の表示コードと遷移先の節が一致する", () => {
    const html = rendered.get("story") ?? "";
    expect(storyItems(html).map(({ href }) => href)).toEqual(storyLinks(html));
    expect(storyCodeMismatches(html)).toEqual([]);
  });

  it.each([
    [
      "章条件なし",
      "href",
      "/physics/#phase01",
      "/physics/#phase02",
      [
        "PHYSICS · PHASE 01: /physics/#phase02",
        "PHYSICS · PHASE 02: /physics/#phase01",
      ],
    ],
    [
      "章条件付き",
      "data-original-href",
      "/chemistry/#chem03",
      "/math/#math01",
      [
        "CHEMISTRY · CHEM 03: /math/#math01",
        "MATH · MATH 01: /chemistry/#chem03",
      ],
    ],
  ])("%sの2項目の遷移先の入れ替えを検出する", (_, attr, a, b, expected) => {
    const html = rendered.get("story") ?? "";
    const broken = html
      .replace(`${attr}="${a}"`, "<!--swap-->")
      .replace(`${attr}="${b}"`, `${attr}="${a}"`)
      .replace("<!--swap-->", `${attr}="${b}"`);
    expect(broken).not.toBe(html);
    expect(storyCodeMismatches(broken)).toEqual(expected);
  });
});

// ページ内の #id と /ページ/#id のうち、遷移先のゲート外に id がないもの（#666）。
function brokenFragmentLinks(
  page: string,
  html: string,
  htmlOf: (page: string) => string
): string[] {
  return [...htmlTags(html)].flatMap(({ name, attrs }) => {
    if (name !== "a") return [];
    return [attrs.get("href"), attrs.get("data-original-href")].filter(
      (href): href is string => {
        // クエリは読み飛ばし、節 ID は照合する（#749）。
        const match = href?.match(/^(\/(?:(\w+)\/)?)?(?:\?[^#]*)?#(.*)$/);
        if (!match) return false;
        const [, path, dir, id] = match;
        const target = path ? (dir ?? "index") : page;
        return !anchorsOf(htmlOf(target)).has(id);
      }
    );
  });
}

// 本文スキップリンクの遷移先が main でなければ、その内容を返す。
function skipLinkProblems(html: string): string[] {
  const tags = [...htmlTags(html)];
  const href = tags
    .find(({ attrs }) => attrs.get("class")?.split(/\s+/).includes("skip-link"))
    ?.attrs.get("href");
  const mainId = tags.find(({ name }) => name === "main")?.attrs.get("id");
  return mainId && href === `#${mainId}`
    ? []
    : [`skip-link: ${href} / main: ${mainId}`];
}

describe("生成 HTML のアンカーリンク", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it.each(Object.keys(PAGES))(
    "%s の #id と /ページ/#id はすべて遷移先がゲートの外に描画される",
    (page) => {
      expect(brokenFragmentLinks(page, htmlOf(page), htmlOf)).toEqual([]);
    }
  );

  it.each(Object.keys(PAGES))(
    "%s の本文スキップリンクは main を指す",
    (page) => {
      expect(skipLinkProblems(htmlOf(page))).toEqual([]);
    }
  );

  it.each([
    ["#id", "#main-content", "#missing"],
    ["/ページ/#id", "/physics/#phase02", "/physics/#missing"],
  ])("%s 形式のリンク側の ID の誤りを検出する", (_, href, wrong) => {
    const html = htmlOf("physics");
    const broken = html.replace(`href="${href}"`, `href="${wrong}"`);
    expect(broken).not.toBe(html);
    expect(brokenFragmentLinks("physics", broken, htmlOf)).toEqual([wrong]);
  });

  it.each(["/physics/?x=1", "/?x=1", "?x=1"])(
    "クエリ付きリンク %s も節 ID を照合する",
    (base) => {
      const id = base === "/physics/?x=1" ? "phase01" : "main-content";
      const link = (hash: string) => `<a href="${base}#${hash}">a</a>`;
      expect(brokenFragmentLinks("physics", link(id), htmlOf)).toEqual([]);
      expect(
        brokenFragmentLinks("physics", link("missing999"), htmlOf)
      ).toEqual([`${base}#missing999`]);
    }
  );

  it("main 以外を指す本文スキップリンクを検出する", () => {
    const html = htmlOf("physics");
    const broken = html.replace('href="#main-content"', 'href="#phase02"');
    expect(broken).not.toBe(html);
    expect(skipLinkProblems(broken)).toEqual([
      "skip-link: #phase02 / main: main-content",
    ]);
  });
});

// 末尾スラッシュなしのページリンクは、本番の Workers で 307 を経由する（#591）。
// public/ のファイルへのリンク（拡張子あり）は対象外。
function slashlessLinks(html: string): string[] {
  return [...htmlTags(html)].flatMap(({ name, attrs }) => {
    if (name !== "a") return [];
    return [attrs.get("href"), attrs.get("data-original-href")].filter(
      (href): href is string => {
        if (!href?.startsWith("/")) return false;
        const path = href.split(/[?#]/)[0];
        return !path.endsWith("/") && !/\.\w+$/.test(path);
      }
    );
  });
}

// ルート相対のページリンクのうち、公開ページに無いパスを指すもの（#670）。
// クエリとフラグメントは除いて照合し、外部 URL と public/ のファイル（拡張子あり）は対象外。
function missingPageLinks(page: string, html: string): string[] {
  const files = readdirSync("src/pages", { recursive: true }).map(String);
  const paths = new Set(pagePathsFromFiles(files));
  return [...htmlTags(html)].flatMap(({ name, attrs }) => {
    if (name !== "a") return [];
    return [attrs.get("href"), attrs.get("data-original-href")].flatMap(
      (href) => {
        if (!href?.startsWith("/") || href.startsWith("//")) return [];
        const path = href.split(/[?#]/)[0];
        return paths.has(path) || /\.\w+$/.test(path)
          ? []
          : [`${page}: ${href}`];
      }
    );
  });
}

describe("生成 HTML の内部リンク", () => {
  it.each(Object.keys(PAGES))(
    "%s のページへのリンクはすべて公開ページを指す",
    (page) => {
      expect(missingPageLinks(page, rendered.get(page) ?? "")).toEqual([]);
    }
  );

  it("404 の教科カードの遷移先の誤りを、リンク元とパス付きで検出する", () => {
    const html = rendered.get("404") ?? "";
    // ナビにも同じ href があるので、カードのタグを指定して差し替える。
    const broken = html.replace(
      'href="/physics/" class="subject-card"',
      'href="/physcis/" class="subject-card"'
    );
    expect(broken).not.toBe(html);
    expect(missingPageLinks("404", broken)).toEqual(["404: /physcis/"]);
  });

  it("クエリ・フラグメント・外部 URL・静的ファイルは誤検出しない", () => {
    expect(
      missingPageLinks(
        "p",
        '<a href="/?x=1">a</a><a href="/notes/#n">b</a><a href="/favicon.svg">c</a><a href="//example.com/x">d</a><a href="https://example.com/y">e</a><template><a data-original-href="/nowhere/?q#f">f</a></template>'
      )
    ).toEqual(["p: /nowhere/?q#f"]);
  });

  it.each(Object.keys(PAGES))(
    "%s のページへのリンクはすべて末尾スラッシュ付き",
    (page) => {
      expect(slashlessLinks(rendered.get(page) ?? "")).toEqual([]);
    }
  );

  it("末尾スラッシュなしのリンクを検出する", () => {
    expect(
      slashlessLinks(
        '<a href="/physics">a</a><template><a href="/math#math01">b</a></template><a data-original-href="/biology?x=1">c</a><a href="/">d</a><a href="/notes/#n">e</a><a href="/favicon.svg">f</a><a href="https://example.com/x">g</a>'
      )
    ).toEqual(["/physics", "/math#math01", "/biology?x=1"]);
  });
});

// 初期HTMLの共通ナビは、JavaScript の更新前から現在地を示す（#731）。
// active と aria-current の付くリンクを別々に集め、片方の欠落も検出する。
function navStateProblems(page: string, html: string): string[] {
  const links = [...htmlTags(html)].filter(
    ({ name, attrs }) => name === "a" && attrs.has("data-nav-link")
  );
  const hrefOf = page === "index" ? "/" : `/${page}/`;
  const expected = page === "404" ? [] : [hrefOf];
  const actual = {
    active: links
      .filter(({ attrs }) =>
        attrs.get("class")?.split(/\s+/).includes("active")
      )
      .map(({ attrs }) => attrs.get("href")),
    "aria-current": links
      .filter(({ attrs }) => attrs.has("aria-current"))
      .map(({ attrs }) =>
        attrs.get("aria-current") === "page"
          ? attrs.get("href")
          : `${attrs.get("href")}=${attrs.get("aria-current")}`
      ),
  };
  const problems = Object.entries(actual).flatMap(([key, hrefs]) =>
    hrefs.join() === expected.join()
      ? []
      : [`${key}: ${hrefs.join(", ") || "なし"}`]
  );
  return links.length === 7
    ? problems
    : [`ナビのリンクが ${links.length} 件`, ...problems];
}

describe("生成 HTML の共通ナビの現在地", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it.each(Object.keys(PAGES))(
    "%s は現在地のリンクだけに active と aria-current=page を持つ(404 は0件)",
    (page) => {
      expect(navStateProblems(page, htmlOf(page))).toEqual([]);
    }
  );

  const CURRENT =
    'href="/physics/" class="nav-link active" data-nav-link aria-current="page"';
  const PLAIN = 'href="/physics/" class="nav-link" data-nav-link';
  const OTHER = 'href="/math/" class="nav-link" data-nav-link';
  const OTHER_CURRENT =
    'href="/math/" class="nav-link active" data-nav-link aria-current="page"';

  it.each([
    [
      "別リンクへの付け替え",
      [
        [CURRENT, PLAIN],
        [OTHER, OTHER_CURRENT],
      ],
      ["active: /math/", "aria-current: /math/"],
    ],
    [
      "重複",
      [[OTHER, OTHER_CURRENT]],
      ["active: /physics/, /math/", "aria-current: /physics/, /math/"],
    ],
    [
      "active の欠落",
      [[CURRENT, CURRENT.replace(" active", "")]],
      ["active: なし"],
    ],
    [
      "aria-current の欠落",
      [[CURRENT, CURRENT.replace(' aria-current="page"', "")]],
      ["aria-current: なし"],
    ],
  ])("%sを検出する", (_, replacements, problems) => {
    let broken = htmlOf("physics");
    for (const [from, to] of replacements) {
      expect(broken).toContain(from);
      broken = broken.replace(from, to);
    }
    expect(navStateProblems("physics", broken)).toEqual(problems);
  });

  it("404 に付いた現在地を検出する", () => {
    const html = htmlOf("404");
    expect(html).toContain(PLAIN);
    expect(navStateProblems("404", html.replace(PLAIN, CURRENT))).toEqual([
      "active: /physics/",
      "aria-current: /physics/",
    ]);
  });
});

// 共通ナビは手書きなので、表示名と遷移先の組を照合する（#787）。
// 重複は残し、並び順は問わない。
const NAV_LINKS = [
  "HAIL MARY /",
  "ストーリー順 /story/",
  "余談 /notes/",
  "化学 /chemistry/",
  "数学 /math/",
  "物理 /physics/",
  "生物 /biology/",
];

function navLinks(html: string): string[] {
  // コメントアウトされたリンクは描画されないので、コメントごと読み飛ばす。
  return [...html.matchAll(/<!--[\s\S]*?-->|<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, attrs = ""]) => /\sdata-nav-link(?=[\s=]|$)/.test(attrs))
    .map(([, attrs, body]) => {
      const href = attrs.match(/\shref="([^"]*)"/)?.[1];
      return `${body.trim()} ${href}`;
    })
    .sort();
}

describe("生成 HTML の共通ナビの表示名", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it.each(Object.keys(PAGES))(
    "%s は各表示名と遷移先の組を1件ずつ持つ",
    (page) => {
      expect(navLinks(htmlOf(page))).toEqual(NAV_LINKS);
    }
  );

  it("物理と化学の表示名だけの交換を検出する", () => {
    const html = htmlOf("physics");
    const broken = html
      .replace(">物理</a>", "><!--swap--></a>")
      .replace(">化学</a>", ">物理</a>")
      .replace("<!--swap-->", "化学");
    expect(broken).not.toBe(html);
    expect(navLinks(broken)).toEqual(
      [
        ...NAV_LINKS.filter((link) => !/^(物理|化学) /.test(link)),
        "化学 /physics/",
        "物理 /chemistry/",
      ].sort()
    );
  });

  it("リンク1件の欠落を検出する", () => {
    const html = htmlOf("physics");
    const broken = html.replace(/<a\b[^>]*>余談<\/a>/, "");
    expect(broken).not.toBe(html);
    expect(navLinks(broken)).toEqual(
      NAV_LINKS.filter((link) => link !== "余談 /notes/")
    );
  });
});

describe("生成 HTML の出典一覧", () => {
  it("citations.ts の全出典の URL・タイトル・説明欄が対応する節の一覧にリンクとして描画される", () => {
    expect(missingCitationLinks((page) => rendered.get(page) ?? "")).toEqual(
      []
    );
  });

  const phase01 = ["nist-gravity-constant", "newton-principia-archive"].map(
    (id) => citations.find((c) => c.id === id) as Citation
  );
  const withPhysics = (broken: string) => (page: string) =>
    page === "physics" ? broken : (rendered.get(page) ?? "");

  it("同じ一覧の2件の URL だけが入れ替われば検出する", () => {
    const physics = rendered.get("physics") ?? "";
    const [a, b] = phase01.map(({ url }) => `href="${url}"`);
    const broken = physics
      .replace(a, "<!--swap-->")
      .replace(b, () => a)
      .replace("<!--swap-->", () => b);
    expect(broken).not.toBe(physics);
    expect(missingCitationLinks(withPhysics(broken))).toEqual(
      phase01.map(({ url }) => `physics:phase01 ${url}`)
    );
  });

  it("タイトルが欠ければ検出する", () => {
    const physics = rendered.get("physics") ?? "";
    const [{ title, url }] = phase01;
    const broken = physics.replace(`>${title}</span>`, "></span>");
    expect(broken).not.toBe(physics);
    expect(missingCitationLinks(withPhysics(broken))).toEqual([
      `physics:phase01 ${url}`,
    ]);
  });

  it("同じ一覧の2件の説明欄だけが入れ替われば検出する", () => {
    const physics = rendered.get("physics") ?? "";
    const [a, b] = phase01.map(({ title }) => {
      const after = physics.slice(physics.indexOf(`>${title}</span>`));
      return (
        after.match(/<span\b[^>]*\bclass="link-desc"[\s\S]*?<\/span>/)?.[0] ??
        ""
      );
    });
    const broken = physics
      .replace(a, "<!--swap-->")
      .replace(b, () => a)
      .replace("<!--swap-->", () => b);
    expect(broken).not.toBe(physics);
    expect(missingCitationLinks(withPhysics(broken))).toEqual(
      phase01.map(({ url }) => `physics:phase01 ${url}`)
    );
  });

  it.each([
    ["著者", (c: Citation) => c.authors ?? ""],
    ["年", (c: Citation) => ` · ${c.year}`],
    ["注記", (c: Citation) => c.note ?? ""],
  ])("1件の%sが欠ければ検出する", (_, part) => {
    const physics = rendered.get("physics") ?? "";
    const target = phase01[1];
    const start = physics.indexOf(`>${target.title}</span>`);
    const broken =
      physics.slice(0, start) + physics.slice(start).replace(part(target), "");
    expect(broken).not.toBe(physics);
    expect(missingCitationLinks(withPhysics(broken))).toEqual([
      `physics:phase01 ${target.url}`,
    ]);
  });

  it("年なしの資料は、文字参照を戻し、改行を無視して比較する", () => {
    const citation: Citation = {
      id: "ref",
      page: "physics",
      phaseId: "phase01",
      title: `R&D "x"`,
      authors: "A & B",
      url: "https://example.com/?a=1&b=2",
      type: "paper",
      note: "<注記>",
    };
    const html =
      '<div data-citation-key="physics:phase01"><a href="https://example.com/?a=1&#38;b=2"><span class="link-title">R&#38;D &#34;x&#34;</span><span class="link-desc">\n  A &#38; B\n  <br>&lt;注記&gt;\n</span></a></div>';
    expect(missingCitationLinks(() => html, [citation])).toEqual([]);
  });

  it("一覧の目印が残っていても、リンクが1件欠ければ検出する", () => {
    const target = citations.find((c) => c.id === "newton-principia-archive");
    const physics = rendered.get("physics") ?? "";
    const broken = physics.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, (link) =>
      link.includes(`href="${target?.url}"`) ? "" : link
    );
    expect(citationKeysOf(broken).has("physics:phase01")).toBe(true);
    expect(
      missingCitationLinks((page) =>
        page === "physics" ? broken : (rendered.get(page) ?? "")
      )
    ).toEqual([`physics:phase01 ${target?.url}`]);
  });

  it.each(Object.keys(PAGES))(
    "%s の各一覧は、キーが示す節の中にある",
    (page) => {
      expect(misplacedCitationLists(page, rendered.get(page) ?? "")).toEqual(
        []
      );
    }
  );

  it("2つの一覧がキーとリンクごと入れ替われば検出する", () => {
    const physics = rendered.get("physics") ?? "";
    const [first, second] = ["phase01", "phase02"].map(
      (id) =>
        physics.match(
          new RegExp(
            `<div\\b[^>]*\\bdata-citation-key="physics:${id}"[\\s\\S]*?</div>\\s*</div>`
          )
        )?.[0] ?? ""
    );
    expect(first).not.toBe("");
    expect(second).not.toBe("");
    const broken = physics
      .replace(first, "<!--swap-->")
      .replace(second, () => first)
      .replace("<!--swap-->", () => second);
    expect(misplacedCitationLists("physics", broken)).toEqual([
      "physics:phase02 の掲載先: physics:phase01",
      "physics:phase01 の掲載先: physics:phase02",
    ]);
  });
});

// 参照属性の有無によらず全図を列挙し、図ごとに自身の空でない説明段落を
// 参照しているかを調べる（#727）。template 内の図も含む。
function diagramsOf(html: string): { id?: string; problem?: string }[] {
  // 先読みで閉じタグまでを取り、同じ figure 内の2個目以降の svg も列挙する。
  const blocks = [
    ...html.matchAll(
      /<svg\b[^>]*\bclass="science-diagram-svg\b(?=([\s\S]*?<\/figure>))/g
    ),
  ].map(([start, rest]) => start + rest);
  return blocks.map((block, i) => {
    const ref = block.match(/^<svg\b[^>]*\saria-describedby="([^"]*)"/)?.[1];
    const [, id, text] =
      block.match(
        /<p\b(?=[^>]*\bclass="science-diagram-caption\b)(?=[^>]*\sid="([^"]*)")[^>]*>([\s\S]*?)<\/p>/
      ) ?? [];
    return ref && ref === id && text.trim()
      ? { id }
      : { problem: `図${i}: aria-describedby=${ref} 説明段落=${id}` };
  });
}

const diagramProblems = (html: string) =>
  diagramsOf(html).flatMap(({ problem }) => problem ?? []);

// 科学図のキャプション id は再ビルドで変わらないようにする（#583）。
describe("生成 HTML の科学図のキャプション", () => {
  const captionIds = (html: string) => diagramsOf(html).map(({ id }) => id);

  it.each([
    ["physics", 5],
    ["math", 1],
    ["biology", 1],
    ["chemistry", 1],
  ] as const)(
    "%s の各図は自身のキャプションを一意な id で参照し、再描画でも変わらない",
    async (page, count) => {
      const html = rendered.get(page) ?? "";
      const ids = captionIds(html);
      expect(diagramProblems(html)).toEqual([]);
      expect(ids.length).toBe(count);
      expect(new Set(ids).size).toBe(count);

      const container = await AstroContainer.create({
        astroConfig: { site: "https://example.com" },
      });
      const again = await container.renderToString(PAGES[page]);
      expect(captionIds(again)).toEqual(ids);
    }
  );

  it("1図の参照属性と説明段落が同時に消えれば検出する", () => {
    const html = rendered.get("physics") ?? "";
    const [{ id }] = diagramsOf(html);
    const broken = html
      .replace(` aria-describedby="${id}"`, "")
      .replace(new RegExp(`<p\\b[^>]*\\sid="${id}"[^>]*>[\\s\\S]*?</p>`), "");
    expect(broken).not.toContain(`"${id}"`);
    expect(diagramProblems(broken)).toEqual([
      "図0: aria-describedby=undefined 説明段落=undefined",
    ]);
  });

  it("同じ figure 内の2個目の svg も検査する", () => {
    const html = rendered.get("math") ?? "";
    const broken = html.replace(
      /<svg\b[^>]*\bclass="science-diagram-svg\b[\s\S]*?<\/svg>/,
      '$&<svg class="science-diagram-svg" aria-describedby="missing"></svg>'
    );
    expect(broken).not.toBe(html);
    expect(diagramProblems(broken)).toEqual([
      expect.stringContaining("図1: aria-describedby=missing "),
    ]);
  });

  it("空の説明段落を検出する", () => {
    const html = rendered.get("math") ?? "";
    const broken = html.replace(
      /(<p\b[^>]*class="science-diagram-caption\b[^>]*>)[\s\S]*?<\/p>/,
      "$1 </p>"
    );
    expect(broken).not.toBe(html);
    expect(diagramProblems(broken)).toHaveLength(1);
  });
});

// alt の有無は axe が見るが、内容が画像と合っているかは見ないため固定する（#564, #803）。
describe("生成 HTML の hero 画像の代替テキスト", () => {
  it.each([
    ["math", "ma04-growth", "X 線などで観測した太陽の合成画像"],
    ["math", "ma03-orbits", "太陽と 8 つの惑星の大きさを並べた図"],
    ["chemistry", "ch03-air", "打ち上がるロケット"],
    ["biology", "bi02-brain", "らせん状に並ぶ青と紫の板の抽象画像"],
    ["physics", "ph05-waves", "DJ 機材を操作する手"],
    [
      "chemistry",
      "ch01-elements",
      "ピペットで小さなチューブに液体を分注する様子",
    ],
    ["chemistry", "ch02-spectrum", "虹色がにじむグラデーション"],
    ["biology", "bi03-evolution", "日の差す海中のサンゴと小魚の群れ"],
    ["math", "ma01-prime", "緑の文字が縦に並んで流れる画面"],
    ["physics", "ph02-pendulum", "数式やグラフ、幾何の図が並ぶ黒い背景"],
  ])("%s の %s は画像の内容を説明する", (page, file, alt) => {
    const alts = [...htmlTags(rendered.get(page) ?? "")]
      .filter(
        ({ name, attrs }) => name === "img" && attrs.get("src")?.includes(file)
      )
      .map(({ attrs }) => attrs.get("alt"));
    expect(alts).toEqual([alt]);
  });
});

// 先頭の hero 画像だけを優先して読み込み、後続は遅延させる（#29, #687）。
// ゲート内（template 内）の画像も、ページ内の出現順で数える。
function heroLoadingProblems(html: string): string[] {
  const heroes = [...htmlTags(html)].filter(
    ({ name, attrs }) =>
      name === "img" && attrs.get("class")?.split(/\s+/).includes("phase-hero")
  );
  if (heroes.length === 0) return ["hero 画像がない"];
  return heroes.flatMap(({ attrs }, i) => {
    const loading = attrs.get("loading");
    const priority = attrs.get("fetchpriority");
    const ok =
      i === 0
        ? loading === "eager" && priority === "high"
        : loading === "lazy" && priority !== "high";
    return ok ? [] : [`${i}: loading=${loading} fetchpriority=${priority}`];
  });
}

describe("生成 HTML の hero 画像の読み込み優先度", () => {
  it.each(["physics", "chemistry", "biology", "math"])(
    "%s は先頭だけ eager・fetchpriority=high で、後続は lazy",
    (page) => {
      expect(heroLoadingProblems(rendered.get(page) ?? "")).toEqual([]);
    }
  );

  it("先頭の fetchpriority=high の欠落を検出する", () => {
    const html = rendered.get("physics") ?? "";
    const broken = html.replace(' fetchpriority="high"', "");
    expect(broken).not.toBe(html);
    expect(heroLoadingProblems(broken)).toEqual([
      "0: loading=eager fetchpriority=undefined",
    ]);
  });

  it("後続の eager 化を検出する", () => {
    const html = rendered.get("physics") ?? "";
    const broken = html.replace('loading="lazy"', 'loading="eager"');
    expect(broken).not.toBe(html);
    expect(heroLoadingProblems(broken)).toEqual([
      expect.stringMatching(/^1: loading=eager /),
    ]);
  });

  it("後続の fetchpriority=high を検出する", () => {
    const html = rendered.get("physics") ?? "";
    const broken = html.replace(
      'loading="lazy"',
      'loading="lazy" fetchpriority="high"'
    );
    expect(broken).not.toBe(html);
    expect(heroLoadingProblems(broken)).toEqual([
      "1: loading=lazy fetchpriority=high",
    ]);
  });
});

// ソース検査（spoiler-gate.test.ts）は教科ページだけなので、共通レイアウトや
// コンポーネントを含む描画結果を全ページ分検査する（#562）。
describe("生成 HTML の固有名詞と任務の経緯のネタバレ露出", () => {
  it.each(Object.keys(PAGES))(
    "%s は解放前に読める本文・属性値に固有名詞と任務の経緯を含まない",
    (page) => {
      const html = rendered.get(page) ?? "";
      expect(lockedHtmlOf(html)).toContain("</html>");
      expect(leakedTerms(html)).toEqual([]);
    }
  );

  it.each(MISSION_TERMS)(
    "ゲート外の本文と属性値にある「%s」を検出し、template 内だけなら許容する",
    (term) => {
      expect(leakedTerms(`<p>${term}</p>`)).toEqual([term]);
      expect(leakedTerms(`<p title="${term}">a</p>`)).toEqual([term]);
      expect(
        leakedTerms(`<template><p title="${term}">${term}</p></template>`)
      ).toEqual([]);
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

// 共有カードの画像参照と public/ の実ファイルを照合する（#665）。
const SHARE_IMAGE = {
  url: "https://example.com/og-image.png",
  type: "image/png",
  width: 1200,
  height: 630,
};

async function shareImageProblems(
  html: string,
  readImage: (path: string) => string | Buffer = (path) => `public${path}`
): Promise<string[]> {
  // head 内で template の外にあるタグだけを、重複も落とさず集める（#696）。
  const metas = new Map<string, string[]>();
  let inHead = false;
  for (const { name, attrs, inTemplate } of htmlTags(html)) {
    if (name === "head") inHead = true;
    if (name === "body") inHead = false;
    const key = attrs.get("property") ?? attrs.get("name");
    if (inHead && !inTemplate && name === "meta" && key) {
      metas.set(key, [...(metas.get(key) ?? []), attrs.get("content") ?? ""]);
    }
  }

  const problems = Object.entries({
    "og:image": SHARE_IMAGE.url,
    "og:image:type": SHARE_IMAGE.type,
    "og:image:width": String(SHARE_IMAGE.width),
    "og:image:height": String(SHARE_IMAGE.height),
    "twitter:card": "summary_large_image",
    "twitter:image": SHARE_IMAGE.url,
  }).flatMap(([key, expected]) => {
    const values = metas.get(key) ?? [];
    return values.length === 1 && values[0] === expected
      ? []
      : [`${key}: ${values.join(", ") || "なし"}`];
  });

  // 代替テキストは文言を固定せず、各1件・空白以外・両者一致を求める（#744）。
  const alts = ["og:image:alt", "twitter:image:alt"].map((key) => {
    const values = metas.get(key) ?? [];
    const ok = values.length === 1 && values[0].trim() !== "";
    if (!ok) {
      const found = values.map((value) => JSON.stringify(value)).join(", ");
      problems.push(`${key}: ${found || "なし"}`);
    }
    return ok ? values[0] : undefined;
  });
  if (alts.every((alt) => alt !== undefined) && alts[0] !== alts[1]) {
    problems.push("og:image:alt と twitter:image:alt が不一致");
  }

  const images = ["og:image", "twitter:image"].flatMap((key) =>
    (metas.get(key) ?? []).map((url) => [key, url])
  );
  for (const [key, url] of images) {
    // 解析できない URL も例外にせず、問題として残す。
    const path = URL.canParse(url) ? new URL(url).pathname : undefined;
    if (path === undefined) {
      problems.push(`${key} の URL を解析できない: ${url}`);
      continue;
    }
    try {
      const { format, width, height } = await sharp(readImage(path)).metadata();
      const actual = `${format} ${width}x${height}`;
      if (actual !== `png ${SHARE_IMAGE.width}x${SHARE_IMAGE.height}`) {
        problems.push(`${key} の実ファイル: ${actual}`);
      }
    } catch {
      problems.push(`${key} の実ファイルを読めない: ${path}`);
    }
  }
  return problems;
}

describe("生成 HTML の共有カード画像", () => {
  it.each(Object.keys(PAGES).filter((page) => page !== "404"))(
    "%s の画像参照とカード種別が public の実ファイルと一致する",
    async (page) => {
      expect(await shareImageProblems(rendered.get(page) ?? "")).toEqual([]);
    }
  );

  it("参照先の不一致とファイル欠落を検出する", async () => {
    const html = rendered.get("physics") ?? "";
    const broken = html.replaceAll("/og-image.png", "/missing.png");
    expect(broken).not.toBe(html);
    expect(await shareImageProblems(broken)).toEqual([
      "og:image: https://example.com/missing.png",
      "twitter:image: https://example.com/missing.png",
      "og:image の実ファイルを読めない: /missing.png",
      "twitter:image の実ファイルを読めない: /missing.png",
    ]);
  });

  it("正しいタグの前に追加した誤った og:image を検出する", async () => {
    const html = rendered.get("physics") ?? "";
    const broken = html.replace(
      "<head>",
      '<head><meta property="og:image" content="https://example.com/wrong.png">'
    );
    expect(broken).not.toBe(html);
    expect(await shareImageProblems(broken)).toEqual([
      "og:image: https://example.com/wrong.png, https://example.com/og-image.png",
      "og:image の実ファイルを読めない: /wrong.png",
    ]);
  });

  it("twitter:image が template 内だけにあれば検出する", async () => {
    const html = rendered.get("physics") ?? "";
    const broken = html.replace(
      /<meta\b[^>]*="twitter:image"[^>]*>/,
      "<template>$&</template>"
    );
    expect(broken).not.toBe(html);
    expect(await shareImageProblems(broken)).toEqual(["twitter:image: なし"]);
  });

  const altTag = (key: string) =>
    new RegExp(`<meta\\b[^>]*="${key}"[^>]*>`, "g");

  it.each([
    [
      "片方の欠落",
      (html: string) => html.replace(altTag("twitter:image:alt"), ""),
      [/^twitter:image:alt: なし$/],
    ],
    [
      "両方の空欄",
      (html: string) =>
        html.replace(/<meta\b[^>]*="(?:og|twitter):image:alt"[^>]*>/g, (tag) =>
          tag.replace(/content="[^"]*"/, 'content=" "')
        ),
      [/^og:image:alt: " "$/, /^twitter:image:alt: " "$/],
    ],
    [
      "片方の文言変更",
      (html: string) =>
        html.replace(altTag("twitter:image:alt"), (tag) =>
          tag.replace('content="', 'content="別の')
        ),
      [/^og:image:alt と twitter:image:alt が不一致$/],
    ],
    [
      "重複",
      (html: string) => html.replace(altTag("og:image:alt"), "$&$&"),
      [/^og:image:alt: ".+", ".+"$/],
    ],
  ])("代替テキストの%sを検出する", async (_, mutate, expected) => {
    const html = rendered.get("physics") ?? "";
    const broken = mutate(html);
    expect(broken).not.toBe(html);
    expect(await shareImageProblems(broken)).toEqual(
      expected.map((pattern) => expect.stringMatching(pattern))
    );
  });

  it.each([
    ["寸法", { width: 1200, height: 600 }, "png", "png 1200x600"],
    ["形式", { width: 1200, height: 630 }, "jpeg", "jpeg 1200x630"],
  ] as const)(
    "実ファイルの%s違いを検出する",
    async (_, size, format, actual) => {
      const image = await sharp({
        create: { ...size, channels: 3, background: "black" },
      })
        .toFormat(format)
        .toBuffer();
      const html = rendered.get("physics") ?? "";
      expect(await shareImageProblems(html, () => image)).toEqual([
        `og:image の実ファイル: ${actual}`,
        `twitter:image の実ファイル: ${actual}`,
      ]);
    }
  );
});

// 404 は検索に載せず、通常ページだけを学習リソースとして出す（#633）。
function robotsOf(html: string): string[] {
  return [...html.matchAll(/<meta\b[^>]*>/g)].flatMap(([tag]) => {
    const name = tag.match(/\bname="([^"]*)"/)?.[1];
    const content = tag.match(/\bcontent="([^"]*)"/)?.[1];
    return name === "robots" && content !== undefined ? [content] : [];
  });
}

function graphOf(html: string) {
  const json = html.match(
    /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/
  )?.[1];
  const graph: {
    "@type"?: string | string[];
    "@id"?: string;
    url?: string;
    isPartOf?: { "@id"?: string };
    name?: string;
    description?: string;
  }[] = JSON.parse(json ?? "{}")["@graph"];
  return graph;
}

function webPageOf(html: string) {
  return graphOf(html).find((node) => node["@id"]?.endsWith("#webpage"));
}

// WebSite は1件で、WebPage の isPartOf がそれを指す（#799）。
function siteGraphProblems(html: string): string[] {
  const siteId = "https://example.com/#website";
  const sites = graphOf(html).filter((node) => node["@type"] === "WebSite");
  const partOf = webPageOf(html)?.isPartOf?.["@id"];
  return [
    ...(sites.length === 1 ? [] : [`WebSite が ${sites.length} 件`]),
    ...sites.flatMap((site) => [
      ...(site.url === "https://example.com/" ? [] : [`url: ${site.url}`]),
      ...(site["@id"] === siteId ? [] : [`@id: ${site["@id"]}`]),
    ]),
    ...(partOf === siteId ? [] : [`isPartOf: ${partOf}`]),
  ];
}

function webPageTypesOf(html: string): string[] {
  return [webPageOf(html)?.["@type"] ?? []].flat();
}

describe("生成 HTML の検索向けメタ情報", () => {
  it("404 は noindex, follow で、ページ型は WebPage だけ", () => {
    const html = rendered.get("404") ?? "";
    expect(robotsOf(html)).toEqual(["noindex, follow"]);
    expect(webPageTypesOf(html)).toEqual(["WebPage"]);
    expect(html).not.toContain("LearningResource");
  });

  it.each(Object.keys(PAGES).filter((page) => page !== "404"))(
    "%s は noindex を出さず、WebPage と LearningResource の型を持つ",
    (page) => {
      const html = rendered.get(page) ?? "";
      expect(robotsOf(html)).toEqual([]);
      expect(webPageTypesOf(html)).toEqual(["WebPage", "LearningResource"]);
    }
  );

  it("noindex の外れた 404 と noindex の付いた通常ページを検出する", () => {
    const notFound = rendered.get("404") ?? "";
    const normal = rendered.get("physics") ?? "";
    const noindexTag = '<meta name="robots" content="noindex, follow">';
    expect(notFound).toContain(noindexTag);

    expect(robotsOf(notFound.replace(noindexTag, ""))).not.toEqual([
      "noindex, follow",
    ]);
    expect(
      robotsOf(normal.replace("</head>", `${noindexTag}</head>`))
    ).not.toEqual([]);
    const single = '"@type":"WebPage"';
    const both = '"@type":["WebPage","LearningResource"]';
    expect(notFound).toContain(single);
    expect(normal).toContain(both);
    expect(webPageTypesOf(notFound.replace(single, both))).not.toEqual([
      "WebPage",
    ]);
    expect(webPageTypesOf(normal.replace(both, single))).not.toEqual([
      "WebPage",
      "LearningResource",
    ]);
  });

  it.each(Object.keys(PAGES).filter((page) => page !== "404"))(
    "%s の WebPage.isPartOf はサイトの WebSite を指す",
    (page) => {
      expect(siteGraphProblems(rendered.get(page) ?? "")).toEqual([]);
    }
  );

  it("WebSite の欠落と isPartOf の参照切れを検出する", () => {
    const html = rendered.get("physics") ?? "";
    const website = /\{"@type":"WebSite",[^{}]*\},/;
    const partOf = '"isPartOf":{"@id":"https://example.com/#website"}';
    expect(html).toMatch(website);
    expect(html).toContain(partOf);

    expect(siteGraphProblems(html.replace(website, ""))).toEqual([
      "WebSite が 0 件",
    ]);
    expect(
      siteGraphProblems(
        html.replace(partOf, '"isPartOf":{"@id":"https://example.com/#other"}')
      )
    ).toEqual(["isPartOf: https://example.com/#other"]);
  });
});

// 公開ページの固有の説明文と、検索・共有用の4出力を照合する（#695）。
// トップの指定文は BaseLayout の既定文と同じなので、指定の有無はソースで見る。
function declaredDescription(source: string): string | undefined {
  for (const { name, attrs } of renderedTags(source)) {
    if (name === "BaseLayout") return attrOf(attrs, "description");
  }
}

// 属性値と本文の文字参照を1回だけ戻す（Astro は & を &#38; などにする）。
const ENTITIES: Record<string, string> = {
  "&#38;": "&",
  "&amp;": "&",
  "&#34;": '"',
  "&quot;": '"',
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">",
};
const decodeText = (value: string) =>
  value.replace(/&(?:#\d+|\w+);/g, (ref) => ENTITIES[ref] ?? ref);

function descriptionProblems(
  declared: Map<string, string | undefined>,
  htmlOf: (page: string) => string
): string[] {
  const seen = new Map<string, string>();
  return [...declared].flatMap(([page, expected]) => {
    if (!expected?.trim()) return [`${page}: 説明文の指定がない`];
    const problems: string[] = [];
    const other = seen.get(expected);
    if (other) problems.push(`${page}: ${other} と説明文が重複`);
    seen.set(expected, page);

    const html = htmlOf(page);
    const metas = [...htmlTags(html)].filter(
      ({ name, inTemplate }) => name === "meta" && !inTemplate
    );
    const outputs: Record<string, (string | undefined)[]> = {
      "JSON-LD": [webPageOf(html)?.description],
    };
    for (const key of [
      "description",
      "og:description",
      "twitter:description",
    ]) {
      outputs[key] = metas
        .filter(
          ({ attrs }) => (attrs.get("property") ?? attrs.get("name")) === key
        )
        .map(({ attrs }) => decodeText(attrs.get("content") ?? ""));
    }
    for (const [key, values] of Object.entries(outputs)) {
      if (values.length !== 1 || values[0] !== expected) {
        problems.push(`${page} ${key}: 指定文と一致しない`);
      }
    }
    return problems;
  });
}

describe("生成 HTML のページ固有の説明文", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";
  const declared = () =>
    new Map(
      Object.keys(PAGES)
        .filter((page) => page !== "404")
        .map((page) => [
          page,
          declaredDescription(readFileSync(`src/pages/${page}.astro`, "utf-8")),
        ])
    );

  it("公開ページの指定文は相互に異なり、4出力がその指定文に一致する", () => {
    expect(declared().size).toBe(7);
    expect(descriptionProblems(declared(), htmlOf)).toEqual([]);
  });

  it("指定の欠落を検出する", () => {
    expect(declaredDescription('<BaseLayout section="x">a</BaseLayout>')).toBe(
      undefined
    );
    for (const blank of [undefined, " "]) {
      expect(
        descriptionProblems(declared().set("index", blank), htmlOf)
      ).toEqual(["index: 説明文の指定がない"]);
    }
  });

  it("属性値の文字参照は戻してから比較する", () => {
    const meta = ["description", "og:description", "twitter:description"]
      .map((key) => `<meta name="${key}" content="R&#38;D">`)
      .join("");
    const json =
      '<script type="application/ld+json">{"@graph":[{"@id":"#webpage","description":"R&D"}]}</script>';
    expect(
      descriptionProblems(new Map([["p", "R&D"]]), () => meta + json)
    ).toEqual([]);
  });

  it("別ページとの重複を検出する", () => {
    const pages = declared();
    pages.set("physics", pages.get("math"));
    expect(
      descriptionProblems(pages, (page) =>
        htmlOf(page === "physics" ? "math" : page)
      )
    ).toEqual(["physics: math と説明文が重複"]);
  });

  it.each(["og:description", "twitter:description"])(
    "%s だけの不一致を検出する",
    (key) => {
      const physics = htmlOf("physics");
      const broken = physics.replace(
        new RegExp(`(="${key}" content=")[^"]*`),
        "$1別の説明"
      );
      expect(broken).not.toBe(physics);
      expect(
        descriptionProblems(declared(), (page) =>
          page === "physics" ? broken : htmlOf(page)
        )
      ).toEqual([`physics ${key}: 指定文と一致しない`]);
    }
  );
});

// 公開ページの文書タイトルが固有で、共有用の3出力がそれに一致することを照合する（#728）。
// section の指定漏れは4出力が揃ってトップと同名になるため、重複でも検出する。
function titleProblems(
  pages: string[],
  htmlOf: (page: string) => string
): string[] {
  const seen = new Map<string, string>();
  return pages.flatMap((page) => {
    const html = htmlOf(page);
    // 本文の SVG にも <title> があり得るので、head だけを見る。
    const head = html.slice(0, html.indexOf("</head>"));
    const titles = [...head.matchAll(/<title>([\s\S]*?)<\/title>/g)].map(
      ([, text]) => decodeText(text)
    );
    const [title] = titles;
    if (titles.length !== 1 || !title.trim()) {
      return [`${page}: 文書タイトルが1件ではないか空`];
    }
    const problems: string[] = [];
    const other = seen.get(title);
    if (other) problems.push(`${page}: ${other} とタイトルが重複`);
    seen.set(title, page);

    const metas = [...htmlTags(html)].filter(
      ({ name, inTemplate }) => name === "meta" && !inTemplate
    );
    const outputs: Record<string, (string | undefined)[]> = {
      "JSON-LD": [webPageOf(html)?.name],
    };
    for (const key of ["og:title", "twitter:title"]) {
      outputs[key] = metas
        .filter(
          ({ attrs }) => (attrs.get("property") ?? attrs.get("name")) === key
        )
        .map(({ attrs }) => decodeText(attrs.get("content") ?? ""));
    }
    for (const [key, values] of Object.entries(outputs)) {
      if (values.length !== 1 || values[0] !== title) {
        problems.push(`${page} ${key}: 文書タイトルと一致しない`);
      }
    }
    return problems;
  });
}

// 教科ページの文書タイトルの教科名を、section とは独立に書かれた本文の h1 と照合する（#798）。
// 教科間で section を取り違えると4出力が揃って入れ替わり、titleProblems では検出できない。
function subjectTitleProblems(htmlOf: (page: string) => string): string[] {
  return ["physics", "chemistry", "biology", "math"].flatMap((page) => {
    const html = htmlOf(page);
    const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    const titleSubject = decodeText(title).split("|")[0].trim();
    const headingSubject = decodeText(h1.replace(/<[^>]*>/g, " "))
      .split("—")
      .at(-1)
      ?.trim();
    return headingSubject && titleSubject === headingSubject
      ? []
      : [`${page}: 文書タイトルの教科名が本文の見出しと一致しない`];
  });
}

describe("生成 HTML のページタイトル", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";
  // トップを先頭にして、同名になったページの側を報告する。
  const pages = [
    "index",
    ...Object.keys(PAGES).filter((page) => page !== "404" && page !== "index"),
  ];
  const withPhysics = (broken: string) => (page: string) =>
    page === "physics" ? broken : htmlOf(page);
  const titleOf = (html: string) =>
    html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";

  it("公開ページの文書タイトルは相互に異なり、共有用の3出力が一致する", () => {
    expect(pages).toHaveLength(7);
    expect(titleProblems(pages, htmlOf)).toEqual([]);
  });

  it("教科ページの4出力がトップと同名なら検出する", () => {
    const physics = htmlOf("physics");
    const broken = physics.replaceAll(
      titleOf(physics),
      titleOf(htmlOf("index"))
    );
    expect(broken).not.toBe(physics);
    expect(titleProblems(pages, withPhysics(broken))).toEqual([
      "physics: index とタイトルが重複",
    ]);
  });

  it.each(["og:title", "twitter:title"])("%s だけの不一致を検出する", (key) => {
    const physics = htmlOf("physics");
    const broken = physics.replace(
      new RegExp(`(="${key}" content=")[^"]*`),
      "$1別の名前"
    );
    expect(broken).not.toBe(physics);
    expect(titleProblems(pages, withPhysics(broken))).toEqual([
      `physics ${key}: 文書タイトルと一致しない`,
    ]);
  });

  it("WebPage.name だけの不一致を検出する", () => {
    const physics = htmlOf("physics");
    const broken = physics.replace(
      `"name":"${titleOf(physics)}"`,
      '"name":"別の名前"'
    );
    expect(broken).not.toBe(physics);
    expect(titleProblems(pages, withPhysics(broken))).toEqual([
      "physics JSON-LD: 文書タイトルと一致しない",
    ]);
  });

  it("教科ページの文書タイトルの教科名は本文の見出しと一致する", () => {
    expect(subjectTitleProblems(htmlOf)).toEqual([]);
  });

  it("物理と化学の4出力がまとめて入れ替わったら両ページを検出する", () => {
    const swap = (page: string, other: string) =>
      htmlOf(page).replaceAll(titleOf(htmlOf(page)), titleOf(htmlOf(other)));
    const swapped = new Map([
      ["physics", swap("physics", "chemistry")],
      ["chemistry", swap("chemistry", "physics")],
    ]);
    const brokenOf = (page: string) => swapped.get(page) ?? htmlOf(page);
    expect(titleOf(brokenOf("physics"))).not.toBe(titleOf(htmlOf("physics")));
    // 4出力が揃って入れ替わるので、出力間の一致と重複の検査は通る。
    expect(titleProblems(pages, brokenOf)).toEqual([]);
    expect(subjectTitleProblems(brokenOf)).toEqual([
      "physics: 文書タイトルの教科名が本文の見出しと一致しない",
      "chemistry: 文書タイトルの教科名が本文の見出しと一致しない",
    ]);
  });

  it("空の文書タイトルを検出する", () => {
    const physics = htmlOf("physics");
    const broken = physics.replace(
      `<title>${titleOf(physics)}</title>`,
      "<title> </title>"
    );
    expect(broken).not.toBe(physics);
    expect(titleProblems(pages, withPhysics(broken))).toEqual([
      "physics: 文書タイトルが1件ではないか空",
    ]);
  });
});

// トップの教科カードの節数は固定の文字列なので、教科ページの節と照合する（#640）。
const SECTION_ID_PREFIXES = {
  physics: "phase",
  chemistry: "chem",
  biology: "bio",
  math: "math",
};

// ゲート内を含む節の id（phaseNN など）。まとめ用の id なし div.phase は含まない。
function sectionIdList(htmlOf: (page: string) => string): [string, string[]][] {
  return Object.entries(SECTION_ID_PREFIXES).map(([page, prefix]) => {
    const pattern = new RegExp(`^${prefix}\\d+$`);
    const ids = [...htmlTags(htmlOf(page))]
      .map(({ attrs }) => attrs.get("id") ?? "")
      .filter((id) => pattern.test(id));
    return [page, ids];
  });
}

function sectionIds(htmlOf: (page: string) => string): [string, Set<string>][] {
  return sectionIdList(htmlOf).map(([page, ids]) => [page, new Set(ids)]);
}

// sectionIds は集合なので、同じ id の節が複数あることは別に検査する（#700）。
function duplicatedSectionIds(htmlOf: (page: string) => string): string[] {
  return sectionIdList(htmlOf).flatMap(([page, ids]) =>
    [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].map(
      (id) => `${page}: ${id}`
    )
  );
}

function sectionCounts(htmlOf: (page: string) => string) {
  return Object.fromEntries(
    sectionIds(htmlOf).map(([page, ids]) => [page, ids.size])
  );
}

function cardCounts(html: string) {
  return Object.fromEntries(
    [
      ...html.matchAll(
        /<a\b[^>]*\bhref="\/(\w+)\/"[^>]*>(?:(?!<\/a>)[\s\S])*?class="subject-card-count"[^>]*>\s*(\d+) セクション/g
      ),
    ].map(([, page, count]) => [page, Number(count)])
  );
}

describe("生成 HTML のトップの教科カード", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it("各カードのセクション数が教科ページの節の数と一致する", () => {
    expect(cardCounts(htmlOf("index"))).toEqual(sectionCounts(htmlOf));
  });

  it("カードの数値か教科ページの節の片方だけが変われば不一致になる", () => {
    const index = htmlOf("index");
    const changedIndex = index.replace("7 セクション", "6 セクション");
    expect(changedIndex).not.toBe(index);
    expect(cardCounts(changedIndex)).not.toEqual(sectionCounts(htmlOf));

    // ゲート内の節も数えていることを、phase05 を落として確かめる。
    const physics = htmlOf("physics");
    const changedPhysics = physics.replaceAll('id="phase05"', "");
    expect(changedPhysics).not.toBe(physics);
    expect(cardCounts(index)).not.toEqual(
      sectionCounts((page) =>
        page === "physics" ? changedPhysics : htmlOf(page)
      )
    );
  });
});

// トップと 404 の教科カードは手書きなので、見出しと遷移先の組を照合する（#750, #779）。
// 重複は残し、並び順は問わない。
const SUBJECT_CARDS = [
  "化学編 /chemistry/",
  "数学編 /math/",
  "物理学編 /physics/",
  "生物編 /biology/",
];

function subjectCards(html: string): string[] {
  // コメントアウトされたカードは描画されないので、コメントごと読み飛ばす。
  return [...html.matchAll(/<!--[\s\S]*?-->|<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, attrs = ""]) => /\bclass="subject-card["\s]/.test(attrs))
    .map(([, attrs, body]) => {
      const href = attrs.match(/\bhref="([^"]*)"/)?.[1];
      const title = body.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1].trim();
      return `${title} ${href}`;
    })
    .sort();
}

describe("生成 HTML の 404 の教科カード", () => {
  const card = (href: string) => `href="${href}" class="subject-card"`;

  it("各教科の見出しと遷移先の組が1件ずつある", () => {
    expect(subjectCards(rendered.get("404") ?? "")).toEqual(SUBJECT_CARDS);
  });

  it("コメントアウトされたカードは数えない", () => {
    const html = rendered.get("404") ?? "";
    const broken = html.replace(
      /<a\b[^>]*href="\/biology\/" class="subject-card"[\s\S]*?<\/a>/,
      "<!--$&-->"
    );
    expect(broken).not.toBe(html);
    expect(subjectCards(broken)).toEqual(SUBJECT_CARDS.slice(0, 3));
  });

  it("物理学編の遷移先だけが化学編に変われば検出する", () => {
    const html = rendered.get("404") ?? "";
    const broken = html.replace(card("/physics/"), card("/chemistry/"));
    expect(broken).not.toBe(html);
    expect(subjectCards(broken)).toEqual([
      "化学編 /chemistry/",
      "数学編 /math/",
      "物理学編 /chemistry/",
      "生物編 /biology/",
    ]);
  });

  it("2教科の遷移先が入れ替われば検出する", () => {
    const html = rendered.get("404") ?? "";
    const broken = html
      .replace(card("/physics/"), "<!--swap-->")
      .replace(card("/chemistry/"), card("/physics/"))
      .replace("<!--swap-->", card("/chemistry/"));
    expect(broken).not.toBe(html);
    expect(subjectCards(broken)).toEqual([
      "化学編 /physics/",
      "数学編 /math/",
      "物理学編 /chemistry/",
      "生物編 /biology/",
    ]);
  });
});

describe("生成 HTML のトップの教科カードの見出し", () => {
  const title = (name: string) => `>${name}</h2>`;

  it("各教科の見出しと遷移先の組が1件ずつある", () => {
    expect(subjectCards(rendered.get("index") ?? "")).toEqual(SUBJECT_CARDS);
  });

  it("見出し1件が別の教科と重複すれば検出する", () => {
    const html = rendered.get("index") ?? "";
    const broken = html.replace(title("物理学編"), title("化学編"));
    expect(broken).not.toBe(html);
    expect(subjectCards(broken)).toEqual([
      "化学編 /chemistry/",
      "化学編 /physics/",
      "数学編 /math/",
      "生物編 /biology/",
    ]);
  });

  it("2枚の見出しが入れ替われば検出する", () => {
    const html = rendered.get("index") ?? "";
    const broken = html
      .replace(title("物理学編"), "<!--swap-->")
      .replace(title("化学編"), title("物理学編"))
      .replace("<!--swap-->", title("化学編"));
    expect(broken).not.toBe(html);
    expect(subjectCards(broken)).toEqual([
      "化学編 /physics/",
      "数学編 /math/",
      "物理学編 /chemistry/",
      "生物編 /biology/",
    ]);
  });
});

// ストーリー順の項目は手書きなので、教科ページの節の抜けを照合する（#648）。
// notes の節はストーリー順の対象外。
describe("生成 HTML のストーリー順の網羅", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";
  const sectionLinks = () =>
    sectionIds(htmlOf)
      .flatMap(([page, ids]) => [...ids].map((id) => `/${page}/#${id}`))
      .sort();
  const linkedSections = (story: string) =>
    [...new Set(storyLinks(story))].sort();

  it("教科ページの全節がストーリー順の遷移先と一致する", () => {
    expect(linkedSections(htmlOf("story"))).toEqual(sectionLinks());
  });

  it.each([
    ["章条件なし", "/physics/#phase01"],
    ["章条件付き", "/biology/#bio03"],
  ])("%sの項目が1件欠ければ検出する", (_, target) => {
    const story = htmlOf("story");
    const broken = story.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, (link) =>
      link.includes(`href="${target}"`) ? "" : link
    );
    expect(broken).not.toBe(story);
    expect(linkedSections(broken)).toEqual(
      sectionLinks().filter((link) => link !== target)
    );
  });
});

describe("生成 HTML の教科ページの節 ID", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it("各ページ内で重複しない", () => {
    expect(duplicatedSectionIds(htmlOf)).toEqual([]);
  });

  it("ゲート外に追加した同じ id の節を、ページ名と id 付きで検出する", () => {
    const physics = htmlOf("physics");
    const broken = physics.replace(
      "</main>",
      '<div class="phase" id="phase02"></div></main>'
    );
    expect(broken).not.toBe(physics);
    expect(
      duplicatedSectionIds((page) =>
        page === "physics" ? broken : htmlOf(page)
      )
    ).toEqual(["physics: phase02"]);
  });
});

// 節の表示番号は節 ID と一致させる（id="bio04" なら「BIO 04」, #786）。
// MAP の節は id がないので対象外。
const NUMBERED_PAGES = { ...SECTION_ID_PREFIXES, notes: "note" };

// ゲート内を含む全 phase-number の表示文字列と、それを囲む節の id。
function phaseNumbers(html: string) {
  return [...htmlTags(html)]
    .filter(({ attrs }) =>
      attrs.get("class")?.split(/\s+/).includes("phase-number")
    )
    .map(({ sectionId, index }) => ({
      sectionId,
      label: html
        .slice(index)
        .match(/^[^>]*>([^<]*)</)?.[1]
        .trim(),
    }));
}

function numberedSectionIds(prefix: string, html: string): string[] {
  const pattern = new RegExp(`^${prefix}\\d+$`);
  return [...htmlTags(html)]
    .map(({ attrs }) => attrs.get("id") ?? "")
    .filter((id) => pattern.test(id));
}

function phaseNumberProblems(page: string, html: string): string[] {
  const prefix = NUMBERED_PAGES[page as keyof typeof NUMBERED_PAGES];
  const numbers = phaseNumbers(html);
  return numberedSectionIds(prefix, html).flatMap((id) => {
    const expected = `${prefix.toUpperCase()} ${id.slice(prefix.length)}`;
    const labels = numbers
      .filter(({ sectionId }) => sectionId === id)
      .map(({ label }) => label);
    return labels.length === 1 && labels[0] === expected
      ? []
      : [`${page}#${id}: ${labels.join(", ") || "なし"}`];
  });
}

describe("生成 HTML の節の表示番号", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it.each(Object.entries(NUMBERED_PAGES))(
    "%s の各節の表示番号が節 ID と一致する",
    (page, prefix) => {
      const html = htmlOf(page);
      const ids = numberedSectionIds(prefix, html);
      expect(ids.length).toBeGreaterThan(0);
      // 節の id が欠けると検査から漏れるので、MAP 以外の番号の件数も照合する。
      expect(
        phaseNumbers(html).filter(({ label }) => label !== "MAP")
      ).toHaveLength(ids.length);
      expect(phaseNumberProblems(page, html)).toEqual([]);
    }
  );

  it("通常節の番号の入れ替えを検出する", () => {
    const html = htmlOf("physics");
    const broken = html
      .replace(">PHASE 01<", "><!--swap--><")
      .replace(">PHASE 02<", ">PHASE 01<")
      .replace("<!--swap-->", "PHASE 02");
    expect(broken).not.toBe(html);
    expect(phaseNumberProblems("physics", broken)).toEqual([
      "physics#phase01: PHASE 02",
      "physics#phase02: PHASE 01",
    ]);
  });

  it("ゲート内の番号の欠落を検出する", () => {
    const html = htmlOf("biology");
    const broken = html.replace(
      /<div\b[^>]*\bclass="phase-number"[^>]*>BIO 03<\/div>/,
      ""
    );
    expect(broken).not.toBe(html);
    expect(phaseNumberProblems("biology", broken)).toEqual([
      "biology#bio03: なし",
    ]);
  });
});

// ロック中の見出しの章番号は、解放判定に使う data-min-chapter と一致させる（#757）。
function gateTitles(
  html: string
): { min?: string; title?: string; desc?: string }[] {
  return html
    .split('class="spoiler-gate"')
    .slice(1)
    .map((gate) => ({
      min: gate.match(/^[^>]*\bdata-min-chapter="(\d+)"/)?.[1],
      title: gate
        .match(/class="spoiler-gate-title"[^>]*>([\s\S]*?)<\/div>/)?.[1]
        .trim(),
      desc: gate
        .match(/class="spoiler-gate-desc"[^>]*>([\s\S]*?)<\/p>/)?.[1]
        .trim(),
    }));
}

// 既定の案内文の章表記は、見出しと同じ「第N章」にする（#807）。
// hint を個別指定したゲートは対象外。
const DEFAULT_HINT_TAIL = "章以降に登場する展開を含みます";

function defaultHintGates(html: string) {
  return gateTitles(html).filter(({ desc }) =>
    desc?.endsWith(DEFAULT_HINT_TAIL)
  );
}

function gateHintProblems(page: string, html: string): string[] {
  return defaultHintGates(html).flatMap(({ min, desc }) =>
    desc === `第${min}${DEFAULT_HINT_TAIL}`
      ? []
      : [`${page}: data-min-chapter=${min} 案内文=${desc}`]
  );
}

function gateTitleProblems(page: string, html: string): string[] {
  return gateTitles(html).flatMap(({ min, title }) =>
    min && title === `第${min}章以降のネタバレ`
      ? []
      : [`${page}: data-min-chapter=${min} 見出し=${title}`]
  );
}

describe("生成 HTML の SpoilerGate の見出し", () => {
  const htmlOf = (page: string) => rendered.get(page) ?? "";

  it("すべてのゲートで見出しの章番号が data-min-chapter と一致する", () => {
    const pages = Object.keys(PAGES);
    expect(
      pages.flatMap((page) => gateTitles(htmlOf(page))).length
    ).toBeGreaterThan(0);
    expect(
      pages.flatMap((page) => gateTitleProblems(page, htmlOf(page)))
    ).toEqual([]);
  });

  it("見出しだけが異なるゲートを検出する", () => {
    const html = htmlOf("math");
    const broken = html.replace("第9章以降のネタバレ", "第25章以降のネタバレ");
    expect(broken).not.toBe(html);
    expect(gateTitleProblems("math", broken)).toEqual([
      "math: data-min-chapter=9 見出し=第25章以降のネタバレ",
    ]);
  });

  it("既定の案内文の章表記が見出しと一致する", () => {
    const pages = Object.keys(PAGES);
    expect(
      pages.flatMap((page) => defaultHintGates(htmlOf(page))).length
    ).toBeGreaterThan(0);
    expect(
      pages.flatMap((page) => gateHintProblems(page, htmlOf(page)))
    ).toEqual([]);
  });
});

// ストーリー順の ACT 見出しの章案内は、同じ見出しの data-min-chapter と一致させる（#782）。
// 章条件のない ACT 1・2 は対象外。
function gatedActHeaders(html: string): { min: string; range?: string }[] {
  return [
    ...html.matchAll(
      /<!--[\s\S]*?-->|<div\b([^>]*\bclass="act-header["\s][^>]*)>([\s\S]*?)<\/div>/g
    ),
  ].flatMap(([, attrs = "", body]) => {
    const min = attrs.match(/\sdata-min-chapter="(\d+)"/)?.[1];
    if (!min) return [];
    // コメントアウトされた章案内は描画されないので、コメントごと読み飛ばす。
    const range = [
      ...body.matchAll(
        /<!--[\s\S]*?-->|<span\b[^>]*\bclass="act-range"[^>]*>([^<]*)</g
      ),
    ]
      .find(([, text]) => text !== undefined)?.[1]
      .trim();
    return [{ min, range }];
  });
}

function actRangeProblems(html: string): string[] {
  return gatedActHeaders(html).flatMap(({ min, range }) =>
    range === `第${min}章以降`
      ? []
      : [`data-min-chapter=${min} 章案内=${range}`]
  );
}

describe("生成 HTML のストーリー順の ACT 見出し", () => {
  const story = () => rendered.get("story") ?? "";
  const range = (min: number) => `>第${min}章以降</span>`;

  it("章条件のある見出しの章案内が data-min-chapter と一致する", () => {
    expect(gatedActHeaders(story()).map(({ min }) => min)).toEqual(["9", "25"]);
    expect(actRangeProblems(story())).toEqual([]);
  });

  it("章案内だけの入れ替えを検出する", () => {
    const html = story();
    const broken = html
      .replace(range(9), "<!--swap-->")
      .replace(range(25), range(9))
      .replace("<!--swap-->", range(25));
    expect(broken).not.toBe(html);
    expect(actRangeProblems(broken)).toEqual([
      "data-min-chapter=9 章案内=第25章以降",
      "data-min-chapter=25 章案内=第9章以降",
    ]);
  });

  it.each([
    ["削除", ""],
    ["コメントアウト", "<!--$&-->"],
  ])("章案内の%sを欠落として検出する", (_, replacement) => {
    const html = story();
    const broken = html.replace(/<span\b[^>]*>第9章以降<\/span>/, replacement);
    expect(broken).not.toBe(html);
    expect(actRangeProblems(broken)).toEqual([
      "data-min-chapter=9 章案内=undefined",
    ]);
  });
});

// 読了章プリセットは表示文と data-chapter を別々に指定するので、組で照合する（#794）。
// 補足（cs-preset-note）は主表示に含めない。重複は残し、並び順は問わない。
const CHAPTER_PRESETS = [
  "まだ読んでいない 0",
  "全部読んだ 30",
  "第25章まで 25",
  "第8章まで 8",
  "第9章まで 9",
];

function chapterPresets(html: string): string[] {
  // コメントアウトされたボタンは描画されないので、コメントごと読み飛ばす。
  return [
    ...html.matchAll(/<!--[\s\S]*?-->|<button\b([^>]*)>([\s\S]*?)<\/button>/g),
  ]
    .filter(([, attrs = ""]) => /\bclass="cs-preset["\s]/.test(attrs))
    .map(([, attrs, body]) => {
      const chapter = attrs.match(/\sdata-chapter="([^"]*)"/)?.[1];
      const label = body
        .replace(/<span\b[^>]*\bclass="cs-preset-note"[^>]*>[^<]*<\/span>/, "")
        .trim();
      return `${label} ${chapter}`;
    })
    .sort();
}

describe("生成 HTML の読了章プリセット", () => {
  const index = () => rendered.get("index") ?? "";

  it("各表示文と章番号の組が1件ずつある", () => {
    expect(chapterPresets(index())).toEqual(CHAPTER_PRESETS);
  });

  it("8章と9章の主表示だけの交換を検出する", () => {
    const html = index();
    const broken = html
      .replace(">第8章まで<", "><!--swap--><")
      .replace(">第9章まで<", ">第8章まで<")
      .replace("<!--swap-->", "第9章まで");
    expect(broken).not.toBe(html);
    expect(chapterPresets(broken)).toEqual([
      "まだ読んでいない 0",
      "全部読んだ 30",
      "第25章まで 25",
      "第8章まで 9",
      "第9章まで 8",
    ]);
  });
});

// トップ本文のボタン型リンクは手書きなので、表示名と遷移先の組を照合する（#797）。
// 重複は残し、並び順は問わない。
const TOP_BUTTON_LINKS = [
  "ストーリー順に読む → /story/",
  "余談・コラムを読む → /notes/",
];

function buttonLinks(html: string): string[] {
  // コメントアウトされたリンクは描画されないので、コメントごと読み飛ばす。
  return [...html.matchAll(/<!--[\s\S]*?-->|<a\b([^>]*)>([\s\S]*?)<\/a>/g)]
    .filter(([, attrs = ""]) => /\sclass="btn["\s]/.test(attrs))
    .map(([, attrs, body]) => {
      const href = attrs.match(/\shref="([^"]*)"/)?.[1];
      return `${body.trim()} ${href}`;
    })
    .sort();
}

describe("生成 HTML のトップのボタン型リンク", () => {
  const index = () => rendered.get("index") ?? "";

  it("各表示名と遷移先の組が1件ずつある", () => {
    expect(buttonLinks(index())).toEqual(TOP_BUTTON_LINKS);
  });

  it("2件の遷移先だけの交換を検出する", () => {
    const html = index();
    const story = 'href="/story/" class="btn"';
    const notes = 'href="/notes/" class="btn btn-secondary"';
    const broken = html
      .replace(story, "<!--swap-->")
      .replace(notes, 'href="/story/" class="btn btn-secondary"')
      .replace("<!--swap-->", 'href="/notes/" class="btn"');
    expect(broken).not.toBe(html);
    expect(buttonLinks(broken)).toEqual([
      "ストーリー順に読む → /notes/",
      "余談・コラムを読む → /story/",
    ]);
  });
});

// 装飾の絵文字アイコンは支援技術から隠す（WCAG 2.2 SC 1.1.1, #773）。
// ゲート内（template 内）の要素も対象にする。
const ICON_CLASSES = [
  "link-icon",
  "person-icon",
  "spoiler-gate-icon",
  "cs-status-icon",
];

function iconsOf(html: string): { icon: string; hidden: boolean }[] {
  return [...htmlTags(html)].flatMap(({ attrs }) =>
    (attrs.get("class")?.split(/\s+/) ?? [])
      .filter((name) => ICON_CLASSES.includes(name))
      .map((icon) => ({ icon, hidden: attrs.get("aria-hidden") === "true" }))
  );
}

const exposedIcons = (page: string, html: string) =>
  iconsOf(html).flatMap(({ icon, hidden }) =>
    hidden ? [] : [`${page}: ${icon}`]
  );

describe("生成 HTML の装飾絵文字アイコン", () => {
  it("全ページのアイコンが aria-hidden=true を持つ", () => {
    const pages = [...rendered];
    const found = new Set(
      pages.flatMap(([, html]) => iconsOf(html).map(({ icon }) => icon))
    );
    expect([...found].sort()).toEqual([...ICON_CLASSES].sort());
    expect(pages.flatMap(([page, html]) => exposedIcons(page, html))).toEqual(
      []
    );
  });

  it("template 内の1件の aria-hidden 欠落を検出する", () => {
    const html = '<template><span class="link-icon">▶</span></template>';
    expect(exposedIcons("p", html)).toEqual(["p: link-icon"]);
  });
});

// SpoilerGate を持つページは、ヘッダーでネタバレの存在を予告する（#809）。
function missingSpoilerNotice(page: string, html: string): string[] {
  const gated = [...htmlTags(html)].some(
    ({ attrs }) => attrs.get("class") === "spoiler-gate"
  );
  const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] ?? "";
  // コメントアウトされた予告は描画されないので、コメントごと読み飛ばす。
  const noticed = [
    ...header.matchAll(
      /<!--[\s\S]*?-->|<span\b[^>]*\bclass="meta-tag"[^>]*>([^<]*)</g
    ),
  ].some(([, text]) => text?.trim() === "⚠ ネタバレあり");
  return gated && !noticed ? [page] : [];
}

describe("生成 HTML のヘッダーのネタバレ予告", () => {
  it("SpoilerGate を持つ全ページがヘッダーに予告を出す", () => {
    expect(
      [...rendered].flatMap(([page, html]) => missingSpoilerNotice(page, html))
    ).toEqual([]);
  });

  it.each([
    ["削除", ""],
    ["コメントアウト", "<!--$&-->"],
  ])("予告の%sを欠落として検出する", (_, replacement) => {
    const html = rendered.get("chemistry") ?? "";
    const broken = html.replace(
      /<span\b[^>]*>⚠ ネタバレあり<\/span>/,
      replacement
    );
    expect(broken).not.toBe(html);
    expect(missingSpoilerNotice("chemistry", broken)).toEqual(["chemistry"]);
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
