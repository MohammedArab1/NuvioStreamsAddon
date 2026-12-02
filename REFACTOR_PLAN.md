# Refactor Plan

Goal: make the codebase easier to understand, test, and change without altering
provider behavior or deployment URLs.

This is a **phased, behavior-preserving refactor**, not a rewrite. Each phase
should leave the addon working and the test/canary suite green.

**Status:** Phases 0–4 are implemented and pushed. Phase 5 is in progress:
now registry-driven and lives in `src/services/streamService.js`; the stream
handler is in `src/addon/streamHandler.js`. Phase 5 has standard adapters for
all active providers and a shared HTTP helper used by Vixsrc/VidSrc; remaining
work is provider-internal cache cleanup and blocked-provider adapters. The dependency baseline below was
measured on 2026-12-01 and must be re-measured before future dependency work.

---

## 1. Current pain points

| Area | Current state | Problem |
|---|---|---|
| `addon.js` | 2,208 lines | Manifest, provider flags, 13 inline provider fetch functions, retries, caching, filtering, formatting, analytics, and the stream handler all live together |
| `server.js` | 824 lines | App setup, request context, auth, manifest personalization, cookie validation, FebBox flow, path rewriting, HLS proxy routes, SDK router, and region status all mixed |
| `views/index.html` | 4,161 lines | Landing page, provider config, cookie UI, analytics, ElfHosted copy, and install logic in one file |
| Providers | 1,865 / 1,423 / 1,270 / 1,173 / 1,165 lines | Large modules with repeated HTTP, parsing, cache, quality, and URL logic |
| Provider interface | Inconsistent | Some take TMDB, some IMDb, some need title/year; return shapes vary |
| Provider dispatch | Repeated 13× in `addon.js` | Each provider repeats enable checks, cache checks, retries, error handling, and formatting |
| Request state | Mixed | `AsyncLocalStorage`, `global.currentRequestConfig`, `global.currentRequestUserCookie`, `global.regionAvailabilityStatus`, etc. |
| Config | Scattered | Provider flags and constants are read at module load across `addon.js`, providers, and server |
| Caching | Duplicated | Addon stream cache + provider caches + Redis/file cache logic in multiple places |
| Dead/duplicate code | `scrapersdirect/` 6,188 lines, `providers/dramadrip.js`, `providers/hdrezkas.js` | Not imported by the addon; creates noise, confusion, and vulnerable unused dependencies |
| Frontend | Auth page exists but main page is legacy | Two different UI styles and duplicated config logic |
| Protocol surface | SDK router + custom routes | Manifest ID/version drift, stale branding, no explicit cache policy, mixed protocol and app-specific paths |
| Security boundaries | Auth only on stream; APIs open; CORS `*`; no rate limiting | Any internet client can use cookie validation/FebBox endpoints, brute-force keys, or flood provider/proxy work |
| Dependency health | 28 audit findings: 2 low, 3 moderate, 19 high, 4 critical | Critical sandbox, multipart, FTP, and proxy-address vulnerabilities, mostly removable |
| Observability | Ad-hoc `console.log` | Cookie fragments, config paths, and provider URLs can leak; no request IDs or structured fields |
| Tests | Offline `node:test` | No route-level, protocol, security, concurrency, or dependency gates |

---

## 2. Stremio protocol compliance

The addon must follow the official Stremio addon protocol, not only "work in the
Stremio desktop app". The relevant contracts are the manifest, stream response,
CORS, configuration flow, and cache behavior.

References:

- [Protocol overview](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/protocol.md)
- [Manifest format](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md)
- [Stream object](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/stream.md)
- [Advanced configuration](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/advanced.md)

### 2.1 Current protocol surface

| Route | Purpose | Current auth | Current cache |
|---|---|---|---|
| `GET /manifest.json` | Root manifest; key mode adds config and sets `configurationRequired` | Key optional at root; invalid supplied key returns 401 | None |
| `GET /<config>/manifest.json` | Configured manifest, including encoded SDK config | Key validated; invalid returns 401 | None |
| `GET /<config>/stream/:type/:id.json` | Stream response | Key required | Provider/stream cache only |
| `GET /stream/:type/:id.json` | Unconfigured/local stream response | Key required when auth enabled | Provider/stream cache only |
| `GET /configure` | Custom key/provider UI | Public | Static |
| `GET /proxy/:preset/...` | Signed HLS proxy | HMAC signature | `no-store` |
| `POST /api/validate-cookie` | FebBox cookie validation | **None** | None |
| `POST /api/febbox-flow` | FebBox device flow | **None** | None |
| `GET /api/region-status` | Global region fallback status | **None** | None |

### 2.2 Manifest rules and gaps

