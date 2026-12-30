# Muse Telegram Assistant

[English](README.md) | [فارسی](README.fa.md)

A private, owner-only Telegram assistant bot powered by Muse and Cloudflare Workers: it receives the owner's message, shows a live six-stage status notification, hands the task to the Muse queue, and returns the result in the same chat. It supports mid-task steering notes, instant task titles via Workers AI, voice-to-text transcription, quick summary and translation via reply commands, an experimental Worker-AI router (Clef 2 routing, GPT-OSS 120B answers) behind a feature flag, reminders, checklists, channel posting with confirmation, a text dashboard, a private mini-app, and a bilingual Persian/English menu and dashboard UI with a language toggle (English by default).

> Architecture in one line: a Cloudflare Worker (webhook + Queue + D1) receives updates, shows a live status notification, and hands tasks to a Muse processor through a 55-second long-poll queue. Workers AI provides instant titles, voice transcription, summary and translation (no image generation). Widgets and parallel thread sessions ship in code behind OFF flags. Full quickstart: [docs/quickstart.md](docs/quickstart.md).

## Installation

This project is designed to be installed **with your own AI agent**: you give the agent this repository, and it walks you through the whole setup — creating accounts, collecting tokens, configuring, deploying, and testing. The steps only you can do are marked **You**; everything else is done by **your agent**.

### 1. What you need before starting

Have these ready, or be ready to create them during setup:

| What | Where you get it | Who does it |
| --- | --- | --- |
| Telegram account | Your phone / Telegram app | **You** |
| Bot token | Chat with [@BotFather](https://t.me/BotFather), send `/newbot`, follow the prompts | **You** create it, then hand the token to your agent securely |
| Your numeric Telegram user ID | Ask a bot such as @userinfobot, or your agent can help you find it | **You** |
| Cloudflare account (free plan is enough) | [dash.cloudflare.com](https://dash.cloudflare.com) sign-up; provides Workers, Queue, D1, and Workers AI | **You** create the account and approve logins |
| Cloudflare account ID and `workers.dev` subdomain | Shown in your Cloudflare dashboard after sign-up | Your agent reads them with you |
| An AI agent that can run code and tools (e.g. Muse) | This agent becomes the bot's processor and answers your tasks | **You** provide access; the agent does the work |
| Python 3.11+ and Node.js | Installed locally, used by the build and deploy scripts | Your agent checks and guides you |
| Optional: a Telegram channel where your bot is admin | Only needed for channel posting | **You** |

Secrets generated during setup (your agent creates them; never commit them to git):

- A long random webhook path and webhook secret
- A pull secret for the processor queue
- Your filled-in `config.json` (git-ignored) and the bot token stored as a Worker secret

### 2. Install with your AI agent

#### Step 1 — Give your agent this repository

Send your agent the link to this repo and ask it to install the bot for you. Tell it to read this README, [docs/quickstart.md](docs/quickstart.md), [docs/configuration.md](docs/configuration.md), and the skill guide in [skill/SKILL.md](skill/SKILL.md) before starting.

#### Step 2 — Check the prerequisites together

Your agent goes through the checklist above with you and confirms what you already have and what still needs to be created.

#### Step 3 — Create the accounts (guided)

Your agent guides you step by step:

1. **You** create the bot in @BotFather and copy the bot token.

2. **You** create the Cloudflare account and approve any login prompts.

3. Your agent creates the Queue and D1 database and notes the account ID, queue ID, D1 ID, and subdomain.

#### Step 4 — Hand over tokens and IDs securely

**You** give your agent the bot token and your numeric Telegram user ID through a secure channel (never paste tokens in public issues or commits). Your agent generates the webhook and pull secrets and fills in the git-ignored `config.json` from `config.example.json`, in a flat private `$BOT_HOME` directory where `config.json`, `client.py`, `ingest.py`, `deploy.py`, `build_worker.py` and the generated `worker.js` live together (see the quickstart).

#### Step 5 — Build and deploy

Your agent builds the Worker, deploys it to Cloudflare, stores the bot token as a Worker secret, and registers the Telegram webhook.

#### Step 6 — Start the processor

Your agent starts the ingest long-poll and wires itself (or your processor) up using [templates/processor-template.md](templates/processor-template.md).

#### Step 7 — Test together

1. **You** send the bot a message from your own account — expect an instant status notification, a draft subtask while it works, and the final reply.

2. **You** (or a second account) send a message as a non-owner — expect silence/denial.

3. **You** send a steering note mid-task — expect only a 👀 reaction, no new notification.

If anything fails, your agent follows [docs/troubleshooting.md](docs/troubleshooting.md) with you.

### 3. Manual installation

No AI agent? Follow the same steps yourself in [docs/quickstart.md](docs/quickstart.md) — it goes from zero to first reply in 9 numbered steps.

> **For AI agents:** your entry points are [skill/SKILL.md](skill/SKILL.md) (complete build skill), [docs/quickstart.md](docs/quickstart.md), [docs/configuration.md](docs/configuration.md), and [docs/integration-contract.md](docs/integration-contract.md) if you are implementing your own processor instead of using Muse. Walk the user through account creation, collect tokens securely, never commit secrets, and verify with the owner / non-owner / steering tests before declaring the install done.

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
