import { expect, test } from "@playwright/test";

const STORAGE_KEY = "hailmary-chapter";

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

test.describe("SpoilerGate: 読了章に応じたネタバレロックの開閉", () => {
  test("未読了（章0）では第9章以降のゲートがロックされている", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/physics/");

    const gate = page.locator("#phase05");
    await expect(gate).not.toHaveClass(/is-unlocked/);
    await expect(gate.locator(".spoiler-gate-overlay")).toBeVisible();
  });

  test("第9章まで読了するとminChapter=9のゲートが解放される", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/physics/");

    const gate = page.locator("#phase05");
    await expect(gate).toHaveClass(/is-unlocked/);
    await expect(gate.locator(".spoiler-gate-overlay")).toBeHidden();

    // minChapter=25 の別ゲートはまだロックされたまま
    const laterGate = page.locator("#phase06");
    await expect(laterGate).not.toHaveClass(/is-unlocked/);
  });

  test("第25章まで読了すると全ゲートが解放される", async ({ page }) => {
    await setChapter(page, 25);
    await page.goto("/physics/");

    await expect(page.locator("#phase05")).toHaveClass(/is-unlocked/);
    await expect(page.locator("#phase06")).toHaveClass(/is-unlocked/);
  });

  test("物理ページで解放済みの本文は読了章を下げると再び非表示になる（#424）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/physics/");

    const body05 = page.locator("#phase05 .phase-title");
    const body06 = page.locator("#phase06 .phase-title");
    await expect(body05).toBeVisible();
    await expect(body06).toBeVisible();

    const setChapterLive = (value: string) =>
      page.evaluate(
        ({ key, v }) => {
          window.localStorage.setItem(key, v);
          window.dispatchEvent(new StorageEvent("storage", { key }));
        },
        { key: STORAGE_KEY, v: value }
      );

    // 第9章へ下げると minChapter=25 の本文だけが隠れる
    await setChapterLive("9");
    await expect(body06).toBeHidden();
    await expect(body05).toBeVisible();
    await expect(page.locator("#phase06")).not.toHaveClass(/is-unlocked/);

    // 0へ下げると minChapter=9 の本文も隠れ、ロックのオーバーレイが戻る
    await setChapterLive("0");
    await expect(body05).toBeHidden();
    await expect(body06).toBeHidden();
    await expect(page.locator("#phase05 .spoiler-gate-overlay")).toBeVisible();
  });

  test("未読了（章0）ではstoryページのminChapter=9タイムラインリンクが無効化されている", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/story/");

    const lockedItem = page.locator(
      '.timeline-item[href="/physics/#phase05"], .timeline-item[data-original-href="/physics/#phase05"]'
    );
    await expect(lockedItem).toHaveClass(/is-locked/);
    await expect(lockedItem).toHaveAttribute("aria-disabled", "true");
  });

  test("JavaScript 無効でもstoryページの章条件付き6項目はリンクとして操作できない（#441）", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/story/");

    const gated = page.locator(".timeline-item[data-min-chapter]");
    await expect(gated).toHaveCount(6);
    for (const item of await gated.all()) {
      await expect(item).not.toHaveAttribute("href", /.*/);
      await expect(item).toHaveAttribute("aria-disabled", "true");
    }
    await context.close();
  });

  test("第9章まで読了するとstoryページのminChapter=9タイムラインリンクが有効化される", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/story/");

    const unlockedItem = page.locator(
      '.timeline-item[href="/physics/#phase05"]'
    );
    await expect(unlockedItem).not.toHaveClass(/is-locked/);
    await expect(unlockedItem).not.toHaveAttribute("aria-disabled", "true");

    // decodeB64() によりプレースホルダーが実際のタイトル/メタに差し替わる
    await expect(unlockedItem.locator(".tl-title")).toHaveText(
      "ロッキーとの会話 — 音波と周波数"
    );
    await expect(unlockedItem.locator(".tl-meta")).toHaveText(
      "波 / 周波数 / 音の情報伝達"
    );
  });

  test("storyページの🔒は解放で隠れ、読了章を戻すと再表示される（#619）", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/story/");

    const locks = page.locator(".timeline-item[data-min-chapter] .tl-lock");
    await expect(locks).toHaveCount(6);
    for (const lock of await locks.all()) {
      await expect(lock).toBeVisible();
    }

    const setChapterLive = (value: string) =>
      page.evaluate(
        ({ key, v }) => {
          window.localStorage.setItem(key, v);
          window.dispatchEvent(new StorageEvent("storage", { key }));
        },
        { key: STORAGE_KEY, v: value }
      );

    await setChapterLive("25");
    for (const lock of await locks.all()) {
      await expect(lock).toBeHidden();
    }

    await setChapterLive("0");
    for (const lock of await locks.all()) {
      await expect(lock).toBeVisible();
    }
  });

  test("未読了（章0）ではstoryページのACT3見出しが「???」でロッキーを露出しない（#272）", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/story/");

    const act3Title = page.locator("#act3 .act-title");
    await expect(act3Title).toHaveText("???");
    await expect(act3Title).not.toContainText("ロッキー");
  });

  test("第9章まで読了するとstoryページのACT3見出しが解放される（#272）", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/story/");

    const act3Title = page.locator("#act3 .act-title");
    await expect(act3Title).toHaveText("ロッキーとの出会い");
  });

  test("第9章解放後に読了章を0へ戻すとstoryページのACT3見出しもプレースホルダーへ戻る（#272）", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/story/");

    const act3Title = page.locator("#act3 .act-title");
    await expect(act3Title).toHaveText("ロッキーとの出会い");

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "0");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    await expect(act3Title).toHaveText("???");
  });

  test("第9章解放後に読了章を0へ戻すと復号済みタイトル・メタ情報もプレースホルダーへ戻る（#243）", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/story/");

    const item = page.locator('.timeline-item[href="/physics/#phase05"]');
    await expect(item).not.toHaveClass(/is-locked/);
    await expect(item.locator(".tl-title")).toHaveText(
      "ロッキーとの会話 — 音波と周波数"
    );

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "0");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    const lockedItem = page.locator(
      '.timeline-item[data-original-href="/physics/#phase05"]'
    );
    await expect(lockedItem).toHaveClass(/is-locked/);
    await expect(lockedItem).toHaveAttribute("aria-disabled", "true");
    await expect(lockedItem.locator(".tl-title")).toHaveText("???");
    await expect(lockedItem.locator(".tl-meta")).toHaveText("第9章以降に解放");
  });

  test("未読了（章0）ではstoryページのACT4見出しが「???」で終盤の決断を露出しない（#274）", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/story/");

    const act4Title = page.locator("#act4 .act-title");
    await expect(act4Title).toHaveText("???");
    await expect(act4Title).not.toContainText("終盤の決断");
  });

  test("第9章まで読了してもstoryページのACT4見出しはロックされたまま（#274）", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/story/");

    const act4Title = page.locator("#act4 .act-title");
    await expect(act4Title).toHaveText("???");
  });

  test("第25章まで読了するとstoryページのACT4見出しが解放される（#274）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/story/");

    const act4Title = page.locator("#act4 .act-title");
    await expect(act4Title).toHaveText("終盤の決断");
  });

  test("第25章解放後に読了章を0へ戻すとstoryページのACT4見出しもプレースホルダーへ戻る（#274）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/story/");

    const act4Title = page.locator("#act4 .act-title");
    await expect(act4Title).toHaveText("終盤の決断");

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "0");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    await expect(act4Title).toHaveText("???");
  });

  test("未読了（章0）ではstoryページのminChapter=25タイムラインリンクが無効化されている（#274）", async ({
    page,
  }) => {
    await setChapter(page, 0);
    await page.goto("/story/");

    const lockedPhysics = page.locator(
      '.timeline-item[data-original-href="/physics/#phase06"], .timeline-item[href="/physics/#phase06"]'
    );
    await expect(lockedPhysics).toHaveClass(/is-locked/);
    await expect(lockedPhysics).toHaveAttribute("aria-disabled", "true");

    const lockedBiology = page.locator(
      '.timeline-item[data-original-href="/biology/#bio05"], .timeline-item[href="/biology/#bio05"]'
    );
    await expect(lockedBiology).toHaveClass(/is-locked/);
    await expect(lockedBiology).toHaveAttribute("aria-disabled", "true");
  });

  test("第25章まで読了するとstoryページのminChapter=25タイムラインリンクが有効化される（#274）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/story/");

    const unlockedPhysics = page.locator(
      '.timeline-item[href="/physics/#phase06"]'
    );
    await expect(unlockedPhysics).not.toHaveClass(/is-locked/);
    await expect(unlockedPhysics).not.toHaveAttribute("aria-disabled", "true");
    await expect(unlockedPhysics.locator(".tl-title")).toHaveText(
      "宇宙旅行と相対性理論"
    );

    const unlockedBiology = page.locator(
      '.timeline-item[href="/biology/#bio05"]'
    );
    await expect(unlockedBiology).not.toHaveClass(/is-locked/);
    await expect(unlockedBiology).not.toHaveAttribute("aria-disabled", "true");
    await expect(unlockedBiology.locator(".tl-title")).toHaveText(
      "タウメーバの進化獲得——グレースが仕掛けた「進化実験」"
    );
  });

  test("第25章解放後に読了章を0へ戻すとACT4タイムラインリンクの復号済みタイトルもプレースホルダーへ戻る（#274）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/story/");

    const item = page.locator('.timeline-item[href="/physics/#phase06"]');
    await expect(item).not.toHaveClass(/is-locked/);
    await expect(item.locator(".tl-title")).toHaveText("宇宙旅行と相対性理論");

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "0");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    const lockedItem = page.locator(
      '.timeline-item[data-original-href="/physics/#phase06"]'
    );
    await expect(lockedItem).toHaveClass(/is-locked/);
    await expect(lockedItem).toHaveAttribute("aria-disabled", "true");
    await expect(lockedItem.locator(".tl-title")).toHaveText("???");
    await expect(lockedItem.locator(".tl-meta")).toHaveText("第25章以降に解放");
  });

  test("モバイル幅でもナビの読了章の値が「読了章」の文脈つきで支援技術に残る（#774）", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await setChapter(page, 9);
    await page.goto("/");

    await expect(page.locator("#nav-chapter-status")).toHaveText("第9章まで");
    // display: none だとアクセシビリティツリーから消え、ここに現れない
    const snapshot = await page.locator(".nav-status").ariaSnapshot();
    expect(snapshot).toContain("読了章");
    expect(snapshot).toContain("第9章まで");
    // generic ロールには aria-label を付けない
    await expect(page.locator("#nav-chapter-status")).not.toHaveAttribute(
      "aria-label"
    );
  });

  test("別タブ相当のstorageイベントでトップの読了章バー・設定欄・ナビが同期する（#266）", async ({
    page,
  }) => {
    await setChapter(page, 9);
    await page.goto("/");

    await expect(page.locator("#cc-text")).toHaveText("第9章まで");
    await expect(page.locator("#nav-chapter-status")).toHaveText("第9章まで");

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "0");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    await expect(page.locator("#cc-text")).toHaveText("まだ読んでいない");
    await expect(page.locator("#nav-chapter-status")).toHaveText("未読");
    await expect(page.locator("#chapter-range")).toHaveValue("0");
    await expect(page.locator("#chapter-number")).toHaveValue("0");
    await expect(page.locator("#cs-status-text")).toHaveText(
      "まだ読んでいません（ネタバレなし）"
    );
  });

  test("数値欄を25から26へ打ち直す途中の2は保存されず、確定時に26が保存される（#515）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toHaveAttribute("open", "");

    // 保存(setItem)と chapterChanged の履歴を記録し、途中値の一時保存も検出する
    await page.evaluate((key) => {
      const w = window as unknown as {
        __saved: string[];
        __notified: number[];
      };
      w.__saved = [];
      w.__notified = [];
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k === key) w.__saved.push(v);
        return orig.call(this, k, v);
      };
      document.addEventListener("chapterChanged", (e) =>
        w.__notified.push((e as CustomEvent<number>).detail)
      );
    }, STORAGE_KEY);

    const num = page.locator("#chapter-number");
    await num.fill("2");
    expect(
      await page.evaluate(
        (key) => window.localStorage.getItem(key),
        STORAGE_KEY
      )
    ).toBe("25");
    await expect(page.locator("#chapter-range")).toHaveValue("25");

    await num.fill("26");
    await num.blur();
    await expect(page.locator("#chapter-range")).toHaveValue("26");
    expect(
      await page.evaluate(() => {
        const w = window as unknown as {
          __saved: string[];
          __notified: number[];
        };
        return { saved: w.__saved, notified: w.__notified };
      })
    ).toEqual({ saved: ["26"], notified: [26] });
    expect(
      await page.evaluate(
        (key) => window.localStorage.getItem(key),
        STORAGE_KEY
      )
    ).toBe("26");
  });

  test("数値欄を編集中に別タブ相当のstorageイベントが届いても下書きは維持され、バー・スライダーは同期する（#530）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toHaveAttribute("open", "");

    const num = page.locator("#chapter-number");
    await num.fill("26");
    await expect(num).toBeFocused();

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "9");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    await expect(page.locator("#cc-text")).toHaveText("第9章まで");
    await expect(page.locator("#chapter-range")).toHaveValue("9");
    await expect(num).toHaveValue("26");
    await expect(num).toBeFocused();

    // 確定すると下書きの26が保存される
    await num.blur();
    await expect(page.locator("#chapter-range")).toHaveValue("26");
    expect(
      await page.evaluate(
        (key) => window.localStorage.getItem(key),
        STORAGE_KEY
      )
    ).toBe("26");
  });

  test("数値欄にフォーカスがあっても未編集なら別タブ相当のstorageイベントで同期値に更新される（#530）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toHaveAttribute("open", "");

    const num = page.locator("#chapter-number");
    await num.focus();

    await page.evaluate((key) => {
      window.localStorage.setItem(key, "9");
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }, STORAGE_KEY);

    await expect(num).toHaveValue("9");
    await expect(page.locator("#chapter-range")).toHaveValue("9");
  });

  test("数値欄を編集中に空にしても確定済みの読了章は保持され、確定時に0が保存される（#440）", async ({
    page,
  }) => {
    await setChapter(page, 25);
    await page.goto("/");
    await expect(page.locator("#chapter-dialog")).toHaveAttribute("open", "");

    const num = page.locator("#chapter-number");
    await num.fill("");
    await expect(page.locator("#chapter-range")).toHaveValue("25");
    expect(
      await page.evaluate(
        (key) => window.localStorage.getItem(key),
        STORAGE_KEY
      )
    ).toBe("25");

    // 確定（change）では明示的な空欄は0として保存される
    await num.blur();
    await expect(page.locator("#chapter-range")).toHaveValue("0");
    expect(
      await page.evaluate(
        (key) => window.localStorage.getItem(key),
        STORAGE_KEY
      )
    ).toBe("0");
  });

  // ナビのリンクによる ClientRouter 遷移では、astro:page-load でのゲート再適用が必要（#764）
  async function navigateByNav(
    page: import("@playwright/test").Page,
    path: string
  ) {
    await setChapter(page, 25);
    // トップの読了章ダイアログが開くとナビを押せないため、表示済みにしておく
    await page.addInitScript(() => {
      window.sessionStorage.setItem("hailmary-dialog-shown", "true");
    });
    await page.goto("/");
    await expect(page.locator("#nav-chapter-status")).toHaveText("第25章まで");
    await page.evaluate(() => {
      (window as unknown as { __noReload: boolean }).__noReload = true;
    });

    await page.locator(`.site-nav a.nav-link[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
  }

  const wasNotReloaded = (page: import("@playwright/test").Page) =>
    page.evaluate(
      () => (window as unknown as { __noReload?: boolean }).__noReload === true
    );

  test("ナビで物理ページへ遷移した先でもゲートが解放される（#764）", async ({
    page,
  }) => {
    await navigateByNav(page, "/physics/");

    for (const id of ["#phase05", "#phase06"]) {
      const gate = page.locator(id);
      await expect(gate).toHaveClass(/is-unlocked/);
      await expect(gate.locator(".phase-title")).toBeVisible();
    }
    expect(await wasNotReloaded(page)).toBe(true);
  });

  test("ナビでstoryページへ遷移した先でも章条件付き6項目が解放される（#764）", async ({
    page,
  }) => {
    await navigateByNav(page, "/story/");

    const items = page.locator(".timeline-item[data-min-chapter]");
    await expect(items).toHaveCount(6);
    for (const item of await items.all()) {
      await expect(item).toHaveAttribute("href", /.+/);
      await expect(item.locator(".tl-title")).not.toHaveText("???");
    }
    expect(await wasNotReloaded(page)).toBe(true);
  });

  const boundaries = [
    { chapter: 8, mid: false, late: false },
    { chapter: 9, mid: true, late: false },
    { chapter: 24, mid: true, late: false },
    { chapter: 25, mid: true, late: true },
  ];

  for (const { chapter, mid, late } of boundaries) {
    const state = `9章ゲート${mid ? "解放" : "ロック"}・25章ゲート${late ? "解放" : "ロック"}`;

    test(`第${chapter}章の物理ページは${state}（#661）`, async ({ page }) => {
      await setChapter(page, chapter);
      await page.goto("/physics/");
      // ロック状態は静的HTMLの初期値と同じなので、ゲート判定の実行後に検査する
      await expect(page.locator("#nav-chapter-status")).toHaveText(
        `第${chapter}章まで`
      );

      for (const [id, unlocked] of [
        ["#phase05", mid],
        ["#phase06", late],
      ] as const) {
        const gate = page.locator(id);
        const title = gate.locator(".phase-title");
        if (unlocked) {
          await expect(gate).toHaveClass(/is-unlocked/);
          await expect(title).toBeVisible();
        } else {
          await expect(gate).not.toHaveClass(/is-unlocked/);
          await expect(title).toHaveCount(0);
        }
      }
    });

    test(`第${chapter}章のstoryページは${state}（#661）`, async ({ page }) => {
      await setChapter(page, chapter);
      await page.goto("/story/");
      await expect(page.locator("#nav-chapter-status")).toHaveText(
        `第${chapter}章まで`
      );

      for (const act of [
        {
          id: "#act3",
          min: 9,
          count: 4,
          heading: "ロッキーとの出会い",
          unlocked: mid,
        },
        {
          id: "#act4",
          min: 25,
          count: 2,
          heading: "終盤の決断",
          unlocked: late,
        },
      ]) {
        await expect(page.locator(`${act.id} .act-title`)).toHaveText(
          act.unlocked ? act.heading : "???"
        );

        const items = page.locator(
          `.timeline-item[data-min-chapter="${act.min}"]`
        );
        await expect(items).toHaveCount(act.count);
        for (const item of await items.all()) {
          const title = item.locator(".tl-title");
          if (act.unlocked) {
            await expect(item).toHaveAttribute("href", /.+/);
            await expect(title).not.toHaveText("???");
          } else {
            await expect(item).not.toHaveAttribute("href", /.*/);
            await expect(title).toHaveText("???");
          }
        }
      }
    });
  }
});
