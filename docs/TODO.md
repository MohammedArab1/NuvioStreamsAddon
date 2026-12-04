# TODO — NuvioStreamsAddon

Single entry point for the remaining work.

**Last updated:** 2026-12-03

**Current state:** repository deployed through Cloudflare Tunnel; refactor plan
and dependency/security baseline documented in
[REFACTOR_PLAN.md](REFACTOR_PLAN.md).
**Rule:** do these in order. If the list feels too large, work only on the next unchecked item.

---

## Start here

- [x] **Fork the upstream repo on GitHub.** `origin` now points to your fork.
- [x] **Remove `cookies.txt` from the Git index.** It was untracked without deleting the local file.
- [ ] **Optionally add an `upstream` remote** for manual syncing with `tapframe/NuvioStreamsAddon`.
- [ ] **Commit the existing work on a branch** once secrets are excluded.
- [x] **Dockerize the application.** Image, Compose file, deployment docs, and Ansible playbook are in place.
- [ ] **Deploy to the VPS and test through Cloudflare Tunnel.** See [Workstream 2](#workstream-2--docker-compose-and-vps-deployment).
- [x] **Build the provider canary** before adding more providers. See [Workstream 1](#workstream-1--provider-health-checks-and-canary-automation).
- [ ] **Deploy the canary to the VPS and verify the first published report.**
- [ ] **Add providers one at a time**, starting with the P1 list. See [Workstream 3](#workstream-3--provider-expansion).
- [x] **Begin the codebase refactor** with Phase 0–2 from [REFACTOR_PLAN.md](REFACTOR_PLAN.md): guardrails, dependency remediation, then request isolation and API hardening.
- [x] **Continue the refactor** with Phase 3: app factory, route split, `helmet`, CORS scoping, rate limits, and HLS proxy hardening.
- [x] **Continue the refactor** with Phase 4: stream handler extraction, registry-driven provider dispatch, and stream caching.
- [x] **Continue the refactor** with Phase 5: adapters, shared provider cache, `linkResolver` URL safety, shared parsing, and blocked-provider adapters.
- [x] **Continue the refactor** with Phase 6: frontend cleanup, self-hosted assets, and enforced CSP.
- [ ] **Continue the refactor** with Phase 7: operations, canary scheduling, WAF rules, and remaining hardening.

---

## Current state

### Working providers

| Provider | Status | Notes |
|---|---|---|
| Vixsrc | ✅ Working | Movie/TV verified |
| VidZee | ✅ Working | Signed HLS proxy |
| MovieBox | ✅ Working | H5 playback, region header, CDN referer |
| HDHub4u | ✅ Working | Direct Google MP4s |
| MoviesDrive | ✅ Working | REST search → mdrive → HubCloud → PixelDrain; needs `TMDB_API_KEY` |
| VidSrc | ✅ Working | `vidsrc.sh` → encrypted API → signed HLS proxy |
| 4KHDHub | ✅ Working | Multiple servers and quality options |
| ShowBox | ✅ Working | Official ShowBox → FebBox; needs valid `ui` cookie |
| CimaCloud | ✅ Working | Arabic-focused catalogue; signed HLS proxy; Arabic-title coverage still partial |
| Akwam | ✅ Working | Season-aware Arabic matching; Bab Al-Hara S01E01 verified; direct MP4 |
| ArabSeed | ✅ Working | MySeed mirror; direct MP4 via signed `/proxy/arabseed`; Inception and Bab Al-Hara S13E01 verified |
| VidLink | ✅ Working | 480p DASH via signed `/proxy/vidlink`; dash.js/Chrome verified; raw MP4s currently 428/429 |
| Castle | ✅ Working | AES-CBC API; 720p HLS via signed `/proxy/castle`; Inception and Breaking Bad S1E1 verified |
| VidRock | ✅ Working | AES-256-GCM API; signed `/proxy/vidrock` HLS preset; Inception 1080p and Breaking Bad S1E1 720p verified |
| VegaMovies | ✅ Working | Typesense + season-aware Nexdrive/fastdl → Google MKV; Inception and Breaking Bad S1E1 verified |
| StreamFlix | ✅ Working (movies) | TMDB catalogue + s1/s2/s3 MKV mirrors; Inception verified; TV Firebase blocked |

### Blocked / disabled

| Provider | Reason |
|---|---|
| SoaperTV | Upstream shut down; domains parked/for sale |
| TopMovies | Leechpro → `thenaukriadda` ad/SID gate → expired driveseed links |
| MoviesMod | Same `thenaukriadda`/driveseed chain; final links expired |
| UHDMovies | Same `thenaukriadda`/driveseed chain; final links expired |
| MP4Hydra | Maintenance mode (“Back soon”) |
| 1Shows | `api.viduki.net` returns a Cloudflare challenge (`cf-mitigated: challenge`); no bypass |

### Known constraints

- Tests: **196/196 offline tests passing** (includes canary unit tests).
- `npm test` is offline only. It does **not** detect upstream breakage.
- Live checks exist in `scripts/provider-check.js` and `scripts/provider-matrix.js`.
- Playback checks live in `canary/`; they use `ffprobe` + `ffmpeg` and a real
  addon request. A local Akwam case has passed end to end.
- Local test server runs at `http://localhost:7777`.
- macOS Stremio ffprobe path: `/Applications/Stremio.app/Contents/MacOS/ffprobe`.
- The canary Docker image installs Alpine `ffmpeg`/`ffprobe`, which includes the
  DASH demuxer; the local Homebrew ffmpeg may not.
- Caches: `.streams_cache`, `providers/.cache`, `providers/hianime/.hianime_cache`.
- `HLS_PROXY_SECRET` is set in local `.env` so proxy URLs survive restarts.
- `.env` and `cookies.txt` are local secrets and must never be committed.

---

## Documentation map

| Document / file | What it covers |
|---|---|
| [Documentation index](README.md) | Index for all project documentation |
| [Project README](../README.md) | Project overview, install, general setup |
| [Self-hosting guide](SELF_HOSTING.md) | Detailed setup, provider notes, FebBox cookie, proxy notes |
| [REFACTOR_PLAN.md](REFACTOR_PLAN.md) | Phased plan for Stremio compliance, security hardening, dependency remediation, module split, and cleanup |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Current request/provider flow, request-context rules, security invariants, and checks |
| [PROVIDERS.md](PROVIDERS.md) | Current provider status matrix, blocked reasons, verification workflow, definition of done |
| [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md) | Future provider backlog, P1/P2/P3 priorities, auth/gate notes, sources |
| [DEPLOY.md](DEPLOY.md) | Docker Compose, Ansible deployment, Cloudflare Tunnel, VPS diagnostics |
| [CANARY.md](CANARY.md) | Playback canary operation, state model, reports, timer |
| [Dockerfile](../Dockerfile) | Production Node 22 image with ffmpeg/ffprobe, non-root user, healthcheck |
| [docker-compose.yml](../docker-compose.yml) | Loopback-bound addon service with persistent cache volumes |
| [inventory.yaml](../inventory.yaml) | Ansible host inventory for the VPS |
| [playbook.yaml](../playbook.yaml) | Ansible deploy: pull, compose down/up, health wait, build-cache prune |
| [.env.example](../.env.example) | Full configuration surface: providers, TMDB, FebBox, HLS proxy, MovieBox |
| [providers/registry.js](../providers/registry.js) | Machine-readable provider status, domains, env flags, build args |
| [scripts/provider-check.js](../scripts/provider-check.js) | Single-provider live harness |
| [scripts/provider-matrix.js](../scripts/provider-matrix.js) | Multi-provider matrix runner |
| [scripts/provider-cases.json](../scripts/provider-cases.json) | Current shared test titles |
| [canary/](../canary/) | Separate playback canary, report publisher, Compose service, and Ansible timer |
| [test/](../test/) | Offline parser/unit tests and fixtures |
| [utils/hlsProxy.js](../utils/hlsProxy.js) | Signed HLS proxy, presets, token propagation, PNG/TS unwrap |
| [server.js](../server.js) | Express server, manifest routes, `/proxy/vidzee`, `/proxy/vidsrc` |
| [addon.js](../addon.js) | Provider orchestration, caching, stream formatting |
| [package.json](../package.json) | Scripts and dependencies |

### Relevant local-only files

- `.env` — local secrets/configuration. Gitignored. Never commit.
- `cookies.txt` — FebBox `ui` token(s). Removed from the Git index; keep the local file and never commit it.
- `canary/data/` — raw canary state, events, incidents, and local report. Gitignored. Never commit.
- `canary/.env` — canary addon key and GitHub report token. Gitignored. Never commit.

---

## Workstream 0 — Git, fork, and secret hygiene

### Immediate security fix

`cookies.txt` has been removed from the Git index with:

```bash
git rm --cached cookies.txt
```

The local file still exists. Confirm it is not staged and remains ignored:

```bash
git status --short
git check-ignore -v cookies.txt
```

If the token was ever committed and pushed, rotate it at FebBox. A tracked token
should be treated as leaked.

Also verify:

```bash
git check-ignore -v .env cookies.txt
```

Expected: both are ignored by `.gitignore`.

### Commit current work on a branch

```bash
git checkout -b revive-providers
git add -A
git reset cookies.txt          # keep it out even if re-added
git status --short             # inspect before committing
git commit -m "Revive providers and add diagnostics"
```

Do not use `git add -A` until you have confirmed `.env`, `cookies.txt`, and
cache directories are excluded.

### Make this clone a fork

> **Current status:** `origin` points to your fork. The `upstream` remote is not
> configured yet; add it with the command in step 2 if you want to sync future
> upstream changes.

A normal clone cannot be turned into a GitHub fork retroactively. The clean fix
is to fork upstream on GitHub, then point your existing clone at your fork.

1. The fork already exists. Add the original repository as `upstream`:

```bash
git remote add upstream https://github.com/tapframe/NuvioStreamsAddon.git
git fetch upstream
```

2. Push your branch to the fork:

```bash
git push -u origin revive-providers
```

3. Push `master` too if you want your fork’s default branch to contain the work:

```bash
git push -u origin master
```

4. Verify:

```bash
git remote -v
git fetch upstream
```

Expected:

```text
origin    git@github.com:<your-user>/NuvioStreamsAddon.git
upstream  https://github.com/tapframe/NuvioStreamsAddon.git
```

### If you already created a non-fork GitHub repo

GitHub cannot convert an existing standalone repo into a fork. Options:

- **Best:** create the fork through GitHub, then push your existing branch to it.
- **Alternative:** keep the standalone repo and add `upstream` manually. It will
  work the same, but GitHub will not show the “forked from” badge.

### Future upstream sync

```bash
git fetch upstream
git merge upstream/master
# or: git rebase upstream/master
```

- [ ] `cookies.txt` removed from index
- [ ] `.env` and `cookies.txt` confirmed ignored
- [ ] work committed on a branch
- [ ] upstream forked on GitHub
- [ ] `origin` points to your fork
- [ ] `upstream` points to `tapframe/NuvioStreamsAddon`
- [ ] branch pushed

---

## Workstream 1 — Provider health checks and canary automation

This is the foundation for the daily canary. The app is built; deploy and verify
it on the VPS before relying on it for provider work.

### The three test layers

| Layer | Purpose | Detects upstream breakage? |
|---|---|---|
| `npm test` | Offline parser/unit tests | **No** |
| `provider-check` / `provider-matrix` | Live resolution: streams returned, errors, TLS, timeouts | **Sometimes** |
| `canary/` | Live playback: `ffprobe` + `ffmpeg` decode through the addon proxy routes | **Yes** |

`provider-check` can report `OK` for a stale or dead URL. The canary is the
layer that proves playback.

### Canary app

The canary is a separate app under `canary/` with its own `package.json`,
`Dockerfile`, Compose file, and Ansible playbook/timer. It talks to the addon
over HTTP and does not import provider code. The addon stays bound to
`127.0.0.1`; the canary uses host networking on the VPS and no public port.

- [x] `canary/cases.json` covers every enabled provider with movie/TV cases.
- [x] CLI: `--provider`, `--case`, `--list`, `--no-publish`, `--force-publish`.
- [x] `X-Canary: 1` cache bypass; `X-Canary-Origin` keeps proxy playback on
  loopback even when `PUBLIC_BASE_URL` is set.
- [x] Select up to two provider streams and reject 4KHDHub placeholders.
- [x] `ffprobe` metadata, `ffmpeg -f null` decode, and seek decode.
- [x] DASH demuxer check and explicit `-f dash` for the VidLink proxy manifest.
- [x] Redact URLs, signed parameters, cookies, and keys before persistence.
- [x] Raw history in `canary/data/` (`state.json`, `events.jsonl`,
  `incidents.jsonl`); local report in `canary/data/report/`.
- [x] Publish to the `canary-reports` branch on state change or once per UTC day.
- [x] Separate Compose service and Ansible/systemd timer.
- [ ] Deploy the canary to the VPS and verify the first published report.
- [ ] Add optional alerting (webhook or GitHub issue) on new incidents.
- [ ] Add a deliberately broken stream fixture and assert the canary fails it.
- [ ] Add a dedicated ShowBox canary cookie if the shared cookie expires often.

### State model

```text
healthy   every configured case passed
degraded  at least one case passed and at least one failed
broken    every case failed on two consecutive runs
blocked   every failure is a Cloudflare/geo/CAPTCHA block; never bypassed
unknown   no usable playback result (for example, missing DASH demuxer)
```

`failureStreak` only advances on all-failure runs. A single timeout, 429, or
skipped DASH case does not immediately mark a provider broken. The canary does
not edit code, disable providers, or delete provider modules.

The current runner does not try to distinguish Cloudflare from other no-stream
failures. Known blocked providers (1Shows, MP4Hydra, the `thenaukriadda`/driveseed
chain) stay out of `cases.json`; the manual AI workflow ignores them.

### Report branch

The publisher writes an orphan branch named `canary-reports`:

```text
README.md
latest.json
REPORT.md
incidents.jsonl
```

It commits only when the provider state/case signature changes or when the
first run of a new UTC day occurs. `CANARY_PUBLISH_ALWAYS=true` and
`--force-publish` are explicit overrides. The branch is report-only and is not
deployed; the addon CI only runs on `master`.

Use a fine-grained GitHub token with `contents:write` on the repository, or a
deploy key. Keep it in `canary/.env` on the VPS, never in Git. A separate report
repository gives stronger isolation because fine-grained tokens are not
branch-scoped.

### Manual AI workflow

The current process is manual on the Mac; there is no autonomous fix/add agent.

1. `git fetch origin canary-reports`
2. Read `REPORT.md` and `latest.json`.
3. Ignore `blocked` providers; prioritize `broken` and `degraded`.
4. Give the report and the addon checkout to the AI.
5. Ask it to patch only the provider module, adapter, registry notes, and tests.
6. Run `npm test` and the relevant canary case.
7. Open a PR; review and merge manually. Do not push directly to `master`.

### Automation design

- [x] Daily deterministic canary on the VPS via systemd timer, no model required.
- [x] State changes and daily digest published to GitHub.
- [ ] Weekly discovery job: fetch maintained manifests, diff provider IDs, append
  new candidates to `PROVIDER_CANDIDATES.md`.
- [ ] Human approval for new providers and removals.
- [ ] Optional: OpenCode `automation.create` job for a failure prompt. Not needed
  while the manual AI workflow is in use.

### Definition of done

- [x] Canary cases exist for every enabled provider.
- [x] Playback is verified with `ffprobe` and `ffmpeg`, not stream counts.
- [x] Health history is written and survives container restarts.
- [x] A daily cron/timer entry exists.
- [x] Failure report is readable without opening raw logs.
- [x] Existing offline tests remain offline and fast.
- [ ] Canary detects a deliberately broken stream URL.
- [ ] First VPS report is published and reviewed.

### Relevant docs

- [PROVIDERS.md](PROVIDERS.md) — current status and verification definition
- [CANARY.md](CANARY.md) — canary setup, state model, report branch
- [scripts/provider-check.js](../scripts/provider-check.js)
- [scripts/provider-matrix.js](../scripts/provider-matrix.js)
- [scripts/provider-cases.json](../scripts/provider-cases.json)

---

## Workstream 2 — Docker Compose and VPS deployment

Goal: one command on the VPS, exposed only through Cloudflare Tunnel, with the
container bound to host loopback.

### Files added

- [x] `Dockerfile`
  - Node 22.15.1 slim base
  - `ffmpeg`/`ffprobe` and CA certificates
  - `npm ci --omit=dev`
  - non-root `node` user with writable cache dirs
  - `EXPOSE 7777`
  - healthcheck against `/manifest.json`
- [x] `docker-compose.yml`
  - `restart: unless-stopped`
  - `env_file: .env`
  - loopback-only port `127.0.0.1:7777:7777`
  - named volumes for `.streams_cache` and `providers/.cache`
  - healthcheck, log rotation, init, stop grace period
- [x] `.dockerignore`
  - `node_modules`, `.git`, `.env`, `cookies.txt`, caches, logs
- [x] `DEPLOY.md`
- [ ] Optional `docker-compose.prod.yml` for the VPS
- [ ] Optional `cloudflared` service or host-level tunnel config

### Docker notes

- Use `FEBBOX_UI_COOKIE`/`FEBBOX_UI_COOKIES` in `.env`; `cookies.txt` is excluded from the image.
- Keep `HLS_PROXY_SECRET` stable across restarts.
- Set `TMDB_API_KEY` and `MOVIEBOX_XFF` via `.env`.
- Do not bake `.env` or cookies into the image.
- `ffprobe` inside the container is for canaries; it is not the Stremio binary.
- Persist caches so restarts do not lose provider state.
- Run the container as a non-root user.
- Check `docker compose logs -f` and `docker compose exec nuvio-addon node --version`.
- [ ] Audit production dependencies (`npm audit`). The current image build reports
  28 vulnerabilities, including `vm2` critical/deprecated issues. Review before
  exposing the addon broadly.

### Verified locally

- [x] Image builds with Node 22/npm 10.
- [x] Container starts and serves `/manifest.json`.
- [x] VidSrc returns 1080p streams through the container.
- [x] A proxied VidSrc HLS stream passes `ffprobe`.
- [x] ShowBox works through the container when `FEBBOX_UI_COOKIE` is set.
- [ ] Container canary run (pending `scripts/provider-canary.js`).
- [ ] Cloudflare Tunnel test from the VPS and Stremio.

### Loopback + Cloudflare Tunnel mode

- [x] Bind the published port to `127.0.0.1` only.
- [x] Keep the tunnel target at `http://127.0.0.1:7777`.
- [ ] Remove obsolete `ADDON_BIND_IP`/`ADDON_PORT` lines from the VPS `.env`.
- [ ] Confirm the tunnel hostname serves `/manifest.json`.
- [ ] Confirm the tunnel hostname serves `/configure` with `ADDON_ACCESS_KEY`.
- [ ] Do not port-forward 7777 on the router.
- [ ] Keep `ADDON_ACCESS_KEY` set when the tunnel is public.

### Definition of done

- [x] `docker compose build` succeeds locally.
- [x] Container serves `/manifest.json` locally.
- [x] At least two providers return playable streams through the container.
- [ ] Manifest loads through the Cloudflare hostname.
- [ ] Configured install works through the tunnel with `ADDON_ACCESS_KEY`.
- [ ] Canary can run inside the container.
- [x] Secrets are not present in the image.
- [ ] `cookies.txt` is no longer tracked by Git.
- [ ] Restart does not invalidate proxy URLs (stable `HLS_PROXY_SECRET`).

---

## Workstream 3 — Provider expansion

Backlog and priorities: [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md). Arabic reference collections and the CimaCloud/Akwam/ArabSeed shortlist are documented there.

### Recommended P1 order

- [x] CimaCloud (Arabic, first)
- [x] Akwam (Arabic, second; season-aware matching)
- [x] ArabSeed (Arabic, third; MySeed direct mirrors)
- [x] VidLink (general English; 480p DASH via signed proxy)
- [x] Castle (general English; encrypted API; 720p HLS via signed proxy)
- [x] VidRock (general English; AES-256-GCM API; HLS via signed proxy)
- [x] VegaMovies (Hindi/English; direct Google MKV links)
- [x] StreamFlix (movies; TV Firebase blocked)
- [ ] 1Shows (blocked by Cloudflare; no bypass)
- [ ] Cinevibe (retired/embed-only; skip)
- [ ] CinemaCity (Cloudflare/proxy bypass; skip)
- [ ] PlayIMDb (upstream API disabled; skip)
- [ ] MoonFlix (upstream API disabled; skip)
- [ ] Vidnest (backend DNS gone; skip)
- [ ] MovieBlast (needs auth/app audit)
- [x] Fresh candidate audit against current manifests (2026-12-04)
- [x] Refresh source inventory and test newly added general providers
- [x] **7Movies** (2026-12-04; direct MP4, movie/TV 4K/1080p/480p; real decode and canary passed)
- [x] **Movy** (2026-12-04; seeded HLS, movie/TV 4K/1080p/720p/480p; signed proxy and canary passed)
- [x] Re-audit Arabic-Nuvio, Plugins-TJ, and NiakVIO (2026-12-04; Nxsha viable)
- [ ] **Nxsha** (next; AwsPly/CastVid HLS; signed proxy path verified; real playback passed)
- [ ] Revisit Play4u only if its catalogue broadens (proxy-dependent HLS)

The refreshed sources produced two clean candidates, and both are now
implemented and verified through the canary. The follow-up re-audit found
**Nxsha** as the next viable base source: AwsPly/CastVid streams pass
*Inception*, *Shawshank*, and *Breaking Bad* S01E01. ZXCStream is playable but
duplicates the 7Movies/VidLink upstream, Play4u needs a dedicated HLS proxy and
has a thin catalogue, Arabic-Nuvio’s top domains are dead or blocked, and
NiakVIO’s general wrappers returned no movie streams and include telemetry.

### Per-provider checklist

- [ ] Read the candidate’s source implementation.
- [ ] Reproduce with `provider-check` (movie + TV where supported).
- [ ] Confirm direct/HLS URLs, required headers, cookies, tokens.
- [ ] Verify 2–3 titles with `ffprobe`.
- [ ] Add provider module under `providers/`.
- [ ] Add a registry entry in `providers/registry.js`.
- [ ] Add offline parser tests/fixtures.
- [ ] Add a canary case.
- [ ] Add cache version bump if extraction changed.
- [ ] Add proxy preset if headers/tokens are required.
- [ ] Update `PROVIDERS.md` status.
- [ ] Disable by default until it passes repeated canaries.

### Provider notes

- Avoid another HubCloud/SID clone for all five replacements. Infrastructure
  diversity matters more than a long list.
- Do not build CAPTCHA/Turnstile/ad-gate bypasses.
- Keep auth-required providers explicit: user cookie or env token.
- Validate direct links before showing them.
- Prefer direct MP4/MKV over HLS when both are available.
- HLS providers may need the signed proxy for `Referer`/`Origin`/token propagation.
- Use `utils/hlsProxy.js` presets rather than ad-hoc proxies.
- Check `addon.js` formatting for provider-specific labels.

### Definition of done

- [ ] Provider returns playable streams for a movie and a TV episode.
- [ ] `ffprobe` confirms codecs/resolution/duration.
- [ ] Offline tests pass.
- [ ] Canary case exists and passes.
- [ ] `PROVIDERS.md` and `providers/registry.js` updated.
- [ ] No secrets committed.

---

## Workstream 4 — Addon cleanup, dependencies, and hosting security

Goal: make the code idiomatic, reduce the attack surface, and remove known
production vulnerabilities before adding more providers.

**Current baseline (2026-12-01 after Phase 1):** `npm audit --omit=dev` reports
6 findings — 2 low, 4 high, 0 critical. All six come from `stremio-addon-sdk`;
they are accepted for now per the decision to keep the SDK. The earlier baseline
was 28 findings (4 critical).

### Code quality and idiomatic cleanup

- [x] Replace remaining `global.currentRequestConfig` and global cookie state
  with `AsyncLocalStorage` (`src/http/context.js`). Concurrency test added.
- [x] Centralize configuration and validate required env vars at startup
  (`src/config/index.js`; `HLS_PROXY_SECRET`/`ADDON_ACCESS_KEY` required in
  production).
- [x] Make provider dispatch registry-driven with centralized selection, cache,
  retry, filtering, timing, and stream normalization.
- [ ] Standardize the provider return shape: consistent quality/size/header fields.
- [ ] Add central error handling, request timeouts/abort signals, and bounded
  retries.
- [x] Add token/cookie/URL redaction helpers (`src/logger.js`) and remove the
  cookie-prefix log from `/api/validate-cookie`.
- [x] Validate query/path parameters and add body-size limits
  (`src/http/validation.js`, `src/http/requestConfig.js`, `express.json` limit).
- [x] Remove confirmed-dead `scrapersdirect/`, `providers/dramadrip.js`, and
  `providers/hdrezkas.js`.
- [x] Add lint/format checks and a basic CI workflow.
- [x] Add graceful shutdown handling (`src/index.js`).
- [ ] Bound cache sizes/TTLs and document what is safe to delete.
- [x] Protect `/api/validate-cookie`, `/api/febbox-flow`, and
  `/api/region-status` with the addon key when auth is enabled.

### Dependency and supply-chain security

- [x] Reach zero critical findings in `npm audit --omit=dev`; the remaining 6
  findings are accepted `stremio-addon-sdk` findings (4 high, 2 low).
- [x] Remove unused direct dependencies before upgrading: `vm2`, `puppeteer`,
  `jsdom`, `body-parser`, `aromanize`, `hls-parser`, `p-limit`, `redis`,
  `ttl-cache`, and `yargs`. (`axios-cookiejar-support` is used by dynamic
  imports and was kept.)
- [x] Upgrade `express` to 4.22.x, `axios` to 1.21.x, `form-data` to 4.0.6+,
  `cheerio` to 1.2.x, `cors` to 2.8.6+, and refresh transitive dependencies.
- [x] Keep `stremio-addon-sdk` for now; revisit only if a patched release
  appears.
- [ ] Regenerate and verify `package-lock.json` with the Node 22/npm 10 toolchain.
- [ ] Pin/update the Docker base image and review its OS packages.
- [x] Review `npm audit` output before exposing the addon broadly.

### Hosting and application security

- [x] Keep the addon bound to `127.0.0.1`; Cloudflare Tunnel is the only public
  entry point and the VPS firewall blocks `7777` from WAN/public IPv6.
- [x] Disable `X-Powered-By`.
- [x] Add `helmet` and security headers; CSP is now enforced.
- [x] Scope CORS to Stremio protocol routes; API and configure routes do not
  inherit the wildcard.
- [x] Add rate limiting for auth failures, `/stream`, `/manifest`, API routes,
  and the HLS proxy; add a proxy concurrency cap.
- [x] Add request size limits and reject malformed config early.
- [ ] Harden the container: `no-new-privileges`, drop capabilities, non-root,
  writable cache volumes only, log rotation.
- [x] Add HLS proxy signature expiry, private-IP blocking, redirect guards,
  response-size caps, and concurrency limits.
- [ ] Optional: add fixed HLS proxy host allowlists where provider CDN hosts are
  stable.
- [ ] Ensure tokens/cookies never appear in logs, error responses, or frontend
  DOM.
- [ ] Add monitoring/uptime checks and a backup plan for `.env`/cookies.
- [ ] Document secret rotation, especially `HLS_PROXY_SECRET` and FebBox tokens.
- [ ] Add a security checklist to the deploy docs.

---

## Workstream 5 — Simplify the front page

Goal: remove the ElfHosted identity and reduce the page to a simple, owned
landing page.

- [x] Remove all ElfHosted branding, logos, banners, links, trial/store copy, and
  hostname-specific logic from the frontend.
- [x] Remove the ElfHosted name from `manifest.json` and all page titles.
- [x] Remove Google Analytics/gtag and other third-party trackers from the page.
- [x] Remove remote fonts/images/scripts; keep the page self-contained.
- [x] Simplify to: addon name, short description, install button/manifest URL,
  and optional provider/status notes.
- [x] Do not render cookies, tokens, or private install URLs in the DOM unless
  generated by the user.
- [x] Keep the page responsive and accessible; no heavy framework needed.
- [x] Add a basic security header set and strict CSP for the page.
- [x] Update deployment/security notes after the frontend cleanup.
- [x] Keep the front page public in no-auth mode and protected by `/configure` in key mode.

---

## Workstream 6 — Authentication and access control

Goal: make the addon private without breaking Stremio playback.

**Current decision:** the Stremio SDK config-key flow is implemented through
`ADDON_ACCESS_KEY`. The container is loopback-bound and Cloudflare Tunnel is the
public entry point.

### Feasibility summary

| Approach | Feasibility with Stremio | Notes |
|---|---|---|
| **Tailscale/WireGuard private network** | High, if every client can join | Strongest option. Remove public exposure or restrict the tunnel. |
| **Secret path token** (`/t/<random>/manifest.json`) | High | Current server already handles path-based params and stream URLs. This is a capability URL, not true login. |
| **IP allowlist at Cloudflare** | Medium | Compatible, but breaks on mobile/dynamic IPs. Use as defense-in-depth. |
| **HTTP Basic auth** | Low/unreliable | Stremio may not prompt, persist, or forward credentials to stream requests. Test before committing. |
| **Cookie/session login** | Low | Stremio’s HTTP client may not share browser cookies across manifest/stream requests. |
| **Cloudflare Access / SSO** | Low | Browser SSO challenges usually break non-browser Stremio clients. Service tokens need headers Stremio cannot send. |
| **mTLS** | No | Stremio has no client-certificate configuration. |

### Stremio SDK key example (`manifest.config`)

The official `Stremio/stremio-addon-with-key` example uses:

- `manifest.config` with a required `key` field
- `behaviorHints.configurationRequired: true`
- SDK-generated `/:config?/manifest.json` and `/:config?/stream/...` routes
- `args.config.key` validation in the stream handler

This addon now implements the same config-path pattern with its existing custom
manifest/stream router:

- [x] Parse Stremio’s encoded JSON config segment from the URL path.
- [x] Add `manifest.config` and `behaviorHints.configurationRequired` when
  `ADDON_ACCESS_KEY` is set.
- [x] Validate the key on configured manifest requests and stream requests.
- [x] Remove `configurationRequired` for valid configured installs.
- [x] Redirect `/` to `/configure` and serve a dedicated key page.
- [x] Keep `/proxy/*` on its existing signed-URL validation.
- [x] Use constant-time key comparison.
- [x] Redact SDK config segments and keys from logs.
- [x] Add `test/addonAuth.test.js`.
- [ ] Install once through the real Stremio UI to confirm the generated link.
- [ ] Add rate limiting for repeated invalid keys.
- [ ] Decide whether to store a hash of the key instead of plaintext env.
- [x] Document key rotation in `DEPLOY.md`.

A hardcoded key in the Stremio demo is fine for demonstration, but **not
production security** if the repository or container image is public: anyone can
read it and use the addon. Use a long `ADDON_ACCESS_KEY` env value and treat the
install URL as a capability URL.

### Recommended direction

- The SDK key flow is implemented for the Cloudflare Tunnel deployment.
- The container stays on `127.0.0.1`; the tunnel is the only public entry point.
- If every device can install **Tailscale**, that is still a stronger network
  boundary than a URL key.
- Do **not** rely on Basic auth or Cloudflare Access as the only protection
  until it is verified end-to-end with Stremio desktop and mobile.
- Treat a secret URL as a capability: anyone with the URL has access. Rotate it
  if it leaks, and keep it out of logs, screenshots, and the public front page.

---

## Suggested sequence

1. **Repo hygiene** — remove `cookies.txt` from index, commit on a branch, fork/push.
2. **Canary** — `scripts/provider-canary.js` + health history.
3. **Automation** — daily canary, weekly discovery, agent on failure.
4. **Docker** — Dockerfile + Compose + loopback binding + Cloudflare Tunnel.
5. **Cleanup/security** — Workstream 4, then choose the auth model.
6. **Front page** — Workstream 5.
7. **Providers** — 7Movies, Movy, and VidRock are implemented. The 2026-12-04 re-audit found **Nxsha** as the next viable candidate; port it with a signed HLS proxy and the working AwsPly/CastVid subset. Revisit Play4u only if its catalogue broadens.
8. **Docs** — update `PROVIDERS.md` and `PROVIDER_CANDIDATES.md` after each provider.

---

## Decisions needed

- [ ] Canary frequency: daily or weekly? (Recommend daily.)
- [ ] Failure threshold: 2 or 3 consecutive failures before disabling?
- [ ] Auto-fix policy: patch + re-test automatically, or open a PR for review?
- [ ] Auto-removal policy: disable by default vs delete code?
- [ ] Provider discovery: only maintained Nuvio manifests, or also Stremio directories/blogs?
- [x] Docker host: addon is loopback-bound; Cloudflare Tunnel is the public entry point.
- [x] Cloudflare Tunnel: used with `ADDON_ACCESS_KEY`.
- [x] Authentication model: Stremio SDK config key implemented with `ADDON_ACCESS_KEY`.
- [ ] Front page: public landing page or separately protected?
- [ ] ShowBox cookie rotation: manual or scheduled reminder?
- [ ] Anime/regional providers: in scope or not?

---

## Secrets and safety

Never commit or paste into logs:

- `ADDON_ACCESS_KEY`
- `TMDB_API_KEY`
- `FEBBOX_UI_COOKIE` / `FEBBOX_UI_COOKIES`
- `cookies.txt`
- `HLS_PROXY_SECRET`
- `MOVIEBOX_PRIMARY_KEY`
- Cloudflare credentials

Also:

- Rotate the FebBox token if `cookies.txt` was ever committed or pushed.
- Treat `provider-health.json` as potentially sensitive if it contains URLs/tokens.
- Do not install random addon manifests without reading the source.
- These providers are unlicensed sources in many cases; legal/ISP/malware risks apply.
