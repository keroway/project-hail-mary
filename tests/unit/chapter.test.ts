import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clampChapter,
  compactLabel,
  MAX_CHAPTER,
  navLabel,
  parseChapterInput,
  readChapter,
  STORAGE_KEY,
  setChapter,
  statusLabel,
  syncChapterFromStorage,
} from "../../src/scripts/chapter";

function stubThrowingStorage() {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new DOMException("blocked", "SecurityError");
    },
    setItem: () => {
      throw new DOMException("blocked", "SecurityError");
    },
  });
}

function stubDocument() {
  vi.stubGlobal("document", { dispatchEvent: vi.fn() });
}

describe("parseChapterInput", () => {
  it("指数表記は入力全体の数値として解釈する", () => {
    expect(clampChapter(parseChapterInput("25e-1"))).toBe(2);
    expect(clampChapter(parseChapterInput("9e-1"))).toBe(0);
    expect(clampChapter(parseChapterInput("1e1"))).toBe(10);
  });

  it("小数は切り捨て、整数はそのまま", () => {
    expect(clampChapter(parseChapterInput("2.5"))).toBe(2);
    expect(clampChapter(parseChapterInput("12"))).toBe(12);
  });

  it("空欄は0、解釈できない入力は NaN（clamp で0）", () => {
    expect(parseChapterInput("")).toBe(0);
    expect(parseChapterInput("  ")).toBe(0);
    expect(Number.isNaN(parseChapterInput("25abc"))).toBe(true);
    expect(clampChapter(parseChapterInput("abc"))).toBe(0);
  });
});

