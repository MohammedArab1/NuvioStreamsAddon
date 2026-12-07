# Provider Candidates

Future stream-provider backlog for NuvioStreamsAddon.

**Last researched:** 2026-12-07

**Status:** candidate inventory, not a claim that any provider currently works.

The provider names below come from actively maintained Nuvio scraper manifests,
curated provider repos, and the current Stremio community directory. A name in a
manifest means someone still ships it; it does **not** mean the site is alive, the
API is stable, or the stream plays. Every candidate must go through the same live
harness and `ffprobe` verification as the providers already in this repo.

## How to read this

### Priority

| Priority | Meaning |
|---|---|
| **P1** | Strong general-purpose candidate. Present in multiple maintained repos or explicitly verified by a curated repo. Port/test first. |
| **P2** | Worth auditing. General or strong regional coverage, but only one maintained source or less evidence. |
| **P3** | Niche, anime, regional, or special-purpose. Only add if that content category matters. |
| **Hold** | Known gate, login, CAPTCHA, auth bypass, dead/rotated upstream, or architecture mismatch. Re-audit before considering. |
| **Adjacent** | Not a direct HTTP scraper. Torrent/debrid, Usenet, live TV, metadata, or subtitles. Separate design decision. |

### Compatibility

| Label | Meaning |
|---|---|
| **Direct** | Returns MP4/MKV/M3U8 that Stremio can play, possibly with headers. |
| **HLS** | Returns HLS playlists; may need the signed HLS proxy for headers/tokens. |
| **Embed** | Player/iframe rather than a direct stream. Needs an extractor and often a browser. Avoid. |
| **Auth** | Requires an account, cookie, or token. Must be user-supplied or explicitly testable. |
| **Gate** | CAPTCHA, Turnstile, ad/SID gate, or anti-bot challenge. Do not build bypasses. |
| **Torrent** | Requires an indexer and usually a debrid service. Not a direct scraper. |

## Fresh audit — 2026-12-04

### Source freshness

