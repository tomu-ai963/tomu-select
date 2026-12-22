// tomu-select の Worker。ページそのものは public/ の静的アセットで、ここは次の 3 つを重ねるだけ:
//   - 棚（shelves.mjs）… トップの HTML に、apps.json のアプリの一覧を書き込む
//   - GEO Kit（geo/）  … /robots.txt・/llms.txt・/sitemap.xml を返し、トップの <head> にメタタグと JSON-LD を入れる
//   - Crawl Kit（crawl/）… AI クローラー・ボットと脆弱性スキャンのアクセスを D1 crawl-log に記録し、/__crawl に一覧を出す
// kit のファイル（geo/ crawl/ の *.mjs）は編集しない。設定は geo/geo.config.json と crawl/crawl.config.json。
//
// Worker に届くのは、wrangler.jsonc の run_worker_first（"/"）と、アセットに無いパス
// （/llms.txt・/__crawl・/.env などのスキャン）だけ。ほかの JS・CSS・画像はアセットが直接返す。
import geoBase from "../geo/geo.config.json" with { type: "json" };
import crawlConfig from "../crawl/crawl.config.json" with { type: "json" };
import catalog from "../public/apps.json" with { type: "json" };
import { withGeo } from "../geo/geo-worker.mjs";
import { withCrawlLog, withCrawlScheduled } from "../crawl/crawl-worker.mjs";
import { PRICE_LABEL, safeUrl, withShelves } from "./shelves.mjs";

/**
 * llms.txt の Features（JSON-LD の featureList）に、棚のアプリを 1 行ずつ載せる。
 * 一覧は apps.json だけで管理するので、geo.config.json には書かずにここで作る（片方だけ古くならない）。
 * 画面と同じく、リンクは https のものだけ
 */
export function appFeatures(data) {
  const shelfTitle = new Map(data.shelves.map((s) => [s.id, s.title]));
  return data.apps.map((a) => {
    const price = a.fee ?? PRICE_LABEL[a.price] ?? "";
    const meta = [shelfTitle.get(a.shelf), price].filter(Boolean).join("・");
    const url = safeUrl(a.url) ? ` ${a.url}` : "";
    return `${a.name}（${meta}）: ${a.desc}${url}`;
  });
}

export const geoConfig = { ...geoBase, features: appFeatures(catalog) };

/** もとの配信（静的アセット）。_headers のヘッダーもアセットのまま */
const assets = (request, env) => env.ASSETS.fetch(request);

export default {
  // withCrawlLog を外側にして、withGeo が返す /llms.txt なども記録する（crawl-kit の README「GEO Kit と重ねる」）
  fetch: withCrawlLog(crawlConfig, withGeo(geoConfig, withShelves(catalog, assets))),
  // 保持期間を過ぎた記録の削除（と、CRAWL_DISCORD_WEBHOOK があれば Discord への前日のまとめ）。
  // crawl.config.json の cron と wrangler.jsonc の triggers.crons を同じ値にする
  scheduled: withCrawlScheduled(crawlConfig),
};
