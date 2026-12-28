import { expect, type Page, test } from "@playwright/test";
import { PAGES } from "./pages";

/**
 * robots.txt が案内する sitemap-index.xml と、その配下のサイトマップを
 * ビルド成果物(preview が配信する dist)で検査する (#632)。
 * 案内先は本番オリジンだが、検査では同じパスをローカルから取得する(外部通信なし)。
 */
const PRODUCTION_ORIGIN = "https://hailmary.keroway.com";

const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";

const SITEMAP_KINDS = {
  sitemapindex: "sitemap",
  urlset: "url",
} as const;

/**
 * ルート直下の各要素(sitemap / url)の直下にある loc だけを返す (#656)。
 * 正規表現ではコメント内の loc も数えるため、ブラウザの XML パーサで構造を読む。
 * 要素は名前空間 URI とローカル名で判定し、別の語彙の同名要素は数えない (#703)。
 */
const locsOf = (
  page: Page,
  xml: string,
  rootName: keyof typeof SITEMAP_KINDS
): Promise<string[]> =>
  page.evaluate(
    ({ xml, rootName, entryName, ns }) => {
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
      if (root.namespaceURI !== ns) {
        throw new Error(
          `ルート要素の名前空間が ${ns} ではなく ${root.namespaceURI} である`
        );
      }
      const childrenNamed = (parent: Element, name: string) =>
        [...parent.children].filter(
          (el) => el.namespaceURI === ns && el.localName === name
        );
      // 連結後の列では欠落や偏りが消えるので、エントリごとに件数を確かめる (#692)。
      return childrenNamed(root, entryName).map((entry, i) => {
        const locs = childrenNamed(entry, "loc").map(
          (loc) => loc.textContent?.trim() ?? ""
        );
        if (locs.length !== 1 || locs[0] === "") {
          throw new Error(
            `${i + 1} 番目の ${entryName} の直下に空でない loc がちょうど 1 件ない`
          );
        }
        return locs[0];
      });
    },
    { xml, rootName, entryName: SITEMAP_KINDS[rootName], ns: SITEMAP_NS }
  );

const toLocalPath = (url: string): string => {
  expect(
    url.startsWith(`${PRODUCTION_ORIGIN}/`),
    `本番オリジン配下: ${url}`
  ).toBe(true);
  return url.slice(PRODUCTION_ORIGIN.length);
};

const pageUrls = PAGES.map(({ path }) => `${PRODUCTION_ORIGIN}${path}`);

/**
 * 収録 URL が公開ページと過不足なく一致することを検査する (#681)。
 * 順序は問わず、重複は残したまま比較する(Set にすると重複収録を見逃す)。
 */
const expectExactPageUrls = (locs: readonly string[]) => {
  expect([...locs].sort(), "収録 URL は公開ページと一致する").toEqual(
    [...pageUrls].sort()
  );
};

/**
 * robots.txt の行からコメントと前後の空白を除き、空行を捨てる。クロール指示と
 * Sitemap 行で前処理を分けると、どちらの検査からも漏れる行ができる (#699)。
 */
const robotsLinesOf = (robots: string): string[] =>
  robots
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, "").trim())
    .filter((line) => line !== "");

const SITEMAP_PREFIX = /^Sitemap:\s*/i;

/** robots.txt のクロール指示を読む (#682)。別に検査する Sitemap 行は除く。 */
const robotsRulesOf = (robots: string): string[] =>
  robotsLinesOf(robots).filter((line) => !SITEMAP_PREFIX.test(line));

/** 値が空や複数語の Sitemap 行も残し、不一致にできるようにする。 */
const sitemapUrlsOf = (robots: string): string[] =>
  robotsLinesOf(robots)
    .filter((line) => SITEMAP_PREFIX.test(line))
    .map((line) => line.replace(SITEMAP_PREFIX, ""));

const expectSoleSitemap = (robots: string) => {
  expect(sitemapUrlsOf(robots), "案内先は sitemap-index.xml だけ").toEqual([
    `${PRODUCTION_ORIGIN}/sitemap-index.xml`,
  ]);
};

const expectAllowAll = (robots: string) => {
  expect(robotsRulesOf(robots), "全クローラーに全体を許可する").toEqual([
    "User-agent: *",
    "Allow: /",
  ]);
};

test("robots.txt の検査はコメント・空行を通し、全面禁止と許可グループの欠落を不一致にする", () => {
  const sitemap = `Sitemap: ${PRODUCTION_ORIGIN}/sitemap-index.xml`;
  expectAllowAll(
    `# comment\n\nUser-agent: *\r\nAllow: / # all\n\n${sitemap}\n`
  );

  const invalid = {
    全面禁止: `User-agent: *\nDisallow: /\n\n${sitemap}\n`,
    許可グループ欠落: `${sitemap}\n`,
  };
  for (const [label, robots] of Object.entries(invalid)) {
    expect(() => expectAllowAll(robots), label).toThrow();
  }
});

test("robots.txt の Sitemap 行の検査は空白・行末コメント付きの単一指定を通し、追加指定を不一致にする", () => {
  const sitemap = `Sitemap: ${PRODUCTION_ORIGIN}/sitemap-index.xml`;
  const extra = "Sitemap: https://example.invalid/extra.xml";
  for (const line of [sitemap, `  ${sitemap}`, `${sitemap}  # comment`]) {
    expectSoleSitemap(`User-agent: *\r\nAllow: /\r\n\r\n${line}\r\n`);
  }

  const invalid = {
    追加指定: extra,
    行頭空白の追加指定: `  ${extra}`,
    行末コメントの追加指定: `${extra}  # comment`,
    値が複数語の追加指定: `${extra} extra`,
    値が空の追加指定: "Sitemap:",
  };
  for (const [label, line] of Object.entries(invalid)) {
    expect(() => expectSoleSitemap(`${sitemap}\n${line}\n`), label).toThrow();
  }
});

