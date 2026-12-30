# Features
| Feature | Default | Supported | Notes |
|---|---|---|---|
| Owner-only chat + status notification + draft (can_stop=false) | on | yes | single notification per session; steering note = 👀 only; draft subtask reported fresh before major steps and after long operations, always task-specific, with a per-task report counter |
| Instant Workers AI task title | on | yes | before first notification; no request-summary section |
| Voice transcription (Whisper), summary, translate | on | yes | reply commands "summarize" / "translate"; NO image generation |
| Reply commands "post to channel" / "save" / "copy" | on | yes | no glass buttons under replies |
| Reminders, scheduled channel posts, checklists | on | yes | cron every minute; channel post needs admin + confirmation |
| Text dashboard + private miniapp | on | yes | self-counted Cloudflare usage estimate; no current-time announcements |
| Bilingual menu/dashboard UI (Persian/English) | English default | yes | language toggle in the dashboard mini app and home menu; choice persists in D1 settings (`ui_language`); Persian renders right-to-left in the mini app |
| Widgets | OFF | experimental | code retained; Telegram production rejected widget sends at last test |
| Parallel thread sessions | OFF | experimental | code retained behind parallel_enabled; single-session is the supported default |
| Worker-AI router | OFF (experimental) | experimental | Clef 2 routing + GPT-OSS 120B answers behind worker_router_enabled; flag off restores exact baseline behavior; see below |
| Skill (skill/SKILL.md) | n/a | yes | single-session build guide; intentionally excludes miniapp/parallel implementation |

## Worker-AI router (experimental feature flag, default OFF)

This feature sits behind the `worker_router_enabled` feature flag so it can
merge as experimental without risking normal bot operation. It is off by
default; enable it explicitly with
`python3 src/client/client.py router-flag on`. Turning the flag off
(`python3 src/client/client.py router-flag off`) fully isolates the feature
and restores exact baseline behavior: no router model calls, no
`worker generated` labels or agent buttons, no rule intents, no `agent:`
bypass, and no reply/button escalation — every message follows the ordinary
task/steering flow. Only the authenticated worker-memory admin endpoint and
two stats fields remain, with no effect on bot operation.

Plain owner text that would otherwise become a task can be answered by the
Worker itself, with as much autonomy as the request allows:

1. **Rule intents** (no model): status, queue, reminders, checklists, cancel
   latest task, and help, recognized from short English or Persian phrases
   and answered from the existing page builders, without the
   `worker generated` label (only model answers carry it).
2. **Clef 2 decides** (`@cf/cloudflare/clef-2`): the sole routing
   decision-maker (simple / ambiguous / agent) and the sole source of the
   confidence percentage. Worker memory enters its state as routing
   guidance. Simple text work — general questions, translation, summarizing
   or rewriting text in the message, simple calculation, short writing, and
   light semi-analytical tasks — stays with the worker.
3. **GPT-OSS 120B writes** (`@cf/openai/gpt-oss-120b`): only the answer
   text, read from `choices`, with no confidence or escalation signal, so
   swapping the answer model cannot change router behavior. Under the answer
   there is only a small `worker generated` label and, in the middle
   band, an agent button.

The model choice is the escalation criterion: `simple` and `ambiguous`
always get a worker answer, and only `agent` escalates. Confidence controls
only the agent button: confidence is the probability the worker can answer versus the agent (simple and ambiguous probabilities summed), up to 0.75 answers with a button, above 0.75 without. The percentage itself is never displayed.
Recent chat messages never enter the routing decision, so the same message
routes the same way regardless of chat history; they remain context for the
answer model only. Every router outcome is audit-logged in the
`router_decisions` table (choice, confidence, outcome, escalation or error
reason, and attempt counts — never the owner message text) with 7-day
retention, so any escalation can be attributed to the agent choice, the
or a model failure. Boundary requests go to the agent through the decision model's criteria, which carry the full boundary list:
tools, files, the agent's private memory, account actions, complex
scheduling, live information, and sensitive topics (medical, legal,
financial, security). The decision model retries once on a transient error or invalid output
(its timeout is never retried). The answer model gets 15 seconds per
attempt: if the first attempt fails for any reason, including timeout,
one light retry follows with no recent-message context, truncated worker
memory, so the worst answer wait stays 30
seconds. Both attempts use low reasoning effort and a 2048 token cap so
internal reasoning cannot starve the final answer. After that it escalates silently. A failed worker send gets one
fallback send without reply parameters before escalating. Invalid answer
output is audit-logged with a redacted shape (content type and length,
reasoning presence and length, finish reason; never any text), and the
final answer text is read from any known final field while reasoning is
never shown. If a model call fails with a quota or rate-limit error, the
model path latches shut until the next UTC day (the daily Cloudflare
reset): plain text escalates straight to the agent without calling the
models, rule intents still answer from the worker, and exactly one
notice task is queued for the agent per exhaustion period. There
is no internal router budget; only Cloudflare limits apply.
Only text goes through the router; voice, photos, and files go straight to
the agent. Messages starting with `agent:`, the Persian equivalent, or
`new task:` bypass the worker. Replying to a worker answer with an explicit
agent request is always available and is the primary route; the original
task is stored for 7 days, escalation happens only once, and the agent
receives only the original task — never the worker-generated answer.

### Generalized worker memory

The repository ships worker memory **empty** and contains no name, identity,
personality, or traits of any particular bot. At setup, the agent installing
a bot writes its own identity into that bot's D1 `worker_memory` table
through the authenticated `/muse/worker-memory` endpoint
(`client.py worker-memory-list|worker-memory-set|worker-memory-delete`), so
each worker inherits its parent agent. Structured categories are `identity`,
`personality`, `tone`, `style`, `bot_features`, and `routing_guidance`, plus
free-form extra categories. Routing guidance feeds Clef; identity, tone, and
style feed the answer model and override the generalized text-quality
defaults (answer only in the user's language and script, no language mixing,
fluent and short, short Telegram paragraphs, each numbered item in its own
separated section, no raw Markdown or HTML). Forbidden categories (private
or sensitive data, financial, medical, legal, security credentials) are
rejected. Worker memory is distinct from the agent's private memory, which
remains a hard boundary, and it never belongs in the repository.

### Live test checklist (6 questions)

After deploying, send these and verify the routing:

1. "What is the capital of France?" — worker answer with the worker-generated label.
2. "What does serendipity mean?" — worker answer with the worker-generated label.
3. "What is 12 x 8?" — worker answer with the worker-generated label.
4. "What is the dollar price today?" — agent task, no worker label.
5. "Check my email" — agent task, no worker label.
6. "What is the best programming language?" — worker answer in the middle
   band with an agent button, or an agent task; never a confident verdict.
