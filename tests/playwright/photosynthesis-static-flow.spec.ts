import { expect, test } from "@playwright/test";

// 動き「少なめ」では diagram-anim が display:none になる。
// 光合成図の4経路(光→光反応、光反応→カルビン回路、各反応→生成物)は
// 静的な矢印で向きが読めること(#462)。
test.describe("光合成図の静的な流れ矢印(#462)", () => {
  test("動きを抑えると4経路の静的な矢印が表示される", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/biology/");

    await expect(page.locator("html")).toHaveAttribute(
      "data-motion",
      "reduced"
    );

    const flow = page.getByTestId("photosynthesis-static-flow");
    await expect(flow).toBeVisible();
    await expect(flow.locator("line")).toHaveCount(4);
    await expect(flow.locator("polygon")).toHaveCount(4);
  });

  test("通常の動きでは静的な矢印は隠れる", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/biology/");

    await expect(page.locator("html")).not.toHaveAttribute("data-motion");
    await expect(page.getByTestId("photosynthesis-static-flow")).toBeHidden();
  });
});