test("robots.txt の Sitemap が本番オリジンの sitemap-index.xml を指し、配下に公開ページだけが揃う", async ({
  page,
  request,
}) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const robotsText = await robots.text();
  expectAllowAll(robotsText);
  expectSoleSitemap(robotsText);

  const index = await request.get(toLocalPath(sitemapUrlsOf(robotsText)[0]));
  expect(index.status()).toBe(200);
  const childUrls = await locsOf(page, await index.text(), "sitemapindex");
  expect(childUrls.length).toBeGreaterThan(0);

  const pageLocs: string[] = [];
  for (const childUrl of childUrls) {
    const child = await request.get(toLocalPath(childUrl));
    expect(child.status(), `子サイトマップ ${childUrl}`).toBe(200);
    pageLocs.push(...(await locsOf(page, await child.text(), "urlset")));
  }

  expectExactPageUrls(pageLocs);
});

test("サイトマップの収録検査は順序違いを通し、欠落・404 混入・重複を不一致にする", () => {
  expectExactPageUrls([...pageUrls].reverse());

  const invalid = {
    欠落: pageUrls.slice(1),
    "404 混入": [...pageUrls, `${PRODUCTION_ORIGIN}/404/`],
    トップ重複: [...pageUrls, `${PRODUCTION_ORIGIN}/`],
  };
  for (const [label, locs] of Object.entries(invalid)) {
    expect(() => expectExactPageUrls(locs), label).toThrow();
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
  `<?xml version="1.0" encoding="UTF-8"?><${root} xmlns="${SITEMAP_NS}">${body}</${root}>`;

const entryOf = (name: string, url: string): string =>
  `<${name}><loc>${url}</loc></${name}>`;

test("サイトマップ抽出は loc の欠落・複数指定があるエントリを不一致にする", async ({
  page,
}) => {
  const [first, second] = pageUrls;
  for (const [rootName, entryName] of Object.entries(SITEMAP_KINDS) as [
    keyof typeof SITEMAP_KINDS,
    string,
  ][]) {
    const valid = entryOf(entryName, first) + entryOf(entryName, second);
    expect(
      await locsOf(page, xmlOf(rootName, valid), rootName),
      `${rootName}: 正常例`
    ).toEqual([first, second]);

    const invalid = {
      空エントリ追加: `${valid}<${entryName}></${entryName}>`,
      "空の loc": `${valid}${entryOf(entryName, " ")}`,
      "2 件分の loc を 1 要素にまとめる": `<${entryName}><loc>${first}</loc><loc>${second}</loc></${entryName}>`,
    };
    for (const [label, body] of Object.entries(invalid)) {
      await expect(
        locsOf(page, xmlOf(rootName, body), rootName),
        `${rootName}: ${label}`
      ).rejects.toThrow("ちょうど 1 件ない");
    }
  }
});

test("サイトマップ抽出は別の名前空間の要素を数えず、接頭辞付きと拡張要素併記は通す", async ({
  page,
}) => {
  const url = pageUrls[0];
  const other = "https://example.invalid/ns";
  for (const [rootName, entryName] of Object.entries(SITEMAP_KINDS) as [
    keyof typeof SITEMAP_KINDS,
    string,
  ][]) {
    const entry = entryOf(entryName, url);
    const wrongRoots = {
      名前空間なし: `<${rootName}>${entry}</${rootName}>`,
      "異なる URI": `<${rootName} xmlns="${other}">${entry}</${rootName}>`,
    };
    for (const [label, xml] of Object.entries(wrongRoots)) {
      await expect(
        locsOf(page, xml, rootName),
        `${rootName}: ルートが${label}`
      ).rejects.toThrow("名前空間");
    }

    for (const ns of ["", other]) {
      await expect(
        locsOf(
          page,
          xmlOf(
            rootName,
            `<${entryName}><loc xmlns="${ns}">${url}</loc></${entryName}>`
          ),
          rootName
        ),
        `${rootName}: loc の名前空間が "${ns}"`
      ).rejects.toThrow("ちょうど 1 件ない");
      expect(
        await locsOf(
          page,
          xmlOf(
            rootName,
            `<${entryName} xmlns="${ns}"><loc xmlns="${SITEMAP_NS}">${url}</loc></${entryName}>`
          ),
          rootName
        ),
        `${rootName}: エントリの名前空間が "${ns}"`
      ).toEqual([]);
    }

    const prefixed = `<s:${rootName} xmlns:s="${SITEMAP_NS}"><s:${entryName}><s:loc>${url}</s:loc></s:${entryName}></s:${rootName}>`;
    expect(
      await locsOf(page, prefixed, rootName),
      `${rootName}: 接頭辞付き`
    ).toEqual([url]);

    const extended = xmlOf(
      rootName,
      `<${entryName}><loc>${url}</loc><x:loc xmlns:x="${other}">${other}/a</x:loc></${entryName}>`
    );
    expect(
      await locsOf(page, extended, rootName),
      `${rootName}: 拡張要素の併記`
    ).toEqual([url]);
  }
});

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
