# Provider Status & Diagnostics

This file tracks provider health and the workflow used to revive them. It is a
snapshot, not a guarantee: these sites rotate domains and change markup often.

**Last baseline:** 2026-12-07

**Environment:** macOS, Node 24, no VPN/proxy, provider caches bypassed.

**Future backlog:** see [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md) for the
researched list of providers not yet in this repo, including priorities, auth
requirements, and known caveats.

## Quick start

```bash
# Check one provider directly (bypasses Stremio and addon filtering)
npm run providers:check -- --provider vixsrc --type movie --id 278 \
  --title "The Shawshank Redemption" --year 1994

# Check a TV episode
npm run providers:check -- --provider vixsrc --type tv --id 1396 \
  --season 1 --episode 1 --title "Breaking Bad" --year 2008

# Check every provider against one title
npm run providers:check -- --provider all --type movie --id 278 \
  --imdb tt0111161 --title "The Shawshank Redemption" --year 1994

# Run the fixed test matrix
npm run providers:matrix -- --providers all

# Offline parser tests (no network)
npm test
```

Useful flags:

| Flag | Purpose |
|---|---|
| `--json` | Machine-readable report |
| `--verbose` | Stream provider logs |
| `--debug` | Include captured logs in JSON |
| `--timeout <ms>` | Per-provider timeout (default 45s) |
| `--ignore-env` | Run even when `ENABLE_*_PROVIDER=false` |
| `--use-cache` | Respect provider caches (default: bypass) |

The harness sets `DISABLE_CACHE=true` and `DEBUG=true` while a provider runs, so
stale files and swallowed errors do not hide the real failure.

## Signed HLS proxy

Stremio applies `behaviorHints.proxyHeaders` to the first playlist request but
not reliably to child playlists, keys, and segments. Some upstreams also use
extension-less segment URLs, which libmpv/ffmpeg rejects for HLS.

`utils/hlsProxy.js` solves both problems:

- Provider stream URLs point at `/proxy/<preset>/file.m3u8?u=...&s=...`.
- The proxy fetches upstream with the preset's `Origin`/`Referer` headers.
- Every URI in the playlist is rewritten through the same proxy with a
  player-friendly extension (`.m3u8`, `.ts`, `.vtt`, `.key`, `.mp4`).
- VidZee's segments are MPEG-TS hidden inside a PNG container; the proxy strips
  the PNG wrapper and serves `video/mp2t`, because Stremio's bundled ffmpeg
  rejects `png_pipe` data in `.ts` segments.
- Castle's segments are MPEG-TS with `.jpg` URLs; the `castle` preset rewrites
  them to `.ts` and serves `video/mp2t`.
- Movy's playlist and segment hosts require the `okhttp` media agent; the
  `movy` preset supplies it along with `Referer`/`Origin`.
- Nxsha's CastVid/AwsPly playlists require the `nxsha.space` Referer; the
  `nxsha` preset supplies it for child playlists and segments.
- Nocturne's signed playlists are fetched server-side through the `nocturne`
  preset, which forwards the `nocturne.rip` Referer to child playlists and fMP4
  segments.
- URLs are signed with HMAC; set `HLS_PROXY_SECRET` in `.env` to keep signatures
  valid across restarts, otherwise a random secret is generated at startup.

Akwam and ArabSeed MP4s use `utils/mediaProxy.js`: HTTPS, signed expiry, `Range`/`206` passthrough, and a fixed `video/mp4` content type. Akwam uses `/proxy/akwam`; ArabSeed uses `/proxy/arabseed` with the MySeed Referer. HLS providers use the playlist-aware proxy below.

VidLink DASH uses `utils/dashProxy.js`: signed manifest and segment URLs, `SegmentTemplate` rewriting, `Referer: https://vidlink.pro/` forwarding, and `Range` passthrough on segments.

Playback can be verified without Stremio:

```bash
ffprobe -v error -show_entries stream=codec_name,codec_type,width,height \
  "http://localhost:7777/proxy/vidzee/file.m3u8?u=...&s=..."
```

