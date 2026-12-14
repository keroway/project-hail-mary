import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { renderedTags } from "./astro-tags";

const PAGES_DIR = join(__dirname, "../../src/pages");

// SpoilerGate の外側にネタバレの固有名詞が露出していないことを
// .astro ソースから機械的に検知する（#225 の回帰防止）。
//
// index.astro / story.astro は、ページ全体の「⚠ ネタバレあり」表示や、
// SpoilerGateとは別の章連動ロック機構（chapter.ts / data-encoded-title）を
// 前提に「ロッキー」の言及を含む箇所があり、この検知対象ではない。ここでは
// #225 で修正した「ネタバレなし前提のページ」に加え、math.astro（#264 で
// フッターの露出を修正済み）、physics.astro（SpoilerGate 機構のみを使い、
// ゲート外に固有名詞の意図的言及が無いページ）、biology.astro（#278 で
// intro 段落の無条件露出を修正済み。bio03/bio05 の SpoilerGate 内の言及は
// stripSpoilerGateBlocks で除去される）を対象にする。
const TARGET_PAGES = [
  "chemistry.astro",
  "notes.astro",
  "math.astro",
  "physics.astro",
  "biology.astro",
];

// 開始タグは属性単位で読む。引用符付きの値や {式}（入れ子2段まで）の中の > を
// タグの終端とみなさない（#488）。
const BRACED = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
const ATTR = String.raw`\s*(?:${BRACED}|[^\s"'<>/={}]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|${BRACED}|[^\s"'<>{}]+))?)`;
const OPEN_TAG = String.raw`<SpoilerGate\b(?:${ATTR})*\s*/?>`;
const BLOCK = String.raw`${OPEN_TAG}[\s\S]*?</SpoilerGate>`;

function stripSpoilerGateBlocks(source: string): string {
  return source.replace(new RegExp(BLOCK, "g"), "");
}

// 固有名詞は本文・description と開始タグの属性の両方で検査する（#551）。
const PROPER_NOUN_TERMS = [
  "ロッキー",
  "タウメーバ",
  "エリディアン",
  "キセノナイト",
];

describe("SpoilerGate外への固有名詞のネタバレ露出検知", () => {
  it.each(
    TARGET_PAGES.flatMap((file) =>
      PROPER_NOUN_TERMS.map((term) => [file, term])
    )
  )("%s はSpoilerGateの外側に「%s」を含まない", (file, term) => {
    const source = readFileSync(join(PAGES_DIR, file), "utf-8");
    expect(stripSpoilerGateBlocks(source)).not.toContain(term);
  });
});

// グレースが船に乗った経緯は終盤の真相なので、ゲート外に戻さない（#537 の回帰防止）。
const MISSION_TERMS = [
  "任務を拒否",
  "強制的に昏睡",
  "投与されて",
  "健忘薬投与",
];

describe("SpoilerGate外への任務の経緯の露出検知", () => {
  it.each(MISSION_TERMS)(
    "biology.astro の「%s」はSpoilerGateの内側にだけある",
    (term) => {
      const source = readFileSync(join(PAGES_DIR, "biology.astro"), "utf-8");
      expect(source).toContain(term);
      expect(stripSpoilerGateBlocks(source)).not.toContain(term);
    }
  );

  // ゲートの内側でも、閾値を早めると終盤の真相が早く解放される（#587 の回帰防止）。
  it.each(MISSION_TERMS)(
    "biology.astro の「%s」を囲むSpoilerGateは第25章で解放する",
    (term) => {
      const source = readFileSync(join(PAGES_DIR, "biology.astro"), "utf-8");
      expect(gateMinChapters(source, term)).toEqual(["25"]);
    }
  );

  it.each(MISSION_TERMS)(
    "「%s」を囲むゲートの閾値を第9章に早めた入力では不一致になる",
    (term) => {
      const source = readFileSync(join(PAGES_DIR, "biology.astro"), "utf-8");
      const block = extractGateBlocks(source).find((b) => b.includes(term));
      expect(block).toBeDefined();
      const lowered = source.replace(
        block ?? "",
        (block ?? "").replace("minChapter={25}", "minChapter={9}")
      );
      expect(gateMinChapters(lowered, term)).toEqual(["9"]);
    }
  );
});

function extractGateBlocks(source: string): string[] {
  return source.match(new RegExp(BLOCK, "g")) ?? [];
}

// term を含むゲートごとの minChapter。指定が無いゲートは undefined になる。
function gateMinChapters(
  source: string,
  term: string
): Array<string | undefined> {
  return extractGateBlocks(source)
    .filter((block) => block.includes(term))
    .map(
      (block) =>
        extractSpoilerGateOpenTags(block)[0]?.match(
          /\sminChapter=\{(\d+)\}/
        )?.[1]
    );
}

// ゲートの閾値を下げると、中身が想定より早い章で読める（#592 の回帰防止）。
// ゲートを増減・変更するときは、この表も合わせて更新する。
// 各ページのゲートを出現順に [id, minChapter] で並べる。id の無いゲートは undefined。
const EXPECTED_GATES: Record<
  string,
  Array<[string | undefined, string | undefined]>
> = {
  "biology.astro": [
    [undefined, "{25}"],
    ["bio03", "{9}"],
    ["bio05", "{25}"],
  ],
  "chemistry.astro": [["chem03", "{9}"]],
  "math.astro": [["math01", "{9}"]],
  "notes.astro": [["note01", "{9}"]],
  "physics.astro": [
    ["phase05", "{9}"],
    ["phase06", "{25}"],
  ],
};

