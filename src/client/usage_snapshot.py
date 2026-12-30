#!/usr/bin/env python3
"""Push a Muse usage snapshot to the bot Worker dashboard.

Cloudflare usage is self-counted inside the Worker (cf_counters in D1) since
2026-12-28, per owner request: the backup agent must not call the Cloudflare
API for dashboard data. This script only reads the local subscription-status
CLI and pushes the Muse part; the dashboard renders it with its relative
age. No clock time is shown in the bot.
"""
import json
import os
import re
import subprocess
import sys
import time

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
_env_home = os.environ.get('BOT_HOME', '').strip()
BASE = os.path.abspath(os.path.expanduser(_env_home)) if _env_home else _SCRIPT_DIR
# client.py/config may live next to this script (skill layout) even when
# BOT_HOME points at the bot home; make both importable and let client.py
# resolve the config with its own warning.
for _d in (BASE, _SCRIPT_DIR):
    if _d not in sys.path:
        sys.path.insert(0, _d)
from client import muse  # noqa: E402

STAMP = os.path.join(BASE, 'usage-snapshot.stamp')
THROTTLE_SECS = 25 * 60


def muse_usage():
    out = subprocess.run(['subscription-status', 'status'], text=True,
                         capture_output=True, timeout=30).stdout
    usage = {}
    m = re.search(r'Usage:\s*(\d+)% of free weekly limit', out)
    if m:
        usage['weekly_used_pct'] = int(m.group(1))
    m = re.search(r'Weekly limit resets (.+)', out)
    if m:
        usage['weekly_reset'] = m.group(1).strip()
    m = re.search(r'Additional tokens:\s*(\d+)% used \(([^)]+) left\)', out)
    if m:
        usage['extra_used_pct'] = int(m.group(1))
        usage['extra_left'] = m.group(2).strip()
    return usage


def main():
    force = '--force' in sys.argv
    if not force and os.path.exists(STAMP):
        if time.time() - os.path.getmtime(STAMP) < THROTTLE_SECS:
            print(json.dumps({'ok': True, 'skipped': 'throttled'}))
            return
    snapshot = {
        'taken_at': int(time.time() * 1000),
        'muse': muse_usage(),
    }
    code, resp = muse('/muse/usage-snapshot', body={'snapshot': snapshot})
    if code == 200 and resp.get('ok'):
        open(STAMP, 'w').write(str(snapshot['taken_at']))
    print(json.dumps({'ok': code == 200 and resp.get('ok'),
                      'snapshot': snapshot}, ensure_ascii=False))


if __name__ == '__main__':
    main()
