import os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def read(rel): return open(os.path.join(ROOT, rel), encoding="utf-8").read()

def _ui_keys(src, start_marker, end_marker):
    block = src[src.index(start_marker):src.index(end_marker)]
    return set(re.findall(r"^ ([a-z_]+):", block, re.M))

def test_ui_string_sets_have_same_keys():
    src = read("src/worker/build_worker.py")
    en = _ui_keys(src, "\nen:{\n", "\nfa:{\n")
    fa = _ui_keys(src, "\nfa:{\n", "\n}};")
    assert en and en == fa, (sorted(en - fa), sorted(fa - en))
    assert "pipeline" in en

def test_language_persistence_and_default():
    src = read("src/worker/build_worker.py")
    assert 'getSetting(env,"ui_language")' in src
    assert 'const normLang=v=>v==="fa"?"fa":"en";' in src  # English default
    assert 'setSetting(env,"ui_language",language)' in src  # miniapp toggle
    assert 'setSetting(env,"ui_language",langCb[1])' in src  # menu toggle

def test_dashboard_toggle_and_rtl():
    src = read("src/worker/build_worker.py")
    assert 'id="lang-toggle"' in src
    assert 'action==="set-language"' in src
    assert 'curLang==="fa"?"rtl":"ltr"' in src

def test_language_harness_present():
    harness = read("tests/language_harness.mjs")
    for name in ("default: home in English",
                 "toggle: persisted in settings",
                 "miniapp: set-language en ok",
                 "miniapp html: RTL switching"):
        assert name in harness
