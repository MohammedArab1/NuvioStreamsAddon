# Architecture

Current request/provider flow. The phased refactor history is in
[REFACTOR_PLAN.md](REFACTOR_PLAN.md); the legacy `addon.js` orchestration and
provider modules remain while the HTTP and service layers are split.

## Request flow

```text
server.js (compatibility shim)
  -> src/index.js
     -> dotenv
     -> src/config (validated, frozen)
     -> src/app.js: createApp()
        -> helmet security headers + enforced CSP
        -> JSON body limit
        -> / redirect / configure / static public pages
        -> src/http/middleware/requestContext (ALS + request ID + timing)
        -> auth-abuse and auth middleware
        -> src/http/routes/api (rate-limited, key-protected)
        -> src/http/routes/manifest (CORS + cache policy)
        -> src/http/routes/proxy (signed, rate-limited)
        -> src/http/routes/stream (SDK router adapter)
        -> JSON 404 + error handler
```

The container is bound to `127.0.0.1`; Cloudflare Tunnel is the public entry
point. Signed proxy URLs use `PUBLIC_BASE_URL` when set, otherwise the forwarded
host and protocol.

## Request context rules

- Request-scoped values live only in `src/http/context.js` (`AsyncLocalStorage`).
- Do not add module-level mutable state for cookies, config, region, or quota.
- `addon.js` and providers read the context through `getRequestConfig()` and
  `getRequestOrigin()`.
- Tests cover concurrent isolation in `test/context.test.js`.

## HTTP security

- `helmet` adds `nosniff`, frame protection, referrer policy, and enforced CSP.
  Public pages use only same-origin CSS/JS; inline scripts/styles are not allowed.
- CORS is wildcard only on Stremio protocol routes. API/configure/static routes
  do not inherit it.
- `/stream` and sensitive `/api/*` routes require `ADDON_ACCESS_KEY` when auth is
  enabled.
- Rate limits: auth abuse, API, manifest, stream, and a high-ceiling proxy
  limiter. The proxy also caps concurrent upstream requests.
- Request logs include a request ID and duration; capability URLs, cookies,
  tokens, and signed parameters are masked.

## HLS proxy

- Signed URLs include an expiry (24h by default). Legacy URLs without `e`
  remain valid for existing playback sessions until the secret rotates.
- Upstream URLs must be public `http(s)`; loopback, private, link-local,
  metadata, and reserved addresses are blocked through DNS lookup and redirect
  guards.
- Playlist and segment response sizes are capped; upstream requests use a
  bounded concurrency queue.
- Presets cover VidZee, CimaCloud, VidSrc, and Castle; Castle’s `.jpg` MPEG-TS
  segments are exposed as `.ts` with `video/mp2t`.
- `HLS_PROXY_SECRET` must stay stable across restarts.

## Signed media proxy

Akwam and ArabSeed MP4s use `utils/mediaProxy.js`:

- Signed URL with a 24h expiry (30 minutes for ArabSeed, matching the stream cache)
- HTTPS from Stremio to the addon
- Range/`206` passthrough for seeking
- `video/mp4` content type
- Forwarded Referer/User-Agent
- Streaming body, not a full-file buffer

## Signed DASH proxy

VidLink DASH uses `utils/dashProxy.js`:

- Signed manifest and segment URLs
- Rewrites `SegmentTemplate` initialization/media URLs through the signed segment route
- Forwards `Referer: https://vidlink.pro/` to the manifest and every segment
- Range/`206` passthrough on segments
- Streaming segment bodies

## Provider flow

```text
addon.js (thin assembly)
  -> src/addon/streamHandler.js
     -> src/services/streamService.js
        -> providers/registry.js (enablement + adapter path + buildArgs)
        -> providers/loader.js (standard adapters, legacy fallback)
        -> src/services/streamCache.js (Redis/file)
        -> src/services/streamFilters.js (quality/codec filters)
        -> provider adapters (providers/adapters/*.js)
        -> provider modules (providers/*.js)
     -> stream formatting + Stremio response
```

`src/services/streamService.js` owns selection, provider deadlines, retries,
cache reads/writes, filtering, sorting, timing, and error isolation. All
registry providers expose standard adapters; blocked providers remain disabled
through the registry. `providers/shared/http.js` provides shared timeout, size-limit,
referer, and URL checks for fetch-based providers. Vixsrc and VidSrc use it
today.

All cache-using providers use `providers/shared/cache.js`: one shared Redis
connection with the existing provider namespaces and file fallback. All
registry providers have standard adapters, shared HTTP helpers cover
Vixsrc/VidSrc/ArabSeed/VidLink/Castle/VegaMovies/StreamFlix/VidRock/7Movies/Movy/Nxsha,
`providers/shared/parse.js` normalizes provider labels, and `linkResolver`
checks every outbound URL with `src/net/urlSafety`.

`providers/registry.js` is the source of truth for provider metadata, status,
and provider arguments. Optional stream metadata (`bingeGroup`, `filename`, `videoSize`) remains a
provider-by-provider refinement.

## Canary

`canary/` is a separate app with its own Compose file and Ansible timer. It does
not import provider code; it requests `/stream/...` over HTTP, selects the
provider's streams, and verifies playback with `ffprobe` and `ffmpeg`.

- `X-Canary: 1` bypasses the stream cache for that request.
- `X-Canary-Origin` may override the proxy origin only with a valid addon key
  and a loopback origin. This keeps canary playback off the public tunnel.
- Raw state/history stays in `canary/data/`; only redacted reports are pushed
  to the orphan `canary-reports` branch.
- The publisher commits on a state/case change or once per UTC day.

The headers are diagnostics, not authentication. A caller still needs the
addon access key when auth is enabled.

## Security invariants

- Production requires `ADDON_ACCESS_KEY` (32+ chars) unless
  `ALLOW_UNAUTHENTICATED=true`, and requires `HLS_PROXY_SECRET` (32+ chars).
- Request config is capped and rejects prototype-pollution keys.
- Logs mask capability URLs, cookies, tokens, and signed proxy parameters.
- The SDK remains in place; its six accepted audit findings are documented.

## Checks

```bash
npm run lint
npm run format:check
npm test
npm audit --omit=dev --audit-level=critical
```

`npm audit` currently reports six findings from `stremio-addon-sdk` (four high,
two low). They are accepted for now; there are no critical findings.
