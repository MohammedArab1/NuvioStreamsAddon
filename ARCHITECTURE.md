# Architecture

Current state after the first refactor slice (Phase 0–2 of
[REFACTOR_PLAN.md](REFACTOR_PLAN.md)). The large legacy files still exist; the
new modules are the preferred home for new code.

## Request flow

```text
server.js
  -> dotenv
  -> src/config (validated, frozen)
  -> Express app
     -> CORS + JSON body limit
     -> static views / proxy routes
     -> src/http/requestConfig (path + query config)
     -> src/http/context (AsyncLocalStorage)
     -> auth middleware (stream + sensitive /api routes)
     -> manifest personalization
     -> signed HLS proxy
     -> stremio-addon-sdk router
     -> /api routes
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

## Provider flow

```text
addon.js stream handler
  -> provider enable/selection checks
  -> provider module (providers/*.js)
  -> provider cache / stream cache
  -> stream normalization and filtering
  -> Stremio stream objects
```

`providers/registry.js` is the source of truth for provider metadata and status.
Provider adapters and registry-driven dispatch are Phase 4–5 work.

## Security invariants

- Production requires `ADDON_ACCESS_KEY` (32+ chars) unless
  `ALLOW_UNAUTHENTICATED=true`, and requires `HLS_PROXY_SECRET` (32+ chars).
- `/stream` and sensitive `/api/*` routes require the access key when auth is on.
- Request config is capped and rejects prototype-pollution keys.
- Logs mask capability URLs, cookies, tokens, and signed proxy parameters.
- `HLS_PROXY_SECRET` must stay stable across restarts so existing signed URLs
  remain valid.

## Checks

```bash
npm run lint
npm run format:check
npm test
npm audit --omit=dev --audit-level=critical
```

`npm audit` currently reports six findings from `stremio-addon-sdk` (four high,
two low). They are accepted for now; there are no critical findings. The CI gate
fails only on critical findings.
