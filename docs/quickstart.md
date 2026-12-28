# Quickstart: zero to first reply

1. BotFather: `/newbot`, save the token. Note your numeric Telegram user ID (e.g. via @userinfobot). Expected: token like `123456:ABC...` (never commit it).
2. Cloudflare: create Queue `telegram-assistant-inbox`, D1 `telegram-assistant-state`; note account ID, queue ID, D1 ID, workers.dev subdomain.
3. Copy `config.example.json` to `src/worker/config.json` (git-ignored, chmod 600). Fill every CHANGE_ME/YOUR_ value; owner ids must be your real numeric IDs (0 denies everyone). Generate long random webhook path/secret and pull secret.
4. Build: `python3 src/worker/build_worker.py` then `node --check src/worker/worker.js`. Expected: JSON summary with your worker URL.
5. Deploy with `src/client/deploy.py` (reference path uses the Muse Cloudflare connector; see wrangler.example.toml for the equivalent bindings). Set Worker secret `TELEGRAM_BOT_TOKEN`.
6. Register webhook: `setWebhook` to `webhook_url` with `secret_token` = webhook_secret and the allowed_updates listed in docs/configuration.md. Verify with `getWebhookInfo` (pending_update_count should drain).
7. Start the processor side: run ingest long-poll (`src/client/ingest.py --wait 55`) under your Muse hook/scheduler, with `templates/processor-template.md` as the task instructions. Verify `/health` on the worker returns ok.
8. Test: send the bot a message from the owner account. Expected: instant status notification with task title, draft subtask while processing, final reply, notification removed. Send from a non-owner account: expected silence/denial. Send a steering note mid-task: expected 👀 reaction only, no new notification.
9. Optional: `/dashboard`, `/app` miniapp, channel posting (make bot channel admin first), voice messages.

Failures: see docs/troubleshooting.md. Teardown: delete webhook, Worker, Queue, D1, and revoke the bot token in BotFather.
