#!/usr/bin/env python3
import importlib.util, json, os, sys, tempfile
# Queue-path resolution (bug fix): the script/config directory is NOT always
# the bot home. In the skill layout the client scripts live in
# <bot-home>/cloudflare/ while the processor reads <bot-home>/telegram-queue/;
# deriving the queue from the script directory stranded task files under
# cloudflare/telegram-queue where the processor never looks. Rules:
#   1. BOT_HOME set: it is the bot home (queue = $BOT_HOME/telegram-queue),
#      except a BOT_HOME ending in "cloudflare" is corrected to its parent
#      with a loud warning (that is the script directory, not the home).
#   2. BOT_HOME unset: safe default is the script directory, or its parent
#      when the script directory is named "cloudflare". Never a guessed
#      relative path.
#   3. Validation: if the chosen queue differs from the queue the processor
#      is expected to read (derived from the script location) and that
#      expected queue already exists, warn loudly on stderr and in the
#      JSON result instead of silently writing where nobody reads.
SCRIPT_DIR=os.path.dirname(os.path.abspath(__file__))
WARNINGS=[]
def _warn(msg):
    WARNINGS.append(msg)
    print('WARNING: '+msg,file=sys.stderr)
def _derived_home():
    return os.path.dirname(SCRIPT_DIR) if os.path.basename(SCRIPT_DIR)=='cloudflare' else SCRIPT_DIR
_env_home=os.environ.get('BOT_HOME','').strip()
if _env_home:
    BASE=os.path.abspath(os.path.expanduser(_env_home))
    if os.path.basename(BASE)=='cloudflare':
        _warn('BOT_HOME points at the cloudflare script directory (%s); using its parent as the bot home so the queue matches the processor path.'%BASE)
        BASE=os.path.dirname(BASE)
else:
    BASE=_derived_home()
QUEUE=os.path.join(BASE,'telegram-queue')
_expected_queue=os.path.join(_derived_home(),'telegram-queue')
if os.path.abspath(QUEUE)!=os.path.abspath(_expected_queue) and os.path.isdir(_expected_queue):
    _warn('queue path mismatch: ingest will write to %s but the processor is expected to read %s; check BOT_HOME.'%(QUEUE,_expected_queue))
_client_path=os.path.join(SCRIPT_DIR,'client.py')
if not os.path.exists(_client_path):
    _client_path=os.path.join(BASE,'client.py')
spec=importlib.util.spec_from_file_location('client',_client_path)
client=importlib.util.module_from_spec(spec);spec.loader.exec_module(client)
for d in ['pending','processing','done','events','control']:
    os.makedirs(os.path.join(QUEUE,d),exist_ok=True)
wait_s=0
if '--wait' in sys.argv:
    try: wait_s=max(0,min(55,int(sys.argv[sys.argv.index('--wait')+1])))
    except Exception: wait_s=0
try:
    status,data=client.muse('/muse/pull',body={'wait_ms':wait_s*1000},timeout=wait_s+15)
except Exception as e:
    print(json.dumps({'ok':False,'error':type(e).__name__}));sys.exit(1)
item=data.get('item') if isinstance(data,dict) else None
if not item:
    print(json.dumps({'ok':True,'item':None,'counts':data.get('counts',{}),'queue':QUEUE,'warnings':WARNINGS}));sys.exit(0)
if not isinstance(item.get('update_id'),int) or isinstance(item.get('update_id'),bool) or item['update_id']==0:
    print(json.dumps({'ok':False,'error':'invalid_update_id'}));sys.exit(1)
uid=str(item['update_id'])
kind=item.get('kind') or 'task'
target_dir=os.path.join(QUEUE,'events' if kind=='event' else 'pending')
existing=[os.path.join(QUEUE,d,uid+'.json') for d in ['pending','processing','done','events'] if os.path.exists(os.path.join(QUEUE,d,uid+'.json'))]
# A correction run reuses the delivered task's update_id: its done file
# must not dedupe away the new pending file, or the final-answer
# correction would never reach the processor. An already pending or
# processing file still dedupes.
correction=bool(item.get('correction'))
active_existing=[f for f in existing if os.path.basename(os.path.dirname(f)) in ('pending','processing','events')]
if not existing or (correction and not active_existing):
    record=dict(item.get('payload') or {})
    record['_cloudflare']={'kind':kind,'status_message_id':item.get('status_message_id'),'summary':item.get('summary'),'thread_id':item.get('thread_id'),'session':item.get('session',0),'ingested':True,'correction':correction,'final_text':item.get('final_text'),'final_message_id':item.get('final_message_id')}
    if item.get('status_message_id'): record['status_message_id']=item['status_message_id']
    fd,tmp=tempfile.mkstemp(dir=target_dir,prefix='.'+uid+'-',suffix='.tmp')
    with os.fdopen(fd,'w') as f: json.dump(record,f,ensure_ascii=False);f.flush();os.fsync(f.fileno())
    os.chmod(tmp,0o600);os.replace(tmp,os.path.join(target_dir,uid+'.json'))
ack_ok=True
try:
    client.muse('/muse/ack',body={'update_id':item['update_id'],'lease_token':item['lease_token']})
except Exception:
    ack_ok=False
if kind=='task' and item.get('status_message_id') and not correction:
    try:
        def session_of(path):
            try:
                rec=json.load(open(path))
                return int((rec.get('_cloudflare') or {}).get('session') or (rec.get('message') or {}).get('message_thread_id') or 0)
            except Exception:
                return 0
        my_session=int(item.get('session') or 0)
        processing=[f for f in os.listdir(os.path.join(QUEUE,'processing')) if f.endswith('.json')]
        pending=sorted([f for f in os.listdir(os.path.join(QUEUE,'pending')) if f.endswith('.json') and f[:-5].isdigit()],key=lambda f:int(f[:-5]))
        same_processing=[f for f in processing if session_of(os.path.join(QUEUE,'processing',f))==my_session]
        ahead=sum(1 for f in pending if int(f[:-5])<item['update_id'] and session_of(os.path.join(QUEUE,'pending',f))==my_session)
        # Stage detail shown in the owner's status notification. Stored
        # without the ahead count: displays recompute it live, so a
        # number baked in here would go stale as the queue drains.
        detail='Queued in this thread, waiting for the previous task to finish' if (same_processing or ahead) else 'Reached the Muse queue; Muse is waking up'
        client.muse('/muse/stage',body={'update_id':item['update_id'],'current':4,'detail':detail})
    except Exception:
        pass
print(json.dumps({'ok':True,'ack_ok':ack_ok,'item':{'update_id':item['update_id'],'kind':kind},'counts':data.get('counts',{}),'queue':QUEUE,'warnings':WARNINGS}))
