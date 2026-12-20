import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

function actualImages(): Map<string, Buffer> {
  return new Map(
    readdirSync(IMAGE_DIR)
      .filter((file) => IMAGE_EXT.test(file))
      .map((file) => [file, readFileSync(join(IMAGE_DIR, file))])
  );
}

// ファイル名(第1列) → 表の最終列に記録した SHA-256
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
});