| Rule | Current state | Target |
|---|---|---|
| Stable, unique `id` | `org.nuvio.streams`, plus a hash suffix for personalized installs | Keep the base ID stable; document that personalized IDs are intentional capability IDs |
| `version` is valid semver and matches the release | `manifest.json` says `0.5.17`; `package.json` says `0.5.14` | Single source of truth; test equality; bump together |
| `name` and `description` describe this addon | Name contains `Elfhosted`; logo is hotlinked from another repository | Self-hosted branding, no implied affiliation, stable logo |
| `resources`, `types`, `idPrefixes` match handlers | `stream`, `movie`/`series`, `tt`/`tmdb` | Keep; test that every advertised resource has a handler and every handler is advertised |
| `catalogs` | `[]` | Keep empty; this addon is stream-only |
| `behaviorHints.configurable` | Set dynamically in key mode | Set when a `config` array exists; do not advertise configuration when it does not |
| `behaviorHints.configurationRequired` | Set at root in key mode, removed after a valid key | Keep; test root, invalid key, and configured manifest separately |
| `config` array | Built dynamically; includes hidden cookie/region/provider entries | Define the accepted keys explicitly; validate strings server-side; never trust defaults |
| `stremioAddonsConfig` | Stale signature for `stremio-addons.net` | Remove unless the addon is actually published and the signature is current |
| Manifest size | SDK enforces 8 KB | Test `< 8192` bytes; keep personalized manifests small |
| Manifest cache policy | None | `no-store` for keyed/personalized manifests; short public cache only for a genuinely public manifest |
| CORS | Global `cors()` | `Access-Control-Allow-Origin: *` is required for Stremio Web protocol routes; do not apply it to `/api/*` or `/configure` |
| Error shape | Some 401s and 500s mixed | 401 only for auth; `{ "streams": [] }` for provider failure; no stack traces |

### 2.3 Stream response rules and gaps

| Rule | Current state | Target |
|---|---|---|
| One of `url`, `ytId`, `infoHash`, etc. | `url` used | Validate that every returned stream has exactly one playable locator |
| `name` and `title` | Present | Keep stable, human-readable provider/quality labels |
| `behaviorHints.notWebReady` | Usually `true` for HLS/non-MP4 | Always `true` when the URL is HLS or does not support HTTPS/MP4 |
| `behaviorHints.proxyHeaders` | Used by MovieBox/VidZee | **Must** be paired with `notWebReady: true`; test this invariant |
| `behaviorHints.bingeGroup` | Inconsistent across providers | Stable per provider + quality; changing it breaks binge selection |
| `behaviorHints.filename` | Usually absent | Add when known; it improves subtitle matching |
| `behaviorHints.videoSize` | Sometimes available | Pass through when known; helps buffering |
| `behaviorHints.countryWhitelist` | Not used | Use for geo-restricted providers instead of silently failing |
| Deduplication/order | Mixed | Deduplicate identical URLs; keep deterministic provider/quality order |
| Series IDs | Existing `tt...:S:E` handling | Keep; add tests for movie, series, absolute episode, and malformed IDs |
| Secrets in stream URLs | Some provider URLs contain tokens | Prefer signed proxy URLs; document unavoidable upstream tokens |
| Cache headers | None | `no-store` for authenticated/personalized stream responses; explicit short cache only if safe |

### 2.4 Configuration rules

- The custom `/configure` page is allowed by the protocol, but the manifest must
  advertise `behaviorHints.configurable: true`.
- `behaviorHints.configurationRequired: true` must hide **Install** until a valid
  key is supplied.
- The configured manifest should remove `configurationRequired` and
  `configurable`, matching the SDK behavior.
- Config values arrive as strings. Parse and validate them; never pass raw path
  JSON into provider code.
- Reject oversized config segments, arrays, `__proto__`, `constructor`, and
  `prototype`.
- The key is a capability URL. It is expected to appear in the path, but it must
  be redacted from logs and protected with `Referrer-Policy: no-referrer`.

### 2.5 Protocol compliance gate

Add these as automated tests, not manual checks:

- [ ] Manifest passes `stremio-addon-linter` (dev dependency) or an equivalent
      local schema test.
- [ ] `manifest.version === package.version`; manifest is under 8 KB.
- [ ] Every advertised resource has a handler and vice versa.
- [ ] Root manifest in key mode sets `configurationRequired`; a valid configured
      manifest removes it; an invalid key returns 401.
- [ ] Configured and unconfigured stream URLs both work, including series IDs.
- [ ] Every stream object has a playable locator, `name`, `title`, and valid
      `behaviorHints`.
- [ ] `proxyHeaders` is never present without `notWebReady: true`.
- [ ] Protocol routes return `application/json; charset=utf-8` and the required
      CORS headers.
- [ ] Manifest/stream cache headers match the policy above.
- [ ] Provider failures return an empty stream list, not a 500.
- [ ] No cookie, access key, or signed proxy secret appears in logs or errors.

---

## 3. Security baseline

### 3.1 Threat model

- The addon is public through Cloudflare Tunnel; anyone with the install URL and
  access key can use it.
- There are no user accounts. `ADDON_ACCESS_KEY` is a shared capability, not a
  login system.
- The server fetches provider pages, resolves redirects, validates cookies, and
  proxies HLS playlists/segments.
- Provider HTML/JSON, redirects, playlists, and user-supplied config are
  untrusted.