The local Homebrew ffprobe build used for the first audit cannot parse DASH
manifests (public MPDs fail too), so VidLink was initially verified with
`dash.js` in Chrome; the production `/proxy/vidlink` route reached `readyState 4`
and played ~19 seconds. The canary's Alpine image includes the DASH demuxer, and
the canary passes `-f dash` for the VidLink proxy manifest.

## Canary playback checks

`canary/` is the repeatable playback layer. It selects the provider's streams
from the addon response and runs `ffprobe` plus `ffmpeg -f null` decode, with a
seek check when the duration allows it.

```bash
npm run canary:list
node --env-file=.env canary/src/index.js --provider akwam --case inception --no-publish
```

The canary sends `X-Canary: 1` to bypass the stream cache and `X-Canary-Origin`
to keep proxy playback on loopback. Raw state/history stays in `canary/data/`;
only the redacted report is published to `canary-reports`. See
[CANARY.md](CANARY.md) for operation, state model, and the systemd timer.

## Baseline (2026-12-07)

Tested with *The Shawshank Redemption* (TMDB 278). Vixsrc was additionally
verified with *Breaking Bad* S01E01. Nocturne was verified with *Inception*,
*The Shawshank Redemption*, and *Breaking Bad* S01E01/E02 on 2026-12-07; the
other rows reflect the 2026-12-04 baseline.

