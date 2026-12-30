# Troubleshooting
- No reply, no notification: check getWebhookInfo, worker /health, owner id in config (0 denies all), secret_token match.
- Notification stuck at queue stage: processor/ingest offline; check long-poll process and local queue. If task files appear under `cloudflare/telegram-queue`, the queue path was wrong: the processor reads `$BOT_HOME/telegram-queue`; ingest now corrects/warns about this (see quickstart).
- Send button turns into stop: draft can_stop must stay false.
- Send button unusable while a task runs: an empty draft occupies it; the worker never sends an empty draft, only real subtask text.
- Title missing: Workers AI budget/timeout; notification still sends, title may arrive via queue job.
- Voice not transcribed: size/duration caps (12MB/15min) or AI budget; raw voice is forwarded to the processor instead.
- Channel post fails: bot must be channel admin with post permission; confirmation required before publish.
- Miniapp 401: initData signature/owner/freshness; open it from the bot menu button, not a copied link.
- Widget send rejected: expected while Telegram blocks widgets; keep widget flag off.
