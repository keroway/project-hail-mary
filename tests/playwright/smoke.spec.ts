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

// スクロール出現演出 (BaseLayout.astro の initScrollReveal) の対象。
// Playwright の可視判定は opacity 0 も可視とみなすため、computed opacity を直接検査する (#677)
const REVEAL_TARGETS = ".phase, .intro, .subject-card, .timeline-item";

async function expectRevealedOnScroll(
  page: import("@playwright/test").Page,
  selector: string
) {
  const targets = await page.locator(selector).all();
  expect(targets.length).toBeGreaterThan(0);
  for (const target of targets) {
    await target.scrollIntoViewIfNeeded();
    await expect(target).toHaveCSS("opacity", "1");
  }
}

for (const path of ["/", "/story/", "/physics/"]) {
  test(`${path} の本文ブロックはスクロールで画面に入ると表示される (#677)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // ロック中の項目は専用の見た目になるため、全章解放した状態で検査する
    await page.addInitScript(() => {
      window.localStorage.setItem("hailmary-chapter", "25");
    });
    await page.goto(path);
    // 画面外の要素が出現前であること(演出自体が働いていること)を先に確認する
    await expect(page.locator(REVEAL_TARGETS).last()).toHaveCSS("opacity", "0");
    await expectRevealedOnScroll(page, REVEAL_TARGETS);
  });
}

test("ゲート解放後に差し込まれる .phase もスクロールで表示される (#677)", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/physics/");
  await expect(page.locator("#phase05 .phase")).toHaveCount(0);

  await page.evaluate(() => {
    window.localStorage.setItem("hailmary-chapter", "25");
    window.dispatchEvent(
      new StorageEvent("storage", { key: "hailmary-chapter" })
    );
  });

  await expectRevealedOnScroll(page, "#phase05 .phase, #phase06 .phase");
});

test("動きを少なめにすると画面外の本文ブロックも最初から表示される (#677)", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/physics/");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");

  const targets = page.locator(REVEAL_TARGETS);
  // 対象クラスが付いた後の状態を見る (付く前は CSS に関係なく opacity 1 になる)
  await expect(targets.last()).toHaveClass(/scroll-reveal/);
  await expect(targets.last()).not.toBeInViewport();
  for (const target of await targets.all()) {
    await expect(target).toHaveCSS("opacity", "1");
  }
});

for (const path of ["/", "/story/", "/physics/"]) {
  test(`${path} を印刷するとスクロールしていない本文ブロックも表示される (#769)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      window.localStorage.setItem("hailmary-chapter", "25");
    });
    await page.goto(path);
    const targets = page.locator(REVEAL_TARGETS);
    await expect(targets.last()).toHaveCSS("opacity", "0");

    await page.emulateMedia({ media: "print" });
    for (const target of await targets.all()) {
      await expect(target).toHaveCSS("opacity", "1");
      await expect(target).toHaveCSS("translate", "none");
    }
  });
}

test("/story/ を印刷してもロック項目は半透明のままになる (#769)", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/story/");
  const locked = page.locator(".timeline-item.is-locked");
  await expect(locked).toHaveCount(6);
  // 出現前の項目があること(印刷用の規則が打ち消す対象)を先に確認する
  await expect(locked.last()).not.toHaveClass(/is-visible/);
  await page.emulateMedia({ media: "print" });
  for (const item of await locked.all()) {
    await expect(item).toHaveCSS("opacity", "0.5");
  }
});

// 出現演出の CSS が部品側の指定を上書きしないことを検査する (#709)
for (const { path, selector } of [
  { path: "/", selector: ".subject-card" },
  { path: "/story/", selector: ".timeline-item" },
]) {
  test(`${path} の ${selector} は出現後のホバーで移動する (#709)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      window.localStorage.setItem("hailmary-chapter", "25");
      window.localStorage.setItem("hailmary-onboarded", "true");
    });
    await page.goto(path);
    const target = page.locator(selector).first();
    await target.scrollIntoViewIfNeeded();
    await expect(target).toHaveCSS("opacity", "1");
    await target.hover();
    await expect(target).toHaveCSS(
      "transform",
      selector === ".subject-card"
        ? "matrix(1.01, 0, 0, 1.01, 0, -6)"
        : "matrix(1, 0, 0, 1, 8, 0)"
    );

    // 段差の遅延がある2番目の項目でも、ホバー移動の遷移は残り、遅れない
    const hoverTransition = await page
      .locator(selector)
      .nth(1)
      .evaluate((el) => {
        const style = getComputedStyle(el);
        const index = style.transitionProperty.split(", ").indexOf("transform");
        return {
          duration: style.transitionDuration.split(", ")[index],
          delay: style.transitionDelay.split(", ")[index],
        };
      });
    expect(hoverTransition).toEqual({ duration: "0.22s", delay: "0s" });
  });
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`未読了の /story/ のロック項目は半透明になり、解放すると不透明になる（${reducedMotion}）(#709)`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/story/");
    const locked = page.locator(".timeline-item.is-locked");
    await expect(locked).toHaveCount(6);
    for (const item of await locked.all()) {
      await item.scrollIntoViewIfNeeded();
      await expect(item).toHaveClass(/is-visible/);
      await expect(item).toHaveCSS("opacity", "0.5");
    }

    await page.evaluate(() => {
      window.localStorage.setItem("hailmary-chapter", "25");
      window.dispatchEvent(
        new StorageEvent("storage", { key: "hailmary-chapter" })
      );
    });
    await expect(locked).toHaveCount(0);
    await expectRevealedOnScroll(page, ".timeline-item[data-min-chapter]");
  });
}

for (const [path, heroCount] of [
  ["/physics/", 7],
  ["/chemistry/", 3],
  ["/biology/", 4],
  ["/math/", 4],
] as const) {
  test(`${path} のクリック操作がない画像は pointer カーソルを出さない (#741)`, async ({
    page,
  }) => {
    // ロック中の画像は DOM に無いので、全解放してから検査する
    await page.addInitScript(() => {
      window.localStorage.setItem("hailmary-chapter", "25");
    });
    await page.goto(path);
    const heroes = page.locator(".phase-hero");
    await expect(heroes).toHaveCount(heroCount);
    for (const hero of await heroes.all()) {
      await expect(hero).toHaveCSS("cursor", "auto");
    }
  });
}

test("/story/ のロック項目は表示されない not-allowed カーソルを指定しない (#741)", async ({
  page,
}) => {
  await page.goto("/story/");
  const locked = page.locator(".timeline-item.is-locked");
  await expect(locked).toHaveCount(6);
  for (const item of await locked.all()) {
    await expect(item).toHaveCSS("cursor", "auto");
  }
});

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
