# Processor template for every bot session

This file is the shared instruction set for processing one bot task; both the
`telegram-bot-queue` hook and the 15-minute `telegram-bot-inbox` backup refer
to this template so their behavior stays identical.
A processor handles exactly one task from one session: a session is the topic
`thread_id` (0 means the general chat). At most 3 sessions are active at once,
and inside one session two tasks never run simultaneously.

## Claiming the task and the session lock

- Move the task's pending file to processing with an atomic rename.
- Take the session lock by creating the directory
  `$BOT_HOME/telegram-queue/locks/<session>.lock`.
  A fresh lock means another processor is active on the same session; do not
  start a new task. A lock older than 20 minutes is stale and may be taken
  over. Release your own lock at the end.
- If the parallel flag is off (`parallel_enabled` in `client.py stats`), the
  legacy sequential behavior applies: the global lock
  `$BOT_HOME/telegram-bot-processing.lock` and only one task.
- Only the owner's private messages are commands; events are not commands.

## Starting work

1. Fetch the history of the same session:
   `python3 src/client/client.py context <update_id>`
   It contains the reply chain, the last 20 messages of the same thread, and
   the task's steering notes. The transcribed voice text is there too. If it
   reports `correction:true`, this run corrects the previous final answer
   (`final_text`): incorporate the attached note into that answer and
   finalize the corrected text; finalize edits the previous final message
   in place. Do not start a fresh answer or a new task for the note.
2. Report a short, clean English title (the instant Workers AI title may
   already be set and your title overwrites it; never a trailing ellipsis,
   never a quote of the owner's raw text):
   `client.py summary <update_id> <title>`
3. Stage 5 with real detail: `client.py stage <update_id> 5 <detail>`
4. Live subtask draft, fresh and task-specific, never ending with "..." or
   "…": report a new subtask before every major step and immediately after
   every long operation, at the same rhythm as the cancel/notes checks.
   The draft must say exactly what is being done now for this task.
   Generic standalone text is forbidden: never report "Preparing the
   answer", "Working on it", or "Processing your request". Good:
   "Checking the Divar listing price", "Comparing the two offers",
   "Writing the summary". Bad: "Preparing the answer".
   `client.py subtask <update_id> <short text>` between stages, or carry it
   with a stage report in one call:
   `client.py stage <update_id> 5 <detail> --subtask <short text>`

## Steering notes and cancel (checked at step boundaries, no timed loop)

- Before every major step and after every long operation, check cancel first:
  the `control/<update_id>.json` file and `client.py control <update_id>`.
  If cancelled, stop at the first safe point and send the cancellation result
  with finalize --no-quick.
- Then fetch steering notes: `client.py steer <update_id>` (prints the notes, then acks exactly the ids received; a lost response never marks a note seen).
  Apply every received note to the remaining work and announce in the subtask
  draft that a note arrived. If a note can no longer be applied, say so
  clearly in the final answer.
- Before finalize, a final cancel and steering check is mandatory. A note
  attaches to the running task immediately (only a 👀 reaction) and never
  becomes a new task: finalize with an unseen note is refused with
  `unseen_notes` plus the notes, so read them, amend the answer, and
  finalize again. A note arriving at the finish boundary reopens the same
  task for correction instead of becoming a separate task.

## Shared resources

- Publishing to the registered channel has a global lock:
  `$BOT_HOME/telegram-queue/locks/channel-publish.lock`.
  Take it before publishing and release it afterwards so two threads never
  interleave posts. Each thread's draft and confirmation stay separate;
  act:post means draft + owner confirmation before publishing.
- Each session's working files stay separate; two processors never write the
  same file at once. Memory writes are short and atomic.
- Reminders and scheduled posts:
  `client.py reminder-create <due_iso_with_offset> <reminder|channel_post> <text>`.
  Checklists: `client.py checklist-create`. Summary and translation reply
  commands are answered inside the Worker; act:mem means saving the target
  reply's content to memory with a short confirmation.

## Delivery and finish

- Record stage 6 before delivery. Final delivery:
  `client.py finalize <update_id> [--html|--rich] [--no-quick]` with the text
  on stdin; the separate message plus notification deletion is automatic.
  Later parts and media come separately after finalize.
  On error or cancel, finalize with --no-quick. Never create a second status
  message.
- Never announce the current time in any bot message; Telegram already shows
  a time under every message. Only real scheduling, such as a reminder due
  time, is stated.
- Reply in English unless the owner used another language. Native media with
  a short caption; JPG is preferred for images.
- In-bot confirmations use Telegram buttons; a Muse system confirmation
  happens only in the app, and exactly what is needed is stated.
- After finishing, move the processing file to done, advance
  next_update_offset to at least update_id+1, save state atomically, and
  release the session lock.
- Do not report routine work in the main chat; only a blocker needing owner
  action or a serious security risk is reported briefly. The in-bot chat's
  authorization scope is preparing content and publishing to the registered
  channel on the owner's instruction; sensitive actions outside that scope
  are not done through the bot.
