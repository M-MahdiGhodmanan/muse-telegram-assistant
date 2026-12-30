#!/usr/bin/env python3
import json, os, subprocess, sys
# Config resolution: BOT_HOME wins when it actually holds config.json;
# otherwise fall back to the script directory (skill layout keeps config
# next to the scripts under <bot-home>/cloudflare/) with a loud warning
# instead of crashing or silently reading the wrong installation.
_SCRIPT_DIR=os.path.dirname(os.path.abspath(__file__))
_env_home=os.environ.get('BOT_HOME','').strip()
BASE=os.path.abspath(os.path.expanduser(_env_home)) if _env_home else _SCRIPT_DIR
if not os.path.exists(os.path.join(BASE,'config.json')) and os.path.exists(os.path.join(_SCRIPT_DIR,'config.json')):
    print('WARNING: no config.json under BOT_HOME (%s); using the config next to client.py (%s). Check BOT_HOME.'%(BASE,_SCRIPT_DIR),file=sys.stderr)
    BASE=_SCRIPT_DIR
CFG=json.load(open(os.path.join(BASE,'config.json')))
def call(path,method='GET',body=None,headers=None,timeout=15):
    # Every curl-config value is JSON-escaped: quotes/newlines in config
    # values (e.g. the pull secret) can never break out of their line.
    lines=['url = '+json.dumps(CFG["worker_url"]+path),'request = '+json.dumps(method),'silent','show-error',f'max-time = {int(timeout)}','header = '+json.dumps('content-type: application/json'),'write-out = '+json.dumps('\n%{http_code}')]
    for k,v in (headers or {}).items(): lines.append('header = '+json.dumps(f'{k}: {v}'))
    if body is not None: lines.append('data = '+json.dumps(json.dumps(body)))
    r=subprocess.run(['curl','--config','-'],input='\n'.join(lines),text=True,capture_output=True,timeout=timeout+10)
    if r.returncode: raise RuntimeError(r.stderr.strip() or 'curl failed')
    text,code=r.stdout.rsplit('\n',1)
    return int(code),json.loads(text) if text else {}
def muse(path,method='POST',body=None,timeout=15):
    return call(path,method,body if body is not None else {},{'authorization':'Bearer '+CFG['pull_secret']},timeout=timeout)
