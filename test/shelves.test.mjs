// トップの HTML に書き込む棚（src/shelves.mjs）。HTMLRewriter は Workers にしか無いので、ここでは
// 作る HTML と、差し込み先が index.html にあることだけを見る。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderShelves } from "../src/shelves.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/apps.json"));
const count = (s, re) => (s.match(re) ?? []).length;

test("apps.json のアプリと棚が、すべて 1 回ずつ HTML に出る", () => {
  const { list, nav, footer } = renderShelves(catalog);
  assert.equal(count(list, /<article /g), catalog.apps.length);
  assert.equal(count(list, /<section /g), catalog.shelves.length);
  assert.equal(count(nav, /<a /g), catalog.shelves.length);
  assert.equal(count(footer, /<li>/g), catalog.shelves.length);
  for (const a of catalog.apps) {
    assert.ok(list.includes(`<h3 class="app-name">${a.name}</h3>`), `${a.name} の名前が無い`);
    assert.ok(list.includes(a.desc), `${a.name} の説明が無い`);
    assert.ok(list.includes(`href="${a.url}"`), `${a.name} のリンクが無い`);
  }
});

test("文字列はエスケープし、https でないリンクは出さない", () => {
  const { list, nav } = renderShelves({
    shelves: [{ id: "s", title: "<b>棚</b>" }],
    apps: [
      { shelf: "s", name: "<img src=x onerror=alert(1)>", desc: 'a & "b"', price: "free", url: "javascript:alert(1)" },
      { shelf: "s", name: "B", desc: "d", price: "free", url: 'https://b.example/"onclick="x' },
    ],
  });
  assert.ok(!/<img|<b>|javascript:/.test(list + nav));
  assert.ok(list.includes("a &amp; &quot;b&quot;"));
  assert.ok(list.includes('href="https://b.example/&quot;onclick=&quot;x"'));
  assert.equal(count(list, /<a /g), 1);
});

test("料金・印・ボタンの文言。アプリの無い棚は出さない", () => {
  const { list, nav } = renderShelves({
    shelves: [{ id: "s", title: "棚" }, { id: "empty", title: "空の棚" }],
    apps: [
      { shelf: "s", name: "A", desc: "d", price: "paid", fee: "月額 300 円", url: "https://a.example/", mobile: true, offline: true },
      { shelf: "s", name: "B", desc: "d", price: "free", fee: "出さない", url: "https://b.example/", link: "github" },
      { shelf: "s", name: "C", desc: "d", price: "soon", url: "https://c.example/" },
    ],
  });
  assert.ok(list.includes('<p class="app-fee">月額 300 円</p>') && !list.includes("出さない"));
  assert.ok(list.includes("スマホ向け") && list.includes("オフラインでも動く"));
  for (const label of ["使ってみる →", "GitHub で見る →", "見てみる →"]) assert.ok(list.includes(label), label);
  assert.ok(!(list + nav).includes("空の棚"));
});

test("差し込み先の要素が index.html に 1 つずつある", () => {
  const html = read("public/index.html");
  for (const id of ["shelf-nav", "shelf-list", "footer-shelf-links"]) assert.equal(count(html, new RegExp(`id="${id}"`, "g")), 1, id);
});
