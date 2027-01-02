# Nuvio provider canary

Generated: 2027-01-02T09:22:28.943Z
Addon: http://127.0.0.1:7777/

## Summary

- Healthy: 5
- Degraded: 5
- Broken: 9
- Blocked: 0
- Unknown: 0

## Providers

| Provider | State | Failure streak | Last success | Failing cases |
|---|---|---:|---|---|
| 4KHDHub (`4khdhub`) | **broken** | 29 | 2026-12-04T09:23:46.134Z | shawshank:fail, breaking-bad-s1e1:fail |
| ArabSeed (`arabseed`) | **broken** | 19 | 2026-12-14T09:21:29.136Z | inception:no_streams, bab-al-hara-s13e1:no_streams |
| Castle (`castle`) | **broken** | 2 | 2026-12-31T09:23:17.200Z | inception:no_streams, breaking-bad-s1e1:no_streams |
| HDHub4u (`hdhub4u`) | **broken** | 30 | 2026-12-04T01:59:01.788Z | shawshank:fail, breaking-bad-s1e1:fail |
| MovieBox (`moviebox`) | **broken** | 27 | 2026-12-06T09:16:27.667Z | dune-part-two:no_streams, breaking-bad-s1e1:no_streams |
| Nxsha (`nxsha`) | **broken** | 14 | 2026-12-19T09:32:36.953Z | inception:no_streams, breaking-bad-s1e1:no_streams |
| ShowBox (`showbox`) | **broken** | 33 | never | shawshank:no_streams, breaking-bad-s1e1:no_streams |
| VegaMovies (`vegamovies`) | **broken** | 17 | 2026-12-16T09:17:00.366Z | inception:no_streams, breaking-bad-s1e1:no_streams |
| VidSrc (`vidsrc`) | **broken** | 28 | 2026-12-05T09:20:53.926Z | shawshank:fail, breaking-bad-s1e1:fail |
| 7Movies (`7movies`) | **degraded** | 0 | 2027-01-02T09:22:28.943Z | inception:no_streams |
| Akwam (`akwam`) | **degraded** | 1 | 2027-01-01T09:30:26.731Z | bab-al-hara-s1e1:fail, inception:fail |
| MoviesDrive (`moviesdrive`) | **degraded** | 0 | 2027-01-02T09:22:28.943Z | dune-part-two:no_streams |
| VidLink (`vidlink`) | **degraded** | 0 | 2027-01-02T09:22:28.943Z | breaking-bad-s1e1:no_streams |
| VidZee (`vidzee`) | **degraded** | 0 | 2027-01-02T09:22:28.943Z | breaking-bad-s1e1:fail |
| CimaCloud (`cimacloud`) | **healthy** | 0 | 2027-01-02T09:22:28.943Z | - |
| Movy (`movy`) | **healthy** | 0 | 2027-01-02T09:22:28.943Z | - |
| StreamFlix (`streamflix`) | **healthy** | 0 | 2027-01-02T09:22:28.943Z | - |
| VidRock (`vidrock`) | **healthy** | 0 | 2027-01-02T09:22:28.943Z | - |
| Vixsrc (`vixsrc`) | **healthy** | 0 | 2027-01-02T09:22:28.943Z | - |

## Needs attention

### 4KHDHub (`4khdhub`)

State: **broken**
Last success: 2026-12-04T09:23:46.134Z
Last failure: 2027-01-02T09:22:28.943Z