- One process serves every user. Cross-request state leaks are critical.

### 3.2 Findings

| Severity | Finding | Why it matters | Fix | Phase |
|---|---|---|---|---|
| **Critical** | Request cookie/config stored in mutable globals (`global.currentRequestUserCookie`, `global.currentRequestConfig`, `global.currentRequestRegionPreference`) | Concurrent users can receive another user's cookie/config; a race can leak credentials or provider selections | Use one `AsyncLocalStorage` context; remove every request-scoped global; add a concurrent isolation test | 2 |
| **High** | `/api/validate-cookie` and `/api/febbox-flow` are unauthenticated | Anyone can use the addon as a cookie validation oracle, consume FebBox/device-flow quota, and trigger upstream work | Require the addon key, rate-limit, cap body size, remove cookie logging, disable in public mode unless needed | 2–3 |
| **High** | No rate limiting | Key brute force, provider floods, proxy abuse, and resource exhaustion | Per-IP limits for auth/manifest/stream/API; high-burst concurrency cap for proxy segments; Cloudflare rate limiting as defense-in-depth | 3 |
| **High** | HLS proxy has `maxContentLength: Infinity` and no host/private-IP guard | A signed URL or compromised provider can make the server fetch huge responses or internal/metadata endpoints | Cap playlist/segment bytes; stream segments; validate `http(s)`; block private/loopback/link-local/metadata IPs on every redirect; preset host allowlist for initial URLs | 3 |
| **High** | 28 dependency findings, including 4 critical | `vm2` sandbox escape, `form-data` boundary weakness, `basic-ftp` path traversal, `proxy-addr` IP spoofing; several are reachable at runtime | Remove unused packages, upgrade direct dependencies, add a critical-only CI audit gate, and document the accepted SDK findings | 1 |
| **Medium** | Global `cors()` on every route | `/api/*` and `/configure` inherit wildcard CORS; browser origins can probe/abuse them | Scope CORS to protocol routes; keep the wildcard only where Stremio Web requires it; add `Vary: Origin` | 3 |
| **Medium** | No security headers or CSP | No `nosniff`, frame protection, referrer policy, or script policy | `helmet`; CSP report-only first, enforce after the frontend rewrite; HSTS at Cloudflare | 3 and 6 |
| **Medium** | Access key in URL path | Capability URLs leak through logs, screenshots, and referrers | Redact all logs; `Referrer-Policy: no-referrer`; no third-party assets on `/configure`; rotate key; document the risk | 2 and 6 |
| **Medium** | `Host` and `X-Forwarded-Proto` trusted for signed proxy URLs | Host-header poisoning can generate proxy URLs pointing at an attacker-controlled origin; forwarded headers can be spoofed if not behind a trusted proxy | Add `PUBLIC_BASE_URL`; configure `trust proxy` explicitly; validate host/proto | 2–3 |
| **Medium** | Secrets and cookies logged | `validate-cookie` logs a cookie prefix; other logs include lengths/URLs | Structured logger with redaction; remove cookie fragments; require `HLS_PROXY_SECRET` in production | 2 |
| **Medium** | SSRF risk in provider redirect resolution | `linkResolver` follows redirects and fetches provider-selected URLs; an upstream compromise can target internal services | Central `assertPublicHttpUrl`; block private ranges; re-check redirects; use timeouts and size caps | 3 |
| **Low** | `X-Powered-By` enabled | Unnecessary fingerprinting | `app.disable('x-powered-by')` | 3 |
| **Low** | `/api/region-status` exposes global state | Cross-user information leak and mutable global | Remove it or make it request-scoped and authenticated | 2–3 |
| **Low** | Static `views/` served broadly | Intended for the public page, but grows into an accidental file server | Serve only explicit public assets; no source maps or secrets | 6 |
| **Supply chain** | No audit gate in CI | Vulnerable dependencies can ship unnoticed | `npm ci`, lockfile review, critical-only audit gate, documented exceptions | 1 |

### 3.3 Required controls

**Request isolation**

- One `AsyncLocalStorage` store per request: config, origin, request ID, user
  cookie, region, auth result.
- No `global.*` request state. Provider modules receive context explicitly or
  read the ALS store.
- Test at least 50 concurrent requests with different cookies and assert no
  cross-talk.

**Authentication and authorization**

- Keep `ADDON_ACCESS_KEY` constant-time comparison.
- Require a minimum key length (32+ characters) in production.
- Empty key disables auth only when `ALLOW_UNAUTHENTICATED=true` (local dev), or
  fail startup in production.
- Apply auth to manifest/stream **and** `/api/*` that touches cookies, provider
  quota, or user data.
- Rate-limit failed auth; log only a hash prefix.
- Treat the install URL as a password; document rotation.

**Input validation**

- Cap URL/config/query length (for example 8 KB).
- Reject prototype-pollution keys and non-object config values.
- Validate `type` against `movie`/`series`; validate IDs against the supported
  `tt`/`tmdb` forms; validate season/episode as bounded integers.
