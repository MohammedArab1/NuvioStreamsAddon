# Nuvio provider canary

A self-contained playback canary for the Nuvio Streams addon. It lives in
[`canary/`](../canary/), has its own Compose file and Ansible playbook, and
talks to the addon only over HTTP. It does not import the addon's provider code.

The canary:

1. Calls the addon's `/stream/...` endpoint for configured provider cases.
2. Selects that provider's streams and rejects 4KHDHub placeholder entries.
3. Runs `ffprobe` and decodes the first seconds with `ffmpeg`.
4. Seeks a few seconds and decodes again when the duration allows it.
5. Appends results to a local JSONL history.
6. Derives provider state from each run's results and the previous state.
7. Publishes a redacted report to the `canary-reports` branch.

## Why JSONL instead of SQLite?

The app intentionally has no npm dependencies. `events.jsonl` and
`incidents.jsonl` are enough for this volume and are easy to inspect, copy, and
back up. The report publisher only reads derived state, so swapping in SQLite
later would not change the report contract.

## State model

- `healthy` — every configured case passed.
- `degraded` — at least one case passed and at least one failed, or a
  rate-limited/timeout-only run.
- `broken` — every case failed for two consecutive runs.
- `blocked` — every failure is classified as blocked (Cloudflare/geo/CAPTCHA).
  The canary never attempts a bypass.
- `unknown` — no usable playback result (for example, a missing DASH demuxer).

`failureStreak` only advances on all-failure runs. A single transient 429 or
timeout will not immediately mark a provider broken.

## Configuration

Copy [`canary/.env.example`](../canary/.env.example) to `canary/.env` and fill in:

- `CANARY_ADDON_URL` — default `http://127.0.0.1:7777`.
- `ADDON_ACCESS_KEY` — the addon's access key.
- `CANARY_GITHUB_REPOSITORY` and `CANARY_GITHUB_TOKEN` — report publishing.
- `CANARY_REPORT_BRANCH` — default `canary-reports`.
- `CANARY_UID` and `CANARY_GID` — run the container as the user that owns
  `canary/data/`. Set them to the output of `id -u` and `id -g`. The Ansible
  playbook fills them automatically on the VPS.

The GitHub token should be a fine-grained token with `contents:write` on the
repository. The canary pushes only to the report branch, but a separate report
repository would give stronger isolation.

Keep `CANARY_ADDON_URL` on loopback (`127.0.0.1` or `localhost`). The canary
sends `X-Canary-Origin` with the same origin so the addon builds proxy URLs for
the loopback path even when `PUBLIC_BASE_URL` points at the public tunnel. That
keeps playback checks independent of Cloudflare. The header is only honored
with a valid addon key and a loopback origin.

[`canary/cases.json`](../canary/cases.json) is the source of test cases. Add or
remove providers and titles there. Keep the `label`/`aliases` aligned with the
addon's provider label so the canary can pick the right stream from the addon
response.

## Run locally

The app needs `node` 22+, `ffmpeg`, and `ffprobe`. A local ffmpeg build may not
include the DASH demuxer; the Alpine image used by Compose does.

```bash
cd canary
cp .env.example .env
node --env-file=.env src/index.js --list
node --env-file=.env src/index.js --provider akwam
node --env-file=.env src/index.js
```

Use `--no-publish` to write the local report without pushing.

## Tests

From the repository root, `npm test` includes the canary tests. From `canary/`,
run `npm test` to run only the canary tests.

## Run in Docker

```bash
cd canary
cp .env.example .env
mkdir -p data
docker compose build
docker compose run --rm canary
```

For a single-provider smoke test, include the Node command explicitly:

```bash
docker compose run --rm canary node src/index.js \
  --provider akwam --case inception --no-publish
```

Arguments after the service name replace the image command. Without
`node src/index.js`, the Node entrypoint sees only `--provider` and fails with
`node: bad option: --provider`.

`docker compose run` does not rebuild the image automatically. After pulling
new canary code, run `docker compose build` before the next run. You can verify
the image contains the current publisher with:

```bash
docker run --rm --entrypoint sh nuvio-canary:local \
  -c 'grep -n "nuvio-canary-auth" /app/src/publish.js'
```

If your UID/GID are not `1000`, set `CANARY_UID` and `CANARY_GID` in `.env` to
the output of `id -u` and `id -g` before running. The container must run as the
owner of `data/` because it drops all capabilities.

