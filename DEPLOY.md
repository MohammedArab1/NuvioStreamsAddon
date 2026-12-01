# Deployment

Docker Compose deployment for the addon, plus the Ansible flow used by the
`home-vps` host.

## Architecture

```text
TV / Stremio device
  -> http://10.0.0.251:7777
  -> nuvio-streams-addon container
```

The container publishes port 7777 only on the VPS private LAN address
(`ADDON_BIND_IP=10.0.0.251`), not on `0.0.0.0`. That keeps it reachable by the TV
without also publishing it on the host's public IPv6 addresses.

Cloudflare Tunnel is **not** part of the private-network path. If you keep the
tunnel route, the addon is public again.

## Prerequisites

On the VPS:

- Docker Engine with the Compose plugin
- the TV/Stremio device on the same `10.0.0.0/24` network as the VPS
- the repository checked out at `/home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon`
- a production `.env` at the repository root
- optional: a Cloudflare Tunnel only if you intentionally want remote access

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
ADDON_BIND_IP=10.0.0.251
ADDON_PORT=7777
TMDB_API_KEY=...
FEBBOX_UI_COOKIE=eyJ...
HLS_PROXY_SECRET=<long-random-string>
ADDON_ACCESS_KEY=<openssl rand -hex 32>
MOVIEBOX_XFF=49.36.83.1
```

`ADDON_ACCESS_KEY` enables the Stremio SDK config flow. When set:

- `/` redirects to `/configure`
- `/configure` asks for the key and generates the private install URL
- invalid or missing keys are rejected on stream requests
- the install URL is `http://10.0.0.251:7777/<encoded-config>/manifest.json`

Generate a key with:

```bash
openssl rand -hex 32
```

Do not commit it. Leave `ADDON_ACCESS_KEY` empty only when you intentionally
want an unauthenticated addon.

To rotate the key:

1. Change `ADDON_ACCESS_KEY` in `.env`.
2. Redeploy/restart the container.
3. Open `/configure` and generate a new install link.
4. Replace the addon in Stremio. Old install URLs stop working immediately.

The Ansible playbook automatically sets `ADDON_BIND_IP` from `ansible_host`
(`10.0.0.251` in `inventory.yaml`), so you normally do not need to edit it on the
VPS manually.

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
3. Set `ADDON_BIND_IP` from the inventory host (`10.0.0.251`).
4. Bring down the current compose project and remove local images.
5. Rebuild and start the compose project.
6. Wait for `/manifest.json` on the LAN address.
7. Prune Docker build cache older than one week.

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

### Test from the LAN

On the VPS:

```bash
curl -fsS http://10.0.0.251:7777/manifest.json
```

On the TV or another device on `10.0.0.0/24`, open:

```text
http://10.0.0.251:7777/manifest.json
```

If `ADDON_ACCESS_KEY` is set, open the configuration page first:

```text
http://10.0.0.251:7777/configure
```

Enter the key there and use the generated install link. Do not install the root
`manifest.json` directly in key mode; it is intentionally not installable until
configured.

Without a key, install with:

```text
stremio://10.0.0.251:7777/manifest.json
```

If the TV cannot reach it, check that the TV is on the same VLAN/subnet and that
the VPS firewall allows TCP 7777 from the LAN. Do not forward port 7777 on the
router.

## Optional Cloudflare Tunnel (public mode)

Private-network mode does **not** use the tunnel. If the route is still enabled,
the addon is public regardless of the LAN binding. Set `ADDON_ACCESS_KEY` before
exposing a tunnel route.

To keep a tunnel intentionally, point it at the LAN address:

```yaml
ingress:
  - hostname: nuvio.example.com
    service: http://10.0.0.251:7777
  - service: http_status:404
```

If `cloudflared` runs in Docker instead of on the host, put it on the host
network or point it at the host gateway.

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

## DNS cache after adding a tunnel hostname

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
| Manifest 502 through tunnel | `docker compose ps`; `curl http://10.0.0.251:7777/manifest.json` on the VPS |
| TV cannot reach the LAN URL | Check `ADDON_BIND_IP`, subnet/VLAN isolation, and firewall access to TCP 7777 from `10.0.0.0/24` |
| `Failed to fetch: Load failed` in Stremio | For LAN mode, check the IP and firewall. For an optional tunnel, flush local DNS and restart the browser/Stremio. |
| Proxy URLs 403 after redeploy | `HLS_PROXY_SECRET` changed; make it stable |
| ShowBox returns no streams | `FEBBOX_UI_COOKIE` expired or absent |
| MovieBox CDN 429 | `MOVIEBOX_XFF` region/header setting |
| Build runs out of disk | `docker builder prune --filter until=168h`; check `docker system df` |
| Cache lost on redeploy | Confirm named volumes exist; do not use `down -v` |

## Security notes

- Bind port `7777` to the private LAN address (`10.0.0.251`), not `0.0.0.0`.
  This host has public IPv6 addresses, and `0.0.0.0`/`[::]` would publish the
  addon beyond the LAN.
- Do not add a router port-forward for 7777.
- If the host firewall is enabled, allow TCP 7777 only from the trusted LAN
  subnet (`10.0.0.0/24`).
- Remove the `stremiohttpaddon`/Nuvio ingress from Cloudflare Tunnel for
  private-network mode. A live tunnel route makes the addon public again.
- Treat `.env` and FebBox cookies as credentials.
- If a token was ever committed or pushed, rotate it.
- If guest devices share the LAN or you expose the addon remotely, set
  `ADDON_ACCESS_KEY`. The generated install URL is a capability URL and should
  be treated like a password.
- The key appears in the URL path by design; keep request logs redacted and do
  not put the install URL in screenshots or public tickets.
- Consider Cloudflare Access only if Stremio can still reach the addon; Access
  challenges can break non-browser clients.
