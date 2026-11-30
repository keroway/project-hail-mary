import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");
const IMAGE_EXT = /\.(?:jpe?g|png|webp|avif|svg)$/i;

// hero 画像の出典が commit メッセージにしか残らず、ファイル単位で追跡できなかった(#410)。
// src/assets/images の実ファイル集合と docs/image-credits.md の記載を比較し、
// 画像追加時の記載漏れを検知する。

function actualImages(): Set<string> {
  return new Set(
    readdirSync(join(ROOT, "src/assets/images")).filter((file) =>
      IMAGE_EXT.test(file)
    )
  );
}

function documentedImages(): Set<string> {
  const source = readFileSync(join(ROOT, "docs/image-credits.md"), "utf8");
  const names = source
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .map((line) => line.split("|")[1]?.trim() ?? "")
    .filter((cell) => IMAGE_EXT.test(cell));
  return new Set(names);
}

describe("docs/image-credits.md", () => {
  it("src/assets/images の全ファイルが表に記載されている", () => {
    expect(documentedImages()).toEqual(actualImages());
  });
});