- Parse booleans/enums explicitly; never trust `req.query` types.
- Reject unknown config keys or ignore them deliberately.

**Outbound HTTP / SSRF**

- Only `http:` and `https:`.
- Block loopback, private, link-local, CGNAT, multicast, unspecified, and
  metadata addresses, including IPv4-mapped IPv6.
- Re-check every redirect; prefer `maxRedirects: 0` plus explicit checks for
  untrusted URLs.
- Timeouts, abort signals, bounded redirects, bounded response size.
- Preset host allowlists where the upstream is known; at minimum, deny private
  addresses for playlist child URLs.
- Do not follow URLs supplied directly by an end user.

**Proxy hardening**

- Keep the HMAC signature; add an expiry claim (`exp`) and reject stale URLs.
- Sign preset, upstream URL, referer, and expiry.
- Cap playlist size, segment size, total concurrent upstream fetches, and
  per-request time.
- Stream media segments instead of buffering unbounded arrays.
- Preserve range requests and propagate only required headers.
- `Cache-Control: no-store` on proxy responses.

**HTTP hardening**

- `helmet` with sensible defaults.
- CSP report-only in Phase 3; enforce after inline scripts are removed.
- `Referrer-Policy: no-referrer` on configure and protocol responses.
- `X-Content-Type-Options: nosniff`, frame protection, and a minimal
  permissions policy.
- `express.json({ limit: '64kb', strict: true })`; no `urlencoded` unless a
  route actually needs it.
- Disable `X-Powered-By`.
- Explicit `trust proxy` configuration; validate forwarded proto/host.
- Generic error responses; log details server-side only.

**Secrets and logging**

- Required in production: `ADDON_ACCESS_KEY`, `HLS_PROXY_SECRET`,
  `TMDB_API_KEY` (if TMDB is used), and any provider cookie needed by enabled
  providers.
- No random fallback for `HLS_PROXY_SECRET` in production; signed URLs must
  survive restarts.
- Redact `key`, `cookie`, `cookies`, `token`, `ui`, `scraper_api_key`, signed
  `u`/`s`/`r` parameters, and encoded config segments.
- Log request IDs, route, status, duration, provider, and outcome; never log
  secret values or full capability URLs.
- Treat Cloudflare logs as sensitive too: the key is in the path.

**Dependency and supply chain**

- Commit the lockfile; use `npm ci`.
- `npm audit --omit=dev --audit-level=critical` must pass in CI. The six
  accepted `stremio-addon-sdk` findings are documented.
- Remove unused dependencies instead of suppressing findings.
- Prefer removing a vulnerable package over adding an override.
- If an override is unavoidable, document owner, reason, and expiry.
- `npm ci` with a committed lockfile and a critical-only audit gate.
- Accepted findings are documented with their package, severity, and reason.
- Do not add Dependabot/Renovate, Trivy, Gitleaks, or SBOM generation at this
  time; that was explicitly deferred.

### 3.4 Security gate

- [ ] No request-scoped values in `global.*`; concurrency test passes.
- [ ] Auth covers stream, manifest, and sensitive `/api/*` routes.
- [ ] Auth failures and API routes are rate-limited.
- [ ] CORS is scoped; protocol routes still work in Stremio Web.
- [ ] Security headers and CSP are present (CSP enforced after Phase 6).
- [ ] Proxy URLs expire; signatures are timing-safe; upstream size/time caps
      exist; private IPs are blocked.
- [ ] Secrets are required in production and absent from logs/images.
- [ ] `npm audit --omit=dev` has zero critical findings; the six accepted
      `stremio-addon-sdk` findings (4 high, 2 low) are documented.
- [ ] Cloudflare WAF/rate limits are enabled as defense-in-depth.

---

## 4. Target shape

The entrypoint should be thin. Each module should have one reason to change.

```text
src/
  index.js                     # process bootstrap + listen
  app.js                       # createApp(deps): Express app, no listen
  config/
    index.js                   # env parsing + validation
    providers.js               # provider enable flags/status
  logger.js                    # structured logs + redaction
  errors.js                    # AppError / ProviderError types
  http/
    context.js                 # AsyncLocalStorage request context
    validation.js              # config/query/id validation
    middleware/
      requestContext.js
      auth.js
      security.js
      rateLimit.js
      errorHandler.js
      requestLogger.js
    routes/
      configure.js
      manifest.js
      stream.js
      proxy.js
      api.js                   # validate-cookie / febbox-flow
  protocol/
    manifest.js                # base manifest + personalization
    router.js                  # Thin adapter around the retained SDK router
    stream.js                  # stream object validation/normalization
  addon/
    streamHandler.js           # request orchestration
  providers/
    registry.js                # single source of truth
    loader.js                  # dynamic provider loading
    types.js                   # JSDoc types/contract
    shared/
      http.js                  # axios wrapper: timeout, retry, redirects, headers
      parse.js                 # quality/size/HTML helpers
      validate.js              # URL/content-type checks
    vixsrc.js
    vidzee.js
    moviebox.js
    hdhub4u.js
    moviesdrive.js
    vidsrc.js
    showbox.js
    legacy/                    # blocked/disabled providers while retained
  services/
    streamService.js           # concurrent fetch, deadlines, normalize, dedupe
    streamCache.js             # unified stream cache
    providerCache.js           # provider-specific cache adapter
    analytics.js               # optional/no-op
  proxy/
    hlsProxy.js
    presets.js
  net/
    urlSafety.js               # public-IP/redirect/SSRF checks
  utils/
    text.js
    urls.js
public/
  index.html                   # simple landing page
  configure.html               # access-key page
  assets/
test/
  unit/
  integration/
  protocol/
  security/
  fixtures/
scripts/
  provider-check.js
  provider-canary.js
  provider-matrix.js
  provider-discovery.js
```

