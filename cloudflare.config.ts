// Cloudflare Workers Static Assets の設定。手順は docs/cloudflare-workers-setup.md。
// 配信ディレクトリはここではなく cf の引数 (`cf deploy dist`) で指定する。
import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "project-hail-mary",
    compatibilityDate: "2026-11-01",
    // 本番はカスタムドメインだけで公開する。PR プレビューは previewUrls を使う。
    workersDev: false,
    previewUrls: true,
    domains: ["hailmary.keroway.com"],
    // Pages は dist/404.html を自動で使うが、Workers では明示が必要
    assets: { notFoundHandling: "404-page" },
  },
});