Compose bind-mounts `./data` to `/app/data`, so raw state/history is visible on
the host and easy to back up. The Compose service uses `network_mode: host` on
Linux so it can reach the addon at `127.0.0.1:7777` without exposing the addon
publicly. On macOS, host networking does not provide the same loopback behavior;
run the canary with Node locally or set `CANARY_ADDON_URL` to a reachable host.

The image installs Alpine `ffmpeg`, which includes the DASH demuxer, and `git`
for report publishing.

## Permissions and sudo

Run Compose as your normal user if that user is in the `docker` group. `sudo`
only elevates that one command; it does not make your shell root.

The canary container drops all capabilities (`cap_drop: ALL`). That means its
root user does **not** have `CAP_DAC_OVERRIDE` and cannot write into a
user-owned `data/` directory with normal `0755` permissions. This is why
chowning `data/` to your user is not enough by itself: the container must run as
the same UID/GID that owns `data/`.

Set `CANARY_UID` and `CANARY_GID` in `canary/.env` to your user. From `canary/`:

```bash
mkdir -p data
sudo chown -R "$USER":$(id -gn) .env data
grep -vE '^CANARY_(UID|GID)=' .env > .env.tmp
printf 'CANARY_UID=%s\nCANARY_GID=%s\n' "$(id -u)" "$(id -g)" >> .env.tmp
mv .env.tmp .env
chmod 600 .env
```

Then run `docker compose` without `sudo`. The Ansible playbook fills the same
UID/GID values and sets `.env`/`data/` ownership to the SSH user.

## Report branch

Reports are written to the orphan branch `canary-reports`:

```text
README.md
latest.json
REPORT.md
incidents.jsonl
```

On your workstation:

```bash
git fetch origin canary-reports
git show FETCH_HEAD:REPORT.md
```

The branch is report-only; it is not deployed and does not trigger the addon's
CI/deploy workflow. The publisher commits when the provider state/case
signature changes or on the first run of a new UTC day, whichever comes first.
`CANARY_PUBLISH_ALWAYS=true` and `--force-publish` are explicit overrides.

## Manual AI workflow

1. Fetch the report branch.
2. Give the AI `REPORT.md`, `latest.json`, and the main addon checkout.
3. Ask it to ignore `blocked` providers and prioritize `broken`/`degraded`.
4. Patch only the provider module, adapter, registry notes, and tests.
5. Run `npm test` and the provider harness.
6. Open a PR; do not push to master.

The report contains no signed stream URLs, cookies, access keys, or query
parameters. Error messages and URLs are redacted before they reach the report.

## Scheduling and Ansible

[`canary/ansible/playbook.yaml`](../canary/ansible/playbook.yaml) pulls the
latest commit, builds the image, and installs a systemd timer on `home-vps`.
The repository checkout path is `canary_root` (default
`/home/mohammed-arab/Desktop/Programming/NuvioStreamsAddon`); adjust it if
needed. For the full addon-then-canary deployment sequence, see the
[Ansible runbook](DEPLOY.md#ansible-runbook).

```bash
ansible-playbook -i inventory.yaml canary/ansible/playbook.yaml
```

The timer runs daily at 04:15 with a randomized delay and `Persistent=true`.
The canary service is a one-shot `docker compose run --rm canary`, so it is
independent of the addon container lifecycle. The service uses `flock` to avoid
overlapping runs if you also trigger it manually.

The canary is not a long-running container. Between runs, `docker container ls`
will normally show nothing for it because `--rm` removes the one-shot
container. Check the timer and service instead:

```bash
systemctl list-timers nuvio-canary.timer
systemctl status nuvio-canary.timer
journalctl -u nuvio-canary.service --since today
```

To run it immediately without waiting for 04:15:

```bash
sudo systemctl start nuvio-canary.service
journalctl -u nuvio-canary.service -f
```

## Limitations

- Cloudflare/CAPTCHA gates are not bypassed. Known blocked providers are kept
  out of `canary/cases.json`; a monitored provider that starts returning no
  streams is reported as `no_streams` and then `degraded`/`broken`, not as a
  verified Cloudflare diagnosis.
- The addon swallows most provider errors, so a no-stream result may be a
  provider issue, a title-coverage issue, or an addon configuration issue. The
  report records the case and the evidence it has.
- DASH playback requires an ffmpeg build with the DASH demuxer. The Alpine
  image has it; a local ffmpeg without it will mark DASH cases `unknown`.
- `canary/data/` and `canary/.env` are gitignored and must never be committed.