def show(result): print(json.dumps(result[1],ensure_ascii=False))
if __name__=='__main__':
    cmd=sys.argv[1] if len(sys.argv)>1 else 'stats'
    if cmd in ('draft-flag','miniapp-flag','widget-flag','ai-flag','parallel-flag','steer-flag','router-flag'): show(muse('/muse/'+cmd,body={'enabled':sys.argv[2] in ('1','on','true')}))
    elif cmd=='stats': print(json.dumps(muse('/muse/stats','GET')[1],ensure_ascii=False))
    elif cmd=='pull': print(json.dumps(muse('/muse/pull')[1],ensure_ascii=False))
    elif cmd=='ack': print(json.dumps(muse('/muse/ack',body={'update_id':int(sys.argv[2]),'lease_token':sys.argv[3]})[1],ensure_ascii=False))
    elif cmd=='stage':
        # stage <update_id> <current> <detail...> [--subtask <text...>]
        args=sys.argv[4:]
        subtask=None
        if '--subtask' in args:
            i=args.index('--subtask'); subtask=' '.join(args[i+1:]); args=args[:i]
        body={'update_id':int(sys.argv[2]),'current':int(sys.argv[3]),'detail':' '.join(args)}
        if subtask: body['subtask']=subtask
        print(json.dumps(muse('/muse/stage',body=body)[1],ensure_ascii=False))
    elif cmd=='finalize':
        flags=sys.argv[3:]
        print(json.dumps(muse('/muse/finalize',body={'update_id':int(sys.argv[2]),'text':sys.stdin.read(),'parse_mode':'RICH' if '--rich' in flags else ('HTML' if '--html' in flags else None),'quick':'--no-quick' not in flags})[1],ensure_ascii=False))
    elif cmd=='reminder-create':
        # reminder-create <due_iso_with_offset> <reminder|channel_post> <text...>
        from datetime import datetime
        due=int(datetime.fromisoformat(sys.argv[2]).timestamp()*1000)
        print(json.dumps(muse('/muse/reminder',body={'action':'create','due_at':due,'kind':sys.argv[3],'text':' '.join(sys.argv[4:])})[1],ensure_ascii=False))
    elif cmd=='reminder-list': print(json.dumps(muse('/muse/reminder',body={'action':'list'})[1],ensure_ascii=False))
    elif cmd=='reminder-cancel': print(json.dumps(muse('/muse/reminder',body={'action':'cancel','id':int(sys.argv[2])})[1],ensure_ascii=False))
    elif cmd=='reminder-edit':
        # reminder-edit <id> <due_iso_with_offset|-> [text...]
        from datetime import datetime
        body={'action':'edit','id':int(sys.argv[2])}
        if sys.argv[3]!='-': body['due_at']=int(datetime.fromisoformat(sys.argv[3]).timestamp()*1000)
        if len(sys.argv)>4: body['text']=' '.join(sys.argv[4:])
        print(json.dumps(muse('/muse/reminder',body=body)[1],ensure_ascii=False))
    elif cmd=='reminders-run': print(json.dumps(muse('/muse/reminders-run')[1],ensure_ascii=False))
    elif cmd=='checklist-create':
        # checklist-create <title> <item1,item2,...>
        items=[x.strip() for x in ' '.join(sys.argv[3:]).split(',') if x.strip()]
        print(json.dumps(muse('/muse/checklist',body={'action':'create','title':sys.argv[2],'items':items})[1],ensure_ascii=False))
    elif cmd=='checklist-list': print(json.dumps(muse('/muse/checklist',body={'action':'list'})[1],ensure_ascii=False))
    elif cmd=='checklist-toggle': print(json.dumps(muse('/muse/checklist',body={'action':'toggle','id':int(sys.argv[2]),'index':int(sys.argv[3])})[1],ensure_ascii=False))
    elif cmd=='checklist-delete': print(json.dumps(muse('/muse/checklist',body={'action':'delete','id':int(sys.argv[2])})[1],ensure_ascii=False))
    elif cmd=='topics': print(json.dumps(muse('/muse/topics',body={'action':sys.argv[2] if len(sys.argv)>2 else 'ensure','keep':[int(x) for x in sys.argv[3:]]})[1],ensure_ascii=False))
    elif cmd=='delete-status': print(json.dumps(muse('/muse/delete-status',body={'update_id':int(sys.argv[2])})[1],ensure_ascii=False))
    elif cmd=='context': print(json.dumps(muse('/muse/context',body={'update_id':int(sys.argv[2])})[1],ensure_ascii=False))
    elif cmd=='summary': print(json.dumps(muse('/muse/summary',body={'update_id':int(sys.argv[2]),'title':' '.join(sys.argv[3:])})[1],ensure_ascii=False))
    elif cmd=='draft': print(json.dumps(muse('/muse/draft',body={'update_id':int(sys.argv[2]),'text':sys.stdin.read()})[1],ensure_ascii=False))
    elif cmd=='subtask': print(json.dumps(muse('/muse/draft',body={'update_id':int(sys.argv[2]),'text':' '.join(sys.argv[3:])})[1],ensure_ascii=False))
    elif cmd=='task-state': print(json.dumps(muse('/muse/task-state',body={'update_id':int(sys.argv[2])})[1],ensure_ascii=False))
    elif cmd=='miniapp-menu': print(json.dumps(muse('/muse/miniapp-menu')[1],ensure_ascii=False))
    elif cmd=='dashboard': print(json.dumps(muse('/muse/dashboard')[1],ensure_ascii=False))
    elif cmd=='ai-test': print(json.dumps(muse('/muse/ai-test',body={'kind':sys.argv[2] if len(sys.argv)>2 else 'title','text':' '.join(sys.argv[3:])},timeout=60)[1],ensure_ascii=False))
    elif cmd=='sessions': print(json.dumps(muse('/muse/sessions')[1],ensure_ascii=False))
    elif cmd=='steer':
        # Two-step ack: print the notes first, then ack exactly the ids
        # received, so a lost response never marks a note seen unseen.
        result=muse('/muse/steer',body={'update_id':int(sys.argv[2])})[1]
        print(json.dumps(result,ensure_ascii=False),flush=True)
        ids=[s['update_id'] for s in result.get('steers',[])]
        if ids: muse('/muse/steer',body={'update_id':int(sys.argv[2]),'ack_ids':ids})
    elif cmd=='steer-repair': print(json.dumps(muse('/muse/steer-repair')[1],ensure_ascii=False))
    elif cmd=='worker-memory-list': print(json.dumps(muse('/muse/worker-memory',body={'action':'list'})[1],ensure_ascii=False))
    elif cmd=='worker-memory-set': print(json.dumps(muse('/muse/worker-memory',body={'action':'set','category':sys.argv[2],'key':sys.argv[3],'value':' '.join(sys.argv[4:])})[1],ensure_ascii=False))
    elif cmd=='worker-memory-delete': print(json.dumps(muse('/muse/worker-memory',body={'action':'delete','key':sys.argv[2]})[1],ensure_ascii=False))
    elif cmd=='control': print(json.dumps(muse('/muse/control',body={'update_id':int(sys.argv[2])})[1],ensure_ascii=False))
    else: print('usage: stats|pull|ack <id> <lease>|stage <id> <1-7> [detail]|summary <id> <short clean English title, no trailing ellipsis>|subtask <id> <short subtask text, no trailing ellipsis>|draft <id> (text on stdin)|draft-flag on|off|finalize <id> [--html|--rich] [--no-quick] (text on stdin)|delete-status <id>|context <id>|control <id>|reminder-create <due_iso> <reminder|channel_post> <text>|reminder-list|reminder-cancel <id>|reminder-edit <id> <due_iso|-> [text]|reminders-run|checklist-create <title> <items,comma>|checklist-list|checklist-toggle <id> <index>|checklist-delete <id>|topics [ensure|list]|dashboard|ai-flag on|off|ai-test title|summary|translate [text]|parallel-flag on|off|miniapp-flag on|off|miniapp-menu|steer-flag on|off|sessions|steer <id>|steer-repair|router-flag on|off (experimental worker router; off by default)|worker-memory-list|worker-memory-set <category> <key> <value>|worker-memory-delete <key>')