| Provider | Status | Evidence / next step |
|---|---|---|
| **4KHDHub** | ✅ Working | 6 streams. Only provider returning results at baseline. |
| **Akwam** | ✅ Working | Arabic movies and series. Season-aware title matching resolves *Bab Al-Hara* S01E01 correctly; direct MP4 verified with ffprobe. Akwam CDN hosts currently have expired TLS, so streams are served through the signed HTTPS `/proxy/akwam` media proxy with byte-range support, `video/mp4`, and forwarded Referer/User-Agent headers. Added 2026-12-01. |
| **ArabSeed** | ✅ Working | Arabic movies and series through the current MySeed mirror (`m.myseed.tv`). Resolves the public `d.arabseed.top` direct-download mirrors, probes each MP4, and serves it through the signed `/proxy/arabseed` range proxy with the MySeed Referer. Verified *Inception* 1080p/720p and *Bab Al-Hara* S13E01 720p/480p with ffprobe. Some newer episode mirrors return transient CDN 503s and are dropped rather than returned as broken streams. Season coverage follows the MySeed catalogue, so an unpublished season returns no streams. Added 2026-12-02. |
| **VidLink** | ✅ Working (480p) | General English movies/TV. Encrypts the TMDB ID via `enc-dec.app` and returns a 480p HEVC DASH transcode through the signed `/proxy/vidlink` DASH proxy. Verified in Chrome with dash.js (readyState 4, 18.9s played) because this ffprobe build cannot parse DASH. Raw MP4 qualities are not returned: the CDN currently rejects direct requests with 428/429. Added 2026-12-02. |
| **Castle** | ✅ Working | General English movies/TV. Decrypts Castle’s AES-CBC API responses and serves 720p HLS through the signed `/proxy/castle` preset; Castle’s `.jpg` segment URLs are MPEG-TS and are exposed as `.ts` with `video/mp2t`. Verified *Inception* (1280×536, 2h28m) and *Breaking Bad* S01E01 (1280×720, 58m) with ffprobe. Added 2026-12-02. |
| **VegaMovies** | ✅ Working | Hindi/English movies/TV. Typesense search with a WordPress fallback, season-aware post sections, and Nexdrive → fastdl.beer → direct Google MKV resolution. Verified *Inception* 720p/480p (1280×536 / 828×378) and *Breaking Bad* S01E01 1080p/720p/480p (1920×1080 / 1280×720 / 720×404) with ffprobe. Inception’s 1080p mirror is V-Cloud/Cloudflare-gated and skipped. Google files do not advertise byte-range support. Added 2026-12-02. |
| **StreamFlix** | ✅ Working (movies) | General English movies. Uses the TMDB-keyed `data.json` catalogue and the current `s1`/`s2`/`s3.streamflixserver.site` MKV mirrors with range support. Verified *Inception* with ffprobe (1280×536 H.264/AAC, 1.23 GB). TV is intentionally skipped because the Firebase episode path returns `permission_denied`. Added 2026-12-02. |
| **CimaCloud** | ✅ Working | Arabic-focused catalogue. Live-verified with *Inception* (5 HLS streams) and *Breaking Bad* S01E01 (10 streams); HLS playback uses the signed `/proxy/cimacloud` preset. Arabic-title coverage needs more work: several Arabic movies/series were not found, and one Arabic-dubbed series matched but had no playable servers. Added 2026-12-01. |
| **Vixsrc** | ✅ Working | Fixed. `/api/{movie,tv}` → embed → tokenized master playlist. Movie and series verified. |
| **VidZee** | ✅ Working | Fixed. `core.vidzee.wtf/streams/{movie,tv}` with `e=0`; verified on 3 movies and 1 TV episode. Playback uses the signed HLS proxy because child playlists/segments need `Origin`/`Referer` and libmpv requires file extensions. |
| **ShowBox** | ✅ Working | Fixed. Replaced the dead `febapi.nuvioapp.space` gateway with the official chain: `showbox.media` search → `/index/share_link` → FebBox file API. Discovery and public file listing are anonymous; quality links and playback require a valid FebBox `ui` cookie (`cookies.txt` or `FEBBOX_UI_COOKIE`). Verified Shawshank 4K/1080p and Breaking Bad S01E01 1080p/4K with ffprobe. |
| **MovieBox** | ✅ Working | Fixed. Signed guest token + H5 playback. Verified Dune: Part Two (480p/360p) and Breaking Bad S01E01 (1080p/720p/480p/360p) with Stremio's ffprobe. Requires `MOVIEBOX_XFF` region header and `Referer: https://movieboxhd.net/` on CDN MP4s. Some movie resources on `bcdn` return 429 from this IP. |
| **VidRock** | ✅ Working | Added 2026-12-03. General English movies/TV. The API returns AES-256-GCM-encrypted HLS URLs; the addon decrypts them locally and serves playback through the signed `/proxy/vidrock` preset with `Referer`/`Origin`. Verified *Inception* 1080p and *Breaking Bad* S01E01 720p with the canary. Atlas/Astra currently return 502/PNG placeholders and are skipped. The embedded AES key may rotate with the web bundle. |
| **Nocturne** | ✅ Working | Added 2026-12-07. General English movies/TV from the FMHY stream-aggregator audit. Calls the public `/api/s/s1` server lookup, then parses the signed fMP4 HLS master playlist into 4K/1080p/720p/480p variants; falls back to `s4` (low quality) when `s1` has no playable playlist. Playback uses the signed `/proxy/nocturne` preset to keep the signed playlist fetches server-side and forward the `nocturne.rip` Referer. Verified *Inception*, *The Shawshank Redemption*, *Breaking Bad* S01E01/E02, and *Dune: Part Two* with ffprobe and ffmpeg decode. `s1` can transiently return 504/403; retry or use the `s4` fallback. |
| **7Movies** | ✅ Working | Added 2026-12-04. General English movies/TV. Encrypts the TMDB ID through `enc-dec.app`, then uses VidLink’s non-webkit API to return direct `bcdn` MP4 qualities. The CDN rejects a desktop Chrome user agent, so streams carry the `okhttp/4.12.0` media agent through Stremio proxy headers; no proxy route is needed. Verified *Inception* 4K/1080p, *The Shawshank Redemption* 1080p/720p, and *Breaking Bad* S01E01 1080p/720p with ffprobe, ffmpeg decode, and a 5-second seek. The addon canary passes both movie and TV. |
| **Movy** | ✅ Working | Added 2026-12-04. General English movies/TV. Fetches a short-lived seed, decrypts the `mvm1` sources payload locally, and queries Miami/Boise with the remaining servers as fallback. Playback uses the signed `/proxy/movy` HLS preset because playlist and segment hosts require `Referer`/`Origin` and the `okhttp/4.12.0` media agent. Verified *Inception* 4K/1080p, *The Shawshank Redemption* 4K/1080p, and *Breaking Bad* S01E01 4K/1080p with ffprobe, ffmpeg decode, and a 5-second seek. The addon canary passes both movie and TV. |
| **Nxsha** | ✅ Working | Added 2026-12-04. General English/Hindi movies/TV. Fetches and locally decrypts Nxsha’s EVP/AES server and source payloads, then keeps the reliable CastVid and AwsPly HLS sources; Nitro and 4K-Hub worker paths are skipped. Playback uses the signed `/proxy/nxsha` preset. Verified *Inception*, *The Shawshank Redemption*, and *Breaking Bad* S01E01 with ffprobe, ffmpeg decode, and a 5-second seek; the addon canary passes both movie and TV (720p fallback if a CastVid 1080p variant is flaky). AwsPly labels understate the actual resolution. |
| **SoaperTV** | ⛔ Upstream dead | Service shut down. `soaper.cc`, `soaper.tv`, `soaper.live`, and `soapermovies.tv` are parked or for sale; no working official mirror found. Disabled by default. |
| **MP4Hydra** | ⛔ Blocked | Site is in maintenance mode: every route redirects to a “Mp4Hydra – Back soon” page and `info2?v=8` returns 302. Disabled by default. |
| **UHDMovies** | ⛔ Blocked | Search and content matching work, but download buttons use the `en.thenaukriadda.in` SID gate; driveseed instant links return `400 Invalid or expired link`. Disabled by default. |
| **1Shows** | ⛔ Blocked | Backend `api.viduki.net` returns a Cloudflare challenge (`403`, `cf-mitigated: challenge`) from the addon network. The provider is unported and no bypass is attempted. |
| **Cinevibe** | ⛔ Retired | Old `cinevibe.asia` stream API is gone; `cinevibe.to` redirects to `cinevibe.cc`, now a discovery site embedding `0vidads.top`. No direct stream source; do not port without a new API. |
| **CinemaCity** | ⛔ Blocked | `cinemacity.cc` returns Cloudflare 403, and the available implementation fetches through `cc.realbestia.com`. No bypass was built. |
| **PlayIMDb** | ⛔ Disabled | Upstream API no longer serves stream links. Do not port until a new API appears. |
| **MoonFlix** | ⛔ Disabled | The `confident-harmony…railway.app` and `hvhyu…railway.app` API endpoints now return `Application not found`; only the player shell remains. |
| **Vidnest** | ⛔ Blocked | `backend.vidnest.fun` no longer resolves; the front-end shell remains. |
| **HDHub4u** | ✅ Working | Fixed. `/search/<query>` returns real results; relative links are resolved; dead Pixeldrain 404s are dropped. Verified Shawshank (1080/720/480) and Breaking Bad S01E01 (1080/720) with full-length streams. |
| **MoviesMod** | ⛔ Blocked | Search works, but ModPro links route through the same `en.thenaukriadda.in` ad/SID gate; driveseed instant links return `400 Invalid or expired link` (confirmed in Chrome). Disabled by default. |
| **TopMovies** | ⛔ Blocked | Search fixed via `/?s=`, but downloads now go through a Leechpro → `en.thenaukriadda.in` ad/SID gate; the final driveseed “Instant Download” URLs return `400 Invalid or expired link`. Disabled by default. |
| **MoviesDrive** | ✅ Working | Fixed. WordPress REST search (`/wp-json/wp/v2/posts?search=`) replaces the JavaScript-only `?s=` page. Newer posts go through `mdrive.lol` → `hubcloud.mov`; the JavaScript-injected PixelDrain mirror is validated and used. Verified Dune (2021) in 4K/1080p/720p/480p and Breaking Bad S05E01 480p with ffprobe. Older posts that use the retired `hubcloud.ist/drive/search-recover.php` index are skipped because it now returns unrelated files. Requires `TMDB_API_KEY`. |
| **VidSrc** | ✅ Working | Fixed. `vidsrc.sh` → `/vs_src.php` → stellar player → encrypted `data.vidsrc.sh` API. The stream list is ChaCha20-encrypted and decrypted through the API’s WASM module. HLS playback uses the signed `/proxy/vidsrc` route, which forwards the IP-bound token and the player-origin Referer to every child playlist and segment. Verified Shawshank 1080p, Dune 720p, and Breaking Bad S01E01 720p with ffprobe. `HLS_PROXY_SECRET` is set locally so proxy URLs survive restarts. |

