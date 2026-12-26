import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compactLabel,
  readChapter,
  STORAGE_KEY,
  statusLabel,
  syncChapterFromStorage,
  updateNavIndicator,
} from "../../src/scripts/chapter";

// 表示設定パネルで「動き」を切り替えても initScrollReveal が再実行されず、
// モバイル向け画像用 Observer(heroEnterObserver / heroLeaveObserver)が
// 実効設定に追従しないままだった（#289）。別タブでの設定同期(storage イベント)
// も同じ呼出し不足を抱えていた。このテストは実ソースから UI 設定ヘルパー・
// クリックハンドラー・storage 同期ハンドラー・initScrollReveal / initScrollMascot
// を抜き出し、両方の経路で画像用 Observer 数が動き設定に追従することを検証する。
function extractUiPrefsAndScrollReveal(): string {
  const source = readFileSync(
    join(__dirname, "../../src/layouts/BaseLayout.astro"),
    "utf-8"
  );
  const start = source.indexOf("  const UI_PREFS_KEY = 'hailmary-ui-prefs';");
  const end = source.indexOf("  const prefersReducedMotion =");
  if (start === -1 || end === -1) {
    throw new Error("抽出対象マーカーが見つかりません");
  }
  return source.slice(start, end);
}

type ObserverOptions = { threshold?: number };

function createContext() {
  const store = new Map<string, string>();
  const clickHandlers: Array<(event: unknown) => void> = [];
  const observers: Array<{ active: boolean; options: ObserverOptions }> = [];
  const heroImage = { classList: { add() {}, remove() {}, toggle() {} } };

  class Element {}
  class IntersectionObserverMock {
    options: ObserverOptions;
    active = true;
    constructor(_callback: unknown, options: ObserverOptions) {
      this.options = options;
      observers.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.active = false;
    }
  }

  function makeOptionTarget(value: string) {
    const target = new Element() as InstanceType<typeof Element> & {
      closest: (selector: string) => unknown;
    };
    target.closest = (selector: string) =>
      selector === "[data-ui-setting][data-ui-value]"
        ? {
            getAttribute: (name: string) =>
              name === "data-ui-setting"
                ? "motion"
                : name === "data-ui-value"
                  ? value
                  : null,
          }
        : null;
    return target;
  }

  const context = vm.createContext({
    Element,
    HTMLElement: Element,
    IntersectionObserver: IntersectionObserverMock,
    navigator: { maxTouchPoints: 1 },
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
    window: {
      matchMedia: (query: string) => ({ matches: query.includes("820px") }),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    document: {
      documentElement: { dataset: {} },
      querySelector: () => null,
      querySelectorAll: (selector: string) =>
        selector === ".phase-hero" ? [heroImage] : [],
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        if (type === "click") clickHandlers.push(fn);
      },
    },
    requestAnimationFrame: (fn: () => void) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  });

  vm.runInContext(
    stripTypeScriptTypes(extractUiPrefsAndScrollReveal()),
    context
  );

  function activeHeroObserverCount() {
    return observers.filter((o) => o.active && o.options.threshold === 0)
      .length;
  }

  function click(value: string) {
    const target = makeOptionTarget(value);
    for (const handler of clickHandlers) handler({ target });
  }

  return { context, store, activeHeroObserverCount, click };
}

describe("表示設定パネルの motion クリックと画像用 Observer(#289)", () => {
  it("motion クリックのたびにモバイル画像用 Observer が追従する", () => {
    const { context, activeHeroObserverCount, click } = createContext();

    vm.runInContext("applyUiPrefs(); initScrollReveal();", context);
    expect(activeHeroObserverCount()).toBe(2);

    click("reduced");
    expect(activeHeroObserverCount()).toBe(0);

    click("default");
    expect(activeHeroObserverCount()).toBe(2);
  });

  it("重複初期化してもモバイル画像用 Observer は増殖しない", () => {
    const { context, activeHeroObserverCount, click } = createContext();

    vm.runInContext("applyUiPrefs(); initScrollReveal();", context);
    click("default");
    click("default");
    click("default");

    expect(activeHeroObserverCount()).toBe(2);
  });
});

