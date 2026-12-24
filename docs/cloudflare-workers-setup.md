# Cloudflare Workers デプロイ手順

## 概要

このサイトは Cloudflare Workers Static Assets で配信する。Worker スクリプトは持たず、`dist/` だけをアップロードする。
Workers Builds（Git 連携）は使わず、GitHub Actions からデプロイする。

| トリガー | workflow | コマンド | 公開先 |
|---|---|---|---|
| `main` への push（PR マージ） | `deploy.yml` | `cf deploy dist` | <https://hailmary.keroway.com> |
| `main` 向け PR | `ci.yml` の `deploy-preview` | `cf workers versions create dist --preview-alias pr-<番号>` | `https://pr-<番号>-project-hail-mary.kurokawa-y.workers.dev` |

プレビューは fork と Dependabot の PR、コードの変更がない PR では実行しない。

## 設定

- `cloudflare.config.ts`: 404 の扱い、カスタムドメイン、プレビュー URL（配信ディレクトリは `cf` の引数で渡す）
- `public/_headers`: セキュリティヘッダーとキャッシュ指定

## GitHub Secrets と権限

| Secret 名 | 値 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Workers の Editor 権限（対象 Worker: `project-hail-mary`）を持つ API トークン |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID |

カスタムドメインの接続を変えるデプロイには、`keroway.com` の Workers Routes の編集権限も必要になる。
カスタムドメインは Worker 単位の権限指定に対応していない
（[Workers roles and permissions](https://developers.cloudflare.com/workers/authorization/workers/)）。

## Pages からの切替手順

切替の間は、数分ほどサイトにつながらなくなる可能性がある。

1. ダッシュボードの Pages プロジェクト `project-hail-mary` → Custom domains で `hailmary.keroway.com` を外す
2. `keroway.com` の DNS に `hailmary` の CNAME が残っていれば削除する
3. この設定を含むブランチで、手元から `pnpm run deploy` を実行する
4. 本番 URL でトップ、各編、存在しないページ（404）、レスポンスヘッダーを確認する
5. PR をマージし、`deploy.yml` が成功することを確認する

## 切り戻し

1. ダッシュボードの Worker `project-hail-mary` → Settings → Domains & Routes で `hailmary.keroway.com` を外す
2. Pages プロジェクトの Custom domains に `hailmary.keroway.com` を付け直す
3. 切替の PR をマージ済みなら revert する

Pages プロジェクトは、Workers での運用が安定するまで削除しない。
切替後の Pages には新しいデプロイが入らないため、切り戻すと切替前の内容が配信される。

## Workers 内でのロールバック

`cf` には `rollback` コマンドが無いので、戻したいバージョンを指定してデプロイを作る。
バージョンの ID は、本番に配信した履歴（`deployments list`）から選ぶ。`versions list` には PR プレビューのバージョンも混ざるので使わない。

```bash
pnpm exec cf workers deployments list --worker project-hail-mary
pnpm exec cf workers deployments create --worker project-hail-mary --strategy percentage \
  --versions '[{"version_id":"<戻したいバージョンの ID>","percentage":100}]' --dry-run
```

`--dry-run` で内容を確かめてから、外して実行する。