Important: several "dead domain" entries from earlier notes were not actually
dead. The providers follow `phisher98/TVVVV/domains.json` and update themselves.
The real failures were search/matching/extraction changes. Always run the harness
before assuming a domain is the problem.

## Recommended fix order

The original P1 queue is complete except 1Shows. The post-VidRock P1 list is stale: **Cinevibe** is retired/embed-only, **CinemaCity** is Cloudflare-blocked, **PlayIMDb** and **MoonFlix** are disabled upstream, and **Vidnest** has no backend. The 2026-12-04 manifest refresh surfaced two clean candidates, and both are now implemented: **7Movies** (direct MP4) and **Movy** (4K/1080p HLS).

A same-day re-audit of Arabic-Nuvio, Plugins-TJ, and NiakVIO found one viable new candidate: **Nxsha** (also wrapped by Cinezo) passes *Inception*, *The Shawshank Redemption*, and *Breaking Bad* S01E01 through its AwsPly/CastVid HLS streams. It is now implemented with a signed `/proxy/nxsha` preset; **ZXCStream**'s Orion MP4s play but share the 7Movies/VidLink upstream and mislabel quality; **Play4u** needs a dedicated HLS proxy and has a thin catalogue; Arabic-Nuvio's top domains are dead or blocked; NiakVIO's general wrappers returned no movie streams and include telemetry.

