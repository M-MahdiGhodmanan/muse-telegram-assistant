# Muse Telegram Assistant

[English](README.md) | [فارسی](README.fa.md)

A private, owner-only Telegram assistant bot powered by Muse and Cloudflare Workers: it receives the owner's message, shows a live six-stage status notification, hands the task to the Muse queue, and returns the result in the same chat. It supports mid-task steering notes, instant task titles via Workers AI, voice-to-text transcription, quick summary and translation via reply commands, reminders, checklists, channel posting with confirmation, a text dashboard, and a private mini-app.

> Architecture in one line: a Cloudflare Worker (webhook + Queue + D1) receives updates, shows a live status notification, and hands tasks to a Muse processor through a 55-second long-poll queue. Workers AI provides instant titles, voice transcription, summary and translation (no image generation). Widgets and parallel thread sessions ship in code behind OFF flags. Full quickstart: [docs/quickstart.md](docs/quickstart.md).

## Quickstart

1. Requirements and costs: [docs/requirements.md](docs/requirements.md)

2. Zero to first reply: [docs/quickstart.md](docs/quickstart.md)
3. Architecture and the Muse integration contract: [docs/architecture.md](docs/architecture.md) and [docs/integration-contract.md](docs/integration-contract.md)

4. Configuration: [docs/configuration.md](docs/configuration.md) and `config.example.json`

## Layout
- `src/worker/` — Worker builder and generated output (source of truth: `build_worker.py`)
- `src/client/` — queue client, ingest long-poll, deploy, usage snapshot
- `src/telegram/` — Bot API helper
- `templates/` — Muse processor template
- `skill/` — complete build skill for a fresh Muse (single-session, no mini-app)
- `docs/` — full documentation from requirements to operations

## Feature status
The supported/experimental matrix is in [docs/features.md](docs/features.md). Widgets and parallel sessions are in the code but OFF by default.

## Contributing and security
Read [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). Never paste tokens, raw logs, or chat IDs in issues.

License: MIT
