import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_cancel_processing_marks_cancelled_immediately():
    src = read("src/worker/build_worker.py")
    assert "status='cancelled',payload=NULL,stage_detail=?" in src
    assert "status IN ('processing','processing_local')" in src

def test_finalize_refuses_cancelled():
    src = read("src/worker/build_worker.py")
    assert src.count('status==="cancelled")return {ok:true,finalized:false,cancelled:true') == 2
    # A cancellation landing mid-send is not overwritten by markDone.
    assert "final_via=?,updated_at=? WHERE update_id=? AND status<>'cancelled'" in src

def test_queued_cancel_notice_sent_before_marking():
    src = read("src/worker/build_worker.py")
    notice = src.index('finalizeStatus(env,id,"🛑 <b>Task cancelled</b>"')
    mark = src.index("status='cancelled',payload=NULL,updated_at=? WHERE update_id=?\").bind(Date.now(),id)")
    assert notice < mark

def test_no_resurrection_paths():
    src = read("src/worker/build_worker.py")
    # ack requires the task to still be processing.
    assert "AND status='processing'\").bind(Date.now(),body.update_id" in src
    # Stage reports cannot move a done/cancelled task back to processing.
    assert "WHERE update_id=? AND status NOT IN ('done','cancelled')\").bind(current,detail" in src
    # Cancelling a done/cancelled task is a no-op.
    assert 'row.status==="done"||row.status==="cancelled")return;' in src

def test_cancel_harness_present():
    harness = read("tests/cancel_harness.mjs")
    for name in ("processing: status cancelled",
                 "processing: finalize sent nothing",
                 "queued: notice sent",
                 "ack: cannot resurrect cancelled",
                 "duplicate cancel: exactly one notice"):
        assert name in harness
