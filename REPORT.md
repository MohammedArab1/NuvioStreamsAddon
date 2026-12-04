# Nuvio provider canary

Generated: 2026-12-04T09:23:46.134Z
Addon: http://127.0.0.1:7777/

## Summary

- Healthy: 12
- Degraded: 2
- Broken: 1
- Blocked: 0
- Unknown: 0

## Providers

| Provider | State | Failure streak | Last success | Failing cases |
|---|---|---:|---|---|
| ShowBox (`showbox`) | **broken** | 4 | never | shawshank:no_streams, breaking-bad-s1e1:no_streams |
| HDHub4u (`hdhub4u`) | **degraded** | 1 | 2026-12-04T01:59:01.788Z | shawshank:fail, breaking-bad-s1e1:fail |
| VidLink (`vidlink`) | **degraded** | 0 | 2026-12-04T09:23:46.134Z | inception:no_streams |
| 4KHDHub (`4khdhub`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| Akwam (`akwam`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| ArabSeed (`arabseed`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| Castle (`castle`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| CimaCloud (`cimacloud`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| MovieBox (`moviebox`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| MoviesDrive (`moviesdrive`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| StreamFlix (`streamflix`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| VegaMovies (`vegamovies`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| VidSrc (`vidsrc`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| VidZee (`vidzee`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |
| Vixsrc (`vixsrc`) | **healthy** | 0 | 2026-12-04T09:23:46.134Z | - |

## Needs attention

### ShowBox (`showbox`)

State: **broken**
Last success: never
Last failure: 2026-12-04T09:23:46.134Z

- shawshank: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### HDHub4u (`hdhub4u`)

State: **degraded**
Last success: 2026-12-04T01:59:01.788Z
Last failure: 2026-12-04T09:23:46.134Z

- shawshank: fail (probe) streams=2 host=video-downloads.googleusercontent.com - https://video-downloads.googleusercontent.com/ADGPM2meKhU4K3iNBVpDbYEIC0r09lXiNdj9UZpxEFCUKVEIxEkY1eR20d5MT6xTXt3evgGBWEdTaB5gFSwVy6h-T8sfq8-5T8t6sPGaxFxISa16zxvuf8kTatM3KsJSCE5ewaf5Z7gH2UYZB0PKaeNnFyWl9soLPxvRRz93MOFE7chl31fh0he4xxxiI2muWaMY2frI2pGVwQ2rhJ6mu5bfErdNtA-QXQpx-5bA6bcS0OXhgPg2sZuTVW_E7ZR-RBQPJ77E9KqOfnP7YwSZzm7jO6A97DibHf79RECl3jCwgBhlZcDnoJvRTeYPqpKWGrRiU3Buae5nfdpf2-SVkNBCf71IZdog--cwGxZ7PEV-p5eCdy7EL93YyBgL7OmfMohMqZbMJZ9KKep8D0hu2kov-vihFUO5PhO-C59X6GuxeGdTHu2FWGRPetbj_fhMvw_OZp
- breaking-bad-s1e1: fail (probe) streams=2 host=video-downloads.googleusercontent.com - https://video-downloads.googleusercontent.com/ADGPM2lBqEk2aqK183DQRVWHWTSHsk1R-5tw_tjoGYHQyveq28uuwXPN1ZQ9ZRwJrqTGOGNrVowhlihZEOmrzc6XdZ9zktAfRTw9ZLz7Ungs2qyREZQVfHcv4P2yWIv0jb7atkreKdTj6ZbjTO_CdsM9RnPa5oF6mRFpyn3x6SXf-2E-gzurwA8dxlNgHprp1ZY7C8WL9mh5wqpMetgjVtVisAEirECBuzkGIbJf7xSHsDoLhvSx-Cu2pzshPwpDj5TPtKTP4Le5anvBZplV94umLkHdVr3Htw: Server returned 400 Bad Request

### VidLink (`vidlink`)

State: **degraded**
Last success: 2026-12-04T09:23:46.134Z
Last failure: 2026-12-04T09:23:46.134Z

- inception: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: pass [480p] streams=1 host=127.0.0.1:7777

## Recent incidents

- 2026-12-04T09:23:46.134Z: 4khdhub broken -> healthy (healthy)
- 2026-12-04T09:23:46.134Z: hdhub4u healthy -> degraded (shawshank:fail, breaking-bad-s1e1:fail)
- 2026-12-04T09:23:46.134Z: vidzee degraded -> healthy (healthy)
- 2026-12-04T09:23:46.134Z: vidlink healthy -> degraded (inception:no_streams)
- 2026-12-04T01:59:01.788Z: vidzee healthy -> degraded (shawshank:fail)
- 2026-12-04T01:52:06.371Z: showbox degraded -> broken (shawshank:no_streams, breaking-bad-s1e1:no_streams)
- 2026-12-04T01:52:06.371Z: 4khdhub degraded -> broken (shawshank:fail, breaking-bad-s1e1:fail)


## How to use this with an AI

Use this report as the input to a manual maintenance session:

1. Ignore `blocked` providers (Cloudflare/geo/CAPTCHA); do not bypass them.
2. Prioritize `broken` and `degraded` providers.
3. Read the failing cases and error classes; inspect the provider code in the main repo.
4. Patch only the provider module, adapter, registry notes, and tests.
5. Run `npm test` and the provider harness, then open a PR. Do not push directly to master.

The report contains no signed stream URLs, cookies, access keys, or query parameters.
