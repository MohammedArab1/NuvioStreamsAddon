# Nuvio provider canary

Generated: 2026-12-25T09:21:06.903Z
Addon: http://127.0.0.1:7777/

## Summary

- Healthy: 7
- Degraded: 3
- Broken: 9
- Blocked: 0
- Unknown: 0

## Providers

| Provider | State | Failure streak | Last success | Failing cases |
|---|---|---:|---|---|
| 4KHDHub (`4khdhub`) | **broken** | 21 | 2026-12-04T09:23:46.134Z | shawshank:fail, breaking-bad-s1e1:fail |
| ArabSeed (`arabseed`) | **broken** | 11 | 2026-12-14T09:21:29.136Z | inception:no_streams, bab-al-hara-s13e1:no_streams |
| HDHub4u (`hdhub4u`) | **broken** | 22 | 2026-12-04T01:59:01.788Z | shawshank:fail, breaking-bad-s1e1:fail |
| MovieBox (`moviebox`) | **broken** | 19 | 2026-12-06T09:16:27.667Z | dune-part-two:no_streams, breaking-bad-s1e1:no_streams |
| Nxsha (`nxsha`) | **broken** | 6 | 2026-12-19T09:32:36.953Z | inception:no_streams, breaking-bad-s1e1:no_streams |
| ShowBox (`showbox`) | **broken** | 25 | never | shawshank:no_streams, breaking-bad-s1e1:no_streams |
| VegaMovies (`vegamovies`) | **broken** | 9 | 2026-12-16T09:17:00.366Z | inception:no_streams, breaking-bad-s1e1:no_streams |
| VidSrc (`vidsrc`) | **broken** | 20 | 2026-12-05T09:20:53.926Z | shawshank:fail, breaking-bad-s1e1:fail |
| VidZee (`vidzee`) | **broken** | 11 | 2026-12-14T09:21:29.136Z | shawshank:fail, breaking-bad-s1e1:fail |
| 7Movies (`7movies`) | **degraded** | 1 | 2026-12-24T09:16:47.189Z | inception:fail, breaking-bad-s1e1:no_streams |
| Akwam (`akwam`) | **degraded** | 0 | 2026-12-25T09:21:06.903Z | inception:fail |
| MoviesDrive (`moviesdrive`) | **degraded** | 0 | 2026-12-25T09:21:06.903Z | dune-part-two:fail |
| Castle (`castle`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |
| CimaCloud (`cimacloud`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |
| Movy (`movy`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |
| StreamFlix (`streamflix`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |
| VidLink (`vidlink`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |
| VidRock (`vidrock`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |
| Vixsrc (`vixsrc`) | **healthy** | 0 | 2026-12-25T09:21:06.903Z | - |

## Needs attention

### 4KHDHub (`4khdhub`)

State: **broken**
Last success: 2026-12-04T09:23:46.134Z
Last failure: 2026-12-25T09:21:06.903Z

- shawshank: fail (probe) [4K] streams=6 host=index.azurecloud.workers.dev - https://cdn.faceboook.workers.dev/211f3ec4c0de685162062b4222703f54e35419c79438551a548c68bc2c811363f6ecec241e499c1bb35cfd74739b7528::2c97ee6fc8e5712def05d92a3a5b6074/1398023076/The Shawshank Redemption (1994) 2160p UHD BluRay DV HDR 10bit HEVC [Hindi DDP 2.0 + English DDP 5.1] x265 (Hallowed-4kHdHub.com).mkv: Server returned 403 Forbidden (access denied)
- breaking-bad-s1e1: fail (probe) [4K] streams=3 host=purple-fire-deb1.maxifi91007948.workers.dev - https://solitary-meadow-dee4.tixexa39416724.workers.dev/7ba8cbfeab4e9c73fe24b5f670980d3a2da911337c2239854c8226e5e5ab515cc83e56b8abf5d5060f6dc24a307d81c2::04c87c789cf782a8792c8acfb51dfa2e/1398023076/Breaking Bad S01E01 1080p BluRay REMUX AVC [Hindi DD 2.0 + English DTS-HD.MA 5.1] x264 (FraMeSToR-4kHdHub.com).mkv: Server returned 403 Forbidden (access denied)

### ArabSeed (`arabseed`)

State: **broken**
Last success: 2026-12-14T09:21:29.136Z
Last failure: 2026-12-25T09:21:06.903Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- bab-al-hara-s13e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### HDHub4u (`hdhub4u`)

State: **broken**
Last success: 2026-12-04T01:59:01.788Z
Last failure: 2026-12-25T09:21:06.903Z

- shawshank: fail (probe) streams=2 host=video-downloads.googleusercontent.com - https://video-downloads.googleusercontent.com/ADGPM2meKhU4K3iNBVpDbYEIC0r09lXiNdj9UZpxEFCUKVEIxEkY1eR20d5MT6xTXt3evgGBWEdTaB5gFSwVy6h-T8sfq8-5T8t6sPGaxFxISa16zxvuf8kTatM3KsJSCE5ewaf5Z7gH2UYZB0PKaeNnFyWl9soLPxvRRz93MOFE7chl31fh0he4xxxiI2muWaMY2frI2pGVwQ2rhJ6mu5bfErdNtA-QXQpx-5bA6bcS0OXhgPg2sZuTVW_E7ZR-RBQPJ77E9KqOfnP7YwSZzm7jO6A97DibHf79RECl3jCwgBhlZcDnoJvRTeYPqpKWGrRiU3Buae5nfdpf2-SVkNBCf71IZdog--cwGxZ7PEV-p5eCdy7EL93YyBgL7OmfMohMqZbMJZ9KKep8D0hu2kov-vihFUO5PhO-C59X6GuxeGdTHu2FWGRPetbj_fhMvw_OZp
- breaking-bad-s1e1: fail (probe) streams=2 host=video-downloads.googleusercontent.com - https://video-downloads.googleusercontent.com/ADGPM2lBqEk2aqK183DQRVWHWTSHsk1R-5tw_tjoGYHQyveq28uuwXPN1ZQ9ZRwJrqTGOGNrVowhlihZEOmrzc6XdZ9zktAfRTw9ZLz7Ungs2qyREZQVfHcv4P2yWIv0jb7atkreKdTj6ZbjTO_CdsM9RnPa5oF6mRFpyn3x6SXf-2E-gzurwA8dxlNgHprp1ZY7C8WL9mh5wqpMetgjVtVisAEirECBuzkGIbJf7xSHsDoLhvSx-Cu2pzshPwpDj5TPtKTP4Le5anvBZplV94umLkHdVr3Htw: Server returned 400 Bad Request

### MovieBox (`moviebox`)

State: **broken**
Last success: 2026-12-06T09:16:27.667Z
Last failure: 2026-12-25T09:21:06.903Z

- dune-part-two: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### Nxsha (`nxsha`)

State: **broken**
Last success: 2026-12-19T09:32:36.953Z
Last failure: 2026-12-25T09:21:06.903Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### ShowBox (`showbox`)

State: **broken**
Last success: never
Last failure: 2026-12-25T09:21:06.903Z

- shawshank: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### VegaMovies (`vegamovies`)

State: **broken**
Last success: 2026-12-16T09:17:00.366Z
Last failure: 2026-12-25T09:21:06.903Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### VidSrc (`vidsrc`)

State: **broken**
Last success: 2026-12-05T09:20:53.926Z
Last failure: 2026-12-25T09:21:06.903Z

- shawshank: fail (decode_start) [1080p] streams=6 host=127.0.0.1:7777 - [out#0/null @ 0x73a613814ec0] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument
- breaking-bad-s1e1: fail (decode_start) [720p] streams=4 host=127.0.0.1:7777 - [out#0/null @ 0x7a4cff0079c0] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument

### VidZee (`vidzee`)

State: **broken**
Last success: 2026-12-14T09:21:29.136Z
Last failure: 2026-12-25T09:21:06.903Z

- shawshank: fail (decode_start) streams=1 host=127.0.0.1:7777 - [out#0/null @ 0x712d26441500] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument
- breaking-bad-s1e1: fail (decode_start) streams=1 host=127.0.0.1:7777 - [out#0/null @ 0x72ff0918d280] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument

### 7Movies (`7movies`)

State: **degraded**
Last success: 2026-12-24T09:16:47.189Z
Last failure: 2026-12-25T09:21:06.903Z

- inception: fail (probe) [4K] streams=1 host=www.fzmovies.cms - [tcp @ 0x7e1a52314ec0] Failed to resolve hostname www.fzmovies.cms: Name does not resolve https://www.fzmovies.cms/movie-Inception_1080P-.html/season-0/episode-0-r480P: I/O error
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### Akwam (`akwam`)

State: **degraded**
Last success: 2026-12-25T09:21:06.903Z
Last failure: 2026-12-25T09:21:06.903Z

- bab-al-hara-s1e1: pass [720p] streams=1 host=127.0.0.1:7777
- inception: fail (probe) [1080p] streams=9 host=127.0.0.1:7777 - {

### MoviesDrive (`moviesdrive`)

State: **degraded**
Last success: 2026-12-25T09:21:06.903Z
Last failure: 2026-12-25T09:21:06.903Z

- dune-part-two: fail (decode_seek) [1080p] streams=1 host=drive.googleusercontents.workers.dev - [in#0 @ 0x7a3aa96d4940] Error opening input: Server returned 403 Forbidden (access denied) Error opening input file https://drive.googleusercontents.workers.dev/2caada1fee422f93ed9e6a6eb42dff967201afcd3df6e1cc695a20b568b8722a17cb74831767d9ef70c01f1fbba2a26d::e22fbd0a4f84cef65f42e771d926692d/1398024525/[Moviesdrives.com]-Dune.Part.Two.2024.WebRip.1080p.Hindi.English.DD.5.1.x264.MSubs.[moviesdrives.com].mkv. Error opening input files: Server returned 403 Forbidden (access denied)
- breaking-bad-s5e1: pass [480p] streams=2 host=pixeldrain.dev

## Recent incidents

- 2026-12-25T09:21:06.903Z: moviesdrive healthy -> degraded (dune-part-two:fail)
- 2026-12-24T09:16:47.189Z: vidrock broken -> healthy (healthy)
- 2026-12-23T09:30:30.408Z: vidrock degraded -> broken (inception:fail, breaking-bad-s1e1:fail)
- 2026-12-22T09:19:32.141Z: moviesdrive degraded -> healthy (healthy)
- 2026-12-22T09:19:32.141Z: vidrock healthy -> degraded (inception:fail, breaking-bad-s1e1:fail)
- 2026-12-21T09:30:44.689Z: moviesdrive healthy -> degraded (dune-part-two:no_streams)
- 2026-12-21T09:30:44.689Z: nxsha degraded -> broken (inception:no_streams, breaking-bad-s1e1:no_streams)
- 2026-12-21T09:30:44.689Z: vidlink degraded -> healthy (healthy)
- 2026-12-20T09:19:02.215Z: nxsha healthy -> degraded (inception:no_streams, breaking-bad-s1e1:no_streams)
- 2026-12-20T09:19:02.215Z: vidlink healthy -> degraded (inception:no_streams, breaking-bad-s1e1:no_streams)


## How to use this with an AI

Use this report as the input to a manual maintenance session:

1. Ignore `blocked` providers (Cloudflare/geo/CAPTCHA); do not bypass them.
2. Prioritize `broken` and `degraded` providers.
3. Read the failing cases and error classes; inspect the provider code in the main repo.
4. Patch only the provider module, adapter, registry notes, and tests.
5. Run `npm test` and the provider harness, then open a PR. Do not push directly to master.

The report contains no signed stream URLs, cookies, access keys, or query parameters.