### Keep at the root for now

- `Dockerfile`
- `docker-compose.yml`
- `playbook.yaml`
- `inventory.yaml`
- `manifest.json`
- `.env.example`
- docs

Do not move deployment files during the first refactor phases.

---

## 5. Principles

1. **Behavior first.** Provider URLs, response shapes, install URLs, and env
   names must not change unless explicitly planned.
2. **Protocol first.** The addon must satisfy the Stremio manifest, stream, CORS,
   configuration, and cache contracts, not just the desktop client.
3. **One request context.** All request-scoped values come from
   `AsyncLocalStorage`; no mutable globals.
4. **Security is not a final phase.** Request isolation, API auth, input
   validation, and dependency fixes land before the large file moves.
5. **Registry is the source of truth.** Provider enablement, metadata, input
   type, and status live in `providers/registry.js`.
6. **Adapters over rewrites.** Wrap existing provider functions in a standard
   interface before changing provider internals.
7. **Shared plumbing.** HTTP timeout/retry, headers, caching, quality parsing,
   and validation should not be copied per provider.
8. **Small phases.** Each phase lands independently and passes the full suite.
9. **Dependencies are code.** Remove unused packages; do not keep a vulnerable
   runtime dependency for convenience.
10. **No TypeScript migration yet.** Use JSDoc + lint/format first. A later
    `checkJs` pass is optional.

---

## 6. Provider contract

Introduce a standard adapter around existing provider functions.

```js
/**
 * @typedef {Object} ProviderContext
 * @property {string} tmdbId
 * @property {string} [imdbId]
 * @property {'movie'|'tv'} mediaType
 * @property {string} [title]
 * @property {number} [year]
 * @property {number} [season]
 * @property {number} [episode]
 * @property {Object} requestConfig
 * @property {AbortSignal} [signal]
 */

/**
 * @typedef {Object} Stream
 * @property {string} url
 * @property {string} name
 * @property {string} title
 * @property {string} quality
 * @property {string} [size]
 * @property {Object} [headers]
 * @property {Object} [behaviorHints]
 */
```

Provider module shape:

```js
module.exports = {
  id: 'vixsrc',
  name: 'Vixsrc',
  supports: { movie: true, tv: true },
  requiresTitle: false,
  async getStreams(context) {
    // adapter calls the existing implementation
  }
};
```

Initial adapters should call the current exported functions:

```js
const { getVixsrcStreams } = require('../vixsrc');

module.exports = {
  id: 'vixsrc',
  name: 'Vixsrc',
  supports: { movie: true, tv: true },
  requiresTitle: false,
  getStreams: ({ tmdbId, mediaType, season, episode }) =>
    getVixsrcStreams(tmdbId, mediaType, season, episode)
};
```

This lets us remove repeated dispatch/caching code before touching provider
internals.

---

## 7. Request flow after refactor

```text
src/index.js
  -> createApp()
     -> request ID + structured logger
     -> security headers
     -> body limits
     -> requestContext middleware (ALS)
     -> configure routes
     -> manifest routes
     -> auth middleware
     -> protocol routes (manifest/stream)
     -> proxy routes (signed)
     -> API routes (authenticated)
     -> 404
     -> error handler
```

`createApp()` should accept dependencies so tests can inject fakes:

```js
createApp({
  config,
  logger,
  providerRegistry,
  streamService,
  cache,
  auth
});
```

Tests should not need to start a public port; use an ephemeral listener or
inject the app into a request helper.

---

## 8. Phases

### Phase 0 — Guardrails and inventory (small)

No behavior changes.

- [x] Add `.editorconfig`.
- [x] Add ESLint + Prettier and `npm run lint` / `npm run format:check`.
- [x] Add a GitHub Actions workflow: `npm ci`, lint, test, Docker build.
- [x] Add an import/reference inventory before deleting anything.
- [x] Confirm `scrapersdirect/`, `providers/dramadrip.js`, and
      `providers/hdrezkas.js` are truly unused.
- [x] Record the dependency baseline: `npm audit --json`, `npm outdated`,
      `npm ls`, and direct-package usage.
- [x] Document the provider contract in `providers/types.js` (JSDoc only).
- [x] Add a short `ARCHITECTURE.md` explaining request and provider flow.
- [x] Add protocol/security test coverage so later phases have a home.

