# Deployment

Docker Compose deployment for the addon, plus the Ansible flow used by the
`home-vps` host.

## Architecture

```text
Stremio
  -> https://<cloudflare-hostname>
  -> existing Cloudflare Tunnel
  -> http://127.0.0.1:7777
  -> nuvio-streams-addon container
```

The container binds only to loopback. Cloudflare Tunnel is the public entry
point, so the app itself is not exposed on the VPS network.

## Prerequisites

On the VPS:

- Docker Engine with the Compose plugin
- an existing Cloudflare Tunnel pointing at `http://127.0.0.1:7777`
- the repository checked out at `/home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon`
- a production `.env` at the repository root

On the machine running Ansible:

- Ansible
- the `community.docker` collection
- SSH access to `home-vps`

## Required `.env` values

Start from `.env.example`:

```bash
cp .env.example .env
```

At minimum:

```env
PORT=7777
TMDB_API_KEY=...
FEBBOX_UI_COOKIE=eyJ...
HLS_PROXY_SECRET=<long-random-string>
MOVIEBOX_XFF=49.36.83.1
```

Notes:

- `HLS_PROXY_SECRET` must stay stable across restarts. If it changes, previously
  issued `/proxy/vidzee` and `/proxy/vidsrc` URLs stop working.
- `FEBBOX_UI_COOKIE` is the ShowBox/FebBox `ui` token. The provider also accepts
  `FEBBOX_UI_COOKIES` for a comma/newline-separated pool.
- If you prefer the file-based cookie pool, keep `cookies.txt` on the VPS and
  mount it read-only. Do not bake it into the image. The compose file does not
  mount it by default.
- Never commit `.env`, `cookies.txt`, or provider tokens.

## Local Docker test

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:7777/manifest.json | head
```

Check logs:

```bash
docker compose logs -f nuvio-addon
```

Stop without deleting cached provider data:

```bash
docker compose down
```

Do **not** use `docker compose down -v` unless you intentionally want to delete
the cache volumes.

## VPS deployment with Ansible

The playbook mirrors the ThaqalaynAPI pattern:

1. Pull the latest commit from the fork.
2. Fail if the production `.env` is missing.
3. Bring down the current compose project and remove local images.
4. Rebuild and start the compose project.
5. Wait for `/manifest.json` to answer.
6. Prune Docker build cache older than one week.

From this repository on your local machine:

```bash
ansible-playbook -i inventory.yaml playbook.yaml
```

The inventory targets:

```yaml
home-vps:
  ansible_host: 10.0.0.251
  ansible_user: mohammed-arab
```

The playbook deploys to:

```text
/home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon
```

Update `inventory.yaml` and `app_dir` in `playbook.yaml` if those differ.

## Cloudflare Tunnel

If the tunnel is already running on the host, add an ingress rule like:

```yaml
ingress:
  - hostname: nuvio.example.com
    service: http://127.0.0.1:7777
  - service: http_status:404
```

Then reload `cloudflared` and test:

```bash
curl -fsS https://nuvio.example.com/manifest.json
curl -fsS "https://nuvio.example.com/stream/movie/tt0111161.json?providers=showbox"
```

If `cloudflared` runs in Docker instead of on the host, point it at the host
gateway or put both services on the same Docker network. Do not publish port
`7777` publicly just to make the tunnel work.

The addon reads `X-Forwarded-Proto` when building proxy URLs, so Cloudflare’s
forwarded headers are enough for normal `/proxy/vidzee` and `/proxy/vidsrc`
playback. If you add another reverse proxy, preserve those headers.

## Updating

Deploy the latest commit:

```bash
ansible-playbook -i inventory.yaml playbook.yaml
```

Or on the VPS directly:

```bash
cd /home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon
docker compose up -d --build
```

## Diagnostics

```bash
docker compose ps
docker compose logs --tail=200 nuvio-addon
docker compose exec nuvio-addon node --version
docker compose exec nuvio-addon ffprobe -version | head -1
```

Run the live provider harness inside the container:

```bash
docker compose exec nuvio-addon \
  node scripts/provider-check.js --provider vidsrc --type movie --id 278 --timeout 60000
```

If the harness needs the addon origin for proxy URLs, the server is already
running on `127.0.0.1:7777` inside the container.

## Common failures

| Symptom | Check |
|---|---|
| `env file .env not found` | Create `.env` on the VPS before running Ansible |
| Manifest 502 through tunnel | `docker compose ps`; `curl http://127.0.0.1:7777/manifest.json` on the VPS |
| Proxy URLs 403 after redeploy | `HLS_PROXY_SECRET` changed; make it stable |
| ShowBox returns no streams | `FEBBOX_UI_COOKIE` expired or absent |
| MovieBox CDN 429 | `MOVIEBOX_XFF` region/header setting |
| Build runs out of disk | `docker builder prune --filter until=168h`; check `docker system df` |
| Cache lost on redeploy | Confirm named volumes exist; do not use `down -v` |

## Security notes

- Keep port `7777` bound to `127.0.0.1`.
- Use Cloudflare Tunnel rather than opening a firewall port.
- Treat `.env` and FebBox cookies as credentials.
- If a token was ever committed or pushed, rotate it.
- Consider Cloudflare Access only if Stremio can still reach the addon; Access
  challenges can break non-browser clients.
