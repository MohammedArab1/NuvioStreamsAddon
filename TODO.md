# TODO — NuvioStreamsAddon

Single entry point for the remaining work.

**Last updated:** 2026-11-30  
**Current state:** local clone of `tapframe/NuvioStreamsAddon` with uncommitted provider fixes.  
**Rule:** do these in order. If the list feels too large, work only on the next unchecked item.

---

## Start here

- [x] **Fork the upstream repo on GitHub.** `origin` now points to your fork.
- [x] **Remove `cookies.txt` from the Git index.** It was untracked without deleting the local file.
- [ ] **Add an `upstream` remote** for syncing with `tapframe/NuvioStreamsAddon`.
- [ ] **Commit the existing work on a branch** once secrets are excluded.
- [x] **Dockerize the application.** Image, Compose file, deployment docs, and Ansible playbook are in place.
- [ ] **Deploy to the VPS and test through Cloudflare Tunnel.** See [Workstream 2](#workstream-2--docker-compose-and-vps-deployment).
- [ ] **Build the provider canary** before adding more providers. See [Workstream 1](#workstream-1--provider-health-checks-and-weekly-automation).
- [ ] **Add providers one at a time**, starting with the P1 list. See [Workstream 3](#workstream-3--provider-expansion).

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
| ShowBox | ✅ Working | Official ShowBox → FebBox; needs valid `ui` cookie |

### Blocked / disabled

| Provider | Reason |
|---|---|
| SoaperTV | Upstream shut down; domains parked/for sale |
| TopMovies | Leechpro → `thenaukriadda` ad/SID gate → expired driveseed links |
| MoviesMod | Same `thenaukriadda`/driveseed chain; final links expired |
| UHDMovies | Same `thenaukriadda`/driveseed chain; final links expired |
| MP4Hydra | Maintenance mode (“Back soon”) |

### Known constraints

- Tests: **53/53 offline tests passing**.
- `npm test` is offline only. It does **not** detect upstream breakage.
- Live checks exist in `scripts/provider-check.js` and `scripts/provider-matrix.js`.
- Live checks currently verify stream counts, not playback. `ffprobe` is manual.
- Local test server runs at `http://localhost:7777`.
- macOS Stremio ffprobe path: `/Applications/Stremio.app/Contents/MacOS/ffprobe`.
- Docker/canary will need its own `ffprobe` binary (`ffmpeg` package).
- Caches: `.streams_cache`, `providers/.cache`, `providers/hianime/.hianime_cache`.
- `HLS_PROXY_SECRET` is set in local `.env` so proxy URLs survive restarts.
- `.env` and `cookies.txt` are local secrets and must never be committed.

---

## Documentation map

| Document / file | What it covers |
|---|---|
| [README.md](README.md) | Project overview, install, general setup |
| [DOCUMENTATION.md](DOCUMENTATION.md) | Original detailed setup, provider notes, FebBox cookie, proxy notes |
| [PROVIDERS.md](PROVIDERS.md) | Current provider status matrix, blocked reasons, verification workflow, definition of done |
| [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md) | Future provider backlog, P1/P2/P3 priorities, auth/gate notes, sources |
| [DEPLOY.md](DEPLOY.md) | Docker Compose, Ansible deployment, Cloudflare Tunnel, VPS diagnostics |
| [Dockerfile](Dockerfile) | Production Node 22 image with ffmpeg/ffprobe, non-root user, healthcheck |
| [docker-compose.yml](docker-compose.yml) | Loopback-bound addon service with persistent cache volumes |
| [inventory.yaml](inventory.yaml) | Ansible host inventory for the VPS |
| [playbook.yaml](playbook.yaml) | Ansible deploy: pull, compose down/up, health wait, build-cache prune |
| [.env.example](.env.example) | Full configuration surface: providers, TMDB, FebBox, HLS proxy, MovieBox |
| [providers/registry.js](providers/registry.js) | Machine-readable provider status, domains, env flags, build args |
| [scripts/provider-check.js](scripts/provider-check.js) | Single-provider live harness |
| [scripts/provider-matrix.js](scripts/provider-matrix.js) | Multi-provider matrix runner |
| [scripts/provider-cases.json](scripts/provider-cases.json) | Current shared test titles |
| [test/](test/) | Offline parser/unit tests and fixtures |
| [utils/hlsProxy.js](utils/hlsProxy.js) | Signed HLS proxy, presets, token propagation, PNG/TS unwrap |
| [server.js](server.js) | Express server, manifest routes, `/proxy/vidzee`, `/proxy/vidsrc` |
| [addon.js](addon.js) | Provider orchestration, caching, stream formatting |
| [package.json](package.json) | Scripts and dependencies |

### Relevant local-only files

- `.env` — local secrets/configuration. Gitignored. Never commit.
- `cookies.txt` — FebBox `ui` token(s). Removed from the Git index; keep the local file and never commit it.
- `provider-health.json` — to be created by the canary. Commit only sanitized results, not tokens.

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

## Workstream 1 — Provider health checks and weekly automation

This is the foundation for the daily/weekly cron job. Do this before adding more
providers.

### The three test layers

| Layer | Purpose | Detects upstream breakage? |
|---|---|---|
| `npm test` | Offline parser/unit tests | **No** |
| `provider-check` / `provider-matrix` | Live resolution: streams returned, errors, TLS, timeouts | **Sometimes** |
| `provider-canary` (to build) | Live playback: stream exists and `ffprobe` can read it | **Yes** |

Current gap: a provider can return stale/dead URLs and `provider-check` will
still report `OK`. The canary must probe playback.

### Build `scripts/provider-canary.js`

- [ ] Add a canary cases file (`scripts/canary-cases.json` or extend `provider-cases.json`)
  with at least one movie and one TV case per provider.
- [ ] Support `--provider <id>`, `--all`, `--json`, `--probe`, `--timeout`.
- [ ] Run with `DISABLE_CACHE=true`.
- [ ] Require a minimum stream count (usually 1–2).
- [ ] Flatten nested provider results (VidSrc returns groups, not a flat list).
- [ ] Pick the top 1–2 streams and run `ffprobe`.
- [ ] Verify: exit status 0, video stream present, plausible duration, expected resolution.
- [ ] Use `FFPROBE_PATH` env var; default to `ffprobe` on Linux and the Stremio path on macOS.
- [ ] Ensure the addon server is running for proxy-based providers (VidSrc/VidZee).
- [ ] Use a dedicated ShowBox canary cookie; classify expiry separately.
- [ ] Never log tokens or cookies.
- [ ] Write `provider-health.json` with timestamp, status, stream count, probe result, error class.
- [ ] Add `npm run providers:canary`.

### Status model

```text
OK
NO_STREAMS
DEAD_LINKS
AUTH_EXPIRED
UPSTREAM_CHANGED
BLOCKED
TIMEOUT
DISABLED
```

### Failure policy

- [ ] 1 failure → warning
- [ ] 2 consecutive failures → degraded
- [ ] 3 consecutive failures → disable by default + open issue
- [ ] Human confirmation before deleting provider code

Do not auto-remove after one failed run. CDN outages, geo changes, rate limits,
and expired cookies all produce false positives.

### Automation design

- [ ] Daily deterministic canary: shell/code job, no model required.
- [ ] Agent runs only when the canary reports failures.
- [ ] Weekly discovery job: fetch maintained manifests, diff provider IDs, append
  new candidates to `PROVIDER_CANDIDATES.md`.
- [ ] Human approval for new providers and removals.
- [ ] Optional: OpenCode `automation.create` job for daily canary or failure prompt.

Suggested split:

1. **Daily:** `npm run providers:canary -- --all --json`
2. **On failure:** agent reproduces, diagnoses, patches, re-runs canary
3. **Weekly:** manifest diff → candidate doc → shortlist audit
4. **Manual:** approve removal/disable and new provider merges

### Definition of done

- [ ] Canary runs against every enabled provider.
- [ ] Canary detects a deliberately broken stream URL.
- [ ] Health history is written and survives restarts.
- [ ] A daily cron/automation entry exists.
- [ ] Failure report is readable without opening raw logs.
- [ ] Existing offline tests remain offline and fast.

### Relevant docs

- [PROVIDERS.md](PROVIDERS.md) — current status and verification definition
- [scripts/provider-check.js](scripts/provider-check.js)
- [scripts/provider-matrix.js](scripts/provider-matrix.js)
- [scripts/provider-cases.json](scripts/provider-cases.json)

---

## Workstream 2 — Docker Compose and VPS deployment

Goal: one command on the VPS, exposed through your existing Cloudflare Tunnel.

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
- [ ] Cloudflare Tunnel test on the VPS.

### Cloudflare Tunnel

- [ ] Point the tunnel hostname at `http://localhost:7777` (host tunnel) or
  `http://addon:7777` (compose network).
- [ ] Confirm forwarded proto/host headers reach the addon:
  - `hlsProxy.getRequestOrigin()` reads `x-forwarded-proto`.
  - `server.js` should trust the proxy if other origin logic depends on it.
- [ ] Test:
  - `https://<host>/manifest.json`
  - `https://<host>/stream/movie/tt0111161.json?providers=showbox`
  - a proxied HLS stream with `ffprobe`
- [ ] Decide whether to put Cloudflare Access in front of the addon. Stremio must
  be able to reach it; Access may require headers Stremio cannot send.

### Definition of done

- [x] `docker compose build` succeeds locally.
- [x] Container serves `/manifest.json` locally.
- [x] At least two providers return playable streams through the container.
- [ ] Manifest loads through the Cloudflare hostname on the VPS.
- [ ] Canary can run inside the container.
- [x] Secrets are not present in the image.
- [ ] `cookies.txt` is no longer tracked by Git.
- [ ] Restart does not invalidate proxy URLs (stable `HLS_PROXY_SECRET`).

---

## Workstream 3 — Provider expansion

Backlog and priorities: [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md).

### Recommended P1 order

- [ ] VidLink
- [ ] Castle
- [ ] VegaMovies
- [ ] Streamflix
- [ ] 1Shows

Then audit and choose from the P2 list.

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

## Suggested sequence

1. **Repo hygiene** — remove `cookies.txt` from index, commit on a branch, fork/push.
2. **Canary** — `scripts/provider-canary.js` + health history.
3. **Automation** — daily canary, weekly discovery, agent on failure.
4. **Docker** — Dockerfile + compose + Cloudflare Tunnel.
5. **Providers** — VidLink → Castle → VegaMovies → Streamflix → 1Shows.
6. **Docs** — update `PROVIDERS.md` and `PROVIDER_CANDIDATES.md` after each provider.

---

## Decisions needed

- [ ] Canary frequency: daily or weekly? (Recommend daily.)
- [ ] Failure threshold: 2 or 3 consecutive failures before disabling?
- [ ] Auto-fix policy: patch + re-test automatically, or open a PR for review?
- [ ] Auto-removal policy: disable by default vs delete code?
- [ ] Provider discovery: only maintained Nuvio manifests, or also Stremio directories/blogs?
- [ ] Docker host: addon container on same VPS as Cloudflare Tunnel, or tunnel in compose?
- [ ] Cloudflare Access: public hostname or protected?
- [ ] ShowBox cookie rotation: manual or scheduled reminder?
- [ ] Anime/regional providers: in scope or not?

---

## Secrets and safety

Never commit or paste into logs:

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
