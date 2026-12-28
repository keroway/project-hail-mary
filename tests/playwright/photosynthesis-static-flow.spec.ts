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

    // 経路ごとの向き(#705)。順序は SVG 内の並びと同じ。
    const routes = [
      { name: "光→光反応", direction: [1, 0] },
      { name: "光反応→カルビン回路", direction: [1, 0] },
      { name: "光反応→生成物", direction: [0, 1] },
      { name: "カルビン回路→生成物", direction: [0, 1] },
    ];
    const groups = flow.locator(":scope > g");
    await expect(groups).toHaveCount(routes.length);

    for (const [index, { name, direction }] of routes.entries()) {
      const arrow = await groups.nth(index).evaluate((group) => {
        const line = group.querySelector("line");
        const head = group.querySelector("polygon");
        if (!line || !head) throw new Error("線か矢じりがない");

        // 水平・垂直の line は外接矩形の片辺が 0 で toBeVisible に使えないため、
        // 祖先を含む computed style で描画状態を判定する。
        const isRendered = (element: Element) => {
          for (let e: Element | null = element; e; e = e.parentElement) {
            const style = getComputedStyle(e);
            if (style.display === "none" || Number(style.opacity) === 0) {
              return false;
            }
          }
          return getComputedStyle(element).visibility === "visible";
        };
        const isPainted = (color: string, opacity: string) =>
          color !== "none" &&
          !/^rgba\(.*,\s*0\)$/.test(color) &&
          Number(opacity) > 0;
        // transform による反転も拾えるよう画面座標に変換する。
        const toScreen = (
          element: SVGGraphicsElement,
          x: number,
          y: number
        ) => {
          const matrix = element.getScreenCTM();
          if (!matrix) throw new Error("描画されていない");
          const point = new DOMPoint(x, y).matrixTransform(matrix);
          return [point.x, point.y];
        };

        const lineStyle = getComputedStyle(line);
        const headStyle = getComputedStyle(head);
        return {
          lineRendered: isRendered(line),
          headRendered: isRendered(head),
          linePainted:
            isPainted(lineStyle.stroke, lineStyle.strokeOpacity) &&
            Number.parseFloat(lineStyle.strokeWidth) > 0,
          headPainted: isPainted(headStyle.fill, headStyle.fillOpacity),
          stroke: lineStyle.stroke,
          fill: headStyle.fill,
          start: toScreen(line, line.x1.baseVal.value, line.y1.baseVal.value),
          end: toScreen(line, line.x2.baseVal.value, line.y2.baseVal.value),
          vertices: Array.from(head.points, (p) => toScreen(head, p.x, p.y)),
        };
      });

      expect(arrow.lineRendered, `${name}: 線が描画される`).toBe(true);
      expect(arrow.headRendered, `${name}: 矢じりが描画される`).toBe(true);
      expect(arrow.linePainted, `${name}: 線の stroke が有効`).toBe(true);
      expect(arrow.headPainted, `${name}: 矢じりの fill が有効`).toBe(true);
      // 色指定が外れると fill は既定の黒になるので、線と同色であることも見る。
      expect(arrow.fill, `${name}: 矢じりと線が同色`).toBe(arrow.stroke);

      // 進行方向の位置(along)と、そこからの横ずれ(across)に分解する。
      const [dx, dy] = direction;
      const project = ([x, y]: number[]) => ({
        along: (x - arrow.start[0]) * dx + (y - arrow.start[1]) * dy,
        across: (y - arrow.start[1]) * dx - (x - arrow.start[0]) * dy,
      });
      const end = project(arrow.end);
      const [tip, ...base] = arrow.vertices
        .map(project)
        .sort((a, b) => b.along - a.along);

      expect(end.along, `${name}: 線が進行方向に伸びる`).toBeGreaterThan(1);
      expect(end.across, `${name}: 線が進行方向と平行`).toBeCloseTo(0, 0);
      expect(base, `${name}: 矢じりは三角形`).toHaveLength(2);
      expect(tip.along, `${name}: 先端が線の終点より先`).toBeGreaterThan(
        end.along + 1
      );
      expect(tip.across, `${name}: 先端が線の延長上`).toBeCloseTo(0, 0);
      for (const vertex of base) {
        expect(vertex.along, `${name}: 底辺が線の終点`).toBeCloseTo(
          end.along,
          0
        );
      }
    }
  });

  test("通常の動きでは静的な矢印は隠れる", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/biology/");

    await expect(page.locator("html")).not.toHaveAttribute("data-motion");
    await expect(page.getByTestId("photosynthesis-static-flow")).toBeHidden();
  });
});
