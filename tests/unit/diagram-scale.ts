/**
 * global.css から図の文字倍率を読む。BaseLayout.astro が切り替える属性
 * (data-diagram-scale)のルールに限って読み、セレクターがずれたら NaN になる(#691)。
 */
export function diagramFontScales(css: string) {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const read = (selector: string) =>
    Number(
      rules.match(
        new RegExp(
          `(?:^|\\})\\s*${selector}\\s*\\{[^}]*?--diagram-font-scale:\\s*([\\d.]+)`
        )
      )?.[1]
    );
  return {
    standard: read(":root"),
    large: read("html\\[data-diagram-scale=['\"]large['\"]\\]"),
  };
}