describe("clampChapter", () => {
  it("負の値は0に丸める", () => {
    expect(clampChapter(-1)).toBe(0);
    expect(clampChapter(-100)).toBe(0);
  });

  it("MAX_CHAPTERを超える値はMAX_CHAPTERに丸める", () => {
    expect(clampChapter(MAX_CHAPTER + 1)).toBe(MAX_CHAPTER);
    expect(clampChapter(999)).toBe(MAX_CHAPTER);
  });

  it("範囲内の値はそのまま（整数化して）返す", () => {
    expect(clampChapter(9)).toBe(9);
    expect(clampChapter(9.9)).toBe(9);
  });

  it("NaNや非有限値は0とみなす", () => {
    expect(clampChapter(Number.NaN)).toBe(0);
    expect(clampChapter(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampChapter(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe("compactLabel", () => {
  it("0以下は未読扱い", () => {
    expect(compactLabel(0)).toBe("まだ読んでいない");
    expect(compactLabel(-1)).toBe("まだ読んでいない");
  });

  it("MAX_CHAPTER以上は全章読了", () => {
    expect(compactLabel(MAX_CHAPTER)).toBe("全章読了");
    expect(compactLabel(MAX_CHAPTER + 1)).toBe("全章読了");
  });

  it("中間の値は章番号を表示する", () => {
    expect(compactLabel(9)).toBe("第9章まで");
  });
});

describe("navLabel", () => {
  it("0以下は未読", () => {
    expect(navLabel(0)).toBe("未読");
  });

  it("MAX_CHAPTER以上は全章読了", () => {
    expect(navLabel(MAX_CHAPTER)).toBe("全章読了");
  });

  it("中間の値は章番号を表示する", () => {
    expect(navLabel(9)).toBe("第9章まで");
  });
});

describe("statusLabel", () => {
  it("0以下はネタバレなし文言", () => {
    expect(statusLabel(0)).toBe("まだ読んでいません（ネタバレなし）");
  });

  it("MAX_CHAPTER以上は全解除文言", () => {
    expect(statusLabel(MAX_CHAPTER)).toBe("全部読了（すべてのネタバレ解除）");
  });

  it("25章以上MAX_CHAPTER未満は終盤の文言", () => {
    expect(statusLabel(25)).toBe("第25章まで読了（終盤の内容まで解除）");
    expect(statusLabel(MAX_CHAPTER - 1)).toBe(
      `第${MAX_CHAPTER - 1}章まで読了（終盤の内容まで解除）`
    );
  });

  it("9章以上25章未満は中盤の文言", () => {
    expect(statusLabel(9)).toBe("第9章まで読了（中盤の内容まで解除）");
    expect(statusLabel(24)).toBe("第24章まで読了（中盤の内容まで解除）");
  });

  it("1章以上9章未満は序盤の文言", () => {
    expect(statusLabel(1)).toBe("第1章まで読了（序盤の内容まで解除）");
    expect(statusLabel(8)).toBe("第8章まで読了（序盤の内容まで解除）");
  });

  // スライダーのドラッグ中は未読の章の文言も表示されるため、全章で伏せる
  it("どの章の戻り値にもネタバレ語を含まない", () => {
    for (let chapter = 0; chapter <= MAX_CHAPTER; chapter++) {
      expect(statusLabel(chapter)).not.toMatch(/ロッキー|タウメーバ/);
    }
  });
});

describe("readChapter/setChapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    // 保存失敗時の上書き値はモジュール変数なので、次のケースへ持ち越さない
    syncChapterFromStorage();
  });

  it("localStorageが例外を投げても0（未読）にフォールバックする", () => {
    stubThrowingStorage();
    expect(readChapter()).toBe(0);
  });

  it("localStorage.setItemが例外を投げてもクランプ後の値を返しchapterChangedを発火する", () => {
    stubThrowingStorage();
    stubDocument();
    expect(setChapter(9)).toBe(9);
    expect(document.dispatchEvent).toHaveBeenCalledTimes(1);
    const event = vi.mocked(document.dispatchEvent).mock
      .calls[0][0] as CustomEvent<number>;
    expect(event.type).toBe("chapterChanged");
    expect(event.detail).toBe(9);
  });

  it("setItemが例外を投げた後もreadChapterは同一チャプター状態としてsetChapterの返り値を返す", () => {
    stubThrowingStorage();
    stubDocument();
    const applied = setChapter(9);
    expect(readChapter()).toBe(applied);
  });

  it("正常時はlocalStorageに保存された値を読み書きする", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    });
    stubDocument();

    expect(setChapter(12)).toBe(12);
    expect(store.get(STORAGE_KEY)).toBe("12");
    expect(readChapter()).toBe(12);
  });

  it.each([
    "25junk",
    "9invalid",
    "9.5",
    "1e1",
    " 9",
    "9 ",
    "0x10",
    "",
    "garbage",
  ])("不正な保存値 %j は未読0に戻す", (stored) => {
    syncChapterFromStorage();
    vi.stubGlobal("localStorage", { getItem: () => stored });
    expect(readChapter()).toBe(0);
  });

  it("正常な数値文字列は従来どおりクランプして受理する", () => {
    syncChapterFromStorage();
    const read = (stored: string | null) => {
      vi.stubGlobal("localStorage", { getItem: () => stored });
      return readChapter();
    };
    expect(read("25")).toBe(25);
    expect(read("999")).toBe(MAX_CHAPTER);
    expect(read("-3")).toBe(0);
    expect(read(null)).toBe(0);
  });

  it("保存失敗後、別タブでの永続化変更を受けたらsyncChapterFromStorageで上書き値を破棄し実値へ戻る", () => {
    // 1. 保存失敗（このタブ内は unpersistedChapter=25 が優先される）
    stubThrowingStorage();
    stubDocument();
    expect(setChapter(25)).toBe(25);
    expect(readChapter()).toBe(25);

    // 2. 別タブが未読(0)を保存し、storage イベントを受ける想定で
    //    localStorage の実値が 0 になった状態に切り替える
    const store = new Map<string, string>([[STORAGE_KEY, "0"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    });

    // 3. storage イベントハンドラーが呼ぶ同期処理
    syncChapterFromStorage();

    expect(readChapter()).toBe(0);
  });
});
