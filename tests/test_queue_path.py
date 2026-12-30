import json, os, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

FAKE_CLIENT = """
def muse(path, body=None, timeout=15):
    if path == '/muse/pull':
        return 200, {'item': {'update_id': 42, 'kind': 'task',
                               'payload': {'message': {'text': 'hi'}},
                               'status_message_id': None, 'summary': 'hi',
                               'thread_id': None, 'session': 0,
                               'lease_token': 'lease-42'}, 'counts': {}}
    return 200, {'ok': True}
"""

def _layout(td):
    """Skill layout: scripts under <home>/cloudflare, queue under <home>."""
    home = os.path.join(td, 'hidden_files')
    cf = os.path.join(home, 'cloudflare')
    os.makedirs(cf)
    shutil.copy(os.path.join(ROOT, 'src/client/ingest.py'), os.path.join(cf, 'ingest.py'))
    open(os.path.join(cf, 'client.py'), 'w').write(FAKE_CLIENT)
    return home, cf

def _run_ingest(cf, env_extra):
    env = {k: v for k, v in os.environ.items() if k != 'BOT_HOME'}
    env.update(env_extra)
    return subprocess.run([sys.executable, os.path.join(cf, 'ingest.py')],
                          capture_output=True, text=True, env=env)

def test_ingest_without_bot_home_writes_to_processor_queue():
    with tempfile.TemporaryDirectory() as td:
        home, cf = _layout(td)
        r = _run_ingest(cf, {})
        assert r.returncode == 0, r.stderr
        out = json.loads(r.stdout)
        assert out['queue'] == os.path.join(home, 'telegram-queue')
        assert os.path.exists(os.path.join(home, 'telegram-queue', 'pending', '42.json'))
        assert not os.path.exists(os.path.join(cf, 'telegram-queue'))

def test_ingest_bot_home_pointing_at_cloudflare_is_corrected_with_warning():
    with tempfile.TemporaryDirectory() as td:
        home, cf = _layout(td)
        r = _run_ingest(cf, {'BOT_HOME': cf})
        assert r.returncode == 0, r.stderr
        out = json.loads(r.stdout)
        assert out['queue'] == os.path.join(home, 'telegram-queue')
        assert out['warnings'] and 'cloudflare' in out['warnings'][0]
        assert 'WARNING' in r.stderr
        assert os.path.exists(os.path.join(home, 'telegram-queue', 'pending', '42.json'))

def test_ingest_mismatched_bot_home_warns_loudly():
    with tempfile.TemporaryDirectory() as td:
        home, cf = _layout(td)
        os.makedirs(os.path.join(home, 'telegram-queue', 'pending'))
        other = os.path.join(td, 'elsewhere')
        os.makedirs(other)
        r = _run_ingest(cf, {'BOT_HOME': other})
        assert r.returncode == 0, r.stderr
        out = json.loads(r.stdout)
        assert out['queue'] == os.path.join(other, 'telegram-queue')
        assert any('mismatch' in w for w in out['warnings'])
        assert 'WARNING' in r.stderr and 'mismatch' in r.stderr

def test_client_config_falls_back_to_script_dir_with_warning():
    with tempfile.TemporaryDirectory() as td:
        home, cf = _layout(td)
        shutil.copy(os.path.join(ROOT, 'src/client/client.py'), os.path.join(cf, 'client.py'))
        json.dump({'worker_url': 'https://example.invalid', 'pull_secret': 'x'},
                  open(os.path.join(cf, 'config.json'), 'w'))
        env = dict(os.environ, BOT_HOME=home)  # home has no config.json
        r = subprocess.run([sys.executable, '-c',
                            'import client; print(client.BASE)'],
                           capture_output=True, text=True, env=env, cwd=cf)
        assert r.returncode == 0, r.stderr
        assert r.stdout.strip() == cf
        assert 'WARNING' in r.stderr
