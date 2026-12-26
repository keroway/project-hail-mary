import { expect, type Page, test } from "@playwright/test";
import { PAGES } from "./pages";

/**
 * robots.txt が案内する sitemap-index.xml と、その配下のサイトマップを
 * ビルド成果物(preview が配信する dist)で検査する (#632)。
 * 案内先は本番オリジンだが、検査では同じパスをローカルから取得する(外部通信なし)。
 */
const PRODUCTION_ORIGIN = "https://hailmary.keroway.com";

const SITEMAP_KINDS = {
  sitemapindex: "sitemap",
  urlset: "url",
} as const;

/**
 * ルート直下の各要素(sitemap / url)の直下にある loc だけを返す (#656)。
 * 正規表現ではコメント内の loc も数えるため、ブラウザの XML パーサで構造を読む。
 */
const locsOf = (
  page: Page,
  xml: string,
  rootName: keyof typeof SITEMAP_KINDS
): Promise<string[]> =>
  page.evaluate(
    ({ xml, rootName, entryName }) => {
      const doc = new DOMParser().parseFromString(xml, "application/xml");
      if (doc.getElementsByTagName("parsererror").length > 0) {
        throw new Error("XML として解析できない");
      }
      const root = doc.documentElement;
      if (root.localName !== rootName) {
        throw new Error(
          `ルート要素が ${rootName} ではなく ${root.localName} である`
        );
      }
      const childrenNamed = (parent: Element, name: string) =>
        [...parent.children].filter((el) => el.localName === name);
      return childrenNamed(root, entryName)
        .flatMap((entry) => childrenNamed(entry, "loc"))
        .map((loc) => loc.textContent?.trim() ?? "");
    },
    { xml, rootName, entryName: SITEMAP_KINDS[rootName] }
  );

const toLocalPath = (url: string): string => {
  expect(
    url.startsWith(`${PRODUCTION_ORIGIN}/`),
    `本番オリジン配下: ${url}`
  ).toBe(true);
  return url.slice(PRODUCTION_ORIGIN.length);
};

test("robots.txt の Sitemap が本番オリジンの sitemap-index.xml を指し、配下に公開ページが揃う", async ({
  page,
  request,
}) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const sitemapUrls = (await robots.text())
    .split(/\r?\n/)
    .map((line) => line.match(/^Sitemap:\s*(\S+)\s*$/i)?.[1])
    .filter((u): u is string => Boolean(u));
  expect(sitemapUrls).toEqual([`${PRODUCTION_ORIGIN}/sitemap-index.xml`]);

  const index = await request.get(toLocalPath(sitemapUrls[0]));
  expect(index.status()).toBe(200);
  const childUrls = await locsOf(page, await index.text(), "sitemapindex");
  expect(childUrls.length).toBeGreaterThan(0);

  const pageLocs: string[] = [];
  for (const childUrl of childUrls) {
    const child = await request.get(toLocalPath(childUrl));
    expect(child.status(), `子サイトマップ ${childUrl}`).toBe(200);
    pageLocs.push(...(await locsOf(page, await child.text(), "urlset")));
  }

  for (const { path } of PAGES) {
    expect(pageLocs, `公開ページ ${path} が収録されている`).toContain(
      `${PRODUCTION_ORIGIN}${path}`
    );
  }
});

/**
 * HTML が自身の URL として出力している値を読む (#669)。
 * 重複出力も不一致にできるよう、該当する要素はすべて配列で返す。
 */
const selfUrlsOf = (page: Page, html: string) =>
  page.evaluate((html) => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const attrs = (selector: string, name: string) =>
      [...doc.querySelectorAll(selector)].map((el) => el.getAttribute(name));
    const webPages = [
      ...doc.querySelectorAll('script[type="application/ld+json"]'),
    ]
      .flatMap((el) => JSON.parse(el.textContent ?? "")["@graph"] ?? [])
      .filter((node) => [node["@type"]].flat().includes("WebPage"));
    return {
      canonical: attrs('link[rel="canonical"]', "href"),
      ogUrl: attrs('meta[property="og:url"]', "content"),
      webPageUrl: webPages.map((node) => node.url),
      webPageId: webPages.map((node) => node["@id"]),
    };
  }, html);

const expectedSelfUrls = (path: string) => {
  const url = `${PRODUCTION_ORIGIN}${path}`;
  return {
    canonical: [url],
    ogUrl: [url],
    webPageUrl: [url],
    webPageId: [`${url}#webpage`],
  };
};

test("公開ページの canonical・og:url・構造化データの URL が各ページ自身を指す", async ({
  page,
  request,
}) => {
  for (const { path } of PAGES) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect
      .soft(await selfUrlsOf(page, await res.text()), path)
      .toEqual(expectedSelfUrls(path));
  }
});

test("自身の URL の抽出は、物理編の URL をトップに差し替えた HTML を不一致にする", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/physics/")).text();
  const tampered = html.replaceAll(
    `${PRODUCTION_ORIGIN}/physics/`,
    `${PRODUCTION_ORIGIN}/`
  );

  expect(await selfUrlsOf(page, tampered)).toEqual(expectedSelfUrls("/"));
  expect(expectedSelfUrls("/")).not.toEqual(expectedSelfUrls("/physics/"));
});

const xmlOf = (root: string, body: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?><${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</${root}>`;

const entryOf = (name: string, url: string): string =>
  `<${name}><loc>${url}</loc></${name}>`;

const pageUrls = PAGES.map(({ path }) => `${PRODUCTION_ORIGIN}${path}`);

test("サイトマップ抽出は url 直下の loc を全件集める", async ({ page }) => {
  const xml = xmlOf(
    "urlset",
    pageUrls.map((url) => entryOf("url", url)).join("")
  );

  expect(await locsOf(page, xml, "urlset")).toEqual(pageUrls);
});

test("サイトマップ抽出は XML コメント内の loc を数えない", async ({ page }) => {
  const missing = `${PRODUCTION_ORIGIN}/notes/`;
  const urlset = xmlOf(
    "urlset",
    pageUrls
      .map((url) =>
        url === missing
          ? `<!-- ${entryOf("url", url)} -->`
          : entryOf("url", url)
      )
      .join("")
  );
  const child = `${PRODUCTION_ORIGIN}/sitemap-0.xml`;
  const index = xmlOf(
    "sitemapindex",
    `${entryOf("sitemap", child)}<!-- ${entryOf("sitemap", `${PRODUCTION_ORIGIN}/sitemap-1.xml`)} -->`
  );

  expect(await locsOf(page, urlset, "urlset")).toEqual(
    pageUrls.filter((url) => url !== missing)
  );
  expect(await locsOf(page, index, "sitemapindex")).toEqual([child]);
});