describe("別タブでの motion 同期(storage イベント)と画像用 Observer(#289)", () => {
  it("storage イベント経由の同期でもモバイル画像用 Observer が追従する", () => {
    const { context, store, activeHeroObserverCount } = createContext();

    store.set(
      "hailmary-ui-prefs",
      JSON.stringify({ motion: "default", motionSource: "explicit" })
    );
    vm.runInContext("applyUiPrefs(); initScrollReveal();", context);
    expect(activeHeroObserverCount()).toBe(2);

    store.set(
      "hailmary-ui-prefs",
      JSON.stringify({ motion: "reduced", motionSource: "explicit" })
    );
    vm.runInContext("syncUiPrefsFromStorage()", context);
    expect(activeHeroObserverCount()).toBe(0);
  });
});

// 別タブで読了章を変更し SpoilerGate が初めて解放されると、新しく展開された
// .phase-hero がモバイル画像用 Observer に登録されなかった（#294）。
// storage イベントと chapterChanged イベントの両方の経路で、章解放時に
// initScrollReveal も呼ばれるようになったことを検証する。
function createChapterUnlockContext() {
  let chapter = 0;
  let loaded = false;
  const heroImage = { classList: { add() {}, remove() {}, toggle() {} } };
  const storageHandlers: Array<(event: { key: string | null }) => void> = [];
  const chapterChangedHandlers: Array<() => void> = [];
  const observers: Array<{
    active: boolean;
    options: ObserverOptions;
    targets: unknown[];
  }> = [];

  class IntersectionObserverMock {
    options: ObserverOptions;
    active = true;
    targets: unknown[] = [];
    constructor(_callback: unknown, options: ObserverOptions) {
      this.options = options;
      observers.push(this);
    }
    observe(el: unknown) {
      this.targets.push(el);
    }
    unobserve() {}
    disconnect() {
      this.active = false;
    }
  }

  const contentDiv = {
    dataset: {} as Record<string, string>,
    appendChild() {
      loaded = true;
    },
  };
  const gate = {
    dataset: { minChapter: "9" },
    classList: { toggle() {} },
    querySelector: (selector: string) =>
      selector === ".spoiler-gate-content"
        ? contentDiv
        : { content: { cloneNode: () => ({}) } },
  };

  const context = vm.createContext({
    IntersectionObserver: IntersectionObserverMock,
    navigator: { maxTouchPoints: 1 },
    localStorage: { getItem: () => null, setItem: () => {} },
    readChapter: () => chapter,
    updateNavIndicator: () => {},
    syncChapterFromStorage: () => {},
    STORAGE_KEY: "hailmary-chapter",
    window: {
      matchMedia: (query: string) => ({ matches: query.includes("820px") }),
      addEventListener: (
        type: string,
        fn: (event: { key: string | null }) => void
      ) => {
        if (type === "storage") storageHandlers.push(fn);
      },
      removeEventListener: () => {},
    },
    document: {
      documentElement: { dataset: {} },
      querySelector: () => null,
      querySelectorAll: (selector: string) => {
        if (selector === ".spoiler-gate") return [gate];
        if (selector === ".phase-hero") return loaded ? [heroImage] : [];
        return [];
      },
      addEventListener: (type: string, fn: () => void) => {
        if (type === "chapterChanged") chapterChangedHandlers.push(fn);
      },
    },
    requestAnimationFrame: (fn: () => void) => {
      fn();
      return 1;
    },
    cancelAnimationFrame: () => {},
  });

  vm.runInContext(
    stripTypeScriptTypes(extractUiPrefsAndScrollReveal()),
    context
  );

  function activeHeroObserverCount() {
    return observers
      .filter((o) => o.active && o.options.threshold === 0)
      .flatMap((o) => o.targets).length;
  }

  function unlockViaStorage(min: number) {
    chapter = min;
    for (const handler of storageHandlers) handler({ key: "hailmary-chapter" });
  }

  function unlockViaChapterChanged(min: number) {
    chapter = min;
    for (const handler of chapterChangedHandlers) handler();
  }

  return {
    context,
    activeHeroObserverCount,
    unlockViaStorage,
    unlockViaChapterChanged,
  };
}

