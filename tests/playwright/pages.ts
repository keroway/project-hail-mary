/**
 * smoke / a11y の両 spec が検査する対象ページ。
 *
 * **ここが唯一の定義。** 以前は spec ごとに同じ配列を持っており、ルートを増減したときに
 * 片方だけ更新して検査対象がずれるおそれがあった (PR #163 のレビュー指摘)。
 * ページを追加・削除するときはこのファイルだけを変更する。
 */
export const PAGES = [
  { path: "/", h1: /^プロジェクト・ヘイルメアリー\s*科学入門ガイド$/ },
  { path: "/story/", h1: /^ストーリー順に読む$/ },
  { path: "/physics/", h1: /科学入門ガイド\s*—\s*物理学編$/ },
  { path: "/chemistry/", h1: /科学入門ガイド\s*—\s*化学編$/ },
  { path: "/biology/", h1: /科学入門ガイド\s*—\s*生物編$/ },
  { path: "/math/", h1: /科学入門ガイド\s*—\s*数学編$/ },
  { path: "/notes/", h1: /科学入門ガイド\s*—\s*余談・コラム編$/ },
] as const;

/**
 * src/pages の静的ページ(.astro / .md)を公開パスに変換する。404 は別途検査するため除く。
 * index はルート、それ以外は末尾スラッシュ付き(例: physics.astro → /physics/)。
 * Astro がルートにしない `_` 始まり・隠しファイル(.well-known を除く)と、動的ルート([param])は対象外。
 */
export function pagePathsFromFiles(files: readonly string[]): string[] {
  return files
    .map((f) => f.split("\\").join("/"))
    .filter((f) => /\.(astro|md)$/.test(f))
    .map((f) => f.replace(/\.(astro|md)$/, ""))
    .filter((name) =>
      name
        .split("/")
        .every(
          (seg) =>
            !seg.startsWith("_") &&
            !(seg.startsWith(".") && seg !== ".well-known") &&
            !/[[\]]/.test(seg)
        )
    )
    .filter((name) => name !== "404")
    .map((name) =>
      name === "index" ? "/" : `/${name.replace(/\/index$/, "")}/`
    )
    .sort();
}

/** 2 つのパス集合の差分。片側にだけあるパスを返す。 */
export function diffPaths(
  actual: readonly string[],
  expected: readonly string[]
): { onlyInActual: string[]; onlyInExpected: string[] } {
  const a = new Set(actual);
  const e = new Set(expected);
  return {
    onlyInActual: [...a].filter((p) => !e.has(p)).sort(),
    onlyInExpected: [...e].filter((p) => !a.has(p)).sort(),
  };
}
