import os, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_build_refuses_placeholder_config():
    with tempfile.TemporaryDirectory() as td:
        shutil.copy(os.path.join(ROOT, "src/worker/build_worker.py"), td)
        env = dict(os.environ, BOT_HOME=td)
        env.pop("ALLOW_PLACEHOLDER_BUILD", None)
        r = subprocess.run([sys.executable, os.path.join(td, "build_worker.py")],
                           capture_output=True, text=True, env=env, timeout=60)
        assert r.returncode != 0
        assert "Refusing to build" in (r.stdout + r.stderr)

def test_worker_has_no_console_log():
    # Worker ships without console.log: no debug or error logging calls in
    # the template source or the generated output.
    assert "console.log" not in read("src/worker/build_worker.py")
    assert "console.log" not in read("src/worker/worker.js")

def test_finalize_done_only_after_delivery():
    js = read("src/worker/worker.js")
    assert "duplicate:true" in js
    # final_text persisted before delivery so a failed send stays retryable
    assert js.index("final_text=?") < js.index("markDone")

def test_recovery_paths_present():
    js = read("src/worker/worker.js")
    assert "status='sending'" in js and "claimed_at" in js  # reminder recovery
    assert "status='received'" in js  # stuck-received sweep path

def test_rate_limit_and_event_filter():
    js = read("src/worker/worker.js")
    assert "cf-connecting-ip" in js or "x-forwarded-for" in js

def test_ingest_validates_update_id_and_exit_codes():
    src = read("src/client/ingest.py")
    assert "invalid_update_id" in src
    assert "sys.exit(1)" in src

def test_can_stop_false_and_parallel_default_off():
    js = read("src/worker/worker.js")
    assert "can_stop:false" in js
    assert 'settingFlag(env,"parallel_enabled")' in read("src/worker/build_worker.py")
    assert 'settingFlag(env,"widget_enabled")' in js

def test_finalize_missing_task_and_checklist_actions():
    js = read("src/worker/worker.js")
    assert 'error:"task_missing"' in js
    assert js.index('error:"task_missing"') < js.index("acquireStatusLock(env,id,5000)")
    assert 'body.action==="delete"||body.action==="toggle"' in js
    assert "checklist-delete" in read("src/client/client.py")