// 「動きを減らす」への切替中、直前の heroEnterObserver コールバックが
// 予約した requestAnimationFrame が取り消されず、reduced 再初期化後に
// 古い callback が is-in-view クラスを復活させていた（#297）。
// requestAnimationFrame を即時実行せずキューに積むモックで、
// 「入域 → frame 実行前に reduced へ切替・再初期化 → 古い frame を flush」
// の順序を再現し、古い frame が古いクラスを書き戻さないことを検証する。
function createQueuedRafContext() {
  const classes = new Set<string>();
  const frames = new Map<number, () => void>();
  let nextFrameId = 0;
  let heroEnterCallback:
    | ((entries: Array<{ isIntersecting: boolean; target: unknown }>) => void)
    | null = null;
  let heroObserverIndex = 0;

  const heroImage = {
    classList: {
      add(...xs: string[]) {
        for (const x of xs) classes.add(x);
      },
      remove(...xs: string[]) {
        for (const x of xs) classes.delete(x);
      },
      toggle(x: string, on: boolean) {
        if (on) classes.add(x);
        else classes.delete(x);
      },
    },
  };

  class IntersectionObserverMock {
    active = true;
    constructor(
      callback: (
        entries: Array<{ isIntersecting: boolean; target: unknown }>
      ) => void
    ) {
      // 生成順: scrollRevealObserver(0), heroEnterObserver(1), heroLeaveObserver(2)
      if (heroObserverIndex === 1) heroEnterCallback = callback;
      heroObserverIndex += 1;
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.active = false;
    }
  }

  const dataset: Record<string, string> = {};
  const context = vm.createContext({
    IntersectionObserver: IntersectionObserverMock,
    navigator: { maxTouchPoints: 1 },
    localStorage: { getItem: () => null, setItem: () => {} },
    window: {
      matchMedia: (query: string) => ({ matches: query.includes("820px") }),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    document: {
      documentElement: { dataset },
      querySelector: () => null,
      querySelectorAll: (selector: string) =>
        selector === ".phase-hero" ? [heroImage] : [],
      addEventListener: () => {},
    },
    requestAnimationFrame: (fn: () => void) => {
      const id = ++nextFrameId;
      frames.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id: number) => {
      frames.delete(id);
    },
  });

  vm.runInContext(
    stripTypeScriptTypes(extractUiPrefsAndScrollReveal()),
    context
  );

  function enterHero() {
    heroEnterCallback?.([{ isIntersecting: true, target: heroImage }]);
  }

  function flushFrames() {
    for (const [id, fn] of [...frames]) {
      frames.delete(id);
      fn();
    }
  }

  return { context, classes, dataset, frames, enterHero, flushFrames };
}

describe("reduced 再初期化と予約済み画像用 requestAnimationFrame(#297)", () => {
  it("reduced 再初期化前に予約された frame は実行されても is-in-view を復活させない", () => {
    const { context, classes, dataset, frames, enterHero, flushFrames } =
      createQueuedRafContext();

    vm.runInContext("initScrollReveal();", context);
    enterHero();
    expect(frames.size).toBe(1);

    dataset.motion = "reduced";
    vm.runInContext("initScrollReveal();", context);
    expect(classes.has("is-in-view")).toBe(false);

    flushFrames();
    expect(classes.has("is-in-view")).toBe(false);
  });
});

describe("別タブの章変更で解放された画像とスクロール監視(#294)", () => {
  it("storage イベント経由の章解放で新規展開した画像が監視に登録される", () => {
    const { context, activeHeroObserverCount, unlockViaStorage } =
      createChapterUnlockContext();

    vm.runInContext("applySpoilerGates(); initScrollReveal();", context);
    expect(activeHeroObserverCount()).toBe(0);

    unlockViaStorage(9);
    expect(activeHeroObserverCount()).toBe(2);
  });

  it("chapterChanged イベント経由の章解放でも新規展開した画像が監視に登録される", () => {
    const { context, activeHeroObserverCount, unlockViaChapterChanged } =
      createChapterUnlockContext();

    vm.runInContext("applySpoilerGates(); initScrollReveal();", context);
    expect(activeHeroObserverCount()).toBe(0);

    unlockViaChapterChanged(9);
    expect(activeHeroObserverCount()).toBe(2);
  });

  it("章解放後に繰り返し storage イベントが来ても登録が累積しない", () => {
    const { context, activeHeroObserverCount, unlockViaStorage } =
      createChapterUnlockContext();

    vm.runInContext("applySpoilerGates(); initScrollReveal();", context);
    unlockViaStorage(9);
    unlockViaStorage(9);
    unlockViaStorage(9);

    expect(activeHeroObserverCount()).toBe(2);
  });
});

// 別タブで localStorage.clear() すると storage イベントの key は null になる(#673)。
// BaseLayout と index.astro の両ハンドラーを実ソースから登録し、読了章と表示設定が
// 既定値へ戻ることを検証する。章の読み書きは実物の chapter.ts を使う。
function extractIndexChapterSync(): string {
  const source = readFileSync(
    join(__dirname, "../../src/pages/index.astro"),
    "utf-8"
  );
  return [
    ["  function updateCompactBar(", "  // 保存失敗環境でも"],
    [
      "  if (!window.__hailMaryIndexChapterBindings)",
      "  initPage();\n  document",
    ],
  ]
    .map(([from, to]) => {
      const start = source.indexOf(from);
      const end = source.indexOf(to, start);
      if (start === -1 || end === -1) {
        throw new Error("抽出対象マーカーが見つかりません");
      }
      return source.slice(start, end);
    })
    .join("\n");
}

function createStorageClearContext() {
  const store = new Map<string, string>([
    [STORAGE_KEY, "9"],
    [
      "hailmary-ui-prefs",
      JSON.stringify({
        fontScale: "large",
        diagramScale: "large",
        contrast: "high",
        motion: "reduced",
        motionSource: "explicit",
      }),
    ],
  ]);
  const storageHandlers: Array<(event: { key: string | null }) => void> = [];
  const gateClasses = new Set<string>();
  const gate = {
    dataset: { minChapter: "9" },
    classList: {
      toggle(name: string, on: boolean) {
        if (on) gateClasses.add(name);
        else gateClasses.delete(name);
      },
    },
    querySelector: () => null,
  };
  const elements: Record<string, { textContent: string; value: string }> = {};
  for (const id of [
    "nav-chapter-status",
    "cc-text",
    "chapter-range",
    "chapter-number",
    "cs-status-text",
  ]) {
    elements[id] = Object.assign(
      { textContent: "", value: "" },
      { setAttribute() {} }
    );
  }
  const dataset: Record<string, string> = {};
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
  const document = {
    documentElement: { dataset },
    getElementById: (id: string) => elements[id] ?? null,
    querySelector: () => null,
    querySelectorAll: (selector: string) =>
      selector === ".spoiler-gate" ? [gate] : [],
    addEventListener: () => {},
  };
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("document", document);
  syncChapterFromStorage();

  const context = vm.createContext({
    STORAGE_KEY,
    readChapter,
    getChapter: readChapter,
    updateNavIndicator,
    syncChapterFromStorage,
    compactLabel,
    statusLabel,
    IntersectionObserver: class {
      observe() {}
      disconnect() {}
    },
    navigator: { maxTouchPoints: 0 },
    localStorage,
    document,
    window: {
      matchMedia: () => ({ matches: false }),
      addEventListener: (
        type: string,
        fn: (event: { key: string | null }) => void
      ) => {
        if (type === "storage") storageHandlers.push(fn);
      },
      removeEventListener: () => {},
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
  });

  vm.runInContext(
    stripTypeScriptTypes(extractUiPrefsAndScrollReveal()),
    context
  );
  vm.runInContext(stripTypeScriptTypes(extractIndexChapterSync()), context);
  vm.runInContext(
    "applyUiPrefs(); applySpoilerGates(); updateCompactBar(getChapter()); updateDialogUI(getChapter());",
    context
  );

  function emitStorage(key: string | null) {
    for (const handler of storageHandlers) handler({ key });
  }

  function snapshot() {
    return {
      unlocked: gateClasses.has("is-unlocked"),
      nav: elements["nav-chapter-status"].textContent,
      compact: elements["cc-text"].textContent,
      range: elements["chapter-range"].value,
      number: elements["chapter-number"].value,
      status: elements["cs-status-text"].textContent,
      prefs: { ...dataset },
    };
  }

  return { store, emitStorage, snapshot };
}

describe("別タブでの保存データ全消去(storage イベントの key が null)(#673)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const before = {
    unlocked: true,
    nav: "第9章まで",
    compact: "第9章まで",
    range: "9",
    number: "9",
    status: statusLabel(9),
    prefs: {
      fontScale: "large",
      diagramScale: "large",
      contrast: "high",
      motion: "reduced",
    },
  };

  it("本文を再ロックし、読了章表示と表示設定を既定値へ戻す", () => {
    const { store, emitStorage, snapshot } = createStorageClearContext();
    expect(snapshot()).toEqual(before);

    store.clear();
    emitStorage(null);

    expect(snapshot()).toEqual({
      unlocked: false,
      nav: "未読",
      compact: "まだ読んでいない",
      range: "0",
      number: "0",
      status: statusLabel(0),
      prefs: {},
    });
  });

  it("無関係なキーの storage イベントでは同期しない", () => {
    const { store, emitStorage, snapshot } = createStorageClearContext();

    store.clear();
    emitStorage("unrelated-key");

    expect(snapshot()).toEqual(before);
  });
});