**Done when:** `npm ci`, `npm test`, lint, and Docker build pass.

---

### Phase 1 — Dependency and supply-chain remediation (medium)

This phase is deliberately early: the current tree has 4 critical and 19 high
findings, and several critical paths are unused code.

**Baseline (2026-12-01, current lockfile):**

- `npm audit --omit=dev`: 28 findings — 2 low, 3 moderate, 19 high, 4 critical.
- Critical: `vm2` (unused; only `scrapersdirect/animepahe-scraper.js`),
  `form-data` (active), `basic-ftp` (via `puppeteer`), `proxy-addr` (via
  `express@4.21.2`).
- High: `axios`, `body-parser`, `express`, `path-to-regexp`, `puppeteer`,
  `undici`, `ws`, `js-yaml`, `lodash`, `tar-fs`, and others.
- All remaining findings after the upgrade/removal simulation come from
  `stremio-addon-sdk` (`router`, `path-to-regexp`, `inquirer`, `tmp`,
  `external-editor`).

**Verified simulation (throwaway copy, not applied):**

1. Remove unused direct dependencies:
   `aromanize`, `body-parser`, `hls-parser`, `jsdom`, `p-limit`, `puppeteer`,
   `redis`, `ttl-cache`, `vm2`, `yargs`.
   (`axios-cookiejar-support` is used by dynamic imports and stays.)
2. Upgrade: `express@^4.22.3`, `axios@^1.21.1`, `form-data@^4.0.6`,
   `cheerio@^1.2.0`, `cors@^2.8.6`, `ioredis@^5.11.1`.
3. `npm update` transitive dependencies.
4. Result: **6 findings, 0 critical, 0 high outside the SDK**.
5. Keep `stremio-addon-sdk`; the six SDK findings are accepted for now. There
   are no critical findings.

**Work (applied):**

- [x] Remove confirmed-unused trees first (`scrapersdirect/`, unused provider
      files) so their dependencies disappear.
- [x] Remove unused direct dependencies, one at a time, with tests after each.
      Re-check for dynamic requires before deleting.
- [x] Upgrade direct dependencies in small groups; keep Express 4.22.x to avoid
      an unrelated Express 5 route-syntax migration.
- [x] Refresh transitive dependencies with `npm update`; verify no `npm ls`
      invalid/extraneous entries.
- [x] Keep `stremio-addon-sdk` and document the accepted findings instead of
      replacing the runtime.
- [x] Do not add `overrides`; the critical paths were removed or upgraded.
- [x] Add CI gates:
  - `npm ci` (lockfile required);
  - `npm audit --omit=dev --audit-level=critical`;
  - `npm ls` sanity;
  - lint/test/build.
- [x] Document the accepted SDK findings.
- Dependabot/Renovate, Trivy, Gitleaks, and SBOM are **not planned** at this
  time; that was explicitly deferred.

**Done when:** `npm audit --omit=dev` has zero critical findings, no unused
direct dependencies remain, `npm ls` is clean, and tests, Docker build, and a
live provider smoke check pass. The four high and two low SDK findings are
accepted and documented.

---

### Phase 2 — Config, logger, errors, request context, and input hardening (medium)

- [x] Create `src/config/index.js`; validate required values at startup.
- [x] Require `HLS_PROXY_SECRET` in production; keep the development-only
      fallback.
- [x] Require a 32+ character `ADDON_ACCESS_KEY` in production; require
      `ALLOW_UNAUTHENTICATED=true` to intentionally disable auth.
- [x] Add `PUBLIC_BASE_URL` and explicit `trust proxy` configuration.
- [ ] Move provider enable flags out of `addon.js` into registry/config.
- [x] Create `src/logger.js`; redact cookies, keys, tokens, signed parameters,
      and config paths.
- [x] Remove cookie-prefix logging from `/api/validate-cookie`.
- [x] Create `src/errors.js` for provider/upstream/validation failures.
- [x] Replace the duplicate ALS in `server.js` with one `src/http/context.js`.
- [x] Remove `global.currentRequestConfig`, `global.currentRequestUserCookie`,
      `global.currentRequestRegionPreference`, and region fallback globals.
- [x] Delete or fold `utils/requestContext.js` into the new context module.
- [x] Add `src/http/validation.js`:
      config size/shape checks, prototype-pollution rejection, stream ID/type
      validation, bounded season/episode.
- [x] Apply auth to sensitive `/api/*` routes.
- [x] Make `/api/region-status` request-scoped and authenticated.
- [x] Add a concurrency isolation test with different cookies/configs.
- [x] Keep the current auth behavior and key redaction.

**Done when:** auth, manifest, stream, proxy, and API routes behave as before;
no request-scoped globals remain; the concurrency test passes.

---

### Phase 3 — App factory, protocol routes, and HTTP security (medium)

- [x] Split `server.js` into:
  - `src/index.js`
  - `src/app.js`
  - `src/http/routes/configure.js`
  - `src/http/routes/manifest.js`
  - `src/http/routes/stream.js`
  - `src/http/routes/proxy.js`
  - `src/http/routes/api.js`
  - middleware modules
