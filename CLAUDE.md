# Project Hail Mary — Claude Code ガイド

## プロジェクト概要

小説「プロジェクトへイルメアリー」の科学入門ガイドサイト。
中学2年生の長男が映画鑑賞前に科学的記述を理解するための補助資料。

- **ホスティング**: Cloudflare Workers Static Assets（静的サイト）
- **フレームワーク**: Astro 7（静的出力）
- **ビルド出力**: `dist/`
- **本番URL**: <https://hailmary.keroway.com>
- **本番ブランチ**: `main`（PR マージ → GitHub Actions → Cloudflare Workers 自動デプロイ）
- **デプロイ方式**: GitHub Actions（`.github/workflows/deploy.yml`）で `cf deploy dist` を実行（設定は `cloudflare.config.ts`）
- **リポジトリ公開設定**: public（Secret scanning / push protection / CodeQL を無料利用するため）

## リポジトリ構成

```
src/
├── assets/
│   └── images/                # 各教科ページが import する画像アセット（bi01〜bi04, ch01〜ch03, ma01〜ma04, ph01〜ph07）
├── layouts/
│   └── BaseLayout.astro      # 共通レイアウト（ナビ・ViewTransitions・ネタバレスクリプト）
├── components/
│   ├── SpoilerGate.astro     # ネタバレロックコンポーネント
│   ├── ScienceDiagram.astro  # SVGベース科学概念図（軌道・振り子・スペクトル等をkindプロップで切替）
│   └── CitationList.astro    # 一次資料の出典リスト表示（citations.ts を参照）
├── data/
│   └── citations.ts          # CitationList が参照する出典データ
├── scripts/
│   └── chapter.ts            # 読了章ドメインの単一の真実（index.astro / BaseLayout.astro が import）
├── styles/
│   └── global.css            # 共通CSS（変数・コンポーネントスタイル）
├── env.d.ts                   # Astro/Vite の型定義
└── pages/
    ├── index.astro            # トップ（読了章設定UI）
    ├── story.astro            # ストーリー順インデックス
    ├── physics.astro          # 物理編
    ├── chemistry.astro        # 化学編
    ├── biology.astro          # 生物編
    ├── math.astro             # 数学編
    ├── notes.astro            # 余談・コラム編
    └── 404.astro
tests/
├── playwright/                  # E2E テスト（axe-core a11y 検査含む）
│   ├── pages.ts                # smoke / a11y 共通の検査対象ページ一覧（唯一の定義）
│   ├── smoke.spec.ts           # 全ページ smoke テスト
│   ├── a11y.spec.ts            # axe-core による WCAG 2.2 AA 検査
│   ├── accessibility-panel.spec.ts  # 表示設定パネルの開閉・トグル・永続化
│   ├── onboarding.spec.ts      # 初回訪問オンボーディング（章設定ダイアログ自動表示・sessionStorage例外時のフォールバック）
│   ├── spoiler-gate.spec.ts    # ネタバレゲートの解放・再ロック挙動
│   ├── diagram-dashed-stroke.spec.ts # ScienceDiagram 補助破線の computed stroke が none でないこと
│   ├── photosynthesis-static-flow.spec.ts # 動き抑制時に光合成図の4経路の静的矢印が表示されること
│   ├── external-links.spec.ts  # 外部リンクの新規タブ予告（WCAG 3.2.5、動的挿入分含む）
│   ├── font-scale-examples.spec.ts # 数学編・余談編の例・一覧と化学編・生物編の比較表・カード、トップの読了章設定、ストーリー順のタイムライン、表示設定パネルの項目名、図の説明文と数式ノート内の記号、トップの教科カード・使い方ガイド・リンク下の説明とストーリー順末尾の案内、本文の小見出し・レベル表示・ストーリー順の章見出し・読了章の表示、共通ナビと本文スキップリンク、ページ移動用のボタン型リンクが文字サイズ設定に追従すること
│   ├── high-contrast-text.spec.ts # コントラスト「高め」で半透明色の文字（SVG の fill を含む）が明るくなること
│   ├── nav-active-state.spec.ts # SPA遷移後のナビ active/aria-current 更新と、クリック時の読み込み中・押下状態の付与と解除
│   └── sitemap.spec.ts         # robots.txt の全体許可と、案内する sitemap-index.xml と配下サイトマップが公開7ページだけを重複なく収録すること、各ページの canonical・og:url・構造化データの URL が自身を指すことを検査
└── unit/                        # Vitest ユニットテスト
    ├── astro-tags.ts           # .astro の描画対象タグを読む共通ヘルパー（citations / story-link-gate-sync / rendered-html が使用）
    ├── spoiler-terms.ts        # ネタバレ検査の語彙（spoiler-gate / rendered-html が使用）
    ├── diagram-scale.ts        # global.css から図の文字倍率を読む共通ヘルパー
    ├── fixtures/FalseConditional.astro # rendered-html.test.ts の回帰ケース（定数 false の分岐）
    ├── rendered-html.test.ts   # 生成HTMLでストーリー順リンクの遷移先アンカーと教科ページ全節の網羅・ページ内アンカーと本文スキップリンクの遷移先・内部リンクの末尾スラッシュと遷移先ページの実在・出典一覧の描画と掲載先の節・共有カード画像と public の実ファイルの一致・ページ固有の説明文と検索/共有用メタデータの一致を検証
    ├── base-layout-fouc-sync.test.ts # BaseLayout.astro の FOUC防止インラインスクリプトとDEFAULT_UI_PREFSのキー集合一致を検証
    ├── chapter.test.ts
    ├── citations.test.ts
    ├── diagram-centrifuge-text-fit.test.ts # ScienceDiagram の回転式人工重力の図の文字が「大きめ」でも viewBox の幅に収まることを検証
    ├── diagram-dashed-stroke.test.ts # ScienceDiagram の破線クラスに stroke 色指定があることを検証
    ├── diagram-dimension-arrow.test.ts # ScienceDiagram の両端矢印マーカーが始点側反転・先端が線方向であることを検証
    ├── diagram-hohmann-label.test.ts # ScienceDiagram のホーマン遷移図の「遷移軌道」が外側の円の内側で遷移楕円の弧の近くにあることを検証
    ├── diagram-pendulum-arc.test.ts # ScienceDiagram の振り子の破線・おもりが支点中心の同一円弧上にあることを検証
    ├── diagram-pendulum-length.test.ts # ScienceDiagram の振り子の長さ L の寸法線が支点から静止時のおもりの中心までであることを検証
    ├── diagram-photosynthesis-label.test.ts # ScienceDiagram の光合成図の「ATP / NADPH」が「大きめ」でも左右の箱の枠線に重ならないことを検証
    ├── diagram-relativity-scale.test.ts # ScienceDiagram の時間の遅れ図で矢印長の比が約7年対約1年に一致することを検証
    ├── diagram-scale-selector.test.ts # global.css の data-diagram-scale='large' のルールで図の文字倍率が標準より大きいことを検証
    ├── diagram-spectrum-order.test.ts # ScienceDiagram の分光図で可視光が短波長側から紫→赤の順で、赤外線が赤より長波長側にあることを検証
    ├── font-size-scale.test.ts # src の font-size が文字サイズ設定の倍率を掛けた指定になっていることを検証(絵文字アイコンは除外一覧)
    ├── index-chapter-max.test.ts # index.astro の章数上限 MAX_CHAPTER 検証
    ├── spoiler-gate.test.ts    # SpoilerGate 外へのネタバレ露出検知
    ├── story-link-gate-sync.test.ts # story.astro のリンク章条件と遷移先 SpoilerGate の minChapter 一致検証
    ├── expected-console-error.test.ts # 404 smoke の除外がメイン文書の 404 応答だけに限られることを検証
    ├── scroll-mascot.test.ts   # initScrollMascot の再初期化時リスナー解除
    ├── scroll-hero-observer.test.ts # 表示設定変更時の画像用 Observer 再追従（本体/別タブ同期の両経路）
    ├── ci-workflow-filters.test.ts  # ci.yml の変更検知フィルタと deploy.yml の常時デプロイを検証
    ├── tsconfig-unused-detection.test.ts # tsconfig.json の noUnusedLocals/noUnusedParameters 検証
    ├── a11y-wcag-tags.test.ts  # a11y.spec.ts の WCAG_TAGS が axe の A/AA 系ルールを取りこぼさないことを検証
    ├── image-credits-sync.test.ts # src/assets/images の全画像が docs/image-credits.md に記載されていることを検証
    └── docs-test-list-sync.test.ts  # README.md/CLAUDE.md のテスト一覧と実ファイルの一致検証
playwright.config.ts           # Playwright 設定（CI では dist 再利用、ローカルはフルビルド）
public/
└── _headers                   # Cloudflare セキュリティヘッダー（変更不要）
.github/workflows/
├── ci.yml                     # PR で型チェック・ビルド・e2e・プレビューデプロイ（必須チェック）
├── deploy.yml                 # main push（PR マージ）→ Cloudflare Workers デプロイ
├── gitleaks.yml                # secret scan
├── osv-scan.yml                # 依存関係の脆弱性スキャン
└── workflow-lint.yml           # GitHub Actions ワークフローの lint
```

