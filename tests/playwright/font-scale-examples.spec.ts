import { expect, test } from "@playwright/test";

const STORAGE_KEY = "hailmary-ui-prefs";

// #520: 計算例・一覧の固定 font-size が文字サイズ設定に追従すること
test.describe("文字サイズ設定が数学編・余談編の例・一覧にも反映される(#520)", () => {
  for (const path of ["/math/", "/notes/"]) {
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

// #524: 化学編の比較表・生物編の比較カードも文字サイズ設定に追従すること
test.describe("文字サイズ設定が化学編・生物編の比較表・カードにも反映される(#524)", () => {
  const targets = [
    { path: "/chemistry/", selector: ".chem-table td" },
    { path: "/chemistry/", selector: ".chem-table th" },
    { path: "/biology/", selector: ".compare-card ul li" },
    { path: "/biology/", selector: ".compare-card .cc-title" },
  ];
  for (const { path, selector } of targets) {
    test(`${path} ${selector}: 特大で標準より大きくなる`, async ({ page }) => {
      await page.addInitScript(() =>
        window.localStorage.setItem("hailmary-chapter", "9")
      );
      await page.goto(path);
      const el = page.locator(selector).first();
      const readSize = () =>
        el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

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

// #528: ネタバレ解放前の案内(見出し・説明・読了章設定リンク)も文字サイズ設定に追従すること
test.describe("文字サイズ設定がネタバレゲートの案内にも反映される(#528)", () => {
  const targets = [
    ".spoiler-gate-title",
    ".spoiler-gate-desc",
    ".spoiler-gate-link",
  ];
  for (const selector of targets) {
    test(`/physics ${selector}: 特大で標準より大きくなる`, async ({ page }) => {
      await page.addInitScript(() =>
        window.localStorage.setItem("hailmary-chapter", "0")
      );
      await page.goto("/physics/");
      const el = page.locator(selector).first();
      const readSize = () =>
        el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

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

// #539: 図の見出し・説明文・スクロール案内と数式ノート内の記号も文字サイズ設定に追従すること
test.describe("文字サイズ設定が図の説明文と数式ノート内の記号にも反映される(#539)", () => {
  const selectors = [
    ".science-diagram-title",
    ".science-diagram-caption",
    ".science-diagram-mobile-note",
    ".formula-note span",
  ];
  // 見出しは幅600px以下で別指定があるため、両方の幅で確かめる
  for (const width of [1280, 390]) {
    for (const selector of selectors) {
      test(`/physics ${selector}（幅${width}px）: 特大で標準の1.24倍になる`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.addInitScript(() =>
          window.localStorage.setItem("hailmary-chapter", "9")
        );
        await page.goto("/physics/");
        const el = page.locator(selector).first();
        const readSize = () =>
          el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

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

        expect(await readSize()).toBeCloseTo(base * 1.24, 1);
      });
    }
  }
});

// #531: 表示設定パネルの項目名も文字サイズ設定に追従すること
test("表示設定パネルの項目名が特大で標準より大きくなる(#531)", async ({
  page,
}) => {
  await page.goto("/physics/");
  await page.locator("#accessibility-toggle").click();
  const labels = page.locator("#accessibility-panel .accessibility-label");
  await expect(labels).toHaveCount(4);
  await expect(labels.first()).toBeVisible();
  const readSize = () =>
    labels.evaluateAll((els) =>
      els.map((e) => parseFloat(getComputedStyle(e).fontSize))
    );

  const base = await readSize();

  await page.evaluate(
    (key) =>
      window.localStorage.setItem(key, JSON.stringify({ fontScale: "xlarge" })),
    STORAGE_KEY
  );
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute(
    "data-font-scale",
    "xlarge"
  );
  await page.locator("#accessibility-toggle").click();
  await expect(labels.first()).toBeVisible();

  const scaled = await readSize();
  for (const [i, size] of scaled.entries()) {
    expect(size).toBeGreaterThan(base[i]);
  }
});

// #556: トップの教科カード・使い方ガイド・リンク下の説明とストーリー順末尾の案内も追従すること
test.describe("文字サイズ設定がトップとストーリー順の説明文にも反映される(#556)", () => {
  const targets = [
    { path: "/", selector: ".subject-card-title" },
    { path: "/", selector: ".subject-card-desc" },
    { path: "/", selector: ".og-body strong" },
    { path: "/", selector: ".og-body span" },
    { path: "/", selector: 'a.btn[href="/story/"] + p' },
    { path: "/", selector: 'a.btn[href="/notes/"] + p' },
    { path: "/story/", selector: ".story-end-note" },
    // #585: ページ移動用のリンク自体
    { path: "/", selector: 'a.btn[href="/story/"]' },
    { path: "/", selector: 'a.btn[href="/notes/"]' },
    { path: "/story/", selector: 'a.btn[href="/"]' },
    { path: "/404/", selector: 'a.btn[href="/"]' },
  ];
  for (const { path, selector } of targets) {
    test(`${path} ${selector}: 特大で標準の1.24倍になる`, async ({ page }) => {
      await page.goto(path);
      const el = page.locator(selector).first();
      const readSize = () =>
        el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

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

      expect(await readSize()).toBeCloseTo(base * 1.24, 1);
    });
  }
});

// #572: 本文内の小見出し・レベル表示・章見出し・読了章の表示も追従すること
test.describe("文字サイズ設定が小見出し・章見出し・レベル表示にも反映される(#572)", () => {
  const targets = [
    { path: "/physics/", selector: "h3.block-label" },
    { path: "/physics/", selector: ".level-badge" },
    { path: "/physics/", selector: ".question-box .q-label" },
    { path: "/physics/", selector: ".spoiler-warn" },
    { path: "/story/", selector: ".act-title" },
    { path: "/story/", selector: ".act-num" },
    { path: "/story/", selector: ".act-range" },
    { path: "/", selector: ".cc-text" },
    { path: "/", selector: ".cd-title" },
    { path: "/", selector: ".cs-status" },
    // #586: 読了章バーと章設定ダイアログの操作ボタン・入力ラベル・注意書き
    { path: "/", selector: ".cc-change" },
    { path: "/", selector: ".cd-confirm" },
    { path: "/", selector: ".cd-sub" },
    { path: "/", selector: ".cs-custom-label" },
    { path: "/", selector: ".cs-number-unit" },
    { path: "/", selector: ".cs-preset-note" },
    // #593: 使い方ガイド・読了章の見出しと、項目番号・節番号・件数・対象表示
    { path: "/", selector: ".og-close" },
    { path: "/", selector: ".og-eyebrow" },
    { path: "/", selector: ".cc-label" },
    { path: "/", selector: ".subject-card-count" },
    { path: "/story/", selector: ".tl-code" },
    { path: "/physics/", selector: ".phase-number" },
    { path: "/physics/", selector: ".meta-tag" },
  ];
  for (const { path, selector } of targets) {
    test(`${path} ${selector}: 特大で標準の1.24倍になる`, async ({ page }) => {
      await page.addInitScript(() =>
        window.localStorage.setItem("hailmary-chapter", "30")
      );
      await page.goto(path);
      const el = page.locator(selector).first();
      const readSize = () =>
        el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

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

      expect(await readSize()).toBeCloseTo(base * 1.24, 1);
    });
  }
});

// #578: 共通ナビ(ホーム・教科リンク・読了章表示)と本文スキップリンクも追従すること
test.describe("文字サイズ設定が共通ナビとスキップリンクにも反映される(#578)", () => {
  // 幅600px以下はナビに別指定があるため、両方の幅で確かめる
  for (const width of [1280, 375]) {
    test(`幅${width}px: 特大で標準の1.24倍になる`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/physics/");
      const elements = page.locator(
        ".skip-link, .nav-home, .nav-link, .nav-status-label, .nav-chapter"
      );
      // スキップリンク・ホーム・教科リンク6件・読了章の見出しと表示
      await expect(elements).toHaveCount(10);
      const readSizes = () =>
        elements.evaluateAll((els) =>
          els.map((e) => parseFloat(getComputedStyle(e).fontSize))
        );

      const base = await readSizes();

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

      const scaled = await readSizes();
      for (const [i, size] of scaled.entries()) {
        expect(size).toBeCloseTo(base[i] * 1.24, 1);
      }

      // 拡大しても教科リンクが画面の外へはみ出さないこと
      for (const link of await page.locator(".nav-link").all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
      }
    });
  }
});

// #526: トップの読了章設定とストーリー順のタイムラインも文字サイズ設定に追従すること
test.describe("文字サイズ設定がトップの読了章設定・ストーリー順にも反映される(#526)", () => {
  const targets = [
    { path: "/", selector: ".cs-preset" },
    { path: "/", selector: ".cs-number" },
    { path: "/story/", selector: ".tl-title" },
    { path: "/story/", selector: ".tl-meta" },
  ];
  for (const { path, selector } of targets) {
    test(`${path} ${selector}: 特大で標準より大きくなる`, async ({ page }) => {
      await page.addInitScript(() =>
        window.localStorage.setItem("hailmary-chapter", "9")
      );
      await page.goto(path);
      const el = page.locator(selector).first();
      const readSize = () =>
        el.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));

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
