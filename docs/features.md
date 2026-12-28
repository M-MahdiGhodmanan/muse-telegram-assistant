# Features
| Feature | Default | Supported | Notes |
|---|---|---|---|
| Owner-only chat + status notification + draft (can_stop=false) | on | yes | single notification per session; steering note = 👀 only |
| Instant Workers AI task title | on | yes | before first notification; no request-summary section |
| Voice transcription (Whisper), summary, translate | on | yes | reply commands "summarize" / "translate"; NO image generation |
| Reply commands "post to channel" / "save" / "copy" | on | yes | no glass buttons under replies |
| Reminders, scheduled channel posts, checklists | on | yes | cron every minute; channel post needs admin + confirmation |
| Text dashboard + private miniapp | on | yes | self-counted Cloudflare usage estimate; no current-time announcements |
| Widgets | OFF | experimental | code retained; Telegram production rejected widget sends at last test |
| Parallel thread sessions | OFF | experimental | code retained behind parallel_enabled; single-session is the supported default |
| Skill (skill/SKILL.md) | n/a | yes | single-session build guide; intentionally excludes miniapp/parallel implementation |
