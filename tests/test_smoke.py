import json, os, re
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT,rel),encoding="utf-8").read()
def test_config_example_placeholders():
    cfg=json.load(open(os.path.join(ROOT,"config.example.json")))
    assert cfg["owner_user_id"]==0 and "CHANGE_ME" in cfg["webhook_secret"]
def test_worker_generated_banner_and_flags():
    js=read("src/worker/worker.js")
    assert js.startswith("// GENERATED")
    assert "can_stop" in js
def test_no_token_patterns():
    for base,_,files in os.walk(ROOT):
        if ".git" in base: continue
        for f in files:
            t=open(os.path.join(base,f),encoding="utf-8",errors="ignore").read()
            assert not re.search(r"bot\d{6,}:[A-Za-z0-9_-]{20,}",t), f

def test_queue_binding_name():
    js=read("src/worker/worker.js")
    assert "env.INBOX_QUEUE" in js and "env.QUEUE" not in js
    assert 'binding = "INBOX_QUEUE"' in read("wrangler.example.toml")
def test_finalize_idempotent_and_placeholder_refusal():
    js=read("src/worker/worker.js")
    assert "duplicate:true" in js and "final_text" in js
    assert "Refusing to build" in read("src/worker/build_worker.py")
    assert "Refusing to deploy" in read("src/client/deploy.py")
def test_flag_defaults_match_docs():
    src=read("src/worker/build_worker.py")
    assert 'settingFlagDefaultOn(env,"steer_enabled")' in src
    assert 'settingFlagDefaultOn(env,"miniapp_enabled")' in src
    assert 'settingFlag(env,"parallel_enabled")' in src
def test_no_personal_agent_name():
    # Public template must use the generic agent name, not a personal one.
    personal="Lyd"+"ia"
    for base,_,files in os.walk(ROOT):
        if ".git" in base or "__pycache__" in base: continue
        for f in files:
            if f=="test_smoke.py" or f.endswith(".pyc"): continue
            t=open(os.path.join(base,f),encoding="utf-8",errors="ignore").read()
            assert personal not in t, os.path.join(base,f)
    assert "Hello! I am Muse" in read("src/worker/worker.js")
