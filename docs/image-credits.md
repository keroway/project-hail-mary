---
title: hero 画像の出典・ライセンス一覧
---

`src/assets/images/` の hero 画像 18 枚について、ファイル単位で出典とライセンスを記録する。
画像を追加・差し替えたら、必ずこの表も更新する(`tests/unit/image-credits-sync.test.ts` が記載漏れ・内容の不一致・空欄・列の過不足・重複行を検知する)。
下位ディレクトリの画像は、`src/assets/images/` からの相対パス(例: `sub/name.jpg`)で記載する。
差し替え時は提供元・ライセンスを確認し直したうえで SHA-256 を更新する(現在の値はテストの失敗メッセージに出る)。

## 記録の根拠

- 画像追加コミット `b23edc6`: 15 枚を「NASA public domain と Unsplash free license の混在」と記載。ファイルごとの対応は未記録。
- コミット `95ab4ad`: `bi04-hydrothermal` / `ph07-solarsail` / `ma04-growth` の 3 枚のみ個別に出典を記載。

## 一覧

| ファイル | 提供元 | 元ページ URL | ライセンス | 状態 | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| bi01-cells.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 697f5f9dc3ff77689744e4f086f3a6d9cc01032a2bfb0e49037e9ea87145ec7f |
| bi02-brain.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 37abd939bc88bfef55489e49769dda09a91df13b48524c33d28a7aa811f72a25 |
| bi03-evolution.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | a5f6b538a3e72a0088a0cba5bf91064deab196c8a35f4971f0b57f9bea141bab |
| bi04-hydrothermal.jpg | NOAA photolib(深海熱水噴出孔の生物) | 不明 | パブリックドメイン | 提供元のみ確認済み | 17c54c58ebf31cbb6ea085160fcb639c63ffbab9a2f8689ae10a50ec03279f75 |
| ch01-elements.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 68807e18fb438b3f2028b8ee847ca27bee5ba2cb788cd82649404f8ed90ce0f4 |
| ch02-spectrum.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | aa54a7eb5b37d464e54b96fdea12ab9f90a083369876de9e16572a359ce828a7 |
| ch03-air.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 61afc0bbdd8861661dafc1b2c52dbfcee50dbdcc57d17ba30ea468ca4eca9de4 |
| ma01-prime.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | f5ad1000346f51228291c7eaee48f16c663e73b86f91697006f5517cd461acaa |
| ma02-galaxy.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 00239422773e3b34ec51ab2ee44c0a197b2f1cb52f0ff5c77ac3a1e5f38acc98 |
| ma03-orbits.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 0f107780e591ab27e0327e9754e3269f6b02c64894ef98f7dd094866ff1cf78a |
| ma04-growth.jpg | NASA(NuSTAR による X 線の太陽画像) | 不明 | パブリックドメイン | 提供元のみ確認済み | b6e0bfdd16594751bcc3fd506a15d5aef86b5c8ea322b34eee881238d829614a |
| ph01-weightless.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | e51aa9c5483b7ac6e69a5ceb4e7cd5a7d5d2e6e80eb297ca7761e8d7512e9ee2 |
| ph02-pendulum.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 99c84d866a313ba41b589bafe4369ee737e7f67cb999f9f23477db8f54e85103 |
| ph03-station.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | d148af05bb775a17be69568302f70f0403654b507a1656d904feaf1ca5020cc8 |
| ph04-sun.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | 437b830144c34b146253615f48dfa49c93f0a3623d357af1aae79730d526c420 |
| ph05-waves.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | cc1aaa273a401d5ae24e7c530444069d81d5a753516024d9e583c6108477f1e9 |
| ph06-relativity.jpg | 未特定(NASA または Unsplash) | 不明 | NASA パブリックドメイン または Unsplash License | 要特定 | bba1a74cbb25c293304f341f3cc81857b240d524c8a69183e74c00a057ee42d1 |
| ph07-solarsail.jpg | NASA(ACS3 Advanced Composite Solar Sail の想像図) | 不明 | パブリックドメイン | 提供元のみ確認済み | 559b9b7f71c0ed0625484cc99d0dbc7ece4ba53eba8f45168f4cc553995fd8f9 |

## 運用メモ

- 「要特定」の画像は、元ページ URL が分からないため、権利確認や削除依頼に即応できない。
  逆画像検索などで元ページを特定するか、出典が明確な画像へ差し替える。
- NASA 画像は、NASA のロゴや個人の肖像を含む場合に利用条件が追加される。差し替え時に確認する。
- Unsplash License は帰属表示を必須としないが、撮影者と元ページ URL は記録しておく。
