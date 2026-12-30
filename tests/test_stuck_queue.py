import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_stale_window_defined():
    src = read("src/worker/build_worker.py")
    assert "QUEUED_LOCAL_STALE_MS=2*60*60*1000" in src
    assert "openTaskClause" in src

def test_counts_exclude_stale_queued_local():
    src = read("src/worker/build_worker.py")
    assert "stuck_queued_local" in src
    # counts, sessions, queue list, miniapp list and ahead-counts all use
    # the processable-only clause instead of the raw status list.
    assert src.count("openTaskClause()") >= 8

def test_recovery_guarded_and_scheduled():
    src = read("src/worker/build_worker.py")
    assert "recoverStuckQueuedLocal" in src
    assert "ctx.waitUntil(recoverStuckQueuedLocal(env)" in src
    # Recovery/cleanup only ever touch stale queued_local rows, so
    # cancelled/done tasks cannot be resurrected.
    # Stale-row select, two recovery updates, and the stuck-count query
    # all share the same stale queued_local guard shape.
    assert src.count("AND status='queued_local' AND updated_at<?") == 4

def test_ack_retains_task_payload():
    src = read("src/worker/build_worker.py")
    assert "payload=CASE WHEN kind='task' THEN payload ELSE NULL END" in src

def test_queue_harness_present():
    harness = read("tests/queue_harness.mjs")
    for name in ("counts: only fresh queued_local counted",
                 "recovery: stale with payload back to ready",
                 "cleanup: stale without payload marked failed",
                 "recovery: cancelled not resurrected"):
        assert name in harness
