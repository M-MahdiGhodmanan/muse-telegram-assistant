# Requirements
- Telegram account + bot from @BotFather (token). Optional channel where the bot is admin with post permission.
- Cloudflare account: Workers, Queues, D1, Workers AI. Free tiers cover personal use at the time of writing (Workers 100k requests/day; Workers AI 10k Neurons/day, resets 00:00 UTC, fails closed when exhausted on free plan). Verify current limits before relying on them.
- Muse access with a processor that can run the local queue client (see integration-contract.md). Without Muse, use the echo/mock processor in tests to verify Telegram+Cloudflare only.
- Python 3.11+, Node.js for `node --check` only. No pip dependencies for the shipped scripts.
- Always-on host for the ingest/processor side (the Muse environment in the reference deployment); if it sleeps, tasks queue in D1 and resume, status stays at the queue stage.
- Costs: personal scale fits free tiers; Muse usage is the main variable cost. Budget guards: Workers AI soft caps in code, dashboard usage counters (self-counted estimate, not Cloudflare billing).
