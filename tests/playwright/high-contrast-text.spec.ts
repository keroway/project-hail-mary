import { expect, type Page, test } from "@playwright/test";

// コントラスト「高め」で、半透明色を直接指定していた文字が明るくなることを検証する (#737)。
// 色はすべて明るい文字色の半透明なので、不透明度が上がることを「明るくなる」とみなす。
const targets = [
  {
    path: "/physics/",
    selector: ".nav-status-label",
    property: "color",
    standard: "rgba(232, 244, 253, 0.5)",
  },
  {
    path: "/physics/",
    selector: ".accessibility-option:not(.is-active)",
    property: "color",
    standard: "rgba(232, 244, 253, 0.84)",
  },
  {
    path: "/physics/",
    selector: ".experiment-steps li",
    property: "color",
    standard: "rgba(232, 244, 253, 0.8)",
  },
  {
    path: "/chemistry/",
    selector: ".chem-table td",
    property: "color",
    standard: "rgba(232, 244, 253, 0.8)",
  },
  {
    path: "/biology/",
    selector: ".compare-card ul li",
    property: "color",
    standard: "rgba(232, 244, 253, 0.75)",
  },
  {
    path: "/math/",
    selector: "ul.note-list",
    property: "color",
    standard: "rgba(232, 244, 253, 0.75)",
  },
  {
    path: "/notes/",
    selector: "ul.note-list",
    property: "color",
    standard: "rgba(232, 244, 253, 0.75)",
  },
  {
    path: "/physics/",
    selector: ".science-diagram-title",
    property: "color",
    standard: "rgba(232, 244, 253, 0.88)",
  },
  {
    path: "/physics/",
    // .diagram-label-warm は意図した黄色なので対象外。
    selector: "text.diagram-label:not(.diagram-label-warm)",
    property: "fill",
    standard: "rgba(232, 244, 253, 0.82)",
  },
] as const;

const HIGH = "rgba(247, 251, 255, 0.9)";

// 対象の要素がすべて同じ色であることを見るため、色の種類を返す。
const computedColors = (
  page: Page,
  selector: string,
  property: "color" | "fill"
) =>
  page
    .locator(selector)
    .evaluateAll(
      (elements, name) => [
        ...new Set(
          elements.map((el) => getComputedStyle(el).getPropertyValue(name))
        ),
      ],
      property
    );

for (const { path, selector, property, standard } of targets) {
  test(`${path}: ${selector} の文字色がコントラスト「高め」で明るくなる`, async ({
    page,
  }) => {
    // 余談編の一覧はネタバレゲート内にあるので、読了章を設定して解放する。
    await page.addInitScript(() =>
      window.localStorage.setItem("hailmary-chapter", "9")
    );
    await page.goto(path);
    await expect
      .poll(() => computedColors(page, selector, property))
      .toEqual([standard]);

    await page.evaluate(() => {
      document.documentElement.dataset.contrast = "high";
    });

    // .accessibility-option は色の transition があるため poll する。
    await expect
      .poll(() => computedColors(page, selector, property))
      .toEqual([HIGH]);
  });
}
