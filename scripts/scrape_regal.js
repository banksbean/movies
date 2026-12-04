// Run in a browser tab open on https://www.regmovies.com/theatres/regal-old-mill-0758 (javascript_tool).
// Re-runnable and paced: each run fetches dates one at a time (PACE ms apart) for at most BUDGET ms, saves progress
// in sessionStorage, and returns {status:'running', done, total}. After the first run, call `await window.__regalStep()` (or rerun this file) until it returns status 'done';
// it then downloads regal-0758-YYYY-MM-DD.json to Downloads and returns {status:'done', file, dates, shows, movies, fails, chunks}.
// status 'blocked' means Regal's rate limit kicked in (429 / Cloudflare challenge, which shows up as a hung request).
// Do not try to get past it: wait a few minutes, then call __regalStep() again; progress is kept and it resumes.
// `await window.__regalStep({finish: true})` finalizes early with the dates fetched so far (rest listed in `unfetched`).
// When the download can't be reached (always the case in Claude's built-in browser), use the compressed handoff below
// (window.__regalPack / __regalPart). Older fallback: window.__regalChunk(i) returns chunk i (of `chunks`) of the raw JSON.
// Unattended mode: `window.__regalAuto()` starts the whole pull in the page and returns at once. It calls __regalStep in a loop,
// waits 10 minutes inside the page after each 'blocked' (same pace and waits as the manual steps, nothing is bypassed),
// stops after 6 waits (finishing early if at least 28 dates were fetched), and records the outcome.
// Check it with `window.__regalAutoStatus()` (cheap; returns {phase, waits, last, result, nextCheckAt}). phase: running | waiting | done | failed.
// `window.__regalAuto({maxDays: 75})` pulls only dates up to 75 days ahead; later dates go into `unfetched`, and build.py keeps
// the previous showtimes for them (dates that far out are almost always opera/ballet broadcasts, which the site drops anyway).
// Loading this file fetches nothing; it only defines the functions.
// Compact handoff: `await window.__regalHandoff(<JSON list from build.py known>)` packs the finished pull with full details only for
// films not already in data/movies.json (others carry code and title; build.py fills the rest), then returns the __regalPack result.
window.__regalStep = async (opts = {}) => {
  const T = '0758', KEY = 'regal_scrape_' + T, BUDGET = 30000, PACE = 1500, TIMEOUT = 10000;
  const t0 = Date.now();
  const api = d => `/api/getShowtimes?theatres=${T}&date=${d}&hoCode=&ignoreCache=false&moviesOnly=false`;
  const sleep = ms => (window.__regalSleep ? window.__regalSleep(ms) : new Promise(r => setTimeout(r, ms)));
  const get = u => Promise.race([
    fetch(u).then(async r => {
      const ct = r.headers.get('content-type') || '';
      if (r.status === 429 || r.status === 403 || !ct.includes('json')) return {blocked: r.status};
      if (!r.ok) return {err: r.status};
      return {body: await r.json()};
    }).catch(e => ({err: String(e)})),
    sleep(TIMEOUT).then(() => ({blocked: 'timeout'}))]);
  let st; try { st = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
  if (st && st.day !== new Date().toISOString().slice(0, 10)) st = null;
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { window.__regalState = st; } };
  if (!st && window.__regalState) st = window.__regalState;
  let out;
  if (!st) {
    const maxDays = opts.maxDays || window.__regalMaxDays || 0;
    const today = new Date().toLocaleDateString('en-US', {timeZone: 'America/Los_Angeles', month: '2-digit', day: '2-digit', year: 'numeric'}).replace(/\//g, '-');
    const r = await get(api(today));
    if (r.blocked) out = {status: 'blocked', http: r.blocked, at: 'first date'};
    else if (!r.body) out = {status: 'error', error: r.err, at: 'first date'};
    else {
      const dates = r.body.datesWithShows.map(d => { const [y, m, dd] = d.slice(0, 10).split('-'); return `${m}-${dd}-${y}`; });
      const limit = maxDays ? new Date(Date.now() + maxDays * 864e5).toISOString().slice(0, 10) : '9999';
      const inRange = d => `${d.slice(6, 10)}-${d.slice(0, 5)}` <= limit;
      st = {day: new Date().toISOString().slice(0, 10), dates: dates.filter(inRange), skipped: dates.filter(d => !inRange(d)), next: 0, shows: [], movies: {}, fails: [], retried: []};
      (r.body.movies || []).forEach(m => { st.movies[m.MasterMovieCode] = m; });
      save();
    }
  }
  while (!out && !opts.finish && st.next < st.dates.length && Date.now() - t0 < BUDGET - TIMEOUT - PACE) {
    await sleep(PACE);
    const d = st.dates[st.next];
    const r = await get(api(d));
    if (r.blocked) { st.blocks = (st.blocks || 0) + 1; save(); out = {status: 'blocked', http: r.blocked, at: d, done: st.next, total: st.dates.length, shows: st.shows.length, blocks: st.blocks}; break; }
    if (r.body) {
      (r.body.movies || []).forEach(m => { st.movies[m.MasterMovieCode] = m; });
      (r.body.shows || []).forEach(s => s.Film.forEach(f => f.Performances.forEach(p =>
        st.shows.push([f.MasterMovieCode, p.CalendarShowTime, p.PerformanceId, p.Auditorium, (p.PerformanceAttributes || []).join('|')]))));
    } else if (!st.retried.includes(d)) { st.retried.push(d); save(); continue; }  // retry a failed date once
    else st.fails.push(d);
    st.next++; save();
  }
  if (!out && !opts.finish && st.next < st.dates.length) out = {status: 'running', done: st.next, total: st.dates.length, shows: st.shows.length};
  if (!out) {
    const used = [...new Set(st.shows.map(s => s[0]))];
    const slugs = {};
    document.querySelectorAll('a[href*="/movies/"]').forEach(a => { const m = a.href.match(/movies\/([^?#]+?-(ho\d+))/i); if (m) slugs[m[2].toUpperCase()] = m[1]; });
    const raw = {fetched: new Date().toISOString(), theatre: T, movies: used.map(c => st.movies[c]).filter(Boolean),
      slugs: Object.fromEntries(used.filter(c => slugs[c]).map(c => [c, slugs[c]])), shows: st.shows, fails: st.fails,
      unfetched: st.dates.slice(st.next).concat(st.skipped || [])};
    const json = JSON.stringify(raw), CH = 40000;
    window.__regalRaw = json;
    window.__regalChunk = i => json.slice(i * CH, (i + 1) * CH);
    window.__regalPack = () => window.__regalPackRaw(json);
    const name = `regal-${T}-${st.day}.json`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], {type: 'application/json'}));
    a.download = name; document.body.appendChild(a); a.click();
    out = {status: 'done', file: name, dates: st.dates.length, skipped: (st.skipped || []).length, fetched: st.next, lastFetched: st.dates[st.next - 1], shows: st.shows.length, movies: raw.movies.length, fails: st.fails,
      bytes: json.length, chunks: Math.ceil(json.length / CH)};
  }
  return out;
};
// Compressed handoff (Claude's built-in browser drops page downloads): `await window.__regalPack()` gzips the raw JSON,
// base64-encodes it, and returns {rawLen, rawSha256, b64Len, parts, partSha}. Read each piece with window.__regalPart(i),
// check it against partSha[i] (first 16 hex of sha256 of the piece), join, base64-decode, gunzip, and check rawSha256.
window.__regalPackRaw = async (json, PART = 9000) => {
  const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
  const enc = new TextEncoder();
  const gz = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let bin = ''; for (let i = 0; i < gz.length; i += 0x8000) bin += String.fromCharCode.apply(null, gz.subarray(i, i + 0x8000));
  const b64 = btoa(bin), parts = Math.ceil(b64.length / PART);
  window.__regalPart = i => b64.slice(i * PART, (i + 1) * PART);
  const partSha = [];
  for (let i = 0; i < parts; i++) partSha.push((await hex(enc.encode(window.__regalPart(i)))).slice(0, 16));
  return {rawLen: json.length, rawSha256: await hex(enc.encode(json)), b64Len: b64.length, parts, partSha};
};
// Sleep that is not slowed down when the tab is in the background (uses a Worker timer where the page allows one).
window.__regalSleep = window.__regalSleep || (() => {
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data.id),e.data.ms)'], {type: 'text/javascript'})));
    let n = 0; const waiting = {};
    w.onmessage = e => { const f = waiting[e.data]; delete waiting[e.data]; if (f) f(); };
    return ms => new Promise(r => { const id = ++n; waiting[id] = r; w.postMessage({id, ms}); });
  } catch (e) { return ms => new Promise(r => setTimeout(r, ms)); }
})();
window.__regalAutoStatus = () => {
  const a = window.__regalAutoState;
  if (!a) return {phase: 'not started'};
  return {phase: a.phase, waits: a.waits, startedAt: a.startedAt, updatedAt: a.updatedAt, nextCheckAt: a.nextCheckAt || null, last: a.last, result: a.result};
};
window.__regalAuto = (opts = {}) => {
  if (opts.maxDays) window.__regalMaxDays = opts.maxDays;
  const MAX_WAITS = opts.maxWaits ?? 6, WAIT = opts.waitMs ?? 600000, MIN_DATES = opts.minDates ?? 28;
  if (window.__regalAutoState && ['running', 'waiting'].includes(window.__regalAutoState.phase)) return window.__regalAutoStatus();
  const a = window.__regalAutoState = {phase: 'running', waits: 0, startedAt: new Date().toISOString(), updatedAt: null, last: null, result: null};
  const mark = (phase, last) => { a.phase = phase; a.last = last; a.updatedAt = new Date().toISOString(); };
  (async () => {
    try {
      for (;;) {
        const r = await window.__regalStep();
        if (r.status === 'done') { a.result = r; mark('done', r); return; }
        if (r.status === 'running') { mark('running', r); continue; }
        if (r.status === 'blocked') {
          if (a.waits >= MAX_WAITS) {
            const fetched = r.done || 0;
            if (fetched >= MIN_DATES) { const f = await window.__regalStep({finish: true}); a.result = f; mark('done', f); }
            else mark('failed', Object.assign({reason: 'still blocked after ' + MAX_WAITS + ' waits'}, r));
            return;
          }
          a.waits++; a.nextCheckAt = new Date(Date.now() + WAIT + 60000).toISOString(); mark('waiting', r);
          await window.__regalSleep(WAIT);
          mark('running', r);
          continue;
        }
        mark('failed', r); return;
      }
    } catch (e) { mark('failed', {error: String(e)}); }
  })();
  return window.__regalAutoStatus();
};

