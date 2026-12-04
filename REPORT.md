# Nuvio provider canary

Generated: 2026-12-04T01:59:01.788Z
Addon: http://127.0.0.1:7777/

## Summary

- Healthy: 12
- Degraded: 1
- Broken: 2
- Blocked: 0
- Unknown: 0

## Providers

| Provider | State | Failure streak | Last success | Failing cases |
|---|---|---:|---|---|
| 4KHDHub (`4khdhub`) | **broken** | 3 | never | shawshank:fail, breaking-bad-s1e1:fail |
| ShowBox (`showbox`) | **broken** | 3 | never | shawshank:no_streams, breaking-bad-s1e1:no_streams |
| VidZee (`vidzee`) | **degraded** | 0 | 2026-12-04T01:59:01.788Z | shawshank:fail |
| Akwam (`akwam`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| ArabSeed (`arabseed`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| Castle (`castle`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| CimaCloud (`cimacloud`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| HDHub4u (`hdhub4u`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| MovieBox (`moviebox`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| MoviesDrive (`moviesdrive`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| StreamFlix (`streamflix`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| VegaMovies (`vegamovies`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| VidLink (`vidlink`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| VidSrc (`vidsrc`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |
| Vixsrc (`vixsrc`) | **healthy** | 0 | 2026-12-04T01:59:01.788Z | - |

## Needs attention

### 4KHDHub (`4khdhub`)

State: **broken**
Last success: never
Last failure: 2026-12-04T01:59:01.788Z

- shawshank: fail (probe) [4K] streams=6 host=index.azurecloud.workers.dev - https://cdn.faceboook.workers.dev/211f3ec4c0de685162062b4222703f54e35419c79438551a548c68bc2c811363f6ecec241e499c1bb35cfd74739b7528::2c97ee6fc8e5712def05d92a3a5b6074/1398023076/The Shawshank Redemption (1994) 2160p UHD BluRay DV HDR 10bit HEVC [Hindi DDP 2.0 + English DDP 5.1] x265 (Hallowed-4kHdHub.com).mkv: Server returned 403 Forbidden (access denied)
- breaking-bad-s1e1: fail (probe) [4K] streams=3 host=purple-fire-deb1.maxifi91007948.workers.dev - https://solitary-meadow-dee4.tixexa39416724.workers.dev/7ba8cbfeab4e9c73fe24b5f670980d3a2da911337c2239854c8226e5e5ab515cc83e56b8abf5d5060f6dc24a307d81c2::04c87c789cf782a8792c8acfb51dfa2e/1398023076/Breaking Bad S01E01 1080p BluRay REMUX AVC [Hindi DD 2.0 + English DTS-HD.MA 5.1] x264 (FraMeSToR-4kHdHub.com).mkv: Server returned 403 Forbidden (access denied)

### ShowBox (`showbox`)

State: **broken**
Last success: never
Last failure: 2026-12-04T01:59:01.788Z

- shawshank: no_streams (no_streams) streams=0 - provider returned no usable streams
- breaking-bad-s1e1: no_streams (no_streams) streams=0 - provider returned no usable streams

### VidZee (`vidzee`)

State: **degraded**
Last success: 2026-12-04T01:59:01.788Z
Last failure: 2026-12-04T01:59:01.788Z

- shawshank: fail (decode_start) streams=1 host=127.0.0.1:7777 - [in#0 @ 0x70e1ce15a940] Error opening input: Server returned 403 Forbidden (access denied) Error opening input file http://127.0.0.1:7777/proxy/vidzee/file.m3u8 Error opening input files: Server returned 403 Forbidden (access denied)
- breaking-bad-s1e1: pass streams=1 host=127.0.0.1:7777

## Recent incidents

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
