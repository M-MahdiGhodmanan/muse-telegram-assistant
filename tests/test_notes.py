import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_note_never_becomes_new_task_at_finalize():
    # Final note model: an unseen note blocks finalize until the
    # processor amends the answer; it is never converted to a task.
    for rel in ("src/worker/build_worker.py", "src/worker/worker.js"):
        src = read(rel)
        assert "convertUnseenSteers" not in src, rel
        assert '"unseen_notes"' in src, rel
        assert "pendingSteers" in src, rel

def test_boundary_correction_in_place():
    for rel in ("src/worker/build_worker.py", "src/worker/worker.js"):
        src = read(rel)
        assert "CORRECTION_WINDOW_MS=120000" in src, rel
        assert "findCorrectionTarget" in src, rel
        assert "reopenForCorrection" in src, rel
        assert '"correction_edit"' in src, rel
        # Reopen is guarded so cancelled tasks never resurrect.
        assert "status='done' AND final_message_id IS NOT NULL" in src, rel

def test_immediate_attachment_windows():
    src = read("src/worker/build_worker.py")
    target = src[src.index("async function findSteerTarget"):src.index("async function findCorrectionTarget")]
    assert "processing_local" in target and "'processing'" in target
    assert "queued_local' AND current_stage>=4" in target
    steer = src[src.index("async function enqueueSteer"):src.index("async function findSteerTarget")]
    assert "👀" in steer
    assert "renderStatus" not in steer  # only the reaction acknowledges

def test_ingest_correction_not_deduped():
    src = read("src/client/ingest.py")
    assert "correction" in src and "active_existing" in src
    assert "'final_text':item.get('final_text')" in src

def test_docs_describe_final_model():
    for rel in ("docs/operations.md", "docs/integration-contract.md",
                "skill/SKILL.md", "templates/processor-template.md"):
        src = read(rel)
        assert "unseen" in src.lower(), rel
        assert "unseen note at delivery becomes" not in src, rel
        assert "note not seen by finalize time automatically becomes" not in src, rel
    fa = read("docs/fa/integration-contract.md")
    assert "تسک بعدی می‌شود" not in fa

def test_notes_harness_present():
    harness = read("tests/notes_harness.mjs")
    for name in ("attach: only 👀 reactions, no message or notification edit",
                 "finalize: unseen note refuses delivery",
                 "boundary: finalize edits previous final message, sends no new answer",
                 "race: same task reopened for correction, note not converted",
                 "queue: new task: prefix queues, never attaches"):
        assert name in harness
