/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// getViteConfig は .astro を import して Container API で描画するために使う（#506）。
export default getViteConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
  },
});