// Compact handoff (see the header): full details only for films build.py does not already have, and only the
// performance attributes build.py shows (keep FL in step with FLAGS in build.py).
window.__regalHandoff = async (known = []) => {
  if (!window.__regalRaw) return {error: 'no finished pull in this tab'};
  const K = new Set(known);
  const FL = ['3D', 'IMAX', 'ScreenX', 'ScreenX 3D', 'InfinityVi', 'OC', 'Sub-Titled', 'Japanese', 'Korean', 'Spanish', 'Sensory', 'WatchParty'];
  const KEEP = ['MasterMovieCode', 'Title', 'Rating', 'Duration', 'GenrePrimary', 'GenreSecondary', 'OpeningDate', 'Description', 'Directors', 'Actors', 'TrailerUrl'];
  const SUBS = ['TV_SmallPosterImage', 'Mobile_MovieThumbnail', 'Mobile_MovieFeed', 'Trailer_Youtube'];
  const r = JSON.parse(window.__regalRaw);
  r.movies = r.movies.map(m => {
    if (K.has(m.MasterMovieCode)) return {MasterMovieCode: m.MasterMovieCode, Title: m.Title};
    const o = {}; KEEP.forEach(k => { if (m[k] != null) o[k] = m[k]; });
    o.Media = (m.Media || []).filter(x => SUBS.includes(x.SubType) && x.SecureUrl).map(x => ({SubType: x.SubType, SecureUrl: x.SecureUrl}));
    return o;
  });
  r.shows = r.shows.map(s => [s[0], s[1].slice(0, 16), s[2], s[3], s[4].split('|').filter(a => FL.includes(a)).join('|')]);
  return window.__regalPackRaw(JSON.stringify(r));
};
'regal scraper loaded';
