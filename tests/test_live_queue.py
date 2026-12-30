import os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_medal_has_no_unrotated_gold_rectangle():
    # Regression: an unrotated gold square was drawn over the open-tasks
    # rosette in the mini app; only the rotated cobalt rectangle remains.
    for rel in ("src/worker/build_worker.py", "src/worker/worker.js"):
        src = read(rel)
        medal = src[src.index("function medal("):src.index("function stages(")]
        assert "var(--gold)" not in medal, rel
        assert 'transform="rotate(45 50 50)"' in medal, rel
        assert "var(--cobalt)" in medal, rel

def test_miniapp_ahead_count_computed_live():
    # Regression: miniapp showed the stale baked-in stage_detail count
    # ("12 task(s) ahead") instead of the live queue position.
    src = read("src/worker/build_worker.py")
    state = src[src.index("async function miniappState"):src.index("async function setMiniappMenuButton")]
    assert "all.slice(0,i)" in state  # position in the open-tasks list
    assert "isQueueDetail(r.stage_detail)?queueDetailText(lang,ahead,parallel)" in state
    assert "detail:r.stage_detail" not in state  # stored text never shown raw

def test_queue_ahead_strings_bilingual():
    src = read("src/worker/build_worker.py")
    assert 'queue_ahead:"In queue; {n} task(s) ahead"' in src
    assert 'queue_ahead:"در صف؛ {n} تسک جلوتر است"' in src
    assert "queue_ahead_thread" in src

def test_status_notification_recomputes_live():
    # Regression: renderStatus showed the stale stored ahead count.
    src = read("src/worker/build_worker.py")
    render = src[src.index("async function renderStatus"):src.index("async function finalizeStatus")]
    assert "liveDetail(env,id,row.thread_id,row.stage_detail" in render
    assert "statusViewText(row.task_title" in render and "detail,!!row.details_expanded" in render

def test_writers_never_store_ahead_count():
    # stage_detail is written once; baking the count in made it stale.
    worker = read("src/worker/build_worker.py")
    ingest = read("src/client/ingest.py")
    assert "${ahead} task(s) ahead" not in worker
    assert "str(ahead)+' task(s) ahead'" not in ingest
    assert 'parallel?"In this thread queue":"In queue"' in worker

def test_live_queue_harness_present():
    harness = read("tests/live_queue_harness.mjs")
    for name in ("miniapp: stale detail shows live count 1",
                 "status: stale detail rendered with live count",
                 "queue page: live counts, no stale 12"):
        assert name in harness
