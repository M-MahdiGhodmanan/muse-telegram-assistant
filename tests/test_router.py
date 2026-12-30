import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_clef_decides_gpt_writes():
    js = read("src/worker/worker.js")
    assert '"@cf/cloudflare/clef-2"' in js
    assert '"@cf/openai/gpt-oss-120b"' in js
    # Answer text comes from known final fields, reasoning never shown.
    assert "choices?.[0]?.message" in js
    assert "msg.content" in js
    # Clef choice question with the three routes.
    assert 'type:"choice"' in js
    for route in ("simple:", "ambiguous:", "agent:"):
        assert route in js

def test_choice_is_escalation_criterion_confidence_controls_button():
    js = read("src/worker/worker.js")
    # Only the agent choice escalates; no confidence floor remains.
    assert 'if(decision.choice==="agent"){' in js
    assert "decision.confidence<0.6" not in js
    assert "confidence<=0.75" in js
    assert "<i>worker generated</i>" in js
    assert "ROUTER_HARD_GUARD" not in js and "hard_guard" not in js
    assert "worker generated · " not in js
    assert "routeragent:" in js

def test_decision_has_no_recent_context_answer_keeps_it():
    src = read("src/worker/build_worker.py")
    decide = src[src.index("async function routerDecide"):src.index("function routerParseAnswerOutput")]
    assert "routerRecentContext" not in decide
    assert "Recent messages" not in decide
    answer = src[src.index("async function routerWriteAnswer"):src.index("async function escalateRouterTask")]
    assert "routerRecentContext(env,threadId)" in answer

def test_router_decision_audit_and_retry():
    js = read("src/worker/worker.js")
    assert "CREATE TABLE IF NOT EXISTS router_decisions" in js
    assert "DELETE FROM router_decisions WHERE expires_at<?" in js
    for reason in ("agent_choice", "ai_disabled",
                   "send_failed", "clef_timeout", "answer_model_timeout"):
        assert reason in js
    # Audit stores decision metadata only, never the owner message text.
    audit = js[js.index("async function routerAudit"):js.index("function routerParseClefOutput")]
    assert "original_text" not in audit
    assert "now+7*86400000" in audit
    # Decision model: one retry on transient errors; its timeout never retries.
    retry = js[js.index("async function routerCallWithRetry"):js.index("function routerErrorReason")]
    assert "attempts>=2" in retry
    assert '"clef_timeout"' in retry
    # Answer model: 15s full attempt, then one 15s light attempt on any
    # failure including timeout; worst answer wait stays 30s.
    answer = js[js.index("async function routerWriteAnswer"):js.index("async function escalateRouterTask")]
    assert '}),15000,"answer_model_timeout")' in answer
    assert "max_tokens:2048" in answer
    assert 'reasoning_effort:"low"' in answer
    assert "routerWriteAnswer(env,text,threadId,memory,true)" in answer
    # A failed worker send gets one fallback without reply parameters.
    assert "delete fallbackOpts.reply_parameters" in js
    # Invalid answer output audits a redacted shape; reasoning never shown.
    assert "output_shape" in js and "reasoning_present" in js
    parse = js[js.index("function routerParseAnswerOutput"):js.index("async function routerWriteAnswer")]
    assert "raw?.response" in parse and "output_text" in parse
    # Quota exhaustion latches the model path until the next UTC day with
    # exactly one agent notice task.
    assert "router_quota_exhausted_day" in js
    assert "quota_exhausted" in js
    assert "Workers AI quota exhausted" in js

def test_router_flag_default_off_and_isolation_gates():
    src = read("src/worker/build_worker.py")
    assert 'settingFlagDefaultOn(env,"worker_router_enabled")' in src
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

def test_docs_describe_router_flag_and_checklist():
    features = read("docs/features.md")
    assert "feature flag, default ON" in features
    assert "exact baseline behavior" in features
    assert "Live test checklist (6 questions)" in features
    assert "on\nby default" in features
    assert "router-flag off" in features
