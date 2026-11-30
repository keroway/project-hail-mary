---
title: hero 画像の出典・ライセンス一覧
---

`src/assets/images/` の hero 画像 18 枚について、ファイル単位で出典とライセンスを記録する。
画像を追加・差し替えたら、必ずこの表も更新する(`tests/unit/image-credits-sync.test.ts` が記載漏れを検知する)。

## 記録の根拠

- 画像追加コミット `b23edc6`: 15 枚を「NASA public domain と Unsplash free license の混在」と記載。ファイルごとの対応は未記録。
- コミット `95ab4ad`: `bi04-hydrothermal` / `ph07-solarsail` / `ma04-growth` の 3 枚のみ個別に出典を記載。

## 一覧

| ファイル | 提供元 | 元ページ URL | ライセンス | 状態 |
| --- | --- | --- | --- | --- |
| bi01-cells.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| bi02-brain.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| bi03-evolution.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| bi04-hydrothermal.jpg | NOAA photolib(深海熱水噴出孔の生物) | 不明 | パブリックドメイン | 提供元のみ確認済み |
| ch01-elements.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ch02-spectrum.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ch03-air.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ma01-prime.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ma02-galaxy.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ma03-orbits.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ma04-growth.jpg | NASA(NuSTAR による X 線の太陽画像) | 不明 | パブリックドメイン | 提供元のみ確認済み |
| ph01-weightless.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ph02-pendulum.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ph03-station.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ph04-sun.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ph05-waves.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ph06-relativity.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 |
| ph07-solarsail.jpg | NASA(ACS3 Advanced Composite Solar Sail の想像図) | 不明 | パブリックドメイン | 提供元のみ確認済み |

## 運用メモ

- 「要特定」の画像は、元ページ URL が分からないため、権利確認や削除依頼に即応できない。
  逆画像検索などで元ページを特定するか、出典が明確な画像へ差し替える。
- NASA 画像は、NASA のロゴや個人の肖像を含む場合に利用条件が追加される。差し替え時に確認する。
- Unsplash License は帰属表示を必須としないが、撮影者と元ページ URL は記録しておく。
