import { expect, test } from "@playwright/test";

const STORAGE_KEY = "hailmary-chapter";
const NOTE = "（新しいタブで開く）";

async function setChapter(
  page: import("@playwright/test").Page,
  chapter: number
) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, String(value));
    },
    { key: STORAGE_KEY, value: chapter }
  );
}

test.describe("decorateExternalLinks: 外部リンクの新規タブ予告（WCAG 3.2.5）", () => {
  test("初回ロード時、外部リンク(target=_blank)に画面上で見える新規タブ予告が一度だけ付与される", async ({
    page,
  }) => {
    await page.goto("/physics/");

    const link = page.locator(
      'a.link-item[href="https://www.youtube.com/watch?v=Pj2N9bYqCv0"]'
    );
    const note = link.locator(".ext-note");
    await expect(note).toHaveText(NOTE);
    await expect(note).toBeVisible();
    await expect(link.locator(".sr-only")).toHaveCount(0);
    await expect(link).toHaveAttribute("data-ext-decorated", "true");
  });

  test("一次資料のリンクカードにも画面上で見える新規タブ予告がある", async ({
    page,
  }) => {
    await page.goto("/physics/");

    const citation = page
      .locator('.citations-block a.link-item[target="_blank"]')
      .first();
    await expect(citation.locator(".ext-note")).toBeVisible();
    await expect(citation.locator(".ext-note")).toHaveText(NOTE);
  });

  test("読了章の変更を複数回発火しても新規タブ予告が重複付与されない", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/physics/");

    const link = page.locator(
      'a.link-item[href="https://www.youtube.com/watch?v=Pj2N9bYqCv0"]'
    );
    await expect(link.locator(".ext-note")).toHaveCount(1);

    for (let i = 0; i < 3; i++) {
      await page.evaluate((key) => {
        window.dispatchEvent(new StorageEvent("storage", { key }));
      }, STORAGE_KEY);
    }

    await expect(link.locator(".ext-note")).toHaveCount(1);
  });

  test("ネタバレ解放で動的挿入された外部リンクにも新規タブ予告が付与される", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/physics/");

    const gatedLink = page.locator(
      'a.link-item[href="https://www.youtube.com/watch?v=X2io3H2h-A0"]'
    );
    await expect(gatedLink).toHaveCount(0);

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "9");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    await expect(gatedLink.locator(".ext-note")).toHaveText(NOTE);
    await expect(gatedLink.locator(".ext-note")).toBeVisible();
    await expect(gatedLink).toHaveAttribute("data-ext-decorated", "true");
  });
});
