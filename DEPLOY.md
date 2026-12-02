# Deployment

Docker Compose deployment for the addon, exposed through Cloudflare Tunnel, plus
the Ansible flow used by the `home-vps` host.

## Architecture

```text
Stremio
  -> https://<cloudflare-hostname>
  -> existing Cloudflare Tunnel
  -> http://127.0.0.1:7777
  -> nuvio-streams-addon container
```

The container publishes port 7777 on loopback only. Cloudflare Tunnel is the
public entry point, so the addon is not exposed on the LAN or public interfaces.

If `ADDON_ACCESS_KEY` is set, the public URL still requires the addon key before
Stremio can install or stream.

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
PUBLIC_BASE_URL=https://stremiohttpaddon.memory-lane-app.com
TMDB_API_KEY=...
FEBBOX_UI_COOKIE=eyJ...
HLS_PROXY_SECRET=<openssl rand -hex 32>
ADDON_ACCESS_KEY=<openssl rand -hex 32>
MOVIEBOX_XFF=49.36.83.1
```

In production, startup validation requires `HLS_PROXY_SECRET` and
`ADDON_ACCESS_KEY` to be at least 32 characters. To intentionally run without
auth, set `ALLOW_UNAUTHENTICATED=true`; that is not recommended for a public
tunnel. `PUBLIC_BASE_URL` is optional but recommended so signed proxy URLs do
not depend on forwarded host headers.

Compose sets `TRUST_PROXY=1` by default because cloudflared connects from the
host and the container sees the Docker bridge gateway. Rate limiting and
`req.ip` use the forwarded client address through that one trusted hop. If you
run the addon directly on the host instead, `TRUST_PROXY=loopback` is correct.

`ADDON_ACCESS_KEY` enables the Stremio SDK config flow:

- `/` redirects to `/configure`
- `/configure` asks for the key and generates the private install URL
- invalid or missing keys are rejected on stream requests
- the install URL is `https://<hostname>/<encoded-config>/manifest.json`

Generate a key with:

```bash
openssl rand -hex 32
```

Do not commit it. Leave `ADDON_ACCESS_KEY` empty only in development, or when
you intentionally set `ALLOW_UNAUTHENTICATED=true` for a public deployment.

To rotate the key:

1. Change `ADDON_ACCESS_KEY` in `.env`.
2. Redeploy/restart the container.
3. Open `/configure` and generate a new install link.
4. Replace the addon in Stremio. Old install URLs stop working immediately.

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
5. Wait for `http://127.0.0.1:7777/manifest.json`.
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

The tunnel ingress should point at loopback:

```yaml
ingress:
  - hostname: stremiohttpaddon.memory-lane-app.com
    service: http://127.0.0.1:7777
  - service: http_status:404
```

Reload it after editing:

```bash
sudo systemctl restart cloudflared
```

Test from the VPS:

```bash
curl -fsS http://127.0.0.1:7777/manifest.json
curl -fsS https://<hostname>/manifest.json
```

With `ADDON_ACCESS_KEY` enabled, open:

```text
https://<hostname>/configure
```

Enter the key and install from the generated link. Do not install the root
`manifest.json` directly in key mode.

If `cloudflared` runs in Docker instead of on the host, use host networking or
point it at the host gateway so `127.0.0.1:7777` resolves correctly.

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

## DNS cache after changing the tunnel hostname

If the VPS can fetch the public manifest but the browser or Stremio says
`Failed to fetch: Load failed`, the local machine may have a cached NXDOMAIN
from before the tunnel DNS record existed.

Verify the public endpoint independently of the system resolver:

```bash
curl -sS --doh-url https://cloudflare-dns.com/dns-query \
  -o /dev/null -w '%{http_code} %{remote_ip}\n' \
  https://<hostname>/manifest.json
```

If that returns `200`, flush macOS DNS and restart the browser/Stremio:

```bash
sudo dscacheutil -flushcache
sudo killall -HUP mDNSResponder
```

Chrome also keeps its own host cache at `chrome://net-internals/#dns`; use
**Clear host cache** there if needed.

## Common failures

| Symptom | Check |
|---|---|
| `env file .env not found` | Create `.env` on the VPS before running Ansible |
| Container exits at startup | Set `HLS_PROXY_SECRET` and `ADDON_ACCESS_KEY` (32+ chars) or intentionally set `ALLOW_UNAUTHENTICATED=true` |
| Manifest 502 through tunnel | `docker compose ps`; `curl http://127.0.0.1:7777/manifest.json` on the VPS |
| `Failed to fetch: Load failed` in Stremio | Flush local DNS/browser cache; verify the tunnel host and forwarded proto |
| Invalid addon key | Check `ADDON_ACCESS_KEY`; open `/configure` and regenerate the install URL |
| Proxy URLs 403 after redeploy | `HLS_PROXY_SECRET` changed; make it stable |
| ShowBox returns no streams | `FEBBOX_UI_COOKIE` expired or absent |
| MovieBox CDN 429 | `MOVIEBOX_XFF` region/header setting |
| Build runs out of disk | `docker builder prune --filter until=168h`; check `docker system df` |
| Cache lost on redeploy | Confirm named volumes exist; do not use `down -v` |

## Security notes

- Port `7777` is published on `127.0.0.1` only. Do not change it to `0.0.0.0`
  or `[::]`.
- Do not add a router port-forward for 7777.
- Cloudflare Tunnel is the only public entry point.
- Set `ADDON_ACCESS_KEY` before exposing a tunnel route. The generated install
  URL is a capability URL and should be treated like a password.
- The key appears in the URL path by design; keep request logs redacted and do
  not put the install URL in screenshots or public tickets.
- Treat `.env` and FebBox cookies as credentials.
- If a token was ever committed or pushed, rotate it.
- Keep `TRUST_PROXY=1` in Compose so rate limits and `req.ip` use the
  cloudflared client address rather than the Docker bridge gateway.
- The addon sends `nosniff`, frame protection, `Referrer-Policy: no-referrer`,
  and a CSP in report-only mode. CSP becomes enforcing after the frontend
  rewrite; do not treat report-only as a complete control yet.
- Auth failures, API calls, manifests, streams, and the HLS proxy are
  rate-limited. A `429` under abuse is expected; do not disable limits to work
  around a client issue.
- Signed proxy URLs expire after 24 hours by default. Keep
  `HLS_PROXY_SECRET` stable across restarts.
- Consider Cloudflare Access only if Stremio can still reach the addon; Access
  challenges can break non-browser clients.
