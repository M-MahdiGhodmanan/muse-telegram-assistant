# Contributing

- Issues and PRs are welcome in English. All repository text, including bot UI strings and reply commands, is English.
- Never paste bot tokens, webhook secrets, raw logs, chat/user/channel IDs, or private messages in issues or PRs. Redact first.
- `src/worker/worker.js` is generated. Edit `src/worker/build_worker.py`, rebuild, and commit both together.
- Before a PR: `python3 -m py_compile src/worker/build_worker.py src/client/*.py src/telegram/telegram.py`, rebuild worker and confirm no unexpected diff, `node --check src/worker/worker.js`, run `python3 -m pytest tests/ -q` if pytest is available.
- Behavior changes need docs updates (features matrix) and a note on flag defaults.
- Retained-but-off code (widgets, parallel sessions): do not enable by default; security-review changes as if live.
