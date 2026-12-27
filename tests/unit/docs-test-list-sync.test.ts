import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");
const DOC_FILES = ["README.md", "CLAUDE.md"];

// tests/unit・tests/playwright にテストファイルを追加した際、README.md/CLAUDE.md
// のディレクトリ構成節への追記が漏れる事象が繰り返し発生している
// (#195, #204, #247, #258, #268, #306, #316, #324, #330)。ci-workflow-filters.test.ts
// と同様に、実ファイル名の集合とdocs本文中の記載を機械的に比較し再発を検知する(#331)。

// Vitest / Playwright は下位ディレクトリも再帰的に収集するので、ここも揃える。
// 文書側はファイル名だけを書くため、同名ファイルは集合で1件に潰れる前に失敗させる。
function actualTestFiles(dir: string, suffix: string): Set<string> {
  const names = new Set<string>();
  for (const path of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    if (!path.endsWith(suffix)) continue;
    const name = basename(path);
    if (names.has(name)) {
      throw new Error(`同名のテストファイルが複数あります: ${name}`);
    }
    names.add(name);
  }
  return names;
}

// 構成ツリーの枝(├── / └──)の直後にある名前だけを一覧項目とみなす。
// 説明欄で別のテストを参照していても、一覧行の代わりにはしない(#688)。
function docTestFileEntries(source: string, suffix: string): Set<string> {
  const names = new Set<string>();
  for (const [, path] of source.matchAll(/[├└]── ([\w./-]+)/g)) {
    if (path.endsWith(suffix)) names.add(basename(path));
  }
  return names;
}

function readDoc(docFile: string): string {
  return readFileSync(join(ROOT, docFile), "utf8");
}

describe.each(DOC_FILES)("%s のテスト一覧", (docFile) => {
  it("tests/unit/*.test.ts の記載が実ファイルと一致する", () => {
    expect(docTestFileEntries(readDoc(docFile), ".test.ts")).toEqual(
      actualTestFiles(join(ROOT, "tests/unit"), ".test.ts")
    );
  });

  it("tests/playwright/*.spec.ts の記載が実ファイルと一致する", () => {
    expect(docTestFileEntries(readDoc(docFile), ".spec.ts")).toEqual(
      actualTestFiles(join(ROOT, "tests/playwright"), ".spec.ts")
    );
  });

  it.each([
    ["a11y.spec.ts", ".spec.ts"],
    ["rendered-html.test.ts", ".test.ts"],
  ])(
    "説明欄の参照が残っていても %s の一覧行の欠落を検出する",
    (name, suffix) => {
      const source = readDoc(docFile);
      const withoutEntry = source
        .split("\n")
        .filter((line) => !line.includes(`── ${name}`))
        .join("\n");
      expect(withoutEntry).toContain(name);
      expect(docTestFileEntries(source, suffix)).toContain(name);
      expect(docTestFileEntries(withoutEntry, suffix)).not.toContain(name);
    }
  );
});

describe("actualTestFiles", () => {
  function withTree(paths: string[], run: (root: string) => void) {
    const root = mkdtempSync(join(tmpdir(), "test-list-sync-"));
    try {
      for (const path of paths) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), "");
      }
      run(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  it("下位ディレクトリのテストを含め、fixture は除く", () => {
    withTree(
      ["a.test.ts", "nested/deep/b.test.ts", "fixtures/C.astro"],
      (root) => {
        const actual = actualTestFiles(root, ".test.ts");
        expect(actual).toEqual(new Set(["a.test.ts", "b.test.ts"]));
        // 直下の a.test.ts だけを書いた文書は、下位の記載漏れとして不一致になる
        expect(new Set(["a.test.ts"])).not.toEqual(actual);
      }
    );
  });

  it("別ディレクトリの同名テストは黙って統合せず失敗する", () => {
    withTree(["a.test.ts", "nested/a.test.ts"], (root) => {
      expect(() => actualTestFiles(root, ".test.ts")).toThrow("a.test.ts");
    });
  });
});