// 表示設定パネルは非モーダルで、クリックを伴わないフォーカス移動では focusout が
// 閉鎖を担う(#674)。実ソースから登録した focusout ハンドラーを呼んで検証する。
function createFocusOutContext() {
  const focusOutHandlers: Array<(event: { relatedTarget: unknown }) => void> =
    [];
  class Node {}
  const inside = new Node();
  const outside = new Node();
  const attributes = new Map<string, string>([["aria-expanded", "true"]]);
  const panel = { hidden: false };
  const toggle = {
    setAttribute: (name: string, value: string) =>
      void attributes.set(name, value),
    focus: vi.fn(),
  };
  const tools = { contains: (node: unknown) => node === inside };

  const context = vm.createContext({
    Node,
    window: { addEventListener: () => {} },
    document: {
      getElementById: (id: string) =>
        id === "accessibility-panel"
          ? panel
          : id === "accessibility-toggle"
            ? toggle
            : null,
      querySelector: (selector: string) =>
        selector === ".accessibility-tools" ? tools : null,
      addEventListener: (
        type: string,
        fn: (event: { relatedTarget: unknown }) => void
      ) => {
        if (type === "focusout") focusOutHandlers.push(fn);
      },
    },
  });

  vm.runInContext(
    stripTypeScriptTypes(extractUiPrefsAndScrollReveal()),
    context
  );

  function moveFocusTo(relatedTarget: unknown) {
    for (const handler of focusOutHandlers) handler({ relatedTarget });
  }

  return { inside, outside, panel, toggle, attributes, moveFocusTo };
}

