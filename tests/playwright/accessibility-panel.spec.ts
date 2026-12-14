import { expect, test } from "@playwright/test";

const STORAGE_KEY = "hailmary-ui-prefs";

test.describe("表示設定パネル: 開閉・トグル操作・localStorage 永続化", () => {
  test("初期状態ではパネルは閉じており、トグルボタンで開閉できる", async ({
    page,
  }) => {
    await page.goto("/physics/");

    const toggle = page.locator("#accessibility-toggle");
    const panel = page.locator("#accessibility-panel");

    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName("表示設定");
    await expect(panel).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveAccessibleName("表示設定");
    await expect(panel).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName("表示設定");
    await expect(panel).toBeHidden();
  });

  test("各設定の「標準」ボタンは設定名付きグループ内で区別できる(#423)", async ({
    page,
  }) => {
    await page.goto("/physics/");
    await page.locator("#accessibility-toggle").click();

    for (const name of ["文字サイズ", "図の文字", "コントラスト", "動き"]) {
      await expect(
        page
          .locator("#accessibility-panel")
          .getByRole("group", { name, exact: true })
      ).toHaveCount(1);
    }

    for (const name of ["文字サイズ", "図の文字", "コントラスト"]) {
      await expect(
        page
          .locator("#accessibility-panel")
          .getByRole("group", { name, exact: true })
          .getByRole("button", { name: "標準", exact: true })
      ).toHaveCount(1);
    }
  });

  test("パネルを開くと最初のオプションボタンへフォーカスが移る（WCAG 2.4.3）", async ({
    page,
  }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();

    const firstOption = page
      .locator("#accessibility-panel [data-ui-setting][data-ui-value]")
      .first();
    await expect(firstOption).toBeFocused();
  });

  test("Escape キーでパネルを閉じ、トグルボタンへフォーカスが戻る", async ({
    page,
  }) => {
    await page.goto("/physics/");

    const toggle = page.locator("#accessibility-toggle");
    await toggle.click();
    await expect(page.locator("#accessibility-panel")).toBeVisible();

    await page.keyboard.press("Escape");

    await expect(page.locator("#accessibility-panel")).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toBeFocused();
  });

  test("パネル外をクリックすると閉じる", async ({ page }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    await expect(page.locator("#accessibility-panel")).toBeVisible();

    await page.locator("body").click({ position: { x: 5, y: 5 } });

    await expect(page.locator("#accessibility-panel")).toBeHidden();
  });

  test("文字サイズを「特大」に切り替えると data-font-scale が反映され、aria-pressed が更新される", async ({
    page,
  }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    const xlargeButton = page.locator(
      '[data-ui-setting="fontScale"][data-ui-value="xlarge"]'
    );
    await xlargeButton.click();

    await expect(page.locator("html")).toHaveAttribute(
      "data-font-scale",
      "xlarge"
    );
    await expect(xlargeButton).toHaveAttribute("aria-pressed", "true");

    const defaultButton = page.locator(
      '[data-ui-setting="fontScale"][data-ui-value="default"]'
    );
    await expect(defaultButton).toHaveAttribute("aria-pressed", "false");
  });

  test("図の文字サイズを「大きめ」に切り替えると data-diagram-scale が反映され、aria-pressed が更新される", async ({
    page,
  }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    const largeButton = page.locator(
      '[data-ui-setting="diagramScale"][data-ui-value="large"]'
    );
    await largeButton.click();

    await expect(page.locator("html")).toHaveAttribute(
      "data-diagram-scale",
      "large"
    );
    await expect(largeButton).toHaveAttribute("aria-pressed", "true");

    const defaultButton = page.locator(
      '[data-ui-setting="diagramScale"][data-ui-value="default"]'
    );
    await expect(defaultButton).toHaveAttribute("aria-pressed", "false");
  });

  test("設定はlocalStorageに保存され、リロード後も復元される", async ({
    page,
  }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    await page
      .locator('[data-ui-setting="contrast"][data-ui-value="high"]')
      .click();

    const stored = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      STORAGE_KEY
    );
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored ?? "{}")).toMatchObject({ contrast: "high" });

    await page.reload();

    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
    await page.locator("#accessibility-toggle").click();
    await expect(
      page.locator('[data-ui-setting="contrast"][data-ui-value="high"]')
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("破損したlocalStorageデータでもデフォルト設定にフォールバックする", async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      window.localStorage.setItem(key, "{not valid json");
    }, STORAGE_KEY);
    await page.goto("/physics/");

    await expect(page.locator("html")).not.toHaveAttribute("data-font-scale");
    await expect(page.locator("html")).not.toHaveAttribute("data-contrast");

    await page.locator("#accessibility-toggle").click();
    await expect(
      page.locator('[data-ui-setting="fontScale"][data-ui-value="default"]')
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("有効なJSONに未知の値が含まれても不正値だけ既定値に戻り、選択状態が維持される", async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          fontScale: "unknown",
          diagramScale: "unknown",
          contrast: "high",
        })
      );
    }, STORAGE_KEY);
    await page.goto("/physics/");

    const html = page.locator("html");
    await expect(html).not.toHaveAttribute("data-font-scale");
    await expect(html).not.toHaveAttribute("data-diagram-scale");
    await expect(html).toHaveAttribute("data-contrast", "high");

    await page.locator("#accessibility-toggle").click();
    await expect(
      page.locator('[data-ui-setting="fontScale"][data-ui-value="default"]')
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('[data-ui-setting="diagramScale"][data-ui-value="default"]')
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('[data-ui-setting="contrast"][data-ui-value="high"]')
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("localStorageへの書き込みが失敗しても当該セッション内の表示設定は反映される", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const proto = Object.getPrototypeOf(window.localStorage);
      proto.setItem = () => {
        throw new DOMException("QuotaExceededError");
      };
    });
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    const xlargeButton = page.locator(
      '[data-ui-setting="fontScale"][data-ui-value="xlarge"]'
    );
    await xlargeButton.click();

    await expect(page.locator("html")).toHaveAttribute(
      "data-font-scale",
      "xlarge"
    );
    await expect(xlargeButton).toHaveAttribute("aria-pressed", "true");
  });

  test("localStorageへの書き込みが失敗しても、後続の設定変更で先に選んだ値が消えない(#242)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const proto = Object.getPrototypeOf(window.localStorage);
      proto.setItem = () => {
        throw new DOMException("QuotaExceededError");
      };
    });
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    await page
      .locator('[data-ui-setting="fontScale"][data-ui-value="xlarge"]')
      .click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-font-scale",
      "xlarge"
    );

    await page
      .locator('[data-ui-setting="contrast"][data-ui-value="high"]')
      .click();
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
    await expect(page.locator("html")).toHaveAttribute(
      "data-font-scale",
      "xlarge"
    );
  });

  test("動きを「少なめ」へ明示的に切り替えるとmotionSourceがexplicitとして保存される", async ({
    page,
  }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    await page
      .locator('[data-ui-setting="motion"][data-ui-value="reduced"]')
      .click();

    await expect(page.locator("html")).toHaveAttribute(
      "data-motion",
      "reduced"
    );

    const stored = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      STORAGE_KEY
    );
    expect(JSON.parse(stored ?? "{}")).toMatchObject({
      motion: "reduced",
      motionSource: "explicit",
    });
  });

  test("OSが抑制指定なしでも「少なめ」ならページ遷移の擬似要素アニメーションが無効になる(#450)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/physics/");

    const readAnimationNames = () =>
      page.evaluate(async () => {
        const transition = document.startViewTransition(() => {});
        await transition.ready;
        const read = (pseudo: string) =>
          getComputedStyle(document.documentElement, pseudo).animationName;
        const names = {
          old: read("::view-transition-old(root)"),
          next: read("::view-transition-new(root)"),
        };
        transition.skipTransition();
        return names;
      });

    const before = await readAnimationNames();
    expect(before.old).not.toBe("none");

    await page.locator("#accessibility-toggle").click();
    await page
      .locator('[data-ui-setting="motion"][data-ui-value="reduced"]')
      .click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion",
      "reduced"
    );

    const after = await readAnimationNames();
    expect(after).toEqual({ old: "none", next: "none" });
  });

  test("動きを「通常」に戻すとdata-motion属性が外れる", async ({ page }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    await page
      .locator('[data-ui-setting="motion"][data-ui-value="reduced"]')
      .click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-motion",
      "reduced"
    );

    await page
      .locator('[data-ui-setting="motion"][data-ui-value="default"]')
      .click();
    await expect(page.locator("html")).not.toHaveAttribute("data-motion");
  });

  test("明示設定から「OS に合わせる」へ戻すと現在のOS設定を反映し、再読み込みとOS設定変更に追従する(#417)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/physics/");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-motion", "reduced");

    await page.locator("#accessibility-toggle").click();
    const system = page.locator(
      '[data-ui-setting="motion"][data-ui-value="system"]'
    );
    await expect(system).toHaveAttribute("aria-pressed", "true");

    await page
      .locator('[data-ui-setting="motion"][data-ui-value="default"]')
      .click();
    await expect(html).not.toHaveAttribute("data-motion");
    await expect(system).toHaveAttribute("aria-pressed", "false");

    await system.click();
    await expect(html).toHaveAttribute("data-motion", "reduced");
    await expect(system).toHaveAttribute("aria-pressed", "true");
    const stored = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      STORAGE_KEY
    );
    expect(JSON.parse(stored ?? "{}")).toMatchObject({
      motion: "system",
      motionSource: "system",
    });

    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(html).not.toHaveAttribute("data-motion");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await expect(html).toHaveAttribute("data-motion", "reduced");
  });

  test.describe("OS の動き設定の変更イベント追従(#348)", () => {
    async function gotoWithStoredMotion(
      page: import("@playwright/test").Page,
      stored: Record<string, string>
    ) {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript(
        ([key, value]) => window.localStorage.setItem(key, value),
        [STORAGE_KEY, JSON.stringify(stored)]
      );
      await page.goto("/physics/");
    }

    test("motionSourceがsystemのreduced保存値でもOS設定の変更に追従する", async ({
      page,
    }) => {
      await gotoWithStoredMotion(page, {
        motion: "reduced",
        motionSource: "system",
      });
      await expect(page.locator("html")).not.toHaveAttribute("data-motion");

      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(page.locator("html")).toHaveAttribute(
        "data-motion",
        "reduced"
      );
    });

    test("明示的な「通常」はOS設定が変わっても維持される", async ({ page }) => {
      await gotoWithStoredMotion(page, {
        motion: "default",
        motionSource: "explicit",
      });

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForTimeout(200);
      await expect(page.locator("html")).not.toHaveAttribute("data-motion");
    });

    test("明示的な「少なめ」はOS設定が変わっても維持される", async ({
      page,
    }) => {
      await gotoWithStoredMotion(page, {
        motion: "reduced",
        motionSource: "explicit",
      });
      await expect(page.locator("html")).toHaveAttribute(
        "data-motion",
        "reduced"
      );

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForTimeout(200);
      await expect(page.locator("html")).toHaveAttribute(
        "data-motion",
        "reduced"
      );
    });
  });

  test.describe("トップページの動き抑制は表示設定の実効値に従う(#402)", () => {
    async function headingAnimationName(
      page: import("@playwright/test").Page,
      stored: Record<string, string>
    ) {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript(
        ([key, value]) => window.localStorage.setItem(key, value),
        [STORAGE_KEY, JSON.stringify(stored)]
      );
      await page.goto("/");
      return page
        .locator(".page-header h1")
        .evaluate((el) => getComputedStyle(el).animationName);
    }

    test("OS が reduce でもサイト設定が明示的な「通常」ならアニメーションが維持される", async ({
      page,
    }) => {
      const name = await headingAnimationName(page, {
        motion: "default",
        motionSource: "explicit",
      });
      expect(name).not.toBe("none");
    });

    test("サイト設定が「少なめ」ならアニメーションが無効になる", async ({
      page,
    }) => {
      const name = await headingAnimationName(page, {
        motion: "reduced",
        motionSource: "explicit",
      });
      expect(name).toBe("none");
    });
  });

  test.describe("head の FOUC防止スクリプト単体の先行適用（末尾スクリプトをブロックして検証、#198）", () => {
    async function blockTailModuleScript(
      page: import("@playwright/test").Page
    ) {
      await page.route(
        "**/_astro/BaseLayout.astro_astro_type_script_index_0_lang*.js",
        (route) => route.abort()
      );
    }

    test("localStorageの設定値がhead側スクリプト単体でdata-*属性へ先行適用される", async ({
      page,
    }) => {
      await page.addInitScript(
        ({ key, value }) => {
          window.localStorage.setItem(key, value);
        },
        {
          key: STORAGE_KEY,
          value: JSON.stringify({
            fontScale: "xlarge",
            diagramScale: "large",
            contrast: "high",
            motion: "reduced",
            motionSource: "explicit",
          }),
        }
      );
      await blockTailModuleScript(page);

      await page.goto("/physics/");

      const html = page.locator("html");
      await expect(html).toHaveAttribute("data-font-scale", "xlarge");
      await expect(html).toHaveAttribute("data-diagram-scale", "large");
      await expect(html).toHaveAttribute("data-contrast", "high");
      await expect(html).toHaveAttribute("data-motion", "reduced");
    });

    test("破損したlocalStorageデータでもhead側スクリプト単体で例外を投げずdata-*属性を付与しない", async ({
      page,
    }) => {
      await page.addInitScript((key) => {
        window.localStorage.setItem(key, "{not valid json");
      }, STORAGE_KEY);
      await blockTailModuleScript(page);

      await page.goto("/physics/");

      const html = page.locator("html");
      await expect(html).not.toHaveAttribute("data-font-scale");
      await expect(html).not.toHaveAttribute("data-diagram-scale");
      await expect(html).not.toHaveAttribute("data-contrast");
      await expect(html).not.toHaveAttribute("data-motion");
    });

    test("破損したlocalStorageデータでもOSがreduceならhead側スクリプト単体でdata-motionを先行適用する(#402)", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addInitScript((key) => {
        window.localStorage.setItem(key, "{not valid json");
      }, STORAGE_KEY);
      await blockTailModuleScript(page);

      await page.goto("/physics/");

      await expect(page.locator("html")).toHaveAttribute(
        "data-motion",
        "reduced"
      );
    });

    test("motionが未設定の場合、head側スクリプト単体でも prefers-reduced-motion に従って先行適用される", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await blockTailModuleScript(page);

      await page.goto("/physics/");

      await expect(page.locator("html")).toHaveAttribute(
        "data-motion",
        "reduced"
      );
    });
  });

  test("トップへの初回遷移でページ用スクリプトの取得中も表示設定が維持される(#568)", async ({
    page,
  }) => {
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [
        STORAGE_KEY,
        JSON.stringify({
          fontScale: "xlarge",
          diagramScale: "large",
          contrast: "high",
          motion: "reduced",
          motionSource: "explicit",
        }),
      ]
    );
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const indexScript =
      "**/_astro/index.astro_astro_type_script_index_0_lang*.js";
    await page.route(indexScript, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto("/physics/");

    const scriptRequest = page.waitForRequest(indexScript);
    await page.locator('[data-nav-link][href="/"]').click();
    await scriptRequest;
    // 文書の差し替えは終わり、astro:page-load はスクリプト取得待ちで未発火の状態
    await expect(page.locator("body")).toHaveAttribute(
      "data-current-path",
      "/"
    );

    const attributes = await page.evaluate(() => ({
      ...document.documentElement.dataset,
    }));
    release();

    expect(attributes).toMatchObject({
      fontScale: "xlarge",
      diagramScale: "large",
      contrast: "high",
      motion: "reduced",
    });
  });

  for (const { path, selector, property } of [
    { path: "/physics/", selector: ".formula-note", property: "color" },
    {
      path: "/physics/",
      selector: ".science-diagram-caption",
      property: "color",
    },
    { path: "/physics/", selector: "text.diagram-caption", property: "fill" },
    { path: "/story/", selector: ".tl-meta", property: "color" },
    { path: "/", selector: ".subject-card-desc", property: "color" },
  ]) {
    test(`コントラスト「高め」で ${selector} の文字色が明るくなる(#573)`, async ({
      page,
    }) => {
      // トップの初回訪問ダイアログが表示設定ボタンを塞がないようにする
      await page.addInitScript(() =>
        window.localStorage.setItem("hailmary-onboarded", "true")
      );
      await page.goto(path);

      // 暗色背景なので、明るさ(相対輝度の近似)が上がればコントラストが上がる
      const readBrightness = () =>
        page
          .locator(selector)
          .first()
          .evaluate((el, prop) => {
            const value = getComputedStyle(el).getPropertyValue(prop);
            const [r, g, b] = (value.match(/[\d.]+/g) ?? []).map(Number);
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          }, property);

      const before = await readBrightness();

      await page.locator("#accessibility-toggle").click();
      await page
        .locator('[data-ui-setting="contrast"][data-ui-value="high"]')
        .click();

      await expect.poll(readBrightness).toBeGreaterThan(before);
    });
  }

  test("ページ遷移後もパネルの構造とツールバーが保持される（transition:persist）", async ({
    page,
  }) => {
    await page.goto("/physics/");

    await page.locator("#accessibility-toggle").click();
    await page
      .locator('[data-ui-setting="fontScale"][data-ui-value="large"]')
      .click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-font-scale",
      "large"
    );

    await page.locator('[data-nav-link][href="/chemistry/"]').click();
    await page.waitForURL("**/chemistry/");

    await expect(page.locator("html")).toHaveAttribute(
      "data-font-scale",
      "large"
    );
    await expect(page.locator("#accessibility-toggle")).toHaveAttribute(
      "aria-expanded",
      "false"
    );
  });
});