| Source | Last push | Providers | Assessment |
|---|---|---:|---|
| [SA7ANI/cb-providers](https://github.com/SA7ANI/cb-providers) | 2026-11-29 | 28 | Current general/anime bundle; several entries disabled or gated |
| [phuanh004/direct-streams-providers](https://github.com/phuanh004/direct-streams-providers) | 2026-11-28 | 3 | **Current direct-stream source; 7Movies and Movy are implemented** |
| [Skywave22/Plugins-TJ](https://github.com/Skywave22/Plugins-TJ) | 2026-12-02 | 26 | **Audited 2026-12-04**: **Nxsha implemented**; Cinezo wraps the same playable subset; ZXCStream playable but redundant; Play4u needs a dedicated HLS proxy and has a thin catalogue |
| [flix-dlp/All-in-One-Nuvio](https://github.com/flix-dlp/All-in-One-Nuvio) | 2026-12-02 | 5 | Current Castle/MovieBox/Net77/Bingr/AniFam bundle |
| [SafaaSalam/Arabic-Nuvio](https://github.com/SafaaSalam/Arabic-Nuvio) | 2026-12-04 | 56 | **Audited 2026-12-04**: top Arabic domains are dead, blocked, or return 0; Aflaam links time out; no viable new provider |
| [niakw/NiakVIO](https://github.com/niakw/NiakVIO) | 2026-12-04 | 86 | **Audited 2026-12-04**: 0/29 sampled general wrappers; wrappers are large, telemetry-bearing, and not suitable to port |
| [NuvioPlugin/All-in-One-Nuvio](https://github.com/NuvioPlugin/All-in-One-Nuvio) | 2026-10-02 | 66 | Broad but roughly two months stale |
| [Gowaru/gowaru-nuvio-providers](https://github.com/Gowaru/gowaru-nuvio-providers) | 2026-11-30 | 38 | Current, but French/anime focused |
| [KhooLy/nuvio-providers](https://github.com/KhooLy/nuvio-providers) | 2026-11-28 | 19 | Turkish/general; not yet audited |
| [phisher98/nuvio-providers](https://github.com/phisher98/nuvio-providers) | 2025-12-31 | 28 | Stale; many failures below |
| [michat88/nuvio-providers](https://github.com/michat88/nuvio-providers) | 2025-12-30 | 29 | Stale; overlaps phisher |
| [yoruix/nuvio-providers](https://github.com/yoruix/nuvio-providers) | 2026-06-07 | manifest | Provider files are not present in the current tree; do not rely on it |

### Live results

Tested with provider modules directly (no addon cache) using *Inception* (TMDB
27205), *3 Idiots* (20453), and *Breaking Bad* S01E01 (1396/1/1). A provider that
returns links but fails playback is **not** viable.

| Candidate | Result |
|---|---|
| **7Movies** | **Implemented 2026-12-04**: 4 direct MP4 streams for movie (4K/1080p/480p) and 4 for TV (1080p/720p/480p); `ffprobe`, `ffmpeg` decode, and a 5-second seek pass. The addon canary passes movie and TV. Direct `bcdn.hakunaymatata.com` URLs need the `okhttp/4.12.0` media user agent |
| **Movy** | **Implemented 2026-12-04**: 10 HLS streams for movie and TV (4K/1080p/720p/480p plus Auto); `ffprobe`, `ffmpeg` decode, and a 5-second seek pass. The addon canary passes movie and TV through the signed `/proxy/movy` preset. Requires `Referer`/`Origin` and the `okhttp` media agent |
| **FlyStream** | 0 streams; API returns HTTP 403 |
| **Bingr** | 2 streams; the direct Cinezo 4K MP4 passes real decode, but the Cinezo HLS variant fails on `.jpg` segment extensions. Aggregator, not a clean first port |
| **Net77** | 3 HLS streams; uses a generated session cookie and serves extensionless `.js` segments, so playback fails without a specialized proxy. Not a clean direct port |
| **Nxsha** | **Implemented 2026-12-04**: 4 streams per title after keeping one CastVid variant per quality plus one AwsPly source; CastVid 720p and AwsPly pass *Inception*, *Shawshank*, and *Breaking Bad* S01E01 with decode and seek. The signed `/proxy/nxsha` canary passes movie and TV at 720p, falling back from flaky CastVid 1080p variants. AwsPly quality labels understate resolution |
| **Cinezo** | **Viable wrapper over Nxsha**: 15 streams for *Inception*, 14 for *Shawshank*, and 14 for *Breaking Bad*; the working AwsPly/CastVid subset matches Nxsha. Nitro and 4K-Hub worker paths fail. Port Nxsha instead because it is the base source |
| **ZXCStream** | **Playable but redundant**: 6 movie / 7 TV streams; Orion direct MP4s pass real decode for *Inception*, *Shawshank*, and *Breaking Bad* S01E01, but quality labels are inaccurate (its “4K” plays at 850×480) and it shares the `bcdn`/VidLink upstream with 7Movies. Worker/embed paths fail. Not a priority |
| **Play4u** | **Proxy-dependent, limited**: 1 stream for *Shawshank* and *Breaking Bad* S01E01, 0 for *Inception*, *3 Idiots*, and *Dune: Part Two*. *Shawshank* plays through a temporary `play4u` HLS preset (1920×1080), but *Breaking Bad* fails on subtitle/audio rendition extensions. Revisit only if the catalogue broadens |
| **CineHD / CineJoy / HiStream / RiveStream / ScreenScape / Vidbox** | 10–25 streams; wrappers over the same Nxsha/AwsPly/CastVid backends. Some AwsPly/CastVid links play, but Nitro/4K-Hub paths are ad-gated and CineHD fails on TikTok ad-image segments. Port Nxsha instead |
| **FMovies** | 10–12 streams; VixSrc is already implemented and the rest is the same Nxsha/CastVid aggregation |
| **Arabic-Nuvio top providers** | No viable source: Aflaam returned 3 links for *Inception* but the real qualities timed out and only a 42-second placeholder played; 0 streams for *The Blue Elephant* and *Bab Al-Hara*. Top domains are dead or blocked |
| **NiakVIO general wrappers** | 0/29 sampled movie cases and 1/29 TV (*MeowTV*) returning a VidRock-style `cdn.ngcloud.app` HLS; the wrappers are large, telemetry-bearing, and not suitable to port |
| **AniFam** | 0 movie streams; anime-only |
| **DesiFlix** | Returns 3 direct links for movie and TV, but `fyvio.songoku.qzz.io` times out on range/probe; not playable |
| **Einthusan** | Timed out after 55s; no streams |
| **CineFreak, CTGMovies, DooFlix, Goated, HDGharTV, HindMoviez, Movies4u, MoviesHunt, XPass, ZinkMovies** | 0 streams across the audit titles; low priority / likely stale |
| **FibWatch** | Missing `cheerio-without-node-native`; needs a dependency and live audit |
| **MovieBlast** | Requires `crypto-js` and an app/login surface; not a clean direct source |
| **Cinevibe** | Retired/embed-only; old API 404, current site embeds `0vidads.top` |
| **CinemaCity** | Cloudflare 403; available implementation uses `cc.realbestia.com` proxy |
| **PlayIMDb** | Disabled; upstream API no longer serves streams |
| **MoonFlix** | Railway APIs return `Application not found` |
| **Vidnest** | Backend DNS no longer resolves |
| **NetMirror / Mapple / Peachify** | Known auth/PoW/Cloudflare-Worker paths; do not port as direct providers |
| **VidEasy / VidFast / VidLove** | Embed/aggregator paths; not a clean direct source |

### Re-audit — 2026-12-04

Sampled 23 top Arabic-Nuvio providers against *Inception*, *The Blue Elephant*,
and *Bab Al-Hara* S01E01; all 26 Plugins-TJ providers against *Inception* and
*Breaking Bad* S01E01; and 29 enabled general NiakVIO wrappers against the same
movie/TV pair. Every candidate needed real `ffprobe`/`ffmpeg` playback.

**Conclusion:** the refreshed sources produced one viable new base source:
**Nxsha** (also wrapped by Cinezo). It passed *Inception*, *The Shawshank
Redemption*, and *Breaking Bad* S01E01 through AwsPly/CastVid HLS streams and is
now implemented with a signed `/proxy/nxsha` preset. The Nitro/4K-Hub worker
paths are filtered out, and the provider keeps one CastVid variant per quality
so the 720p fallback remains reachable. ZXCStream is playable but duplicates
the 7Movies/VidLink upstream and mislabels quality; Play4u needs a dedicated HLS
proxy and has a thin catalogue; Arabic-Nuvio’s top domains are dead or blocked;
NiakVIO’s general wrappers are empty and carry telemetry.

## FMHY stream-aggregator audit — 2026-12-07

Sampled the FMHY `#stream-aggregators` list and deep-tested the sites that
exposed a same-origin or public JSON API. Playback was checked with `ffprobe`
and `ffmpeg` decode; a non-empty stream list alone was not treated as a pass.

| Site | Result | Notes |
|---|---|---|
| **Nocturne** | **Implemented 2026-12-07** | Public `GET https://nocturne.rip/api/s/s1?tmdb=<id>&type=movie\|tv` with `Referer: https://nocturne.rip/`. Returns signed HLS; the master playlist has 4K/1080p/720p/480p fMP4 variants. `ffprobe` and 5–10s `ffmpeg` decode passed for *Inception*, *The Shawshank Redemption*, *Breaking Bad* S01E01/E02, and *Dune: Part Two*. No cookie, account, or Cloudflare gate. `s1` can transiently return 504/403; `s4` is the low-quality fallback. `s2`–`s4` commonly use extensionless segments and would need the signed HLS proxy. The provider now uses `s1` first and `s4` as a fallback; playback goes through the signed `/proxy/nocturne` preset so the addon fetches the signed playlists and fMP4 segments server-side. |
| **frameXTV** | Viable but proxy-dependent — P2 | `GET https://api.framextv.tech/api/stream?type=movie&id=<tmdb>` returns 27 `balloon` sources (4K/1080p/720p). Direct `s.fli.cx` segment fetches returned 503 from the test network; `https://api.framextv.tech/api/proxy?url=...` served playable MPEG-TS `.png` segments. It is a wrapper over Balloon/Vidly plus VidLink/Movy fallbacks, so it needs its own HLS preset and carries a third-party proxy dependency. |
| **cineruv** | Redundant | `/api/stream` works for movie/TV and returns 7–14 sources, but they are VidRock, VidZee, CineJoy, and VidSrc Ultra. VidRock and VidZee are already implemented; no new base source. |
| **4Movie** | Redundant | The player calls `/api/castle` and `/api/hls-proxy`; sources are Castle, VidRock, MovieBox, and VidLink. All but the hls-proxy aggregation are already implemented. |
| **ArrowTV / Cinezo** | Redundant | ArrowTV watch pages iframe `player.cinezo.live`; Cinezo was already audited as an Nxsha/AwsPly/CastVid wrapper. |
| **Atlantic** | Hold — explicit refusal | `pal.hls.lol/fs/embed` returns 403 with an explicit anti-scraping notice. Do not build a bypass. |
| **CineLite** | Hold — gate | `/downloads` requires Cloudflare Turnstile clearance; no bypass. |
| **Catflix** | Hold — gate | `edge.catflix.mov/sources` returns 401 `cap_required`. |
| **Vumeto / Zoryva X** | Hold — iframe-only | Both publish player embed URLs only and state that no stream-link or resolver API is offered for external use. |
| **Reeflix** | Hold — auth | Invite/PIN-gated private app. |
| **Koddo** | Hold — gate | `/api/player-gate/status` returns `{"ok":false}`; playback requires a gate token. |
| **Watched** | Hold — auth | Live TV/party endpoints require sign-in. |
| **VaultPlayer** | Hold — grant | Playback is guarded by a playback-grant request; no public stream path found. |
| **PopcornMovies / HiveX** | Hold — Cloudflare/Turnstile | Cloudflare 403 / Turnstile on first load. |
| **Plyx / Shrooms** | Not a direct source | Launcher/aggregator UIs over other sites; no independent stream backend found. |
| **dulo** | Retired | Landing page says the site moved. |
| **CineBros** | Not fully audited | SvelteKit shell; not enough evidence to port. |

**Conclusion:** Nocturne was the one clean new candidate from this list and is
now implemented. It is a single JSON call plus a standard fMP4 HLS playlist,
served through the signed `/proxy/nocturne` preset so signed playlist fetches
stay server-side. frameXTV is a P2 only because its Balloon/Vidly path depends
on the site's own proxy and `.png`-wrapped MPEG-TS. Do not port the embed-only,
gated, or auth-required entries.

## P1 — port next

These are the strongest first candidates: general movie/TV coverage, direct
HTTP/HLS, and enough independent evidence to justify a live audit.

| Provider | Content | Languages | Formats | Sources | Why it stands out | Main risk |
|---|---|---|---|---|---|---|
| **VidLink** | Movie/TV | en | DASH 480p | allinone, michat, phisher, yoruix | **Implemented 2026-12-02**: signed `/proxy/vidlink` DASH proxy; verified with dash.js in Chrome; raw MP4s currently return 428/429 | Player `Referer`/`Origin`; this ffprobe build cannot parse DASH |
| **Castle** | Movie/TV | en | HLS 720p | allinone, cb, michat, phisher, yoruix | **Implemented 2026-12-02**: AES-CBC API + signed `/proxy/castle` HLS preset; verified Inception and Breaking Bad S01E01 with ffprobe | Reverse-engineered app API and hardcoded client values |
| **Streamflix** | Movies | en | MKV 720p | michat, phisher, yoruix | **Implemented 2026-12-02 (movies)**: TMDB-keyed data.json + s1/s2/s3 direct MKV; verified Inception with ffprobe | TV Firebase episode path returns `permission_denied` |
| **VegaMovies** | Movie/TV | en, hi | MKV 1080p | allinone, cb | **Implemented 2026-12-02**: Typesense + season-aware Nexdrive/fastdl → Google MKV; verified Inception and Breaking Bad S01E01 with ffprobe | Google MKV lacks range support; 1080p can be V-Cloud/Cloudflare-gated |
| **1Shows** | Movie/TV | en, hi | MP4, MKV, HLS | allinone | **Blocked 2026-12-02**: `api.viduki.net` returns Cloudflare `cf-mitigated: challenge`; no bypass | Heavily obfuscated; highest porting effort |
| **VidRock** | Movie/TV | en | HLS | allinone, cb, michat, phisher | **Implemented 2026-12-03**: AES-256-GCM API + signed `/proxy/vidrock` HLS preset; verified Inception 1080p and Breaking Bad S01E01 720p with the canary | Atlas/Astra return 502/PNG placeholders and are skipped; AES key may rotate |
| **7Movies** | Movie/TV | en | MP4 | direct-streams | **Implemented 2026-12-04**: 4 direct streams per title; 4K/1080p/480p movie and 1080p/720p/480p TV; real decode and canary pass | Uses VidLink/enc-dec upstream; direct CDN needs the `okhttp` media user agent |
| **Movy** | Movie/TV | en | HLS | direct-streams | **Implemented 2026-12-04**: 10 streams per title; 4K/1080p/720p/480p movie and TV; real decode and canary pass | Seeded `mvm1` API; signed `/proxy/movy` preset; requires Referer/Origin |
| **Nxsha** | Movie/TV | en, hi | HLS | Plugins-TJ | **Implemented 2026-12-04**: EVP/AES API + signed `/proxy/nxsha`; verified *Inception*, *Shawshank*, and *Breaking Bad* S01E01 with decode, seek, and the canary | Nitro/4K-Hub worker paths skipped; AwsPly labels understate resolution; 1080p variants can be flaky, 720p fallback passes |
| **Nocturne** | Movie/TV | en | HLS 4K/1080p | FMHY | **Implemented 2026-12-07**: public `/api/s/s1` + `Referer` returns signed fMP4 HLS with 4K/1080p/720p/480p variants; `ffprobe`/`ffmpeg` decode passed *Inception*, *Shawshank*, *Breaking Bad* S01E01/E02, and *Dune: Part Two*; no auth or Cloudflare gate; signed `/proxy/nocturne` preset; `s4` low-quality fallback | API requires `Referer`; `s1` can transiently return 504/403 |
| **Cinevibe** | Movie/TV | en | Embed | michat, phisher, yoruix | **Retired/embed-only 2026-12-03**: old `cinevibe.asia` API is gone; `cinevibe.to` redirects to `cinevibe.cc`, a discovery site embedding `0vidads.top` | Do not port without a new direct API |
| **CinemaCity** | Movie/TV | en, hi, ar | HLS | allinone, yoruix | **Blocked 2026-12-03**: `cinemacity.cc` returns Cloudflare 403; the available implementation fetches through `cc.realbestia.com` | Do not build the proxy bypass |
| **PlayIMDb** | Movie/TV | en, hi | MP4, MKV, HLS | allinone, cb | **Disabled 2026-12-03**: upstream API no longer serves stream links | Do not port until a new API appears |
| **MoonFlix** | Movie/TV | en, hi | MP4, MKV | allinone | **Disabled 2026-12-03**: Railway API endpoints return `Application not found`; only the player shell remains | Do not port until a new API appears |
| **MovieBlast** | Movie/TV | en, hi, ta, te | MP4, MKV, HLS | allinone, yoruix | Indian-language breadth | Needs an auth/app audit; not a clean direct source |
| **Vidnest** | Movie/TV | en | MP4, HLS | michat, phisher, yoruix | **Blocked 2026-12-03**: `backend.vidnest.fun` no longer resolves; the front-end shell remains | Do not port without a new backend |
| **CTGMovies** | Movie/TV | en, hi | MP4, MKV, HLS | allinone | **Audited 2026-12-04**: 0 streams across movie/TV tests | Low priority |
| **Goated** | Movie/TV | en, hi, ru, es | MP4, MKV, HLS | allinone | **Audited 2026-12-04**: 0 streams across movie/TV tests | Low priority |
| **Peachify** | Movie/TV | en, hi, te, ta, pt | MP4, HLS | allinone | Multi-language general source | Cloudflare Worker-based; not a clean direct port |

**Next step:** **Nocturne** is implemented (2026-12-07): a single JSON call
plus standard fMP4 HLS, with no gate. Monitor the refreshed sources for a new
candidate. Do not port
the Nitro/4K-Hub worker paths, NiakVIO wrappers, or Play4u’s thin catalogue. The
old P1 list remains stale: 1Shows is Cloudflare-blocked, Cinevibe is
retired/embed-only, CinemaCity needs a Cloudflare proxy, PlayIMDb and MoonFlix
are disabled upstream, and Vidnest's backend is gone. Streamflix remains
movies-only because its TV episode path is locked behind Firebase permissions.

## Arabic content — researched 2026-12-01

Reference collections used for this shortlist:

- [SafaaSalam/Arabic-Nuvio](https://github.com/SafaaSalam/Arabic-Nuvio) — 56 Nuvio providers covering Arabic, Turkish, Asian, anime, and live content
- [mo7AmMeD64/nuvio-plugins](https://github.com/mo7AmMeD64/nuvio-plugins) — smaller curated Nuvio set including CimaCloud, CinemaBox, OscarTV
- [yoruix/nuvio-providers](https://github.com/yoruix/nuvio-providers) — community provider collection; includes a MyCima implementation
- [mo7AmMeD64/cs-ar](https://github.com/mo7AmMeD64/cs-ar) — Arabic CloudStream extensions
- [ImZaw/cloudstream-extensions-arabic](https://github.com/ImZaw/cloudstream-extensions-arabic) — CloudStream reference implementations for Akwam, CimaNow, EgyBest, FaselHD, MyCima, Shahid4U, and others

These are **reference sources**, not code to copy blindly. Each provider still
needs the normal harness, matching checks, and `ffprobe` verification.

| Provider | Content | Compatibility | Current assessment | Priority |
|---|---|---|---|---|
| **CimaCloud** | Arabic movies, series, anime | HLS, MP4 | Implemented 2026-12-01; 5 playable HLS streams for *Inception*, 10 for *Breaking Bad* S01E01; signed `/proxy/cimacloud` preset. Arabic-title coverage is partial: several Arabic movies/series were not found, so audit before treating it as a primary Arabic catalogue. | **Implemented** |
| **Akwam** | Arabic movies/series, Arabic subs | Direct MP4 | Implemented 2026-12-01 with season-aware title/year matching. *Bab Al-Hara* S01E01 and *Inception* verified with ffprobe. CDN TLS is expired, so MP4s are served through the signed HTTPS `/proxy/akwam` range proxy. | **Implemented** |
| **ArabSeed** | Arabic movies/series | Direct MP4 | Implemented 2026-12-02 through the MySeed mirror (`m.myseed.tv`). The public `d.arabseed.top` download mirrors are probed and served through the signed `/proxy/arabseed` range proxy. *Inception* 1080p/720p and *Bab Al-Hara* S13E01 720p/480p verified with ffprobe; transient CDN 503 mirrors are dropped, and season coverage follows the MySeed catalogue. | **Implemented** |
| **CimaNow** | Arabic movies/series | HLS/MP4 | Domain returned Cloudflare 403 in the test network. | Hold |
| **MyCima** | Arabic movies/series | HLS/MP4 | Domain redirects/403; existing implementations target rotating domains. | Hold |
| **FaselHD** | Arabic movies/series | HLS | Cloudflare challenge on search; source exists but extraction is gated. | Hold |
| **AlooyTv** | Gulf/Arabic/Turkish series | MP4/HLS | Source and gateway reachable; quick test returned 0. | Audit |
| **3isk** | Turkish series with Arabic subs | HLS/MP4 | Source reachable; quick test returned 0. | Audit |
| **Shahid4U / TopCinema / CimaTN / Aflaam / TuniFlix** | Arabic movies/series | MP4/HLS | Source reachable; quick tests returned 0. | Audit |
| **Cinemana / CEE** | Iraqi Arabic content | MP4/HLS | Cinemana is Iraq-network-only; CEE fetch failed from the test network. | Hold |
| **Cineby** | Arabic/English | HLS | Shut down August 2026. | Retired |
| **Aradeb** | Arabic movies/series | Debrid/private tracker | Not a direct HTTP scraper. | Adjacent |

CimaCloud, Akwam, and ArabSeed are implemented. The next Arabic audit should focus on AlooyTv, MyCima, or another source with Arabic-first catalogue coverage.

## P2 — general candidates worth auditing

These are open movie/TV scrapers, but with less evidence, regional focus, or a
known caveat. Audit with the live harness before writing a port.

| Provider | Languages | Formats | Sources | Notes |
|---|---|---|---|---|
| **Adimoviebox** | en | MP4, HLS | michat | General English |
| **AllMovieLand** | en, hi, ta, te | HLS | allinone, yoruix | Indian-language breadth |
| **Cineby** | ar, en | HLS | allinone | **Retired:** shut down August 2026; do not port |
| **CineFreak** | en, hi | MP4, MKV | allinone | General |
| **DahmerMovies** | en | MP4, MKV, HLS | allinone, cb, michat, phisher, yoruix | Manifest itself warns it is slow; use only as fallback |
| **DahmerMovies-TV** | en | MP4, MKV, HLS | allinone, cb | TV-only variant of the above |
| **DesiFlix** | en, hi | MP4, MKV, HLS | allinone, cb | **Audited 2026-12-04**: 3 direct links for movie/TV, but CDN times out on playback |
| **DooFlix** | en, es | MP4, HLS | allinone, yoruix | Spanish/English |
| **DVDPlay** | en | MP4, HLS | michat, phisher, yoruix | HubCloud-style extraction; regional |
| **Einthusan** | hi, ta, te, ba | MP4, HLS | allinone, cb | **Audited 2026-12-04**: timed out after 55s |
| **FibWatch** | hi, bn, en | MP4, MKV, HLS | allinone | Indian/Bengali |
| **GramCinema** | en, hi, ta, ru | MP4, HLS | allinone | Multi-language |
| **HDGharTV** | en, hi | HLS | allinone | Indian/Hindi |
| **HDRezka** | ru, en | MP4, HLS | michat, phisher | Russian-focused |
| **HindMoviez** | en, hi | MP4, MKV, HLS | allinone | Hindi |
| **Idlix** | en | MP4, HLS | michat | Indonesian catalogue |
| **KissKH** | ko, ch, ja, th | MP4, HLS | allinone, michat | Asian drama/anime |
| **MalluMV** | en | MP4, HLS | michat, phisher, yoruix | Malayalam/regional |
| **Mapple** | en | HLS | allinone, michat, phisher | Player/embed-style; may need no-sandbox/autoplay handling |
| **Movies4u** | en, hi, ta | MP4, HLS | allinone | Movie-only manifest |
| **MoviesHunt** | hi, en | HLS | allinone | Closest MoviesMod clone; same HubCloud/vcloud ecosystem |
| **Movix / Movix VF** | fr, en | MP4, HLS | allinone, cb | French-first |
| **MultiMovies** | en, hi | MP4, HLS | cb | General |
| **MyCima** | ar | MP4, HLS | yoruix | Arabic |
| **MyFlixer-extractor** | en | MP4, HLS | michat | General English |
| **Nakios** | fr, en | MP4, HLS | allinone | French |
| **NetMirror** | en | HLS | allinone, cb, michat, phisher, yoruix | Strong English TV/movie source, but scraper contains an explicit auth-bypass step; Hold unless that is acceptable |
| **OnlyKDrama** | ko | MP4, MKV, HLS | allinone | Korean drama |
| **PersianStremio** | en, pe | MP4, HLS | allinone | Persian |
| **Purstream** | en, fr | MP4, HLS | allinone | General/French |
| **RedFlix** | en | MP4, HLS | cb | Disabled in the manifest; audit first |
| **TopCartoons** | en | MP4, HLS | allinone, cb | Animation/cartoons |
| **VidEasy** | en | MP4, HLS | allinone, michat, phisher, yoruix | A November 2026 audit reported it shut down; re-audit before spending time |
| **VidFast** | en | MP4, HLS | allinone | Reported stuck loading in an external audit |
| **VidLove** | en | MP4, HLS, MKV | allinone | General |
| **Watch32** | en | MP4, HLS | michat, phisher | Disabled in the phisher manifest; audit first |
| **XPass** | en, hi | MP4, MKV, HLS | allinone | Indian/Hindi |
| **Xprime** | en | MP4, HLS | michat | A separate README says it is offline due to upstream security changes |
| **YFlix** | en | MP4, HLS | michat, phisher, yoruix | Limited in one manifest |
| **ZinkMovies** | en, hi, ta, te | MP4, MKV, HLS | allinone | Indian-language breadth |

## P3 — anime, cartoons, and niche

Only worth adding if anime/cartoons are a product goal. Many are HLS and require
subtitle/audio handling.

| Provider | Languages | Formats | Sources |
|---|---|---|---|
| **AllAnime** | en, ja | MP4, MKV, HLS | allinone |
| **AllWish** | en, ja | MP4, HLS | allinone |
| **AniDB** | en, ja, ko | MP4, HLS | allinone |
| **AniKage** | en, ja | HLS | cb |
| **AnikotoTV** | en, ja | MP4 | allinone |
| **Anime-Sama** | fr | MP4, MKV | allinone |
| **AnimeDekho** | hi, en, ja | MP4, HLS | allinone |
| **AnimeKai** | en | MP4, HLS | allinone, michat, phisher |
| **AnimePahe** | en, ja | MP4, HLS | allinone, yoruix |
| **AnimeSalt** | hi, ta, te, en, ja | MP4, HLS | allinone, cb |
| **Animetsu** | en, ja | HLS | allinone |
| **AnimeWorld** | hi, en, ja | HLS | allinone, cb |
| **AnimeZeY** | en, pt | MP4, MKV, HLS | allinone |
| **AniZen** | ja, en | HLS | cb |
| **AniZone** | en, ja | HLS | allinone, cb, yoruix |
| **HiAnime** | ja, en | HLS | allinone, yoruix |
| **Kurage** | en, ja | MKV, HLS | allinone, cb, yoruix |
| **LS2AllAnimes** | hi, ta, te, ml, en, ja | MP4, MKV | cb |
| **PureToons** | hi, en | MP4, HLS | cb |
| **Reanime** | en | MKV, HLS | allinone, cb |
| **ToonStream** | en, hi, ja | MP4, HLS | cb |
| **Vidnest-anime** | en | MP4, HLS | michat, phisher, yoruix |

## Adjacent architecture — not direct scrapers

These are valuable, but they are not drop-in replacements for the provider
modules in this repo. They require a different configuration and usually a paid
service or indexer.

### Torrent / debrid
- **Torrentio** — torrent indexer aggregation; works with debrid services.
- **Comet** — torrent/debrid search.
- **MediaFusion** — universal torrent/debrid/Usenet.
- **Peerflix**, **KnightCrawler**, **Jackettio** — torrent/debrid gateways.
- **AIOStreams** — combines other addons; not a scraper itself.

### Usenet
- **Easynews**
- **NzbDAV**
- **AltMount**
- **UsenetStreamer**
- **TorBox / StremThru Newz**

### Live TV / sports
- **USA TV**
- **Watchio**
- **StremVerse**
- **FayaTV**
- **Hoofoot**

### Metadata, subtitles, and tools
- Cinemeta, AIOMetadata, TMDB, TMDB Discover+, Streaming Catalogs
- OpenSubtitles, SubSense, OpenSubtitles PRO, Stremio Community Subtitles, SubDL, SubSource
- RPDB, Posters Plus, Rating Aggregator
- Streailer, Watchly, ItsOut, Trakt, MyTrakt, Toast Translator, Anime Kitsu

## Hold / retired — do not port without a fresh audit

| Provider | Reason |
|---|---|
| **SoaperTV** | Official upstream shut down; domains parked/for sale |
| **TopMovies** | Leechpro → `thenaukriadda` ad/SID gate → expired driveseed links |
| **MoviesMod** | Same `thenaukriadda`/driveseed chain; final links return expired |
| **UHDMovies** | Same `thenaukriadda`/driveseed chain; final links return expired |
| **MP4Hydra** | Site in maintenance mode (“Back soon”) |
| **VidEasy** | Reported shut down in a November 2026 audit |
| **VidFast / CineSrc** | Reported stuck loading in the same audit |
| **P-Stream** | CSP `frame-ancestors 'self'` |
| **Spenflix** | Bot challenge instead of a player |
| **SuperEmbed / 2Embed / AutoEmbed / MultiEmbed** | Removed from recent audits; embed/gate issues |
| **NetMirror** | Works, but contains an explicit auth-bypass step; hold unless accepted |
| **Mapple** | Player/embed-style; likely needs no-sandbox/autoplay handling |
| **Xprime** | Reported offline after upstream security changes |

## Sources used

- [stremio-addons.net](https://stremio-addons.net/) — current community addon directory.
- [AIOStreams](https://github.com/Viren070/AIOStreams) — marketplace and provider presets.
- [NuvioPlugin/All-in-One-Nuvio](https://github.com/NuvioPlugin/All-in-One-Nuvio) — 60+ Nuvio scrapers.
- [phuanh004/direct-streams-providers](https://github.com/phuanh004/direct-streams-providers) — current 7Movies/Movy/FlyStream direct-stream source.
- [flix-dlp/All-in-One-Nuvio](https://github.com/flix-dlp/All-in-One-Nuvio) — current Castle/MovieBox/Net77/Bingr/AniFam bundle.
- [Skywave22/Plugins-TJ](https://github.com/Skywave22/Plugins-TJ) — current general/Indian Nuvio provider set.
- [SafaaSalam/Arabic-Nuvio](https://github.com/SafaaSalam/Arabic-Nuvio) — current Arabic provider and catalogue collection.
- [niakw/NiakVIO](https://github.com/niakw/NiakVIO) — current aggregation/repair engine with many provider wrappers.
- [KhooLy/nuvio-providers](https://github.com/KhooLy/nuvio-providers) — Turkish/general provider set.
- [phisher98/nuvio-providers](https://github.com/phisher98/nuvio-providers) — historical scraper bundle; stale.
- [yoruix/nuvio-providers](https://github.com/yoruix/nuvio-providers) — historical scraper bundle; current tree lacks provider files.
- [michat88/nuvio-providers](https://github.com/michat88/nuvio-providers) — historical scraper bundle; stale.
- [SA7ANI/cb-providers](https://github.com/SA7ANI/cb-providers) — curated, status-oriented provider set.
- [fugegate/febbox-addon](https://github.com/fugegate/febbox-addon) — ShowBox/FebBox reference.
- [ElfHosted Stremio addons guide](https://docs.elfhosted.com/stremio-addons/guide/recommended-addons/) — ecosystem context.
- [Stremio official addons](https://github.com/Stremio/stremio-official-addons) — official-only baseline.

## Porting checklist

Before adding any candidate:

1. Run the provider against a movie and a TV episode with the harness.
2. Confirm it returns **playable** URLs, not just a non-empty list.
3. Run `ffprobe` against at least two streams and verify codecs/resolution/duration.
4. Record required headers, cookies, tokens, or proxy behavior.
5. Add offline parser tests/fixtures for new parsing logic.
6. Add a live canary case so future upstream breakage is detected.
7. Update `providers/registry.js` and `PROVIDERS.md`.
8. Bump the provider cache key if extraction logic changed.
9. Only enable by default after the canary has passed repeatedly.

## Important caveats

- A maintained manifest is **not** a working-provider guarantee. Several listed
  providers are disabled, reported dead, or region-gated.
- Many implementations use reverse-engineered app APIs, hardcoded keys, or
  `Referer`/`Origin` checks. Those can rotate without warning.
- Do not replace five dead HubCloud providers with five more HubCloud clones.
  Prefer independent infrastructure.
- Some providers require account cookies or paid debrid/Usenet services. Treat
  those as explicit product decisions, not free drop-in replacements.
- These are unlicensed streaming sources in many cases. Legal, ISP, malware, and
  credential-theft risks apply; verify manifests and source code before use.
