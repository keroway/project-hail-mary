import { readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { isExpectedMainDocument404 } from "./expected-console-error";
import { diffPaths, PAGES, pagePathsFromFiles } from "./pages";

// src/pages に追加したページが PAGES(smoke・axe・サイトマップ検査の列挙元)から漏れるのを検出する (#636)
test("src/pages の通常ページと PAGES のパスが一致する", () => {
  const files = readdirSync("src/pages", { recursive: true }).map(String);
  const diff = diffPaths(
    PAGES.map((p) => p.path),
    pagePathsFromFiles(files)
  );
  expect(diff).toEqual({ onlyInActual: [], onlyInExpected: [] });
});

test("パス集合の比較は片側だけのパスを差分として示す", () => {
  expect(
    pagePathsFromFiles([
      "index.astro",
      "404.astro",
      "a.astro",
      "guide.md",
      "_draft.astro",
      "_parts/x.astro",
      "[slug].astro",
      "notes.txt",
    ])
  ).toEqual(["/", "/a/", "/guide/"]);
  expect(diffPaths(["/", "/x/"], ["/", "/y/"])).toEqual({
    onlyInActual: ["/x/"],
    onlyInExpected: ["/y/"],
  });
});

for (const { path, h1 } of PAGES) {
  test(`${path} ページが正常に表示される`, async ({ page }) => {
    const errors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("main")).toBeVisible();
    // 別ページの本文が HTTP 200 で返る回帰を検出するため、ページ固有の主見出しを確認する (#516)
    await expect(
      page.getByRole("main").getByRole("heading", { level: 1 })
    ).toHaveText(h1);
    expect(errors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
}

test("/404 ページがカスタム 404 コンテンツを表示する", async ({ page }) => {
  const errors: string[] = [];
  const pageErrors: string[] = [];
  const path = "/this-page-does-not-exist-xyz/";
  let mainDocumentUrl = "";
  page.on("console", (msg) => {
    // メイン文書の 404 応答が引き起こすブラウザーのエラーだけを除外する(#414)
    if (
      msg.type() === "error" &&
      !isExpectedMainDocument404(msg, mainDocumentUrl)
    ) {
      errors.push(msg.text());
    }
  });
  // 未捕捉例外は 404 の想定内エラー除外とは分けて、常に収集する
  page.on("pageerror", (err) => pageErrors.push(err.message));

  mainDocumentUrl = new URL(
    path,
    test.info().project.use.baseURL ?? "http://localhost:4321"
  ).href;
  const response = await page.goto(path);
  expect(response?.status()).toBe(404);
  await expect(page.locator("main")).toBeVisible();
  // 別ページの本文が 404 で返る回帰を検出するため、カスタム404の固有要素を確認する (#428)
  await expect(
    page.getByRole("main").getByRole("heading", { level: 1 })
  ).toHaveText("航路を外れました");
  await expect(
    page.getByRole("main").getByRole("link", { name: /トップに戻る/ })
  ).toHaveAttribute("href", "/");
  expect(errors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
