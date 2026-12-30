# Quickstart: zero to first reply

Nine steps, in order. Each step says what to do and what you should see
when it worked.

## 1. Create the bot in BotFather

- Open BotFather in Telegram and send `/newbot`.
- Save the bot token it gives you.
- Note your numeric Telegram user ID (for example via @userinfobot).

**Expected result:** a token like `123456:ABC...`.

> Never commit the token. It goes in a Worker secret in step 5.

## 2. Create the Cloudflare Queue and D1 database

- Create a Queue named `telegram-assistant-inbox`.
- Create a D1 database named `telegram-assistant-state`.
- Note your account ID, queue ID, D1 ID, and workers.dev subdomain.

**Expected result:** both resources exist in your Cloudflare account and
you have their IDs ready for the config file.

## 3. Create your config file

Copy the example config and lock down its permissions:

```bash
export BOT_HOME="$HOME/telegram-assistant"   # any private dir outside the repo
mkdir -p "$BOT_HOME"
cp config.example.json "$BOT_HOME/config.json"
cp src/client/client.py src/client/ingest.py src/client/deploy.py src/client/usage_snapshot.py "$BOT_HOME/"
cp src/worker/build_worker.py "$BOT_HOME/"
chmod 600 "$BOT_HOME/config.json"
```

- All scripts expect this flat layout: `config.json`, `client.py`,
  `ingest.py`, `deploy.py`, `build_worker.py` and the generated
  `worker.js` together in `$BOT_HOME`. The local queue is always
  `$BOT_HOME/telegram-queue`. If the scripts instead live in a
  `cloudflare/` subdirectory of the bot home (the skill layout), ingest
  still writes the queue to the bot home, never to
  `cloudflare/telegram-queue`; a `BOT_HOME` pointing at the `cloudflare`
  directory is corrected to its parent with a loud warning, and any other
  queue-path mismatch with the processor's expected path is warned about
  on stderr and in ingest's JSON result (`warnings`).

- The file is git-ignored, so it stays on your machine only.
- Fill in every `CHANGE_ME` / `YOUR_` value. Build and deploy refuse
  placeholder values with a clear error.
- Owner IDs must be your real numeric Telegram IDs — `0` denies everyone.
- Generate a long random webhook path, webhook secret, and pull secret.

**Expected result:** no placeholder values remain in `config.json`.

## 4. Build the Worker

```bash
python3 "$BOT_HOME/build_worker.py"
node --check "$BOT_HOME/worker.js"
```

**Expected result:** the build prints a JSON summary with your Worker URL,
and the syntax check passes silently.

## 5. Deploy the Worker

Deploy with the deploy script:

```bash
python3 "$BOT_HOME/deploy.py"
```

- The reference path uses the Muse Cloudflare connector.
- See `wrangler.example.toml` for the equivalent bindings if you deploy
  with Wrangler instead.
- Set the Worker secret `TELEGRAM_BOT_TOKEN` to the token from step 1.

**Expected result:** the Worker is live at your workers.dev URL with the
bot token stored as a secret, not in code.

## 6. Register the webhook

- Call Telegram's `setWebhook` with:
  - URL: your `webhook_url` from the config
  - `secret_token`: your webhook secret
  - `allowed_updates`: the list in [configuration.md](configuration.md)
- Verify with `getWebhookInfo`.

**Expected result:** `pending_update_count` drains to zero.

## 7. Start the processor side

Run the ingest long-poll under your Muse hook or scheduler:

```bash
python3 "$BOT_HOME/ingest.py" --wait 55
```

- Use `templates/processor-template.md` as the task instructions.
- Verify the Worker health endpoint:

```bash
curl https://<your-worker>.workers.dev/health
```

**Expected result:** `/health` returns ok, and ingest is waiting for tasks.

## 8. Test the bot

Send the bot a message from the owner account.

**Expected result:**

- An instant status notification with the task title.
- A draft subtask while the task is processing.
- The final reply, then the notification is removed.

Then check the two guardrails:

- Send a message from a non-owner account.

  **Expected result:** silence or denial — never a task.

- Send a steering note while a task is running.

  **Expected result:** a 👀 reaction only, no new notification.

## 9. Optional extras

- `/dashboard` — text dashboard with usage and status.
- `/app` — private mini-app dashboard.
- Channel posting — make the bot a channel admin first.
- Voice messages — transcribed by Workers AI.

---

**Something failed?** See [troubleshooting.md](troubleshooting.md).

**Teardown:** delete the webhook, Worker, Queue, and D1 database, then
revoke the bot token in BotFather.