- shawshank: fail (probe) [4K] streams=6 host=index.azurecloud.workers.dev - https://cdn.faceboook.workers.dev/211f3ec4c0de685162062b4222703f54e35419c79438551a548c68bc2c811363f6ecec241e499c1bb35cfd74739b7528::2c97ee6fc8e5712def05d92a3a5b6074/1398023076/The Shawshank Redemption (1994) 2160p UHD BluRay DV HDR 10bit HEVC [Hindi DDP 2.0 + English DDP 5.1] x265 (Hallowed-4kHdHub.com).mkv: Server returned 403 Forbidden (access denied)
- breaking-bad-s1e1: fail (probe) [4K] streams=3 host=purple-fire-deb1.maxifi91007948.workers.dev - https://solitary-meadow-dee4.tixexa39416724.workers.dev/7ba8cbfeab4e9c73fe24b5f670980d3a2da911337c2239854c8226e5e5ab515cc83e56b8abf5d5060f6dc24a307d81c2::04c87c789cf782a8792c8acfb51dfa2e/1398023076/Breaking Bad S01E01 1080p BluRay REMUX AVC [Hindi DD 2.0 + English DTS-HD.MA 5.1] x264 (FraMeSToR-4kHdHub.com).mkv: Server returned 403 Forbidden (access denied)

### ArabSeed (`arabseed`)

State: **broken**
Last success: 2026-12-14T09:21:29.136Z
Last failure: 2027-01-02T09:22:28.943Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- bab-al-hara-s13e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### Castle (`castle`)

State: **broken**
Last success: 2026-12-31T09:23:17.200Z
Last failure: 2027-01-02T09:22:28.943Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### HDHub4u (`hdhub4u`)

State: **broken**
Last success: 2026-12-04T01:59:01.788Z
Last failure: 2027-01-02T09:22:28.943Z

- shawshank: fail (probe) streams=2 host=video-downloads.googleusercontent.com - https://video-downloads.googleusercontent.com/ADGPM2meKhU4K3iNBVpDbYEIC0r09lXiNdj9UZpxEFCUKVEIxEkY1eR20d5MT6xTXt3evgGBWEdTaB5gFSwVy6h-T8sfq8-5T8t6sPGaxFxISa16zxvuf8kTatM3KsJSCE5ewaf5Z7gH2UYZB0PKaeNnFyWl9soLPxvRRz93MOFE7chl31fh0he4xxxiI2muWaMY2frI2pGVwQ2rhJ6mu5bfErdNtA-QXQpx-5bA6bcS0OXhgPg2sZuTVW_E7ZR-RBQPJ77E9KqOfnP7YwSZzm7jO6A97DibHf79RECl3jCwgBhlZcDnoJvRTeYPqpKWGrRiU3Buae5nfdpf2-SVkNBCf71IZdog--cwGxZ7PEV-p5eCdy7EL93YyBgL7OmfMohMqZbMJZ9KKep8D0hu2kov-vihFUO5PhO-C59X6GuxeGdTHu2FWGRPetbj_fhMvw_OZp
- breaking-bad-s1e1: fail (probe) streams=2 host=video-downloads.googleusercontent.com - https://video-downloads.googleusercontent.com/ADGPM2lBqEk2aqK183DQRVWHWTSHsk1R-5tw_tjoGYHQyveq28uuwXPN1ZQ9ZRwJrqTGOGNrVowhlihZEOmrzc6XdZ9zktAfRTw9ZLz7Ungs2qyREZQVfHcv4P2yWIv0jb7atkreKdTj6ZbjTO_CdsM9RnPa5oF6mRFpyn3x6SXf-2E-gzurwA8dxlNgHprp1ZY7C8WL9mh5wqpMetgjVtVisAEirECBuzkGIbJf7xSHsDoLhvSx-Cu2pzshPwpDj5TPtKTP4Le5anvBZplV94umLkHdVr3Htw: Server returned 400 Bad Request

### MovieBox (`moviebox`)

State: **broken**
Last success: 2026-12-06T09:16:27.667Z
Last failure: 2027-01-02T09:22:28.943Z

- dune-part-two: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### Nxsha (`nxsha`)

State: **broken**
Last success: 2026-12-19T09:32:36.953Z
Last failure: 2027-01-02T09:22:28.943Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### ShowBox (`showbox`)

State: **broken**
Last success: never
Last failure: 2027-01-02T09:22:28.943Z

