# Project Hail Mary 科学ガイド

[![Deploy](https://github.com/keroway/project-hail-mary/actions/workflows/deploy.yml/badge.svg)](https://github.com/keroway/project-hail-mary/actions/workflows/deploy.yml)
[![CI](https://github.com/keroway/project-hail-mary/actions/workflows/ci.yml/badge.svg)](https://github.com/keroway/project-hail-mary/actions/workflows/ci.yml)
[![Astro](https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white)](https://astro.build/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A526-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-All%20Rights%20Reserved-lightgrey)](#ライセンス)

小説『プロジェクト・ヘイルメアリー』の科学入門ガイドサイトです。映画鑑賞前に原作の科学的記述を理解しやすくする補助資料として、中学生でも追える粒度で整理しています。

**公開サイト**: <https://hailmary.keroway.com>

物理・化学・生物・数学の各編に分かれており、読了した章に応じてネタバレを段階的に解放する仕組み（`SpoilerGate`）を備えています。

## 技術構成

- `Astro 7` — 静的サイトジェネレーター（`dist/` へ静的出力）
- `TypeScript` — `astro check` による型チェック
- `@astrojs/sitemap` — ビルド時に `sitemap-index.xml` を生成
- `Cloudflare Workers Static Assets` — 静的配信（GitHub Actions から `cf deploy dist`）
- `Node.js` `>=26`

## ディレクトリ構成

```text
project-hail-mary/
├── CLAUDE.md                        # Claude Code 向け作業ガイド
├── .claude/
│   └── README.md                    # .claude/ 配下（agents/ hooks/ 等）の説明
├── .github/
│   └── workflows/
│       ├── ci.yml                  # PR 時の Lint・型チェック・ビルド・E2E・プレビューデプロイ
│       ├── deploy.yml              # main push 時の本番デプロイ
│       ├── gitleaks.yml            # secret scan
│       ├── osv-scan.yml            # 依存関係の脆弱性スキャン
│       └── workflow-lint.yml       # GitHub Actions ワークフローの lint
├── AGENTS.md                        # Codex 等エージェント向け（CLAUDE.md のシンボリックリンク）
├── docs/
│   ├── cloudflare-workers-setup.md        # Cloudflare Workers のデプロイ手順
│   ├── image-credits.md                   # 画像の提供元・SHA-256 の台帳
│   └── reusable-workflow-sha-pinning.md   # 再利用ワークフローのSHA固定運用
├── public/
│   ├── _headers                    # Cloudflare セキュリティヘッダー
│   ├── favicon.svg                 # ファビコン
│   ├── og-image.png                # 共有カード画像
│   └── robots.txt                  # クローラー向け設定
├── renovate.json                    # 依存更新設定（npm / GitHub Actions）
├── src/
│   ├── assets/
│   │   └── images/                 # 各編の挿絵（ph/ch/bi/ma 接頭辞）
│   ├── components/
│   │   ├── CitationList.astro      # 一次資料の出典リスト表示
│   │   ├── SpoilerGate.astro       # 読了章ベースのネタバレ制御
│   │   └── ScienceDiagram.astro    # SVGベース科学概念図コンポーネント
│   ├── data/
│   │   └── citations.ts            # CitationList が参照する出典データ
│   ├── layouts/
│   │   └── BaseLayout.astro        # 共通レイアウトと章状態スクリプト
│   ├── pages/
│   │   ├── index.astro             # トップページ
│   │   ├── story.astro             # ストーリー順インデックス
│   │   ├── physics.astro
│   │   ├── chemistry.astro
│   │   ├── biology.astro
│   │   ├── math.astro
│   │   ├── notes.astro             # 補足ノート
│   │   └── 404.astro
│   ├── scripts/
│   │   └── chapter.ts              # 読了章の状態管理
│   └── styles/
│       └── global.css              # 共通スタイル
├── tests/
│   ├── playwright/                 # E2E テスト
│   │   ├── pages.ts                 # smoke / a11y 共通の検査対象ページ一覧
│   │   ├── smoke.spec.ts            # 全ページ smoke テスト
│   │   ├── a11y.spec.ts             # axe-core による WCAG 2.2 AA 検査
│   │   ├── accessibility-panel.spec.ts  # 表示設定パネルの開閉・トグル・永続化
│   │   ├── onboarding.spec.ts       # 初回訪問オンボーディング(章設定ダイアログ自動表示・sessionStorage例外時のフォールバック)
│   │   ├── spoiler-gate.spec.ts     # ネタバレゲートの解放・再ロック挙動
│   │   ├── diagram-dashed-stroke.spec.ts # ScienceDiagram 補助破線の computed stroke 検証
│   │   ├── photosynthesis-static-flow.spec.ts # 動き抑制時に光合成図の4経路の静的矢印が表示されること
│   │   ├── external-links.spec.ts   # 外部リンクの新規タブ予告(WCAG 3.2.5、動的挿入分含む)
│   │   ├── font-scale-examples.spec.ts # 数学編・余談編の例・一覧と化学編・生物編の比較表・カード、トップの読了章設定、ストーリー順のタイムライン、表示設定パネルの項目名、図の説明文と数式ノート内の記号、トップの教科カード・使い方ガイド・リンク下の説明とストーリー順末尾の案内、本文の小見出し・レベル表示・ストーリー順の章見出し・読了章の表示、共通ナビと本文スキップリンク、ページ移動用のボタン型リンクが文字サイズ設定に追従すること
│   │   ├── high-contrast-text.spec.ts # コントラスト「高め」で半透明色の文字(SVG の fill を含む)が明るくなること
│   │   ├── nav-active-state.spec.ts # SPA遷移後のナビ active/aria-current 更新と、クリック時の読み込み中・押下状態の付与と解除
│   │   └── sitemap.spec.ts         # robots.txt の全体許可と、案内する sitemap-index.xml と配下サイトマップが公開7ページだけを重複なく収録すること、各ページの canonical・og:url・構造化データの URL が自身を指すことを検査
│   └── unit/                       # Vitest ユニットテスト
│       ├── astro-tags.ts           # .astro の描画対象タグを読む共通ヘルパー
│       ├── spoiler-terms.ts        # ネタバレ検査の語彙
│       ├── diagram-scale.ts        # global.css から図の文字倍率を読む共通ヘルパー
│       ├── fixtures/FalseConditional.astro # rendered-html.test.ts の回帰ケース
│       ├── rendered-html.test.ts   # 生成HTMLでストーリー順リンクの遷移先と全節の網羅・ページ内アンカーと本文スキップリンクの遷移先・内部リンクの末尾スラッシュと遷移先ページの実在・出典一覧・共有カード画像の実ファイルとの一致・ページ固有の説明文とメタデータの一致を検証
│       ├── base-layout-fouc-sync.test.ts # BaseLayout.astro の FOUC防止インラインスクリプトとDEFAULT_UI_PREFSのキー集合一致を検証
│       ├── chapter.test.ts
│       ├── citations.test.ts
│       ├── diagram-centrifuge-text-fit.test.ts
│       ├── diagram-dashed-stroke.test.ts
│       ├── diagram-dimension-arrow.test.ts
│       ├── diagram-hohmann-label.test.ts
│       ├── diagram-pendulum-arc.test.ts
│       ├── diagram-pendulum-length.test.ts
│       ├── diagram-photosynthesis-label.test.ts
│       ├── diagram-relativity-scale.test.ts
│       ├── diagram-scale-selector.test.ts
│       ├── diagram-spectrum-order.test.ts
│       ├── font-size-scale.test.ts  # src の font-size が文字サイズ設定の倍率を掛けた指定になっていることを検証(絵文字アイコンは除外一覧)
│       ├── index-chapter-max.test.ts # index.astro の章数上限 MAX_CHAPTER 検証
│       ├── spoiler-gate.test.ts     # SpoilerGate 外へのネタバレ露出検知
│       ├── story-link-gate-sync.test.ts # story.astro のリンク章条件と遷移先 SpoilerGate の minChapter 一致検証
│       ├── expected-console-error.test.ts # 404 smoke の除外がメイン文書の 404 応答だけに限られることを検証
│       ├── scroll-mascot.test.ts    # initScrollMascot の再初期化時リスナー解除
│       ├── scroll-hero-observer.test.ts # 表示設定変更時の画像用 Observer 再追従(本体/別タブ同期の両経路)
│       ├── ci-workflow-filters.test.ts  # ci.yml の変更検知フィルタと deploy.yml の常時デプロイを検証
│       ├── tsconfig-unused-detection.test.ts # tsconfig.json の noUnusedLocals/noUnusedParameters 検証
│       ├── a11y-wcag-tags.test.ts   # a11y.spec.ts の WCAG_TAGS が axe の A/AA 系ルールを取りこぼさないことを検証
│       ├── image-credits-sync.test.ts # src/assets/images の全画像が docs/image-credits.md に記載されていることを検証
│       └── docs-test-list-sync.test.ts  # README.md/CLAUDE.md のテスト一覧と実ファイルの一致検証
├── astro.config.mjs                 # Astro 設定（@astrojs/sitemap 統合）
├── package.json
└── README.md
```

## ローカル開発

```bash
pnpm install
pnpm run dev
```

- 開発サーバー: `http://localhost:4321`
- 本番ビルド: `pnpm run build`
- ビルド確認: `pnpm run preview`

## CI / PR チェック

`main` 向けの Pull Request を作成すると `.github/workflows/ci.yml` が実行されます。Lint はコード（`src/**` 等）に影響する変更に加えて、Markdown だけの変更でも走ります。ほかのジョブはコードに影響する変更のときだけ走ります。

1. **Lint** — `pnpm run lint`（Biome）・`typos` によるタイポ検査・`pnpm run test:unit`（Vitest ユニットテスト）
2. **Typecheck** — `pnpm run check`（`astro check` による型チェック。`tsconfig.json` の `include` に従い `src/`・`tests/` と、ルートの `cloudflare.config.ts`・`playwright.config.ts`・`vitest.config.ts` が対象）
3. **Build** — `pnpm run build`
4. **E2E Smoke Tests** — `pnpm run test:e2e`（Playwright、全ページ smoke + axe-core によるアクセシビリティ検査）
5. **Preview Deploy** — `cf workers versions create` による Cloudflare Workers へのプレビューバージョンのアップロード（プレビュー URL を PR にコメント。必須チェックではない）

Lint・Typecheck・Build・E2E Smoke Tests がブランチ保護の必須チェックです。

## デプロイ

`main` ブランチへ push すると GitHub Actions (`.github/workflows/deploy.yml`) が自動実行されます。

1. `pnpm install --frozen-lockfile` → `pnpm run build` でビルド
2. `cf deploy dist` で `dist/` を Cloudflare Workers にデプロイ

Cloudflare 側のビルド設定は不要です（ビルドは Actions 側で行います）。  
必要な GitHub Secrets: `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`（設定済み）。

セットアップと切り戻しの手順は [docs/cloudflare-workers-setup.md](docs/cloudflare-workers-setup.md) を参照してください。

## 依存更新

`renovate.json` により Renovate が依存を管理します。

- 対象: npm（`package.json`）と GitHub Actions（`.github/workflows/*.yml`）
- スケジュール: 毎週末にチェック
- `minor` / `patch` はエコシステムごとにグルーピングして自動 PR を作成
- `major` は Dependency Dashboard で承認するまで PR を作成しない
- 公開後 5 日未満のバージョンは `minimumReleaseAge` で見送る

## コンテンツ更新

- 本文更新は `src/pages/*.astro`
- 共通UIやネタバレ制御は `src/layouts/BaseLayout.astro` と `src/components/SpoilerGate.astro`
- 章読了状態は `localStorage` の `hailmary-chapter` を使って保持
- `src/assets/images/` の画像を追加・差し替えたら `docs/image-credits.md` を更新（記載漏れと SHA-256 の不一致はユニットテストで失敗する）

## ライセンス

**All Rights Reserved（無断転載・再配布禁止）**

本リポジトリは個人用途・閲覧目的で公開しています。OSS ライセンスは付与していません。

- 解説本文・図版は小説『プロジェクト・ヘイルメアリー』（Andy Weir 著）に基づく二次的な解説であり、原作の著作権は権利者に帰属します。
- ソースコードを含め、本リポジトリの内容について許諾なく複製・改変・再配布することはできません。

> 本サイトは非公式のファン制作物であり、原作者・出版社・映画製作者とは関係ありません。
