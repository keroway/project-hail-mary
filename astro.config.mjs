import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://hailmary.keroway.com",
  output: "static",
  compressHTML: true,
  // ビルド出力は dist/<page>/index.html。内部リンクも末尾スラッシュ付きにそろえ、
  // Workers の auto-trailing-slash による 307 を避ける（#591）。
  trailingSlash: "always",
  build: {
    assets: "_astro",
  },
  integrations: [sitemap()],
});
