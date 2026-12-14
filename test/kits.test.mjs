// GEO Kit（geo/）と Crawl Kit（crawl/）の組み込み。kit のファイルは編集しないので、ここで見るのは
// 版がそろっていること・設定のずれ・wrangler.jsonc との突き合わせだけ。
// 使い方: npm test（依存なし。node --test）
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const readJson = (p) => JSON.parse(read(p));

const geoLib = await import("../geo/geo-lib.mjs");
const geoWorker = await import("../geo/geo-worker.mjs");
const crawlLib = await import("../crawl/crawl-lib.mjs");
const crawlWorker = await import("../crawl/crawl-worker.mjs");
const crawlRanges = await import("../crawl/crawl-ranges.mjs");
const { geoConfig, appFeatures } = await import("../src/worker.mjs");

const crawl = readJson("crawl/crawl.config.json");
const apps = readJson("public/apps.json");
// 行コメントだけを落として読む（値の中に // を含む文字列は無い前提）
const wrangler = JSON.parse(
  read("wrangler.jsonc")
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n"),
);

test("kit の版がそろっている（kit を更新したらここも上げる）", () => {
  assert.equal(geoLib.VERSION, "1.0.0");
  assert.equal(geoWorker.VERSION, "1.0.0");
  assert.equal(crawlLib.VERSION, "0.4.1");
  assert.equal(crawlWorker.VERSION, "0.4.1");
  assert.equal(crawlRanges.VERSION, "0.4.1");
});

test("crawl-ranges.json の形式が正しい（--check）", () => {
  const r = spawnSync(process.execPath, ["crawl/crawl-ranges.mjs", "crawl/crawl-ranges.json", "--check"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("マイグレーションは kit の schema.sql と同じ", () => {
  const norm = (p) => read(p).replace(/\r\n/g, "\n");
  assert.equal(norm("crawl/migrations/0001_crawl_kit.sql"), norm("crawl/schema.sql"));
});

test("geo の設定に誤りも警告もない", () => {
  const { errors, warnings } = geoLib.checkConfig(geoConfig);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
});

test("llms.txt の Features は apps.json のアプリと 1 対 1", () => {
  assert.equal(geoConfig.features.length, apps.apps.length);
  const llms = geoLib.buildLlms(geoConfig);
  for (const a of apps.apps) assert.ok(llms.includes(`- ${a.name}（`), `llms.txt に ${a.name} が無い`);
});

test("Features: 有料のものは金額、https でない URL は載せない", () => {
  const data = {
    shelves: [{ id: "s", title: "棚" }],
    apps: [
      { shelf: "s", name: "A", desc: "説明", price: "free", url: "https://a.example/" },
      { shelf: "s", name: "B", desc: "説明", price: "paid", fee: "月額 300 円", url: "http://b.example/" },
    ],
  };
  assert.deepEqual(appFeatures(data), ["A（棚・無料）: 説明 https://a.example/", "B（棚・月額 300 円）: 説明"]);
});

test("crawl の disallowPaths は geo の aiCrawlers.disallowPaths と同じ", () => {
  assert.deepEqual(crawl.disallowPaths, geoConfig.aiCrawlers.disallowPaths);
});

test("crawl の siteId は tomu-select（D1 crawl-log をほかのアプリと共有するため）", () => {
  assert.equal(crawl.siteId, "tomu-select");
  assert.equal(crawl.dashboard.sites, "self");
});

test("wrangler.jsonc: cron・D1・アセットの binding が kit の設定とそろっている", () => {
  assert.deepEqual(wrangler.triggers.crons, [crawl.cron]);
  const db = wrangler.d1_databases.find((d) => d.binding === crawl.storage.binding);
  assert.ok(db, `${crawl.storage.binding} が無い`);
  assert.equal(db.migrations_dir, "crawl/migrations");
  assert.equal(wrangler.assets.binding, "ASSETS");
  assert.equal(wrangler.main, "src/worker.mjs");
});

test("トップは Worker を通る（run_worker_first）。AI 向けのファイルを public/ に置いていない", () => {
  for (const p of geoConfig.pages) assert.ok(wrangler.assets.run_worker_first.includes(p.path), `${p.path} が run_worker_first に無い`);
  // public/ にあると、アセットが Worker より先に返り、生成も記録もされない
  for (const p of [...crawl.watchFiles, ...crawl.suspiciousPaths, crawl.dashboard.path]) {
    assert.equal(existsSync(new URL(`public${p}`, root)), false, `public${p} がある`);
  }
});
