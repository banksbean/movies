# Bend Movies

A cleaner way to browse what's playing in Bend, OR at three theaters: **Regal Old Mill**, **Tin Pan Theater** and
**McMenamins Old St. Francis Theater**. Day-by-day timeline, month calendar, daily showtimes, trailers, Rotten Tomatoes
scores, add-to-calendar buttons, and booking links that open each showtime on the theater's own ticketing site.

Theater chips in the filter bar switch each theater on or off (saved per browser). Every showtime carries its theater's
color and label; a film playing at more than one theater lists its times grouped by theater.

Static site for GitHub Pages: `index.html`, `sw.js` (offline cache), `data/movies.json` (showtimes), `data/rt.json` (RT score cache).
Stars, plans and notes live in each visitor's browser (localStorage); "Share with friends" passes them by link.
Share buttons (header icon for the site, "Share" in a movie box, "Share this showtime" in a showtime popup) use the phone's share sheet, or copy the link on desktop; movie and showtime links open that movie on that day.

## Weekly refresh

The weekly run follows MOVIES_WEEKLY.md (kept in Google Drive). In short: each pull runs in a browser tab on the theater's own page,
with the scraper loaded straight from this repo, e.g.
`await (0, eval)(await (await fetch('https://raw.githubusercontent.com/banksbean/movies/main/scripts/scrape_mcmenamins.js')).text())`.
Results come back through `scripts/handoff.js` (`__pack`/`__part`, gzip + base64 with checksums) and are rebuilt with
`python3 -I scripts/unpack.py DIR OUT.json`. A theater whose pull fails is left out of the build command and keeps its showtimes
from the current `data/movies.json`.

1. **Regal**: load `scripts/scrape_regal.js` in a tab on https://www.regmovies.com/theatres/regal-old-mill-0758 and start
   `window.__regalAuto({maxDays: 75})`. It pulls one date every 1.5 s and waits out Regal's rate limit (about 23 requests) inside
   the page, 10 minutes per wait; check it with `window.__regalAutoStatus()`. When done, `await window.__regalHandoff(<python3 -I build.py known>)`
   packs it with full details only for films not already in `data/movies.json` (about 3 pieces). Dates beyond 75 days and dates
   not reached keep their previous showtimes (`unfetched` in the raw file).
2. **Tin Pan**: https://tinpantheater2025.eventive.org/schedule?date=TODAY, load `scripts/scrape_tinpan.js`; navigate to `?date=` + 7 days and
   run it again, up to 4 weeks (stop after `weekShows: 0`). Results accumulate in the tab.
3. **Old St. Francis**: load `scripts/scrape_mcmenamins.js` on https://www.mcmenamins.com/old-st-francis-school/old-st-francis-theater/now-playing/ (one call).
4. `python3 -I build.py queries --regal REGAL.json --tinpan TINPAN.json --osf OSF.json` prints the Rotten Tomatoes lookups still needed.
5. On https://www.rottentomatoes.com set `window.__rtQ = <that list>` and load `scripts/scrape_rt.js`; save the result as RT_NEW.json.
6. `python3 -I build.py build --regal REGAL.json --tinpan TINPAN.json --osf OSF.json --rt RT_NEW.json` rewrites
   `data/movies.json` and `data/rt.json`, and prints per-theater show counts and which theaters used new vs kept data.
7. Commit and push to `main`.

Rotten Tomatoes lookups strip series labels in front of a title (`Naughty List:`, `CUT26:`, `HS26:` and any similar `CODE26:` tag,
`Fangoria:`, `Vice Films:` and others in `SERIES_PREFIX` in build.py). A re-run with no year in its title is looked up as year 0,
which `scrape_rt.js` treats as "exact title, any year". Odd titles get a fixed lookup in `RT_OVERRIDE`.

The "Sci-fi" button uses the `scifi` field build.py sets on each film: Rotten Tomatoes genres (read by `scrape_rt.js` from the
film's RT page, cached in `data/rt.json`) decide, and the theater's own genre is used only when RT has none. Regal alone is not enough:
it files films such as Dune under Action / Adventure.

Only movies are listed. `NOT_MOVIE` in build.py drops opera, ballet and theatre broadcasts, TV specials and
private rentals at every theater (concert films stay) (including when a theater keeps its previous data); the build prints them as `droppedNonMovies`.

Films are matched across theaters by title (punctuation, a trailing "(1988)" year and open-caption suffixes ignored); Regal's
record supplies the details and the other theaters add their own page links.

Regal's showtimes API: `/api/getShowtimes?theatres=0758&date=MM-DD-YYYY` (same-origin only).
Booking links: Regal `/movies/<slug>?site=0758&id=<PerformanceId>&date=MM-DD-YYYY`; Tin Pan uses the film's Eventive page;
Old St. Francis uses each showtime's Veezi purchase link.
