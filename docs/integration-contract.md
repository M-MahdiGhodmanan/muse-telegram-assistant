# Muse integration contract
The Worker is agent-agnostic; the processor side must implement:
- Pull: POST /muse/pull {wait_ms<=55000} with pull secret; returns pending tasks/events or empty after wait. One long-poll serves all sessions; idle sessions send nothing.
- Ack/ingest: mark queued_local after writing the local queue; events complete immediately.
- Context: client.py context <update_id> returns reply chain + recent messages + steering notes.
- Subtask/title: client.py subtask|summary <update_id> <text> (draft text never ends with ellipsis; draft can_stop=false so the send button stays usable).
- Steering: client.py steer <update_id> before major steps and before finalize; unseen notes become the next task, never lost.
- Finalize/cancel: deliver final reply (rich or plain), delete status notification, mark done; cancel closes attached notes.
- Replace Muse: any runtime implementing pull/context/subtask/steer/finalize with the same semantics works; templates/processor-template.md is the reference instruction set. Echo/mock mode: reply with the task text to verify plumbing without an agent.