## よくある作業

### コンテンツを更新する

各 `src/pages/*.astro` を編集し、ブランチを切って PR を作成する。`main` はブランチ保護
ルールセットで保護されており、**直接プッシュは不可**。CI（型チェック・ビルド）通過後に
マージすると GitHub Actions がビルドして Cloudflare Workers へデプロイする。

```bash
git switch -c update/<変更内容>
git add src/pages/physics.astro
git commit -m "Update: <変更内容>"
git push -u origin HEAD
gh pr create --fill          # PR 作成 → 必須 CI 通過
gh pr merge --squash         # CI 通過後に通常の権限でマージ
```

> ルールセットは PR 経由と必須 CI（Lint、Typecheck、Build、E2E Smoke Tests）を要求するが、
> 個人所有リポジトリのためレビュー承認数は 0 にしている。owner を含む bypass は設定しない。

### ローカルで確認する

```bash
pnpm run dev      # 開発サーバー起動（http://localhost:4321）
pnpm run build    # 本番ビルド（dist/ に出力）
pnpm run preview  # ビルド結果をプレビュー
pnpm run test:e2e # Playwright e2e smoke テスト（全7ページ、chromium のみ）
```

### ネタバレ閾値を変更する

各ページの `<SpoilerGate>` の `minChapter` プロップを変更する。

