/**
 * 読了章ドメインの単一の真実 (single source of truth)。
 * index.astro（章設定ダイアログ）と BaseLayout.astro（ナビ表示・ネタバレ解放）の
 * 両方からこのモジュールを import して使う。クランプ上限・ラベル文言・
 * #nav-chapter-status への書き込みをここに集約し、二重実装による不整合を防ぐ。
 */

export const STORAGE_KEY = "hailmary-chapter";

/** スポイラー全解放は第25章。余裕を持って小説の全章をカバーする上限。 */
export const MAX_CHAPTER = 30;

/** 0〜MAX_CHAPTER の整数に丸める。NaN は 0 とみなす。 */
export function clampChapter(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(MAX_CHAPTER, Math.trunc(raw)));
}

/**
 * 数値入力欄の文字列全体を数値として解釈する。空欄は 0、解釈できない入力は NaN
 * （clampChapter が 0 とみなす）。parseInt の整数接頭辞解釈で "25e-1" が 25 になるのを防ぐ。
 */
export function parseChapterInput(raw: string): number {
  const s = raw.trim();
  return s === "" ? 0 : Number(s);
}

/**
 * setChapter の localStorage 書き込みが失敗した際に、当該ページ・クライアント遷移内で
 * 読み書き双方が同じ値を見られるようにするための上書き値。
 * getItem 自体は例外を投げず空文字/nullを返す環境があり、書込み失敗を読取り側だけでは
 * 検知できないため、setChapter 側で明示的に管理する。
 */
let unpersistedChapter: number | null = null;

/**
 * localStorage から現在の読了章を読む（クランプ済み）。
 * 直前の setChapter が永続化に失敗している場合はその値を優先する。
 * プライベートブラウジング等で localStorage が例外を投げる環境では未読扱いにフォールバックする。
 */
export function readChapter(): number {
  if (unpersistedChapter !== null) return unpersistedChapter;
  try {
    const stored = localStorage.getItem(STORAGE_KEY) ?? "0";
    // "25junk" のような数値接頭辞つきの不正値は parseInt が受理してしまうため、全体を検証する
    if (!/^-?\d+$/.test(stored)) return 0;
    return clampChapter(Number.parseInt(stored, 10));
  } catch {
    return 0;
  }
}

/**
 * 読了章を保存し chapterChanged を発火する。
 * DOM の更新（ダイアログ・ナビ・ネタバレ）は購読側に委ねる。
 * localStorage への書き込みが例外を投げても、クランプ済みの値は返し chapterChanged は発火する
 * （呼び出し元の UI 更新を止めないため）。書き込みが失敗した場合は readChapter がこの値を
 * 返すようにし、設定 UI・ナビ・ネタバレゲートの間で章状態がずれないようにする。
 * @returns クランプ後の確定値
 */
export function setChapter(v: number): number {
  const clamped = clampChapter(v);
  try {
    localStorage.setItem(STORAGE_KEY, String(clamped));
    unpersistedChapter = null;
  } catch {
    // ストレージが無効化された環境では永続化を諦め、当該セッション内の表示のみ更新する
    unpersistedChapter = clamped;
  }
  document.dispatchEvent(
    new CustomEvent("chapterChanged", { detail: clamped })
  );
  return clamped;
}

/**
 * 他タブでの読了章の永続化変更（storage イベント、キー削除・clear も含む）を
 * 受けたときに呼ぶ。保存失敗による自タブ内の上書き値を破棄し、以降の readChapter が
 * localStorage の実値へ同期し直すようにする。
 */
export function syncChapterFromStorage(): void {
  unpersistedChapter = null;
}

/** ナビ右側のコンパクト表示（index トップの読了章バーと共通文言）。 */
export function compactLabel(chapter: number): string {
  if (chapter <= 0) return "まだ読んでいない";
  if (chapter >= MAX_CHAPTER) return "全章読了";
  return `第${chapter}章まで`;
}

/** サイト上部ナビのチップ表示。 */
export function navLabel(chapter: number): string {
  if (chapter <= 0) return "未読";
  if (chapter >= MAX_CHAPTER) return "全章読了";
  return `第${chapter}章まで`;
}

/**
 * 章設定ダイアログのステータス文（ネタバレ範囲を補足）。
 * スライダーのドラッグ中は未読の章の文言も表示されるため、固有名詞や出来事を書かない。
 */
export function statusLabel(chapter: number): string {
  if (chapter <= 0) return "まだ読んでいません（ネタバレなし）";
  if (chapter >= MAX_CHAPTER) return "全部読了（すべてのネタバレ解除）";
  if (chapter >= 25) return `第${chapter}章まで読了（終盤の内容まで解除）`;
  if (chapter >= 9) return `第${chapter}章まで読了（中盤の内容まで解除）`;
  // 最初のゲートは第9章で開くため、第1〜8章では解除されるものがない
  return `第${chapter}章まで読了（ネタバレ解除なし）`;
}

/**
 * ナビの読了章チップ (#nav-chapter-status) を更新する唯一の書き込み口。
 * index と BaseLayout から重複して書き込まれていた不整合を一本化する。
 */
export function updateNavIndicator(chapter: number): void {
  const el = document.getElementById("nav-chapter-status");
  if (!el) return;
  // role の無い div には aria-label で名前を付けられない（WAI-ARIA 1.2 の generic）。
  // 文脈は隣の .nav-status-label の本文テキストで伝える。
  el.textContent = navLabel(chapter);
}
