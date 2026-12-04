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
The playback canary is a separate host-network service; it calls the same
loopback endpoint and never publishes a port.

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

## Ansible runbook

These are the copy-paste commands for deploying the addon and canary to
`home-vps`. Run them from the repository root on the machine that has SSH
access to the VPS. The inventory is [inventory.yaml](../inventory.yaml); the
playbooks use `/home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon` as the
checkout path.

### One-time local prerequisites

```bash
ansible --version
ansible-galaxy collection install community.docker
ansible -i inventory.yaml all -m ping
```

If your SSH user is not `mohammed-arab`, update `inventory.yaml` and the
`app_dir`/`canary_root` paths in the playbooks first.

### One-time VPS files

Clone the repository on the VPS if it is not there yet, then create both
environment files:

```bash
ssh mohammed-arab@10.0.0.251

if [ ! -d /home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon/.git ]; then
  git clone https://github.com/MohammedArab1/NuvioStreamsAddon.git \
    /home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon
fi
cd /home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon

test -f .env || cp .env.example .env
$EDITOR .env
# Set at least PORT, PUBLIC_BASE_URL, TMDB_API_KEY,
# HLS_PROXY_SECRET, ADDON_ACCESS_KEY, and any provider cookies.

test -f canary/.env || cp canary/.env.example canary/.env
mkdir -p canary/data
$EDITOR canary/.env
# Set ADDON_ACCESS_KEY to the same value as the addon,
# keep CANARY_ADDON_URL=http://127.0.0.1:7777, and set
# CANARY_GITHUB_REPOSITORY / CANARY_GITHUB_TOKEN if publishing.
# Set CANARY_PUBLISH=false if you do not want report pushes.

chmod 600 .env canary/.env
exit
```

The addon playbook fails if `app_dir/.env` is missing. The canary playbook
fails if `canary/.env` is missing, and it fills in `CANARY_UID`/`CANARY_GID`
from the SSH user automatically.

### Deploy order

Run the addon first, then the canary:

```bash
# Optional syntax check
ansible-playbook -i inventory.yaml --syntax-check playbook.yaml
ansible-playbook -i inventory.yaml --syntax-check canary/ansible/playbook.yaml

# 1. Deploy/update the addon
ansible-playbook -i inventory.yaml playbook.yaml

# 2. Build the canary image and install/update its daily timer
ansible-playbook -i inventory.yaml canary/ansible/playbook.yaml
```

Add `--ask-become-pass` to either playbook command if the VPS sudo password is
required. The addon playbook pulls the latest commit, rebuilds the Compose
project, waits for `http://127.0.0.1:7777/manifest.json`, and prunes old build
cache. The canary playbook pulls the same commit, rebuilds the canary image, and
installs the `nuvio-canary.timer` systemd timer.

### Verify the deployment

Run these on the VPS:

```bash
curl -fsS http://127.0.0.1:7777/manifest.json | head

systemctl list-timers nuvio-canary.timer
systemctl status nuvio-canary.timer
sudo journalctl -u nuvio-canary.service --since today --no-pager
```

The canary timer runs daily at 04:15 with a 20-minute randomized delay. To run
one pass immediately:

```bash
sudo systemctl start nuvio-canary.service
sudo journalctl -u nuvio-canary.service -f
```

The service is one-shot, so `docker container ls` will normally show no canary
container between runs.

### Read the published report

On your workstation:

```bash
git fetch origin canary-reports
git show FETCH_HEAD:REPORT.md
```

### Update later

If only addon code changed:

```bash
ansible-playbook -i inventory.yaml playbook.yaml
```

If canary code or `canary/cases.json` changed, rerun the canary playbook:

```bash
ansible-playbook -i inventory.yaml canary/ansible/playbook.yaml
```

If both changed, run both in the order shown above. The canary calls the addon
over loopback, so it does not need a rebuild when only an addon provider
changes; rebuilding the canary is only necessary when canary code, cases, or
its image dependencies change.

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

## Canary deployment

The playback canary is a separate app in `canary/`. It has its own Compose
file and Ansible playbook/timer, so it can be updated independently of the
addon. It uses host networking to reach the loopback-bound addon and does not
publish a port. See [CANARY.md](CANARY.md) for the canary state model, report
branch, and manual checks.

First-time setup on the VPS:

```bash
cd /home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon
cp canary/.env.example canary/.env
mkdir -p canary/data
# Set ADDON_ACCESS_KEY and CANARY_GITHUB_REPOSITORY/CANARY_GITHUB_TOKEN.
$EDITOR canary/.env
```

The canary playbook pulls the latest commit, sets `.env` and `data/` ownership
to the SSH user, fills `CANARY_UID`/`CANARY_GID` from that user, and rebuilds
the image. If you run Compose manually before the playbook, set those two
values to the output of `id -u` and `id -g`. If you created `.env` with `sudo`,
rerun the playbook or `chown` it before running Compose as your normal user.

Keep `CANARY_ADDON_URL=http://127.0.0.1:7777`. The canary sends
`X-Canary-Origin: http://127.0.0.1:7777`, so proxy playback stays on loopback
even when the addon has `PUBLIC_BASE_URL` set.

Build and run one canary pass:

```bash
cd canary
docker compose build
docker compose run --rm canary node src/index.js --provider akwam --case inception --no-publish
docker compose run --rm canary
```

Passing provider/case arguments after the service name replaces the image
command, so include `node src/index.js` for one-off smoke tests. The bare
`docker compose run --rm canary` uses the image command and runs the full suite.

`docker compose run` does not rebuild the image automatically. After pulling
new canary code, run `docker compose build` or rerun the canary playbook. You
can verify the image has the latest publisher with:

```bash
docker run --rm --entrypoint sh nuvio-canary:local \
  -c 'grep -n "nuvio-canary-auth" /app/src/publish.js'
```

If that prints nothing, you are still on an old image. If a push error mentions
`/tmp/nuvio-canary-.../askpass.sh` instead of
`/tmp/nuvio-canary-auth-.../askpass.sh`, rebuild the image.

The first full run writes state and history to `canary/data/` on the host and
publishes the redacted report to the `canary-reports` branch. The publisher
only commits on a state change or the first run of a new UTC day.

Install the daily timer:

```bash
ansible-playbook -i inventory.yaml canary/ansible/playbook.yaml
```

The canary is a one-shot service. No container stays running between runs;
`docker container ls` will normally show nothing for it because `--rm` removes
the container. Check the timer and service instead:

```bash
systemctl list-timers nuvio-canary.timer
systemctl status nuvio-canary.timer
journalctl -u nuvio-canary.service --since today
```

Run it immediately without waiting for 04:15:

```bash
sudo systemctl start nuvio-canary.service
journalctl -u nuvio-canary.service -f
```

The timer runs daily at 04:15 with a 20-minute randomized delay. If you run
Compose manually as your user, make sure `.env` and `data/` are owned by that
user and `CANARY_UID`/`CANARY_GID` match; the Ansible playbook sets this up:

```bash
sudo chown -R "$USER":$(id -gn) canary/.env canary/data
chmod 600 canary/.env
# Set CANARY_UID=id -u and CANARY_GID=id -g in canary/.env.
```

On the Mac, read the report with:

```bash
git fetch origin canary-reports
git show FETCH_HEAD:REPORT.md
```

The report contains no signed stream URLs, cookies, access keys, or query
parameters. Use a fine-grained GitHub token with `contents:write` on the
repository; keep it in `canary/.env` on the VPS, not in Git.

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
- `canary/.env` contains the addon key and the GitHub report token. Keep it mode
  `0600`; the canary Ansible playbook enforces that.
- The canary has no public port. Do not add one; it uses host networking only to
  reach the loopback addon.
- Use a fine-grained GitHub token for the report branch. A separate report
  repository gives stronger isolation.
- If a token was ever committed or pushed, rotate it.
- Keep `TRUST_PROXY=1` in Compose so rate limits and `req.ip` use the
  cloudflared client address rather than the Docker bridge gateway.
- The addon sends `nosniff`, frame protection, `Referrer-Policy: no-referrer`,
  and an enforcing CSP. The public pages use only same-origin CSS/JS.
- Auth failures, API calls, manifests, streams, and the HLS proxy are
  rate-limited. A `429` under abuse is expected; do not disable limits to work
  around a client issue.
- Signed proxy URLs expire after 24 hours by default. Keep
  `HLS_PROXY_SECRET` stable across restarts.
- Consider Cloudflare Access only if Stremio can still reach the addon; Access
  challenges can break non-browser clients.
