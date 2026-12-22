# tomu-select

tomu select — 個人開発者のとむが作ったアプリの棚

暮らしや仕事の道具、農業・園芸、占い、音で遊ぶもの、開発者向けのツールまで、作ったアプリを目的別の棚に並べるページです。
ビルドなし。公開するファイルはすべて `public/` にあります。`src/worker.mjs` は、`apps.json` のアプリの一覧をトップの HTML に書き込み、AI 向けの [GEO Kit](https://github.com/tomu-ai963/geo-kit) と [Crawl Kit](https://github.com/tomu-ai963/crawl-kit) を重ねます。

| ファイル | 中身 |
| --- | --- |
| `public/index.html` | ページ（スタイルもここ） |
| `public/app.js` | タブ・法人向けの商品と詳細表示・メニューのスクリプト（アプリの棚は描画しない） |
| `public/apps.json` | アプリ・棚・法人向け商品の一覧 |
| `public/assets/window-milkyway.webp` | 窓の画像 |
| `public/manifest.webmanifest`・`public/icons/` | ホーム画面に追加するための設定（PWA）とアイコン。オフラインには対応しない（Service Worker なし） |
| `public/_headers` | セキュリティヘッダー（CSP など） |
| `wrangler.jsonc` | Cloudflare の設定（`public/` の配信・D1・cron） |
| `src/worker.mjs` | Worker の入口。静的アセットを棚の書き込み・GEO Kit・Crawl Kit で包む |
| `src/shelves.mjs` | `apps.json` から棚の HTML を作り、トップに書き込む |
| `geo/` | GEO Kit。設定は `geo/geo.config.json` だけ（kit の `*.mjs` は編集しない） |
| `crawl/` | Crawl Kit。設定は `crawl/crawl.config.json` だけ（kit の `*.mjs` は編集しない）。`crawl/migrations/` は D1 のテーブル |
| `test/` | 棚の HTML と kit の組み込みのテスト（`npm test`） |

## デザインのモチーフ

「天の川が見える大きな窓のある、白い部屋」。

- 白い壁 = ページの地の色。ページの一番上に窓（窓の外の天の川）
- ウォールナットの家具 = アクセント色（茶）。星の光のような淡い金は差し色（ロゴの点・区切り線・「無料＋有料」）
- 天井のトラックライトのレール = ナビの上の細い黒線。暗い床 = フッター
- 収納の天板 = アプリのカードの下に敷く木の棚板（スマホ幅は棚1つを1枚のパネルにして、その下に1枚）
- 夜の部屋 = ダークモード

窓の画像は、Gemini で作った部屋の画像から窓の部分（枠と家具が入らない帯）を切り抜いて WebP にしたもの（2020×344・約134KB）。

## 表示方法

アプリの一覧は Worker が HTML に書き込むため、`index.html` をファイルとして直接開くと一覧が出ません。ローカルでは本番と同じ配信（ヘッダー込み）で開きます。

```bash
npm install
npm run dev            # wrangler dev → http://localhost:8787
```

Crawl Kit のダッシュボード（`/__crawl`）をローカルで見るときは、先に D1 のテーブルとパスワードを用意し、ホストを localhost のまま動かす
（`routes` のカスタムドメインがあると、`wrangler dev` はホストを本番の名前に書き換えるので、ダッシュボードが `https://` へ転送する）。

```bash
node -e "require('fs').writeFileSync('.dev.vars','CRAWL_TOKEN='+require('crypto').randomBytes(24).toString('base64url')+'\n')"
npx wrangler d1 migrations apply crawl-log --local
npx wrangler dev --local-upstream localhost:8787 --test-scheduled
```

## 公開

Cloudflare Workers の静的アセット配信で <https://tomu-select.tomu-ai.dev> に出す（workers.dev と Preview URL は無効）。
デプロイは `npx wrangler deploy`（とむの確認を取ってから）。

GitHub のリポジトリは Public のまま、GitHub Pages は Cloudflare で公開できたら止める。

## 構成

- **ナビゲーション** — スティッキーヘッダー（アプリ / 法人向け / About・制作のご相談は tomu-ai.dev へ）、モバイル幅ではハンバーガーメニュー
- **タブ** — 「アプリ」と「法人向け」。URL の `#apps` / `#business` と連動し、左右キー・Home / End で切り替えられる（WAI-ARIA Tabs）
- **アプリの棚** — 目的別の棚ごとにカードを並べる（スマホ幅は1行1アプリの一覧）。カードは頭文字の四角・料金ラベル（無料 / 有料 / 無料＋有料 / 準備中）・名前・ひとこと・印（スマホ向け / オフラインでも動く）・「使ってみる」ボタン。棚へのリンク（`#shelf-<id>`）付き
- **法人向け** — 法人向けに開発しているプロダクト。カードを押すと詳細（機能・価格）を表示し、「相談する」は tomu-ai.dev の問い合わせへ。すでに使えるものには「使ってみる」も出す
- **フッター** — 棚へのリンク（apps.json から生成）と外部リンク

## apps.json

アプリの一覧はこのファイルだけで管理する（HTML 側に一覧を書かない）。

| キー | 中身 |
| --- | --- |
| `shelves` | 棚の `id` と `title`。並び順がそのまま表示順 |
| `apps` | アプリ。`shelf`（棚の id）・`name`・`desc`・`price`（`free` / `paid` / `both` / `soon`）・`fee`（`paid` / `both` のときは必須。カードに出す金額。例「有料プラン 月額 300 円（税込）」）・`url`（https のみ表示）・`mobile`・`offline`。`link: "github"` のものはボタンが「GitHub で見る」になる |
| `businessSoon` | `true` の間は、法人向けタブに商品を出さず「準備中」とだけ表示する |
| `business` | 法人向けタブの商品（準備中の間は `apps.json` に入れない。公開するときに足す）。`icon`・`name`・`desc`・`fullDesc`・`price`・`per`・`category`・`features`。`url`（任意・https のみ）を書くと詳細に「使ってみる」ボタンが出る |

印の付け方（2026-10-30 時点の基準）:

- `mobile`（スマホ向け）: リポジトリの説明に「スマホ向け」「スマホ対応」とあるもの、またはホーム画面に追加できる作り（PWA）のもの
- `offline`（オフラインでも動く）: Service Worker があり、ネットにつながなくても使えるもの（AI を使うものは付けない）

## 実装メモ

- スクリプトは `app.js` だけ。CSP で、ページ内に直接書いたスクリプトや外部のスクリプトは動かない（`public/_headers`）
- 棚の HTML は Worker が作る（`src/shelves.mjs`。`apps.json` の文字列はすべてエスケープする）。JavaScript を実行しない検索エンジンや AI のボットにも一覧が届く
- トップは ETag を返さない（アセットの ETag は `index.html` だけから決まり、`apps.json` だけを変えたときに古い一覧が残るため）
- `app.js` では、テキストはすべて `textContent` で入れる。`innerHTML` を使うのは `app.js` 内に定義したアイコンの SVG だけ
- リンク先は `https://` で始まるものだけを出す
- 法人向けの商品だけは `app.js` が `apps.json` を読んで描画し、失敗したらメッセージを表示する
- カラー・シャドウは CSS カスタムプロパティでトークン化。ライト / ダーク対応（`prefers-color-scheme` + `data-theme` 属性）
- `prefers-reduced-motion` 対応（スムーススクロール・トランジション停止）

## AI 向け（GEO Kit・Crawl Kit）

- **GEO Kit**（`geo/`）: `/robots.txt`・`/llms.txt`・`/sitemap.xml` を返し、トップの `<head>` のタイトル・説明・OGP・JSON-LD を差し替える。
  文言は `geo/geo.config.json`。llms.txt の Features（JSON-LD の featureList）は、`apps.json` のアプリから `src/worker.mjs` が作る（アプリを足せば自動で載る）
- **Crawl Kit**（`crawl/`）: AI クローラー・ボットと脆弱性スキャンのアクセスを D1 `crawl-log` に記録し、`/__crawl`（Basic 認証。パスワードは secret の `CRAWL_TOKEN`）に一覧を出す。
  人のアクセスは記録しない。D1 は種日和と共有し、`siteId`（`tomu-select`）で分ける
- Worker を通るのはトップ（`run_worker_first: ["/"]`）とアセットに無いパスだけ。JS・CSS・画像はアセットが直接返す
- `public/` に `robots.txt`・`llms.txt` などを置かない（アセットが先に返り、生成も記録もされなくなる。`npm test` が止める）
- kit を更新するときは、kit のファイルを丸ごと差し替えて `test/kits.test.mjs` の版を上げる

## リンク切れチェック

`npm run check`（`scripts/check-links.mjs`）で、`apps.json` の形式（必須の項目・棚の id・`price` の値・`https://`・id の重複・空の棚）と、
棚と `index.html` に載っているリンクが開けるか（2xx か。失敗したら 3 秒後に 1 回だけやり直す）を確かめる。X（x.com）は自動のアクセスを 403 で断ることがあるので確かめない。`--offline` を付けると形式チェックだけ。

GitHub Actions（`.github/workflows/check-links.yml`）で、毎週月曜 9:00（日本時間）と、`main` で `apps.json` / `index.html` を変えたときに動く。
失敗すると GitHub からメールが届く。Actions のタブから手動でも動かせる。

## 今後の予定

- 最初は別アドレスで育て、棚が育ったら tomu-ai.dev のトップを tomu select にする（portfolio は About と制作のご相談へ）
- portfolio の Works・プロフィール README も apps.json を元にする