- `minChapter={9}` → 第9章以降に解放（ロッキー登場）
- `minChapter={25}` → 第25章以降に解放（終盤）

## コンテンツ方針

- 読者は中学2年生（科学に興味あり、基礎的な中学理科レベル）
- 小説の科学記述を補助する内容（過度な専門用語は避ける）
- 映画では省略されている小説固有の科学的考察を重視する

## デザイン方針

- 宇宙・深夜をイメージした暗色テーマ（変更しない）
- 各教科にアクセントカラーあり（物理=青、化学=紫、生物=緑、数学=アンバー）
- Astro ClientRouter でページ遷移アニメーション
- ボタン・カードのホバー/アクティブアニメーションは `global.css` で管理

## 注意事項

- `public/_headers` は Cloudflare Workers Static Assets のセキュリティヘッダー設定。変更不要。
- `main` はブランチ保護ルールセット（`main protection`）で保護。**PR 経由 + 必須 CI 通過が必須**、
  force-push / ブランチ削除は禁止、直接プッシュは不可。
  - レビュー承認数は 0。owner を含む bypass は設定せず、owner は CI 通過後に通常の PR マージを行う。
- GitHub Secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` が必要（設定済み）。
  Secret scanning + push protection が有効なため、トークン等を誤コミットするとブロックされる。
- 依存更新は Renovate（`renovate.json`）が npm と GitHub Actions を毎週末チェックし、公開後5日経過したバージョンのみ PR を作成する（major は Dependency Dashboard で承認するまで PR を作成しない、minor/patch はエコシステムごとにグループ化して 1 PR にまとめる）。

## Codex 向け運用ルール

Codex 向けの横断運用ルールは `keroway/CLAUDE.md` ではなく
[agent-assets `docs/codex-common-instructions.md`](https://github.com/keroway/agent-assets/blob/main/docs/codex-common-instructions.md)
を正典とする（Codex は git ルートより上の AGENTS.md を読まないため）。

## Multi-agent claim protocol (all agents, including cloud agents)

Before working on any GitHub issue in this repository:

1. Skip issues that have an assignee, or any of these labels:
   `in-progress` / `needs-refinement` / `blocked` / `needs-human` /
   `needs-triage` / `needs-info`, or an `agent:<other-agent>` label
   (one not matching your own name). Do not comment on or relabel them.
2. To claim an issue: assign yourself, add `in-progress` plus your
   attribution label — `agent:claude`, `agent:codex`, `agent:pi`,
   `agent:goose`, or `agent:dots` for OpenAI cloud agents — and leave a
   comment with your branch name.
3. On finish or abort: remove `in-progress` and your `agent:*` label.
4. Re-check labels, assignee, and open PRs right before opening a PR;
   if another agent claimed the issue meanwhile, withdraw your work.
5. Never touch issues labeled `needs-human`. Never force-push.

Canonical: agent-assets/docs/agents/claim-protocol.md
