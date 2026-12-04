# Documentation

This folder is the single entry point for project documentation. The root
[README](../README.md) is intentionally a short overview.

## Start here

| Guide | What it covers |
|---|---|
| [Self-hosting](SELF_HOSTING.md) | Local install, configuration, cookies, proxies, troubleshooting |
| [Deployment](DEPLOY.md) | Docker Compose, Ansible runbook, Cloudflare Tunnel, VPS operations |
| [Canary](CANARY.md) | Real playback health checks, report branch, systemd timer |

## Providers

| Guide | What it covers |
|---|---|
| [Provider status](PROVIDERS.md) | Current working/blocked providers, verification workflow, definition of done |
| [Provider candidates](PROVIDER_CANDIDATES.md) | **Next providers to implement**, P1/P2/P3 priorities, source manifests, Arabic reference collections, porting checklist |

Use [PROVIDER_CANDIDATES.md](PROVIDER_CANDIDATES.md) when choosing what to add
next. It records where the candidate names came from and which source lists to
re-check before starting a port.

## Development and planning

| Guide | What it covers |
|---|---|
| [Architecture](ARCHITECTURE.md) | Request/provider flow, request context, proxies, security invariants |
| [Work queue](TODO.md) | Current state, remaining tasks, deployment and provider workstreams |
| [Refactor plan](REFACTOR_PLAN.md) | Phased refactor plan and completed phases |

## Project

- [Root README](../README.md)
- [License](../LICENSE)
- [Environment example](../.env.example)