- [x] Keep all public paths unchanged.
- [x] Move manifest personalization into `src/protocol/manifest.js`.
- [x] Implement `src/protocol/router.js` as a thin adapter around the retained
      `stremio-addon-sdk` router. Do not remove the SDK in this refactor.
- [x] Add route-level integration tests with `createApp()` and an ephemeral
      listener.
- [x] Add `helmet`:
  - CSP report-only initially;
  - `Referrer-Policy: no-referrer`;
  - `X-Content-Type-Options: nosniff`;
  - frame protection;
  - disable `X-Powered-By`.
- [x] Scope CORS to protocol routes; keep `*` only where Stremio Web requires
      it.
- [x] Set `express.json({ limit: '64kb', strict: true })`; add body limits to
      API routes.
- [x] Add `express-rate-limit`:
  - auth failures: strict per IP;
  - manifest/stream: moderate;
  - API: strict;
  - proxy segments: high burst + concurrency cap.
- [x] Set explicit manifest/stream cache headers.
- [x] Harden the HLS proxy:
  - [x] add expiry to signatures;
  - [ ] add preset host allowlists (deferred: provider CDN hosts vary);
  - [x] block private/loopback/link-local/metadata IPs;
  - [x] cap playlist/segment bytes;
  - [ ] stream media segments (currently bounded buffers);
  - [x] re-check redirects;
  - [x] keep `no-store`.
- [x] Add `src/net/urlSafety.js` and use it in the proxy.
- [ ] Use `src/net/urlSafety.js` in every `linkResolver` fetch (Phase 5).
- [x] Add generic error responses; no stack traces to clients.
- [x] Add request IDs and structured request logs.

**Done when:** route tests cover manifest root/config/401, stream auth, provided
schema, proxy signature/expiry/SSRF rejection, CORS, rate limits, and API auth.

---

### Phase 4 — Stream orchestration and caching (medium/large)

- [x] Extract the stream handler from `addon.js` into
      `src/addon/streamHandler.js`.
- [x] Extract the 13 repeated provider fetch functions into
      `src/services/streamService.js`.
- [x] Make provider fetches registry-driven instead of hand-written.
- [x] Centralize:
  - enable/selection checks
  - timeout/deadline handling
  - retries/backoff
  - cache read/write
  - error isolation
  - provider labeling
- [x] Unify the stream cache behind `src/services/streamCache.js`.
- [ ] Replace provider-internal caches with the shared cache in Phase 5.
- [x] Preserve current stream ordering, titles, sizes, codecs, and behavior hints.
- [x] Normalize/validate stream objects before returning them:
  - [x] exactly one locator;
  - [x] `proxyHeaders` implies `notWebReady`;
  - [ ] stable `bingeGroup` (provider-specific, Phase 5);
  - [ ] optional `filename`/`videoSize` where known;
  - [x] no secrets in logs.
- [ ] Remove analytics side effects from the stream handler; make analytics a
      no-op unless explicitly configured.

**Done when:** fixed movie/TV cases return the same stream counts/URLs as the
current harness, and protocol schema tests pass.

---

### Phase 5 — Provider adapters and cleanup (large, one provider at a time)

- [x] Add `providers/loader.js` and standard adapters for active providers.
- [x] Add adapters for the active providers:
  1. Vixsrc
  2. VidZee
  3. MovieBox
  4. HDHub4u
  5. 4KHDHub
  6. MoviesDrive
  7. VidSrc
  8. ShowBox
  9. [ ] blocked/legacy providers last
- [x] Add `providers/shared/http.js` and migrate Vixsrc/VidSrc to it.
- [ ] Move remaining parse/validate helpers to `providers/shared/`.
- [x] Delete unused duplicate code after confirmation:
  - `scrapersdirect/`
  - `providers/dramadrip.js`
  - `providers/hdrezkas.js`
- [x] Keep blocked providers disabled and documented until intentionally removed.
- [x] Run `provider-check` + `ffprobe` for the migrated active providers.

**Done when:** every active provider uses the adapter, and the provider registry
is the only place that defines enablement/status.

---

### Phase 6 — Frontend and browser security (medium)

- [ ] Replace `views/index.html` with a small `public/index.html`.
- [ ] Move `views/configure-auth.html` to `public/configure.html`.
- [ ] Remove ElfHosted copy, links, logos, banners, and hostname logic.
- [ ] Remove Google Analytics and remote fonts/assets.
- [ ] Self-host the addon logo and required assets.
- [ ] Remove inline scripts so a strict CSP can be enforced.
- [ ] Keep only:
  - addon name/description
  - install/configure link
  - key input when auth is enabled
  - optional provider status summary
- [ ] Ensure no token, cookie, or install URL appears in the DOM unless the user
      explicitly generated it.
- [ ] Add `Referrer-Policy: no-referrer` and a strict CSP.
- [ ] Update `manifest.json` name/description/logo/version.
- [ ] Remove the stale `stremioAddonsConfig` signature unless republished.

