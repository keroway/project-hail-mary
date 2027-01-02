import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");
const IMAGE_DIR = join(ROOT, "src/assets/images");
const IMAGE_EXT = /\.(?:jpe?g|png|webp|avif|svg)$/i;

// hero 画像の出典が commit メッセージにしか残らず、ファイル単位で追跡できなかった(#410)。
// src/assets/images の実ファイル集合と docs/image-credits.md の記載を比較し、
// 画像追加時の記載漏れを検知する。同名での差し替えは内容の SHA-256 で検知する(#623)。

function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

// 下位ディレクトリも含め、画像ルートからの相対パス → 内容
function actualImages(dir: string = IMAGE_DIR): Map<string, Buffer> {
  return new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => !entry.isDirectory() && IMAGE_EXT.test(entry.name))
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        // 台帳はスラッシュ区切りで書くので、Windows の区切り文字を揃える
        return [relative(dir, path).split(sep).join("/"), readFileSync(path)];
      })
  );
}

const COLUMNS = [
  "ファイル",
  "提供元",
  "元ページ URL",
  "ライセンス",
  "状態",
  "SHA-256",
];

type LedgerRow = { line: number; cells: string[] };

function readLedger(): string {
  return readFileSync(join(ROOT, "docs/image-credits.md"), "utf8");
}

// 第1列が画像ファイル名の行を、行番号付きで取り出す
function ledgerRows(source: string): LedgerRow[] {
  return source.split("\n").flatMap((raw, index) => {
    const text = raw.trim();
    if (!text.startsWith("|")) return [];
    const cells = text
      .split("|")
      .slice(1)
      .map((cell) => cell.trim());
    // 末尾の区切りが作る空要素だけを除く。区切りの後ろの実データは列数に数える
    if (text.endsWith("|")) cells.pop();
    const isHeader = cells[0] === COLUMNS[0];
    const isSeparator = cells.every((cell) => /^:?-+:?$/.test(cell));
    return isHeader || isSeparator ? [] : [{ line: index + 1, cells }];
  });
}

// 列の過不足・空欄・同一パスの重複行を返す。Map 化すると失われるので先に検査する
function ledgerProblems(source: string): string[] {
  const firstLines = new Map<string, number>();
  return ledgerRows(source).flatMap(({ line, cells }) => {
    const file = cells[0] ?? "";
    const problems: string[] = [];
    const firstLine = firstLines.get(file);
    if (firstLine === undefined) {
      firstLines.set(file, line);
    } else {
      problems.push(`${file}: ${line}行目が${firstLine}行目と重複`);
    }
    if (cells.length !== COLUMNS.length) {
      problems.push(
        `${file}: ${line}行目が${cells.length}列(${COLUMNS.length}列必要)`
      );
    } else {
      problems.push(
        ...COLUMNS.filter((_, i) => cells[i] === "").map(
          (column) => `${file}: ${line}行目の「${column}」が空欄`
        )
      );
    }
    return problems;
  });
}

// 画像ルートからの相対パス(第1列) → 表の最終列に記録した SHA-256
function documentedImages(): Map<string, string> {
  return new Map(
    ledgerRows(readLedger())
      .filter(({ cells }) => IMAGE_EXT.test(cells[0] ?? ""))
      .map(({ cells }) => [cells[0] ?? "", cells.at(-1) ?? ""])
  );
}

// 記録と内容が一致しない画像を、現在のハッシュ付きで返す(台帳の更新にそのまま使える)
function staleImages(
  actual: Map<string, Buffer>,
  documented: Map<string, string>
): string[] {
  return [...actual]
    .filter(([file, content]) => documented.get(file) !== sha256(content))
    .map(([file, content]) => `${file}: ${sha256(content)}`);
}

describe("docs/image-credits.md", () => {
  it("src/assets/images の全ファイルが表に記載されている", () => {
    expect(new Set(documentedImages().keys())).toEqual(
      new Set(actualImages().keys())
    );
  });

  it("表の SHA-256 が画像の内容と一致する", () => {
    expect(staleImages(actualImages(), documentedImages())).toEqual([]);
  });

  it("表の全行が6列で空欄がなく、パスが重複していない", () => {
    expect(ledgerProblems(readLedger())).toEqual([]);
  });

  it("空欄・列欠落・重複行を対象名付きで報告する", () => {
    const valid = "| a.jpg | 不明 | 不明 | 不明 | 要特定 | hash |";

    expect(ledgerProblems(valid)).toEqual([]);
    expect(ledgerProblems("| a.jpg |  |\t| 　 | 要特定 | hash |")).toEqual([
      "a.jpg: 1行目の「提供元」が空欄",
      "a.jpg: 1行目の「元ページ URL」が空欄",
      "a.jpg: 1行目の「ライセンス」が空欄",
    ]);
    expect(ledgerProblems("| a.jpg | 不明 | 不明 | 要特定 | hash |")).toEqual([
      "a.jpg: 1行目が5列(6列必要)",
    ]);
    expect(ledgerProblems(`${valid}\n${valid}`)).toEqual([
      "a.jpg: 2行目が1行目と重複",
    ]);
    expect(ledgerProblems("|  | 不明 | 不明 | 不明 | 要特定 | hash |")).toEqual(
      [": 1行目の「ファイル」が空欄"]
    );
    expect(ledgerProblems(`${valid} extra`)).toEqual([
      "a.jpg: 1行目が7列(6列必要)",
    ]);
  });

  it("同名のまま内容が変わった画像を対象名付きで報告する", () => {
    const before = Buffer.from("before");
    const after = Buffer.from("after");
    const documented = new Map([
      ["same.jpg", sha256(before)],
      ["replaced.jpg", sha256(before)],
    ]);
    const actual = new Map([
      ["same.jpg", before],
      ["replaced.jpg", after],
    ]);

    expect(staleImages(actual, documented)).toEqual([
      `replaced.jpg: ${sha256(after)}`,
    ]);
  });

  it("下位ディレクトリの同名画像を相対パスで区別して検査する", () => {
    const dir = mkdtempSync(join(tmpdir(), "image-credits-"));
    try {
      const top = Buffer.from("top");
      const nested = Buffer.from("nested");
      mkdirSync(join(dir, "sub"));
      // 画像の拡張子を持つディレクトリは読み取り対象にしない
      mkdirSync(join(dir, "sub/archive.jpg"));
      writeFileSync(join(dir, "same.jpg"), top);
      writeFileSync(join(dir, "sub/same.jpg"), nested);
      const actual = actualImages(dir);
      const topOnly = new Map([["same.jpg", sha256(top)]]);
      const both = new Map([...topOnly, ["sub/same.jpg", sha256(nested)]]);
      const replaced = new Map([...topOnly, ["sub/same.jpg", sha256(top)]]);

      // 記載漏れ
      expect(new Set(actual.keys())).not.toEqual(new Set(topOnly.keys()));
      expect(staleImages(actual, topOnly)).toEqual([
        `sub/same.jpg: ${sha256(nested)}`,
      ]);
      // 内容変更
      expect(staleImages(actual, replaced)).toEqual([
        `sub/same.jpg: ${sha256(nested)}`,
      ]);
      // 両方一致
      expect(new Set(actual.keys())).toEqual(new Set(both.keys()));
      expect(staleImages(actual, both)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
