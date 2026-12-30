import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def test_empty_draft_never_sent():
    # Regression: an empty sendMessageDraft (native "Thinking…") occupied
    # the Telegram send button, blocking new messages mid-task. sendDraft
    # is the only sendMessageDraft caller and must bail out on empty text.
    for rel in ("src/worker/build_worker.py", "src/worker/worker.js"):
        src = read(rel)
        assert src.count('"sendMessageDraft"') == 1, rel
        send = src[src.index("async function sendDraft"):src.index("async function cancelTask")]
        assert "if(!text)return null;" in send, rel
        assert send.index("if(!text)return null;") < send.index('"sendMessageDraft"'), rel
        assert '"thinking"' not in send, rel

def test_draft_feature_stays_default_on():
    # The fix must not disable the draft feature or change its default.
    src = read("src/worker/build_worker.py")
    assert 'const draftEnabled=env=>settingFlagDefaultOn(env,"draft_enabled");' in src

def test_no_empty_thinking_draft_claims():
    # Comments/docs must not claim an empty draft means "Thinking…" anymore.
    for rel in ("src/worker/build_worker.py", "skill/SKILL.md"):
        src = read(rel)
        assert 'empty draft, Telegram' not in src, rel
        assert 'clears it back to Thinking' not in src, rel
        assert 'returning to "Thinking' not in src, rel
        assert 'draft is empty so Telegram' not in src, rel

def test_draft_harness_present():
    harness = read("tests/draft_harness.mjs")
    for name in ("draft: empty text sends no draft",
                 "draft: real subtask text is sent",
                 "draft: clearing subtask sends no empty draft"):
        assert name in harness
