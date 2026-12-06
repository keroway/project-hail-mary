import { expect, test } from "@playwright/test";

const STORAGE_KEY = "hailmary-ui-prefs";

// #520: 計算例・一覧の固定 font-size が文字サイズ設定に追従すること
test.describe("文字サイズ設定が数学編・余談編の例・一覧にも反映される(#520)", () => {
  for (const path of ["/math", "/notes"]) {
    test(`${path}: 特大で .science-content 内のリストの文字が標準より大きくなる`, async ({
      page,
    }) => {
      await page.addInitScript(() =>
        window.localStorage.setItem("hailmary-chapter", "9")
      );
      await page.goto(path);
      const list = page.locator(".science-content ul").first();
      const readSize = () =>
        list.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

      const base = await readSize();

      await page.evaluate(
        (key) =>
          window.localStorage.setItem(
            key,
            JSON.stringify({ fontScale: "xlarge" })
          ),
        STORAGE_KEY
      );
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute(
        "data-font-scale",
        "xlarge"
      );

      expect(await readSize()).toBeGreaterThan(base);
    });
  }
});