The 2026-12-07 FMHY stream-aggregator audit added **Nocturne**, a direct fMP4 HLS source verified on movie and TV; **cineruv** and **4Movie** work but only wrap sources that are already implemented, and **frameXTV** is a P2 because its Balloon/Vidly path depends on its own proxy. No further P1 candidate is queued; monitor the refreshed sources for changes. See [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md) for the full results.

Completed: **Nocturne** (2026-12-07), **Nxsha** (2026-12-04), **Movy** (2026-12-04), **7Movies** (2026-12-04), **VidRock** (2026-12-03), **StreamFlix** (2026-12-02, movies), **VegaMovies** (2026-12-02), **Castle** (2026-12-02), **VidLink** (2026-12-02), **ArabSeed** (2026-12-02), **Akwam** (2026-12-01), **CimaCloud** (2026-12-01), **Vixsrc** (2026-11-30), **VidZee** (2026-11-30), **MovieBox** (2026-11-30), **HDHub4u** (2026-11-30), **MoviesDrive** (2026-11-30), **VidSrc** (2026-11-30), **ShowBox** (2026-11-30).

Blocked / offline: **1Shows** (Cloudflare challenge), **Cinevibe** (retired/embed-only), **CinemaCity** (Cloudflare/proxy bypass), **PlayIMDb** and **MoonFlix** (upstream APIs disabled), **Vidnest** (backend gone), **SoaperTV** (service shut down), **TopMovies**, **MoviesMod**, **UHDMovies** (expired ad/SID download chain), and **MP4Hydra** (maintenance mode). All are disabled by default.

## Definition of done (per provider)

- Reproduces with the harness before the fix, and passes after.
- Verified with at least one movie and one TV episode when the provider supports both.
- Verified against 2–3 titles, not just one.
- Playback verified end-to-end with `ffprobe` or Stremio (not just stream-list output).
- Raw response fixture saved under `test/fixtures/<provider>/` when parsing changed.
- Offline parser test added and `npm test` passes.
- Provider entry in `providers/registry.js` and this table updated.
- No new 30-second hangs in the addon stream request.