**Done when:** the page is self-contained, responsive, passes a CSP check, and
works through the tunnel with `ADDON_ACCESS_KEY`.

---

### Phase 7 — Operations and ongoing hardening (ongoing)

- [ ] Add request IDs and structured request logs everywhere.
- [ ] Add graceful shutdown and bounded cache cleanup.
- [ ] Add the provider canary from `TODO.md` and run it on a schedule.
- [ ] Add Cloudflare WAF/rate-limit rules and an origin-exposure check.
- [ ] Add backup/restore notes for `.env` and cache volumes.
- [ ] Add an incident runbook for key rotation, provider compromise, and secret
      leakage.
- [ ] Re-audit the signed HLS proxy scope after each provider change.

**Done when:** `npm audit --omit=dev --audit-level=critical`, lint, tests,
Docker build, Ansible syntax, and canary all pass.

---

## 9. Testing strategy

| Layer | Location | Purpose |
|---|---|---|
| Unit | `test/unit/` | Parsers, URL builders, auth, cache keys, formatters |
| Protocol | `test/protocol/` | Manifest schema, stream schema, CORS, cache headers, config flow |
| Security | `test/security/` | Auth, rate limits, input caps, SSRF rejection, redaction, concurrency isolation |
| Integration | `test/integration/` | `createApp()` routes: manifest, auth, proxy, API, stream mapping |
| Provider contract | `test/providers/` | Adapters return standard stream shapes; mocked upstreams |
| Live harness | `scripts/provider-check.js` | Real provider resolution |
| Canary | `scripts/provider-canary.js` | Real playback via `ffprobe` |
| Docker | CI | Image builds and starts, manifest responds |

Do not put live network calls in `npm test`. Keep `npm test` deterministic.

CI should run:

- `npm ci`
- `npm run lint`
- `npm run format:check`
- `npm test`
- `npm audit --omit=dev --audit-level=critical`
- `npm ls`
- Docker build + container smoke test

---

## 10. What not to do

- Do not rewrite all providers in one branch.
- Do not change public URLs or provider names during the refactor.
- Do not introduce TypeScript and a bundler at the same time.
- Do not move deployment files until the app split is stable.
- Do not remove blocked providers just because they are disabled; preserve the
  history/status until a replacement is verified.
- Do not combine the frontend cleanup with the server split in one large change.
- Do not add a Cloudflare/WAF rule as a substitute for fixing an application
  bug; use both.
- Do not remove or downgrade `stremio-addon-sdk` to chase the accepted findings;
  keep it until a patched release exists.
- Do not suppress new audit findings without a written owner and expiry.
- Do not log full capability URLs, cookies, or tokens, even at debug level.

---

## 11. Suggested first slice

Start with **Phase 0 + Phase 1 + Phase 2**:

1. Lint/format/CI guardrails and an import inventory.
2. Remove unused trees/dependencies, upgrade direct dependencies, keep the SDK,
   and add a critical-only audit gate.
3. Add `src/config`, `src/logger`, `src/errors`, one request context, input
   validation, and API auth.
4. Keep every route and provider behavior unchanged.
5. Run tests, Docker build, Ansible syntax, and a live smoke check.

This is the highest-value, lowest-risk slice: it removes the critical dependency
findings and the cross-request credential leak before moving files around.

Phase 4 (stream handler extraction, registry-driven provider dispatch, and
stream caching) is complete. Phase 5 (provider adapters and provider-internal
cache cleanup) is the next meaningful structural win.

---

## 12. Definition of done for the refactor

**Protocol**

- [ ] Manifest passes the protocol schema/linter and is under 8 KB.
- [ ] Manifest version matches `package.json`; branding is self-owned.
- [ ] Root/configured/invalid-key manifest flows are tested.
- [ ] Stream objects pass schema tests, including `proxyHeaders` and
      `notWebReady`.
- [ ] Protocol CORS and cache headers are correct.

**Security**

- [ ] No request-scoped values live in mutable globals.
- [ ] Sensitive APIs require auth and are rate-limited.
- [ ] Security headers/CSP are present; `Referrer-Policy` is `no-referrer`.
- [ ] Proxy URLs expire; signatures are timing-safe; SSRF/size/time caps exist.
- [ ] Secrets are required in production and absent from logs/images.
- [ ] `npm audit --omit=dev` has zero critical findings; the six accepted
      `stremio-addon-sdk` findings (4 high, 2 low) are documented.

**Refactor**

- [ ] `npm test` passes without network access.
- [ ] `npm run lint` and format check pass.
- [ ] `docker compose build` and container smoke test pass.
- [ ] `ansible-playbook --syntax-check` passes.
- [ ] Manifest, `/configure`, auth, stream, and proxy routes behave as before.
- [ ] At least two providers pass live resolution and `ffprobe`.
- [ ] Provider enablement/status is defined only in the registry.
- [ ] No dead duplicate provider trees remain.
- [ ] `TODO.md` and `PROVIDERS.md` reflect the new structure.