- shawshank: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### VegaMovies (`vegamovies`)

State: **broken**
Last success: 2026-12-16T09:17:00.366Z
Last failure: 2027-01-02T09:22:28.943Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### VidSrc (`vidsrc`)

State: **broken**
Last success: 2026-12-05T09:20:53.926Z
Last failure: 2027-01-02T09:22:28.943Z

- shawshank: fail (decode_start) [1080p] streams=6 host=127.0.0.1:7777 - [out#0/null @ 0x76034bf37a40] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument
- breaking-bad-s1e1: fail (decode_start) [720p] streams=4 host=127.0.0.1:7777 - [out#0/null @ 0x7ca29cbca7c0] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument

### 7Movies (`7movies`)

State: **degraded**
Last success: 2027-01-02T09:22:28.943Z
Last failure: 2027-01-02T09:22:28.943Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: pass [480p] streams=2 host=bcdn.hakunaymatata.com

### Akwam (`akwam`)

State: **degraded**
Last success: 2027-01-01T09:30:26.731Z
Last failure: 2027-01-02T09:22:28.943Z

- bab-al-hara-s1e1: fail (timeout) - The operation was aborted due to timeout
- inception: fail (timeout) - The operation was aborted due to timeout

### MoviesDrive (`moviesdrive`)

State: **degraded**
Last success: 2027-01-02T09:22:28.943Z
Last failure: 2027-01-02T09:22:28.943Z

- dune-part-two: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s5e1: pass [480p] streams=1 host=pixeldrain.dev

### VidLink (`vidlink`)

State: **degraded**
Last success: 2027-01-02T09:22:28.943Z
Last failure: 2027-01-02T09:22:28.943Z

- inception: pass [480p] streams=1 host=127.0.0.1:7777
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### VidZee (`vidzee`)

State: **degraded**
Last success: 2027-01-02T09:22:28.943Z
Last failure: 2027-01-02T09:22:28.943Z

- shawshank: pass streams=1 host=127.0.0.1:7777
- breaking-bad-s1e1: fail (decode_start) streams=1 host=127.0.0.1:7777 - [out#0/null @ 0x7ded35f91780] Output file does not contain any stream Error opening output file -. Error opening output files: Invalid argument

## Recent incidents

- 2027-01-02T09:22:28.943Z: vidlink healthy -> degraded (breaking-bad-s1e1:no_streams)
- 2027-01-02T09:22:28.943Z: castle degraded -> broken (inception:no_streams, breaking-bad-s1e1:no_streams)
- 2027-01-01T09:30:26.731Z: moviesdrive healthy -> degraded (dune-part-two:fail)
- 2027-01-01T09:30:26.731Z: castle healthy -> degraded (inception:no_streams, breaking-bad-s1e1:no_streams)
- 2026-12-30T09:22:36.192Z: vidlink degraded -> healthy (healthy)
- 2026-12-29T09:33:58.715Z: moviesdrive degraded -> healthy (healthy)
- 2026-12-29T09:33:58.715Z: 7movies healthy -> degraded (inception:fail, breaking-bad-s1e1:no_streams)
- 2026-12-28T09:19:06.923Z: moviesdrive healthy -> degraded (dune-part-two:no_streams)
- 2026-12-28T09:19:06.923Z: vidrock degraded -> healthy (healthy)
- 2026-12-28T09:19:06.923Z: 7movies degraded -> healthy (healthy)


## How to use this with an AI

Use this report as the input to a manual maintenance session:

1. Ignore `blocked` providers (Cloudflare/geo/CAPTCHA); do not bypass them.
2. Prioritize `broken` and `degraded` providers.
3. Read the failing cases and error classes; inspect the provider code in the main repo.
4. Patch only the provider module, adapter, registry notes, and tests.
5. Run `npm test` and the provider harness, then open a PR. Do not push directly to master.

The report contains no signed stream URLs, cookies, access keys, or query parameters.
