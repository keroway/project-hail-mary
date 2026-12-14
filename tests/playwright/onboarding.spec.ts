import { expect, test } from "@playwright/test";

const ONBOARDED_KEY = "hailmary-onboarded";
const SESSION_DIALOG_KEY = "hailmary-dialog-shown";

test.describe("初回訪問オンボーディング", () => {
  test("初回訪問時は章設定ダイアログが自動的に開く", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (err) => errors.push(err));

    await page.goto("/");

    await expect(page.locator("#chapter-dialog")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("章設定ダイアログのスライダーは画面の表示ラベルと同じ名前で取得できる(#431)", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.locator("#chapter-dialog")).toBeVisible();
    const label = (
      await page.locator('label[for="chapter-range"]').textContent()
    )?.trim();
    expect(label).toBeTruthy();
    await expect(
      page.getByRole("slider", { name: label as string, exact: true })
    ).toBeVisible();
  });

  test("章の値と一致するプリセットだけが aria-pressed=true になる(#569)", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toBeVisible();

    const presets = page.locator("#chapter-dialog .cs-preset");
    const values = await presets.evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("data-chapter") ?? "")
    );
    expect(values).toHaveLength(5);

    const number = page.locator("#chapter-number");
    const pressedStates = () =>
      presets.evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute("aria-pressed"))
      );

    // 5 はどのプリセットとも一致しないため、全ボタンが false になる
    for (const chapter of [...values, "5"]) {
      await number.fill(chapter);
      await number.dispatchEvent("change");
      await expect
        .poll(pressedStates)
        .toEqual(values.map((value) => String(value === chapter)));
    }
  });

  test("sessionStorageへのアクセスが失敗しても例外を投げず、ダイアログは自動的に開く(#260)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      // Storage.prototype はlocalStorageとsessionStorageで共有されるため、
      // プロトタイプではなくインスタンス自身に上書きしてsessionStorageのみ失敗させる。
      window.sessionStorage.getItem = () => {
        throw new DOMException("SecurityError");
      };
      window.sessionStorage.setItem = () => {
        throw new DOMException("SecurityError");
      };
    });

    const errors: Error[] = [];
    page.on("pageerror", (err) => errors.push(err));

    await page.goto("/");

    await expect(page.locator("#chapter-dialog")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("localStorageへのアクセスが失敗しても例外を投げず、初回訪問として扱いダイアログは自動的に開く(#307)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      // Storage.prototype はlocalStorageとsessionStorageで共有されるため、
      // プロトタイプではなくインスタンス自身に上書きしてlocalStorageのみ失敗させる。
      window.localStorage.getItem = () => {
        throw new DOMException("SecurityError");
      };
      window.localStorage.setItem = () => {
        throw new DOMException("SecurityError");
      };
    });

    const errors: Error[] = [];
    page.on("pageerror", (err) => errors.push(err));

    await page.goto("/");

    await expect(page.locator("#chapter-dialog")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("2回目以降の訪問(localStorageに既読フラグあり)ではダイアログは自動的に開かない", async ({
    page,
  }) => {
    await page.addInitScript(
      ({ key }) => {
        window.localStorage.setItem(key, "true");
      },
      { key: ONBOARDED_KEY }
    );

    await page.goto("/");

    await expect(page.locator("#chapter-dialog")).not.toBeVisible();
  });

  test("同一セッション内で既にダイアログ表示済みなら再訪問時はガイドのみ表示する", async ({
    page,
  }) => {
    await page.addInitScript(
      ({ key }) => {
        window.sessionStorage.setItem(key, "true");
      },
      { key: SESSION_DIALOG_KEY }
    );

    await page.goto("/");

    await expect(page.locator("#chapter-dialog")).not.toBeVisible();
    await expect(page.locator("#onboarding-guide")).toBeVisible();
  });

  test("localStorageへの保存が失敗しても、閉じたガイドは同一タブのトップ再訪で再表示されない(#363)", async ({
    page,
  }) => {
    await page.addInitScript(
      ({ key }) => {
        window.sessionStorage.setItem(key, "true");
        window.localStorage.setItem = () => {
          throw new DOMException("QuotaExceededError");
        };
      },
      { key: SESSION_DIALOG_KEY }
    );

    await page.goto("/");
    await expect(page.locator("#onboarding-guide")).toBeVisible();
    await page.locator("#og-close").click();
    await expect(page.locator("#onboarding-guide")).toBeHidden();

    // クライアント遷移(ClientRouter)で教科ページへ移動し、トップへ戻る
    await page.locator('a[href="/physics/"]').first().click();
    await expect(page).toHaveURL(/\/physics\/?$/);
    await page.locator('a[href="/"]').first().click();
    await expect(page).toHaveURL(/\/$/);

    await expect(page.locator("#onboarding-guide")).toBeHidden();
  });
});
