import { describe, expect, it } from "vitest";
import {
  type ConsoleMessageLike,
  isExpectedMainDocument404,
} from "../playwright/expected-console-error";

const MAIN = "http://localhost:4321/this-page-does-not-exist-xyz";

function msg(type: string, text: string, url: string): ConsoleMessageLike {
  return { type: () => type, text: () => text, location: () => ({ url }) };
}

describe("isExpectedMainDocument404", () => {
  it("メイン文書の 404 応答を表すブラウザーのエラーは想定内", () => {
    expect(
      isExpectedMainDocument404(
        msg(
          "error",
          "Failed to load resource: the server responded with a status of 404 (Not Found)",
          MAIN
        ),
        MAIN
      )
    ).toBe(true);
  });

  it("サブリソースの 404 は想定外", () => {
    expect(
      isExpectedMainDocument404(
        msg(
          "error",
          "Failed to load resource: the server responded with a status of 404 (Not Found)",
          "http://localhost:4321/missing.png"
        ),
        MAIN
      )
    ).toBe(false);
  });

  it("本文に 404 を含むだけのアプリ由来エラーは想定外", () => {
    expect(
      isExpectedMainDocument404(
        msg("error", "missing illustration 404", MAIN),
        MAIN
      )
    ).toBe(false);
  });

  it("無関係なエラーは想定外", () => {
    expect(
      isExpectedMainDocument404(msg("error", "other error", MAIN), MAIN)
    ).toBe(false);
  });
});