function gateThresholds(source: string) {
  return Array.from(renderedTags(source))
    .filter((tag) => tag.name === "SpoilerGate")
    .map(({ attrs }) => {
      const rawValue = (name: string) =>
        attrs.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
      return [rawValue("id")?.slice(1, -1), rawValue("minChapter")];
    });
}

describe("SpoilerGateの閾値の固定", () => {
  it("全ページのゲートと閾値が期待値の表と一致する", () => {
    const actual = Object.fromEntries(
      readdirSync(PAGES_DIR, { recursive: true, encoding: "utf-8" })
        .filter((file) => file.endsWith(".astro"))
        .map((file) => [
          file,
          gateThresholds(readFileSync(join(PAGES_DIR, file), "utf-8")),
        ])
        .filter(([, gates]) => gates.length > 0)
    );
    expect(actual).toEqual(EXPECTED_GATES);
  });
});

// 固有名詞を避けた言い換えでも、異星の知性との出会いはゲート外に出さない（#544 の回帰防止）。
const ALIEN_CONTACT_PHRASES = ["ちがう身体", "身体も文化もちがう", "知性同士"];

describe("SpoilerGate外への異星の知性との出会いの露出検知", () => {
  it.each(ALIEN_CONTACT_PHRASES)(
    "math.astro はSpoilerGateの外側に「%s」を含まない",
    (phrase) => {
      const source = readFileSync(join(PAGES_DIR, "math.astro"), "utf-8");
      expect(stripSpoilerGateBlocks(source)).not.toContain(phrase);
    }
  );
});

// SpoilerGate の hint/label はロック中も overlay に常時表示されるため、
// 開始タグの属性値自体にネタバレ用語を書けない（#280 の回帰防止）。
const SPOILER_TERMS = [...PROPER_NOUN_TERMS, ...MISSION_TERMS];

function extractSpoilerGateOpenTags(source: string): string[] {
  return source.match(new RegExp(OPEN_TAG, "g")) ?? [];
}

describe("SpoilerGate開始タグ（hint/label属性）へのネタバレ用語混入検知", () => {
  it.each([
    '<SpoilerGate label="第9章以降 > ロッキー" minChapter={9}>',
    "<SpoilerGate hint='a > ロッキー' minChapter={9}>",
    '<SpoilerGate\n  minChapter={9}\n  label={"a > ロッキー"}\n>',
    "<SpoilerGate label={`第9章 > ロッキー`}>",
  ])("属性値内の > より後も開始タグとして読む: %s", (openTag) => {
    const source = `${openTag}本文</SpoilerGate>後続`;
    expect(extractSpoilerGateOpenTags(source)).toEqual([openTag]);
    expect(stripSpoilerGateBlocks(source)).toBe("後続");
  });

  it.each(TARGET_PAGES)(
    "%s のSpoilerGate開始タグはhint/label属性にネタバレ用語を含まない",
    (file) => {
      const source = readFileSync(join(PAGES_DIR, file), "utf-8");
      const openTags = extractSpoilerGateOpenTags(source);
      expect(openTags.length).toBeGreaterThan(0);
      // 解析できない開始タグを黙って検査対象から落とさない。
      expect(openTags.length).toBe(source.match(/<SpoilerGate\b/g)?.length);
      for (const tag of openTags) {
        for (const term of SPOILER_TERMS) {
          expect(tag).not.toContain(term);
        }
      }
    }
  );
});

// SpoilerGate は id をそのまま外側の div.spoiler-gate にレンダリングするため
// （SpoilerGate.astro）、直下の div.phase に同じ id を重複して付けると
// DOM上に同一idの要素が2つ存在する状態になる（#326 の回帰防止）。
function extractSpoilerGateIdToInnerPhaseId(
  source: string
): Array<{ gateId: string; innerId: string | null }> {
  const blocks = source.match(new RegExp(BLOCK, "g")) ?? [];
  return blocks.map((block) => {
    const gateIdMatch =
      extractSpoilerGateOpenTags(block)[0]?.match(/\sid="([^"]*)"/);
    // 属性順に依存しないよう、開始タグ全体を取り出してから class と id を読む。
    const innerDivTag = (block.match(/<div\b[^>]*>/g) ?? []).find((tag) =>
      tag
        .match(/\sclass="([^"]*)"/)?.[1]
        .split(/\s+/)
        .includes("phase")
    );
    const innerIdMatch = innerDivTag?.match(/\sid="([^"]*)"/);
    return {
      gateId: gateIdMatch?.[1] ?? "",
      innerId: innerIdMatch?.[1] ?? null,
    };
  });
}

describe("SpoilerGate idと内側div.phase idの重複検知", () => {
  it.each([
    '<div id="chem03" class="phase">',
    '<div class="phase" id="chem03">',
    '<div\n  id="chem03"\n  data-id="other"\n  class="phase extra"\n>',
  ])("属性順によらず内側のidを抽出する: %s", (innerTag) => {
    const source = `<SpoilerGate id="chem03">${innerTag}</div></SpoilerGate>`;
    expect(extractSpoilerGateIdToInnerPhaseId(source)).toEqual([
      { gateId: "chem03", innerId: "chem03" },
    ]);
  });

  it.each(TARGET_PAGES)(
    "%s のSpoilerGate idは内側div.phaseのidと重複しない",
    (file) => {
      const source = readFileSync(join(PAGES_DIR, file), "utf-8");
      const pairs = extractSpoilerGateIdToInnerPhaseId(source);
      for (const { gateId, innerId } of pairs) {
        expect(innerId).not.toBe(gateId);
      }
    }
  );
});
