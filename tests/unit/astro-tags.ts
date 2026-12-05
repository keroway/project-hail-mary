// .astro ソースの描画対象タグを読む、ユニットテスト共通の字句解析。

// .astro ソースを字句に区切る正規表現。属性値は引用符・{式}（入れ子2段まで）を丸ごと読む。
const BRACED = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
const ATTR = String.raw`\s*(?:${BRACED}|[^\s"'<>/={}]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|${BRACED}|[^\s"'<>{}]+))?)`;
const ATTRS = `(?:${ATTR})*`;
const TOKEN = new RegExp(
  [
    // HTML コメント
    String.raw`<!--[\s\S]*?-->`,
    // 中身が描画対象でない要素（#466, #475）
    String.raw`<(script|style)\b${ATTRS}\s*(?:/>|>[\s\S]*?</\1\s*>)`,
    // template の終了タグ（入れ子は renderedTags で数える）
    String.raw`</template\s*>`,
    // SpoilerGate の終了タグ（内側かどうかは renderedTags で数える）
    String.raw`</SpoilerGate\s*>`,
    // 開始タグ（2: 要素名、3: 属性部）
    String.raw`<([A-Za-z][\w.:-]*)(${ATTRS})\s*/?>`,
    // {式} の開閉（4）
    "([{}])",
    // JS のコメント・文字列（{式} の中でだけ意味を持つ。5）
    String.raw`(/\*[\s\S]*?\*/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\x60(?:\\.|[^\x60\\])*\x60)`,
  ].join("|"),
  "g"
);

// 描画対象の開始タグを、要素名と属性（name=value 単位）に分けて列挙する。
// frontmatter・コメント・script・template・本文テキスト・別属性の値は含まない（#475）。
// inGate は祖先に <SpoilerGate> があるか。その中身は解放まで文書ツリーに現れない（#497）。
export function* renderedTags(source: string) {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
  const token = new RegExp(TOKEN);
  let depth = 0;
  let templates = 0;
  let gates = 0;
  for (let m = token.exec(body); m; m = token.exec(body)) {
    const [raw, , name, attrs, brace, literal] = m;
    if (raw.startsWith("</template")) {
      templates = Math.max(0, templates - 1);
    } else if (raw.startsWith("</SpoilerGate")) {
      if (templates === 0) gates = Math.max(0, gates - 1);
    } else if (name === "template") {
      if (!raw.endsWith("/>")) templates++;
    } else if (brace) {
      depth = Math.max(0, depth + (brace === "{" ? 1 : -1));
    } else if (literal && depth === 0) {
      // 式の外の引用符は本文テキストなので、1文字だけ進めて後続のタグを読む。
      token.lastIndex = m.index + 1;
    } else if (attrs !== undefined && templates === 0) {
      yield {
        name,
        attrs: Array.from(attrs.matchAll(new RegExp(ATTR, "g")), ([attr]) =>
          attr.trim()
        ),
        inGate: gates > 0,
      };
      if (name === "SpoilerGate" && !raw.endsWith("/>")) gates++;
    }
  }
}

// 属性名が完全一致する属性の値を返す（引用符の種類は問わない）。
export function attrOf(attrs: string[], name: string): string | undefined {
  for (const attr of attrs) {
    const m = attr.match(
      /^([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'{}]+))$/
    );
    if (m?.[1] === name) return m[2] ?? m[3] ?? m[4];
  }
}
