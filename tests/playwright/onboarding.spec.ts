import { expect, type Page, test } from "@playwright/test";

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

  test("「はじめる」で閉じると、再読み込み後もダイアログとガイドが出ない(#765)", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator("#og-close").click();
    await expect(page.locator("#onboarding-guide")).toBeHidden();

    await page.reload();

    await expect(page.locator("#onboarding-guide")).toBeHidden();
    await expect(page.locator("#chapter-dialog")).toBeHidden();
  });

  test("「はじめる」を押さずに再読み込みすると、ダイアログは開かずガイドが表示される(#765)", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#onboarding-guide")).toBeVisible();

    await page.reload();

    await expect(page.locator("#onboarding-guide")).toBeVisible();
    await expect(page.locator("#chapter-dialog")).toBeHidden();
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

test.describe("トップの読了章の操作(#678)", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ({ key }) => {
        window.localStorage.setItem(key, "true");
        window.localStorage.setItem("hailmary-chapter", "3");
      },
      { key: ONBOARDED_KEY }
    );
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toBeHidden();
  });

  const storedChapter = (page: Page) =>
    page.evaluate(() => window.localStorage.getItem("hailmary-chapter"));

  const openDialog = async (page: Page) => {
    await page.locator("#cc-open-dialog").click();
    await expect(page.locator("#chapter-dialog")).toBeVisible();
  };

  test("「設定 / 変更」ボタンでダイアログが開く", async ({ page }) => {
    await openDialog(page);
  });

  test("プリセットを押すと保存・読了章バー・ナビが更新されダイアログが閉じる", async ({
    page,
  }) => {
    await openDialog(page);
    await page.locator('#chapter-dialog .cs-preset[data-chapter="9"]').click();

    await expect(page.locator("#chapter-dialog")).toBeHidden();
    expect(await storedChapter(page)).toBe("9");
    await expect(page.locator("#cc-text")).toHaveText("第9章まで");
    await expect(page.locator("#nav-chapter-status")).toHaveText("第9章まで");
  });

  test("スライダーを操作すると保存・読了章バー・ナビが更新される", async ({
    page,
  }) => {
    await openDialog(page);
    await page.locator("#chapter-range").fill("12");
    // fill は change も発火するため、input だけのハンドラーを単独で検証する
    await page.locator("#chapter-range").evaluate((el: HTMLInputElement) => {
      el.value = "14";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(await storedChapter(page)).toBe("14");
    await expect(page.locator("#cc-text")).toHaveText("第14章まで");
    await expect(page.locator("#nav-chapter-status")).toHaveText("第14章まで");
  });

  test("ダイアログ背景のクリックで閉じる", async ({ page }) => {
    await openDialog(page);
    // ダイアログ内側のクリックでは閉じない
    await page.locator("#cs-status-text").click();
    await expect(page.locator("#chapter-dialog")).toBeVisible();

    // ビューポート左上はダイアログの外(::backdrop)
    await page.mouse.click(5, 5);
    await expect(page.locator("#chapter-dialog")).toBeHidden();
  });
});
