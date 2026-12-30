import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_clef_decides_gpt_writes():
    js = read("src/worker/worker.js")
    assert '"@cf/cloudflare/clef-2"' in js
    assert '"@cf/openai/gpt-oss-120b"' in js
    # Answer text comes from choices, never from a response field.
    assert "choices?.[0]?.message?.content" in js
    # Clef choice question with the three routes.
    assert 'type:"choice"' in js
    for route in ("simple:", "ambiguous:", "agent:"):
        assert route in js

def test_confidence_tiers_and_label():
    js = read("src/worker/worker.js")
    assert 'decision.choice==="agent"||decision.confidence<0.6' in js
    assert "confidence<=0.85" in js
    assert "worker generated · " in js
    assert "routeragent:" in js

def test_router_flag_default_off_and_isolation_gates():
    src = read("src/worker/build_worker.py")
    assert 'settingFlag(env,"worker_router_enabled")' in src
    # Every router entry point is gated so flag off restores baseline.
    assert "if(!await routerEnabled(env))return false;" in src
    assert "routerAgent&&await routerEnabled(env)" in src
    assert "routerOn?routerBypassMatch(rawText):null" in src
    assert "helpText(await routerEnabled(env),lang)" in src
    assert '"/muse/router-flag":"worker_router_enabled"' in src
    assert "router-flag" in read("src/client/client.py")

def test_worker_memory_generalized_schema():
    js = read("src/worker/worker.js")
    for category in ("identity", "personality", "tone", "style",
                     "bot_features", "routing_guidance"):
        assert '"%s"' % category in js
    assert "forbidden_category" in js
    assert "/muse/worker-memory" in js
    assert "worker-memory-set" in read("src/client/client.py")
    # Repository ships worker memory empty: no seeded entries in code.
    assert "INSERT INTO worker_memory" in js  # only via the endpoint action
    assert js.count("INSERT INTO worker_memory") == 1

def test_no_hardcoded_personal_identity_or_timezone():
    for base, _, files in os.walk(ROOT):
        if ".git" in base or "__pycache__" in base:
            continue
        for f in files:
            if f.endswith(".pyc") or f == "test_router.py":
                continue
            t = open(os.path.join(base, f), encoding="utf-8", errors="ignore").read()
            assert "Asia/Tehran" not in t, os.path.join(base, f)
    assert 'const TIME_ZONE="UTC"' in read("src/worker/worker.js")
    assert '"timezone": "UTC"' in read("config.example.json")

def test_escalation_original_only_and_retention():
    js = read("src/worker/worker.js")
    assert "now+7*86400000" in js
    assert "router_escalated" in js
    assert "DELETE FROM router_tasks WHERE expires_at<?" in js

def test_docs_describe_experimental_flag_and_checklist():
    features = read("docs/features.md")
    assert "experimental feature flag" in features
    assert "exact baseline behavior" in features
    assert "Live test checklist (6 questions)" in features
    assert "default OFF" in features
    assert "router-flag on" in features
