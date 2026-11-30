// カスタム 404 の smoke で除外してよいコンソールエラーの判定(#414)。
// 想定内なのは「存在しない URL へのメイン文書ナビゲーションが 404 を返した」ことで
// ブラウザーが出す "Failed to load resource ... 404" だけ。本文に 404 を含むだけの
// アプリ由来エラーや、サブリソース(画像等)の 404 は除外しない。

export interface ConsoleMessageLike {
  type(): string;
  text(): string;
  location(): { url: string };
}

const BROWSER_404_TEXT =
  /^Failed to load resource: the server responded with a status of 404\b/;

export function isExpectedMainDocument404(
  msg: ConsoleMessageLike,
  mainDocumentUrl: string
): boolean {
  return (
    msg.type() === "error" &&
    BROWSER_404_TEXT.test(msg.text()) &&
    msg.location().url === mainDocumentUrl
  );
}
