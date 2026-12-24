import { expect, test } from "@playwright/test";
import { PAGES } from "./pages";

/**
 * robots.txt が案内する sitemap-index.xml と、その配下のサイトマップを
 * ビルド成果物(preview が配信する dist)で検査する (#632)。
 * 案内先は本番オリジンだが、検査では同じパスをローカルから取得する(外部通信なし)。
 */
const PRODUCTION_ORIGIN = "https://hailmary.keroway.com";

const locsOf = (xml: string): string[] =>
  [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);

const toLocalPath = (url: string): string => {
  expect(
    url.startsWith(`${PRODUCTION_ORIGIN}/`),
    `本番オリジン配下: ${url}`
  ).toBe(true);
  return url.slice(PRODUCTION_ORIGIN.length);
};

test("robots.txt の Sitemap が本番オリジンの sitemap-index.xml を指し、配下に公開ページが揃う", async ({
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
  const childUrls = locsOf(await index.text());
  expect(childUrls.length).toBeGreaterThan(0);

  const pageLocs: string[] = [];
  for (const childUrl of childUrls) {
    const child = await request.get(toLocalPath(childUrl));
    expect(child.status(), `子サイトマップ ${childUrl}`).toBe(200);
    pageLocs.push(...locsOf(await child.text()));
  }

  for (const { path } of PAGES) {
    expect(pageLocs, `公開ページ ${path} が収録されている`).toContain(
      `${PRODUCTION_ORIGIN}${path}`
    );
  }
});
