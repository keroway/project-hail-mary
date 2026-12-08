import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  citations,
  getCitationsFor,
  type PageId,
} from "../../src/data/citations";
import { attrOf, renderedTags } from "./astro-tags";

const PAGES_DIR = join(__dirname, "../../src/pages");

// `<CitationList page="..." phaseId="..." />` の呼び出しを .astro ソースから抽出する。
// citations.ts のデータを直接列挙せず .astro を正とすることで、
// ページ側の呼び出しとデータの対応漏れ（#172 と同種の回帰）を機械的に検知する。
// 描画対象の開始タグだけを読むので、コメント内に残る呼び出しは数えない（#496）。
// page / phaseId のどちらかが取れない呼び出しは黙って落とさず null で返す。
function parseCitationListTags(
  source: string
): Array<{ page: string | null; phaseId: string | null }> {
  return Array.from(renderedTags(source))
    .filter(({ name }) => name === "CitationList")
    .map(({ attrs }) => ({
      page: attrOf(attrs, "page") ?? null,
      phaseId: attrOf(attrs, "phaseId") ?? null,
    }));
}

// citations のうち、呼び出しから参照されていないキーを返す。
function findOrphans(
  calls: Array<{ page: string | null; phaseId: string | null }>
): string[] {
  const referenced = new Set(
    calls.map(({ page, phaseId }) => `${page}:${phaseId}`)
  );
  return [...new Set(citations.map((c) => `${c.page}:${c.phaseId}`))].filter(
    (key) => !referenced.has(key)
  );
}

function extractCitationListCalls(): Array<{
  page: PageId;
  phaseId: string;
  file: string;
}> {
  const calls: Array<{ page: PageId; phaseId: string; file: string }> = [];
  const files = readdirSync(PAGES_DIR).filter((f) => f.endsWith(".astro"));

  for (const file of files) {
    const source = readFileSync(join(PAGES_DIR, file), "utf-8");
    for (const { page, phaseId } of parseCitationListTags(source)) {
      if (page === null || phaseId === null) {
        throw new Error(
          `${file}: page/phaseId を静的文字列で指定していない CitationList がある`
        );
      }
      calls.push({ page: page as PageId, phaseId, file });
    }
  }

  return calls;
}

describe("parseCitationListTags", () => {
  it("page, phaseId の順でも逆順でも同じ値を抽出する", () => {
    const source = [
      '<CitationList page="biology" phaseId="a" />',
      '<CitationList phaseId="b" page="physics" />',
    ].join("\n");
    expect(parseCitationListTags(source)).toEqual([
      { page: "biology", phaseId: "a" },
      { page: "physics", phaseId: "b" },
    ]);
  });

  it("未登録キーは属性順に関わらず対応データ0件として検知できる", () => {
    const source = [
      '<CitationList page="biology" phaseId="bio-missing" />',
      '<CitationList phaseId="bio-missing" page="biology" />',
    ].join("\n");
    for (const { page, phaseId } of parseCitationListTags(source)) {
      expect(getCitationsFor(page as PageId, phaseId as string)).toHaveLength(
        0
      );
    }
  });
});

describe("版を指定するURLとtitle・yearの一致", () => {
  // Wikisource のように URL 末尾の "(1846)" で版を指定するものが対象（#550）。
  const editions = citations.flatMap((c) => {
    const match = c.url.match(/_\((\d{4})\)$/);
    return match ? [{ ...c, edition: Number(match[1]) }] : [];
  });

  it.each(editions)(
    "$id の title と year は URL の $edition 年版を指す",
    ({ title, year, edition }) => {
      expect(year).toBe(edition);
      expect(title).toContain(String(edition));
    }
  );
});

describe("CitationList呼び出しとcitations.tsの対応関係", () => {
  const calls = extractCitationListCalls();

  it("少なくとも1件のCitationList呼び出しを抽出できる（抽出ロジック自体の健全性確認）", () => {
    expect(calls.length).toBeGreaterThan(0);
  });

  it.each(calls)(
    '$file の <CitationList page="$page" phaseId="$phaseId" /> はcitations.tsに対応データを持つ',
    ({ page, phaseId }) => {
      expect(getCitationsFor(page, phaseId).length).toBeGreaterThan(0);
    }
  );

  it("citations.ts側の全エントリは、いずれかのページのCitationList呼び出しから参照されている（孤立データの検知）", () => {
    expect(findOrphans(calls)).toEqual([]);
  });

  it.each([
    ["HTML コメント", "<!-- ", " -->"],
    ["式内コメント", "{/* ", " */}"],
  ])(
    "phase01 の呼び出しを%sで囲むと孤立キーとして検知する",
    (_, open, close) => {
      const source = readFileSync(join(PAGES_DIR, "physics.astro"), "utf-8");
      const tag = /<CitationList\b[^>]*\bphaseId="phase01"[^>]*>/;
      expect(source).toMatch(tag);
      const commented = source.replace(tag, (m) => `${open}${m}${close}`);
      const others = calls.filter((c) => c.file !== "physics.astro");

      expect(
        findOrphans([...others, ...parseCitationListTags(commented)])
      ).toEqual(["physics:phase01"]);
    }
  );
});
