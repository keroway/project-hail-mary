import { expect, test } from "@playwright/test";

test.describe("SPA遷移後のナビ active/aria-current 更新", () => {
  test("ナビリンクをクリックして遷移すると、遷移先のリンクに active/aria-current が付き、遷移元からは外れる", async ({
    page,
  }) => {
    await page.goto("/physics/");

    const physicsLink = page.locator('[data-nav-link][href="/physics/"]');
    const chemistryLink = page.locator('[data-nav-link][href="/chemistry/"]');

    await expect(physicsLink).toHaveClass(/active/);
    await expect(physicsLink).toHaveAttribute("aria-current", "page");
    await expect(chemistryLink).not.toHaveClass(/active/);
    await expect(chemistryLink).not.toHaveAttribute("aria-current", "page");

    await chemistryLink.click();
    await page.waitForURL("**/chemistry/");

    await expect(chemistryLink).toHaveClass(/active/);
    await expect(chemistryLink).toHaveAttribute("aria-current", "page");
    await expect(physicsLink).not.toHaveClass(/active/);
    await expect(physicsLink).not.toHaveAttribute("aria-current", "page");
  });

  test("通常クリックでは遷移中だけナビに読み込み中・押下状態を付け、遷移完了後に解除する", async ({
    page,
  }) => {
    await page.goto("/physics/");

    const nav = page.locator(".site-nav");
    const chemistryLink = page.locator('[data-nav-link][href="/chemistry/"]');
    const pressed = page.locator(".site-nav .is-pressed");

    // 遷移先の応答を保留し、遷移中の状態を観測できるようにする
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/chemistry/", async (route) => {
      await gate;
      await route.continue();
    });

    await chemistryLink.click();

    await expect(nav).toHaveAttribute("data-nav-loading", "true");
    await expect(pressed).toHaveCount(1);
    await expect(chemistryLink).toHaveClass(/is-pressed/);
    await expect(page).toHaveURL(/\/physics\/$/);

    release();
    await page.waitForURL("**/chemistry/");

    await expect(nav).not.toHaveAttribute("data-nav-loading");
    await expect(pressed).toHaveCount(0);
  });

  for (const modifier of ["Control", "Meta", "Shift", "Alt"] as const) {
    test(`${modifier} 付きクリックでは元タブのナビに読み込み中・押下状態を付けない`, async ({
      page,
    }) => {
      await page.goto("/physics/");

      const chemistryLink = page.locator('[data-nav-link][href="/chemistry/"]');
      await chemistryLink.click({ modifiers: [modifier] });

      await expect(page.locator(".site-nav")).not.toHaveAttribute(
        "data-nav-loading",
        "true"
      );
      await expect(chemistryLink).not.toHaveClass(/is-pressed/);
    });
  }
});