describe("表示設定パネルのフォーカス移動による自動閉鎖(#674)", () => {
  it("ツール領域内への移動では開いたままになる", () => {
    const { inside, panel, attributes, moveFocusTo } = createFocusOutContext();

    moveFocusTo(inside);

    expect(panel.hidden).toBe(false);
    expect(attributes.get("aria-expanded")).toBe("true");
  });

  it("ツール領域外への移動では閉じ、トグルへフォーカスを奪い戻さない", () => {
    const { outside, panel, toggle, attributes, moveFocusTo } =
      createFocusOutContext();

    moveFocusTo(outside);

    expect(panel.hidden).toBe(true);
    expect(attributes.get("aria-expanded")).toBe("false");
    expect(toggle.focus).not.toHaveBeenCalled();
  });
});

// モバイル画像強調で、退域側だけ抜けて戻ると is-in-view が復帰しなかった（#454）。
// 入域は IntersectionObserver が交差の「変化」を通知した時だけ反映されるため、
// 入域領域が退域領域からはみ出すと、退域側だけ抜けて戻った際に再入域の通知が来ない。
// 実ソースの rootMargin を使い、画像を動かして交差状態の変化から通知を再現する。
function createRootMarginContext() {
  type Entry = { isIntersecting: boolean; target: unknown };
  type Observer = {
    callback: (entries: Entry[]) => void;
    rootMargin: string;
    intersecting: boolean;
  };
  const observers: Observer[] = [];
  const queued: Array<() => void> = [];
  const classes = new Set<string>();
  const heroImage = {
    classList: {
      add(...xs: string[]) {
        for (const x of xs) classes.add(x);
      },
      remove(...xs: string[]) {
        for (const x of xs) classes.delete(x);
      },
      toggle(x: string, on: boolean) {
        if (on) classes.add(x);
        else classes.delete(x);
      },
    },
  };

  class IntersectionObserverMock {
    constructor(
      callback: (entries: Entry[]) => void,
      options: { rootMargin?: string }
    ) {
      observers.push({
        callback,
        rootMargin: options.rootMargin ?? "0px",
        intersecting: false,
      });
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const context = vm.createContext({
    IntersectionObserver: IntersectionObserverMock,
    navigator: { maxTouchPoints: 1 },
    localStorage: { getItem: () => null, setItem: () => {} },
    window: {
      matchMedia: (query: string) => ({ matches: query.includes("820px") }),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    document: {
      documentElement: { dataset: {} },
      querySelector: () => null,
      querySelectorAll: (selector: string) =>
        selector === ".phase-hero" ? [heroImage] : [],
      addEventListener: () => {},
    },
    requestAnimationFrame: (fn: () => void) => {
      queued.push(fn);
      return queued.length;
    },
    cancelAnimationFrame: () => {},
  });

  vm.runInContext(
    stripTypeScriptTypes(extractUiPrefsAndScrollReveal()),
    context
  );
  vm.runInContext("initScrollReveal();", context);

  // 生成順: scrollRevealObserver(0), heroEnterObserver(1), heroLeaveObserver(2)
  const hero = observers.slice(1);
  const viewport = 667;
  const imageHeight = 120;

  function zone(rootMargin: string): [number, number] {
    const [top, , bottom] = rootMargin
      .split(" ")
      .map((v) => (parseFloat(v) / 100) * viewport);
    return [-top, viewport + bottom];
  }

  // 画像上端が y のときの交差状態を各 Observer に反映し、変化時だけ通知する
  function moveTo(y: number) {
    for (const observer of hero) {
      const [zoneTop, zoneBottom] = zone(observer.rootMargin);
      const next = y < zoneBottom && y + imageHeight > zoneTop;
      if (next === observer.intersecting) continue;
      observer.intersecting = next;
      observer.callback([{ isIntersecting: next, target: heroImage }]);
    }
    for (const fn of queued.splice(0)) fn();
  }

  return { classes, moveTo };
}

describe("モバイル画像強調のヒステリシス領域(#454)", () => {
  it("退域側の下端だけ抜けてスクロールを折り返しても is-in-view が復帰する", () => {
    const { classes, moveTo } = createRootMarginContext();

    moveTo(150);
    expect(classes.has("is-in-view")).toBe(true);

    for (const y of [250, 340, 450, 640]) moveTo(y);
    expect(classes.has("is-in-view")).toBe(false);

    for (const y of [450, 340, 300]) moveTo(y);
    expect(classes.has("is-in-view")).toBe(true);
  });

  it("画像が画面内で下方へ動き、強調が外れた直後に折り返しても復帰する", () => {
    const { classes, moveTo } = createRootMarginContext();

    // 旧実装は退域領域の下端が 200px 付近で、入域領域(133〜333px)が
    // その外側にはみ出していたため、250→150 の折り返しで復帰しなかった。
    for (const y of [150, 250, 150]) moveTo(y);
    expect(classes.has("is-in-view")).toBe(true);
  });
});
