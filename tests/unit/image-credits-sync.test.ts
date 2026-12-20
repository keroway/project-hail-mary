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

// 画像ルートからの相対パス(第1列) → 表の最終列に記録した SHA-256
function documentedImages(): Map<string, string> {
  const source = readFileSync(join(ROOT, "docs/image-credits.md"), "utf8");
  const rows = source
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim())
    )
    .filter((cells) => IMAGE_EXT.test(cells[0] ?? ""));
  return new Map(rows.map((cells) => [cells[0] ?? "", cells.at(-1) ?? ""]));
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
