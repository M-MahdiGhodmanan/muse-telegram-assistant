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
