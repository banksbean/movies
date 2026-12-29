// Run in a browser tab open on https://www.rottentomatoes.com (javascript_tool). Either set `window.__rtQ = <JSON list printed by
// python3 -I build.py queries ...>` first and run this file unchanged (e.g. loaded from GitHub), or replace __QUERIES__ below with that list.
// Returns a JSON string {"Title|Year": [title, year, score, url, genres]}. genres comes from the film's own RT page (e.g.
// ["Sci-Fi","Adventure"]); null when that page could not be read, and build.py then keeps the genres it already has.
(async () => {
const Q = window.__rtQ || __QUERIES__;
const norm = s => s.toLowerCase().replace(/william shakespeare's/, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const res = {};
const genresOf = async u => {
  try {
    const r = await fetch(new URL(u, location.origin).pathname);
    if (!r.ok) return null;
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    for (const e of doc.querySelectorAll('script[type="application/ld+json"]')) {
      const j = JSON.parse(e.textContent);
      if (j['@type'] === 'Movie') return [].concat(j.genre || []);
    }
  } catch (e) { /* the score still counts */ }
  return null;
};
for (let i = 0; i < Q.length; i += 8) {
  await Promise.all(Q.slice(i, i + 8).map(async q => {
    const [t, y] = q.split('|'); const Y = +y;
    try {
      const h = await (await fetch('/search?search=' + encodeURIComponent(t))).text();
      const doc = new DOMParser().parseFromString(h, 'text/html');
      const rows = [...doc.querySelectorAll('search-page-result[type=movie] search-page-media-row')].map(e => ({
        t: e.querySelector('[data-qa=info-name]')?.textContent.trim(), y: +(e.getAttribute('release-year') || 0),
        s: e.getAttribute('tomatometer-score'), u: e.querySelector('a[data-qa=info-name]')?.getAttribute('href')}));
      const ok = r => Math.abs(r.y - Y) <= 1;
      // Year 0 = a series re-run with no year given: take RT's top result with exactly this title.
      const m = !Y ? rows.find(r => norm(r.t) === norm(t))
        : rows.find(r => norm(r.t) === norm(t) && ok(r)) || rows.find(r => (norm(r.t).includes(norm(t)) || norm(t).includes(norm(r.t))) && ok(r));
      res[q] = m ? [m.t, m.y, m.s || '', m.u, m.u ? await genresOf(m.u) : null] : ['NOMATCH', rows.slice(0, 3).map(r => r.t + ' ' + r.y).join('; ')];
    } catch (e) { res[q] = ['ERR', String(e)]; }
  }));
}
return JSON.stringify(res);
})()
