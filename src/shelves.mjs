// トップの HTML に、アプリの棚（棚へのリンク・カードの一覧・フッターの棚リンク）を書き込む。
// 一覧は public/apps.json だけで管理し、応答のたびに Worker がここで HTML にする
// （JavaScript を実行しない検索エンジンや AI のボットにも、アプリの名前・説明・リンクが届く）。
// 棚の見た目（クラス名）は public/index.html の <style> と対応している。

export const PRICE_LABEL = { free: "無料", paid: "有料", both: "無料＋有料", soon: "準備中" };

const MARK_ICON = {
  mobile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/></svg>',
  offline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>',
};

const ESCAPE = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** apps.json の文字列は、必ずこれを通してから HTML に入れる */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESCAPE[c]);

/** リンク先は https のみ（javascript: などをデータから流し込ませない） */
export const safeUrl = (url) => (typeof url === "string" && url.startsWith("https://") ? url : null);

function renderCard(app) {
  const price = Object.hasOwn(PRICE_LABEL, app.price) ? app.price : "free";
  // 有料・無料＋有料のアプリは、実際の金額を説明の下に出す
  const fee = (price === "paid" || price === "both") && app.fee ? `<p class="app-fee">${esc(app.fee)}</p>` : "";
  const marks = [
    app.mobile && `<li>${MARK_ICON.mobile}スマホ向け</li>`,
    app.offline && `<li>${MARK_ICON.offline}オフラインでも動く</li>`,
  ].filter(Boolean);
  const href = safeUrl(app.url);
  const label = app.link === "github" ? "GitHub で見る" : price === "soon" ? "見てみる" : "使ってみる";

  return [
    '<article class="app-card">',
    `<div class="app-top"><span class="mono" aria-hidden="true">${esc(Array.from(app.name)[0])}</span>`,
    `<span class="badge badge-${price}">${PRICE_LABEL[price]}</span></div>`,
    `<div class="app-body"><h3 class="app-name">${esc(app.name)}</h3><p class="app-desc">${esc(app.desc)}</p>${fee}</div>`,
    // 印とボタンは 1 つの箱にまとめる（パソコン幅は縦に積み、スマホ幅は横に並べる）
    '<div class="app-foot">',
    marks.length ? `<ul class="marks" aria-label="特徴">${marks.join("")}</ul>` : "",
    href
      ? `<a class="app-cta" href="${esc(href)}" target="_blank" rel="noopener">${label} →<span class="visually-hidden">（${esc(app.name)}・新しいタブで開きます）</span></a>`
      : "",
    "</div></article>",
  ].join("");
}

/** apps.json から、差し込む 3 か所の HTML を作る。アプリが 1 件も無い棚は出さない */
export function renderShelves({ shelves, apps }) {
  const groups = shelves
    .map((shelf) => ({ title: esc(shelf.title), anchor: esc(`shelf-${shelf.id}`), items: apps.filter((a) => a.shelf === shelf.id) }))
    .filter((g) => g.items.length);
  const link = (g) => `<a href="#${g.anchor}">${g.title}</a>`;
  return {
    list: groups
      .map(
        (g) =>
          `<section class="shelf-group" id="${g.anchor}" aria-labelledby="${g.anchor}-title">` +
          `<div class="shelf-head"><h2 id="${g.anchor}-title">${g.title}</h2><span class="count">${g.items.length}件</span></div>` +
          `<div class="app-grid">${g.items.map(renderCard).join("")}</div></section>`,
      )
      .join("\n"),
    nav: groups.map(link).join(""),
    footer: groups.map((g) => `<li>${link(g)}</li>`).join(""),
  };
}

/** トップ（"/"）の HTML に棚を書き込むミドルウェア。ほかのパスはそのまま通す */
export function withShelves(catalog, handler) {
  const html = renderShelves(catalog);
  const fill = (content) => ({ element: (el) => void el.setInnerContent(content, { html: true }) });

  return async (request, env, ctx) => {
    if (new URL(request.url).pathname !== "/") return handler(request, env, ctx);

    // アセットの ETag は index.html だけから決まる。そのまま使うと、apps.json だけを変えたときに
    // 304 が返って古い一覧が残るので、条件付きの取得にせず、ETag も返さない
    const headers = new Headers(request.headers);
    headers.delete("if-none-match");
    headers.delete("if-modified-since");
    const res = await handler(new Request(request, { headers }), env, ctx);
    if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;

    const out = new Response(res.body, res);
    out.headers.delete("etag");
    out.headers.delete("last-modified");
    return new HTMLRewriter()
      .on("#shelf-nav", fill(html.nav))
      .on("#shelf-list", fill(html.list))
      .on("#footer-shelf-links", fill(html.footer))
      .transform(out);
  };
}
