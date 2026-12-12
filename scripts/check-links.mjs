// apps.json の形式チェックと、棚・ページに載っているリンクの生存確認。
// 使い方: node scripts/check-links.mjs          （形式チェック + リンク確認）
//         node scripts/check-links.mjs --offline（形式チェックだけ）
// 問題が1件でもあれば終了コード 1 で終わる（GitHub Actions で失敗として通知される）。

import { readFile } from 'node:fs/promises';

const root = new URL('../public/', import.meta.url);
const offline = process.argv.includes('--offline');
const PRICES = new Set(['free', 'paid', 'both', 'soon']);
const TIMEOUT_MS = 20000;
// 自動のアクセスを 403 で断ることがあるサイト。開けるかの確認はせず、名前だけ出す
const SKIP_HOSTS = new Set(['x.com', 'twitter.com']);

const errors = [];
const fail = (msg) => errors.push(msg);

// ---- apps.json の形式 ----
let data;
try {
  data = JSON.parse(await readFile(new URL('apps.json', root), 'utf8'));
} catch (e) {
  console.error(`apps.json を読めません: ${e.message}`);
  process.exit(1);
}

if (!Array.isArray(data.shelves) || data.shelves.length === 0) fail('shelves が空か配列ではありません');
if (!Array.isArray(data.apps) || data.apps.length === 0) fail('apps が空か配列ではありません');
if ('businessSoon' in data && typeof data.businessSoon !== 'boolean') fail('businessSoon は true / false で書いてください');

const shelfIds = new Set();
for (const [i, s] of (data.shelves ?? []).entries()) {
  if (!s.id || !s.title) fail(`shelves[${i}]: id と title が必要です`);
  if (shelfIds.has(s.id)) fail(`shelves[${i}]: id「${s.id}」が重複しています`);
  shelfIds.add(s.id);
}

const appIds = new Set();
const usedShelves = new Set();
for (const [i, a] of (data.apps ?? []).entries()) {
  const at = `apps[${i}]（${a.name ?? a.id ?? '名前なし'}）`;
  for (const key of ['id', 'shelf', 'name', 'desc', 'price', 'url']) {
    if (typeof a[key] !== 'string' || a[key].trim() === '') fail(`${at}: ${key} がありません`);
  }
  if (appIds.has(a.id)) fail(`${at}: id「${a.id}」が重複しています`);
  appIds.add(a.id);
  if (!shelfIds.has(a.shelf)) fail(`${at}: shelf「${a.shelf}」は shelves にありません`);
  usedShelves.add(a.shelf);
  if (!PRICES.has(a.price)) fail(`${at}: price「${a.price}」は ${[...PRICES].join(' / ')} のどれかにしてください`);
  if ((a.price === 'paid' || a.price === 'both') && (typeof a.fee !== 'string' || a.fee.trim() === '')) {
    fail(`${at}: 有料のアプリには fee（金額の表示）を書いてください`);
  }
  if ('fee' in a && a.price !== 'paid' && a.price !== 'both') fail(`${at}: fee は price が paid / both のときだけ書けます`);
  if (typeof a.url === 'string' && !/^https:\/\//.test(a.url)) fail(`${at}: url は https:// で始めてください（画面に出ません）`);
  for (const key of ['mobile', 'offline']) {
    if (key in a && typeof a[key] !== 'boolean') fail(`${at}: ${key} は true / false で書いてください`);
  }
  if ('link' in a && a.link !== 'github') fail(`${at}: link は "github" だけが使えます`);
}
for (const id of shelfIds) {
  if (!usedShelves.has(id)) fail(`棚「${id}」にアプリが1件もありません`);
}

console.log(`形式チェック: 棚 ${shelfIds.size} / アプリ ${appIds.size} 件`);

// ---- リンクの生存確認 ----
async function check(url) {
  // 一時的な失敗で落ちないよう、1回だけやり直す
  let last = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': 'tomu-select-link-check (+https://github.com/tomu-ai963/tomu-select)' },
      });
      await res.body?.cancel();
      if (res.ok) return null;
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = e.name === 'TimeoutError' ? `${TIMEOUT_MS / 1000} 秒で応答なし` : e.message;
    }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 3000));
  }
  return last;
}

if (!offline && errors.length === 0) {
  const targets = new Map(); // url -> 載っている場所
  for (const a of data.apps) targets.set(a.url, `棚: ${a.name}`);
  const html = await readFile(new URL('index.html', root), 'utf8');
  for (const [, url] of html.matchAll(/href="(https:\/\/[^"]+)"/g)) {
    if (!targets.has(url)) targets.set(url, 'index.html');
  }
  for (const url of [...targets.keys()]) {
    if (SKIP_HOSTS.has(new URL(url).hostname)) {
      console.log(`確認しない: ${url}（自動のアクセスを断るサイト）`);
      targets.delete(url);
    }
  }

  const results = await Promise.all(
    [...targets].map(async ([url, where]) => ({ url, where, problem: await check(url) })),
  );
  for (const r of results) {
    if (r.problem) fail(`リンク切れ: ${r.where} → ${r.url}（${r.problem}）`);
  }
  console.log(`リンク確認: ${targets.size} 件`);
}

if (errors.length) {
  console.error(`\n問題が ${errors.length} 件あります:`);
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}
console.log('問題なし');
