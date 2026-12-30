import base64, gzip, json, os, subprocess, sys
_script_dir=os.path.dirname(os.path.abspath(__file__))
_env_home=os.environ.get('BOT_HOME','').strip()
base=os.path.abspath(os.path.expanduser(_env_home)) if _env_home else _script_dir
if not os.path.exists(os.path.join(base,'config.json')) and os.path.exists(os.path.join(_script_dir,'config.json')):
    print('WARNING: no config.json under BOT_HOME (%s); using the config next to deploy.py (%s). Check BOT_HOME.'%(base,_script_dir),file=sys.stderr)
    base=_script_dir
cfg=json.load(open(os.path.join(base,'config.json')))
def _placeholder_problems(cfg):
    probs=[]
    for k in ('account_id','subdomain','queue_id','d1_id','webhook_path','webhook_secret','pull_secret','bot_username'):
        v=str(cfg.get(k) or '')
        if not v or 'CHANGE_ME' in v or v.startswith('YOUR_') or v in ('your-subdomain','YourBotUsername'):
            probs.append(k)
    if not cfg.get('owner_user_id'): probs.append('owner_user_id')
    if not cfg.get('owner_chat_id'): probs.append('owner_chat_id')
    return probs
_probs=_placeholder_problems(cfg)
if _probs:
    sys.exit('Refusing to deploy: placeholder config values for: '+', '.join(_probs)+'. Fill config.json with real values first.')
worker=open(os.path.join(base,'worker.js')).read()
schema="""
CREATE TABLE IF NOT EXISTS updates (
 update_id INTEGER PRIMARY KEY,
 kind TEXT NOT NULL,
 status TEXT NOT NULL,
 payload TEXT,
 summary TEXT,
 status_message_id INTEGER,
 current_stage INTEGER NOT NULL DEFAULT 3,
 stage_detail TEXT,
 details_expanded INTEGER NOT NULL DEFAULT 0,
 spinner_frame INTEGER NOT NULL DEFAULT 0,
 status_lock_until INTEGER NOT NULL DEFAULT 0,
 status_failures INTEGER NOT NULL DEFAULT 0,
 status_sig TEXT,
 status_edits INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT,
 lease_until INTEGER,
 attempts INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_updates_status_id ON updates(status,update_id);
CREATE TABLE IF NOT EXISTS bot_messages (
  message_id INTEGER PRIMARY KEY,
  update_id INTEGER,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  reply_to_message_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS menu_state (
  message_id INTEGER PRIMARY KEY,
  page TEXT NOT NULL,
  signature TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
 key TEXT PRIMARY KEY,
 value TEXT
);
CREATE TABLE IF NOT EXISTS controls (
 update_id INTEGER PRIMARY KEY,
 action TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS topics (
 thread_id INTEGER PRIMARY KEY,
 name TEXT,
 created_at INTEGER
);
CREATE TABLE IF NOT EXISTS reminders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 kind TEXT,
 text TEXT,
 due_at INTEGER,
 thread_id INTEGER,
 status TEXT DEFAULT 'pending',
 created_at INTEGER,
 sent_at INTEGER,
 last_error TEXT
);
CREATE TABLE IF NOT EXISTS checklists (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT,
 items TEXT,
 message_id INTEGER,
 thread_id INTEGER,
 created_at INTEGER,
 updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS ai_usage (
 day TEXT NOT NULL,
 kind TEXT NOT NULL,
 count INTEGER NOT NULL DEFAULT 0,
 units INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(day,kind)
);
"""
metadata={
 'main_module':'worker.js',
 'compatibility_date':'2025-01-01',
 'bindings':[
  {'type':'d1','name':'DB','id':cfg['d1_id']},
  {'type':'queue','name':'INBOX_QUEUE','queue_name':cfg['queue_name']},
  {'type':'ai','name':'AI'},
  {'type':'ratelimit','name':'RATE_LIMITER','namespace_id':'9101','simple':{'limit':120,'period':60}}
 ],
 'observability':{'enabled':True},
 'triggers':{'crons':['* * * * *']}
}
# Worker source is gzip+base64 embedded: the raw source outgrew the
# single-argument size limit of the cloudflare execute call.
worker_gz=base64.b64encode(gzip.compress(worker.encode(),9)).decode()
code=f'''
async () => {{
 const out={{}};
 const schema={json.dumps(schema)};
 out.schema=(await cloudflare.request({{method:"POST",path:`/accounts/${{accountId}}/d1/database/{cfg['d1_id']}/query`,body:{{sql:schema}}}})).result;
 out.migrations=[];
 for(const sql of ["ALTER TABLE updates ADD COLUMN current_stage INTEGER NOT NULL DEFAULT 3","ALTER TABLE updates ADD COLUMN stage_detail TEXT","ALTER TABLE updates ADD COLUMN details_expanded INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN spinner_frame INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN status_lock_until INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN status_failures INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN draft_id INTEGER","ALTER TABLE updates ADD COLUMN draft_state TEXT","ALTER TABLE updates ADD COLUMN draft_updated_at INTEGER","ALTER TABLE updates ADD COLUMN draft_hash TEXT","ALTER TABLE updates ADD COLUMN draft_text TEXT","ALTER TABLE updates ADD COLUMN status_sig TEXT","ALTER TABLE updates ADD COLUMN status_edits INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN thread_id INTEGER","ALTER TABLE bot_messages ADD COLUMN thread_id INTEGER","ALTER TABLE reminders ADD COLUMN last_error TEXT","ALTER TABLE updates ADD COLUMN task_title TEXT","ALTER TABLE updates ADD COLUMN transcript TEXT","ALTER TABLE updates ADD COLUMN task_summary TEXT","ALTER TABLE updates ADD COLUMN attached_to INTEGER","ALTER TABLE updates ADD COLUMN steer_seen INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN final_text TEXT","ALTER TABLE updates ADD COLUMN final_message_id INTEGER","ALTER TABLE updates ADD COLUMN final_via TEXT","ALTER TABLE updates ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0","ALTER TABLE updates ADD COLUMN draft_chain_until INTEGER NOT NULL DEFAULT 0","ALTER TABLE reminders ADD COLUMN claimed_at INTEGER"]){{
   try{{out.migrations.push((await cloudflare.request({{method:"POST",path:`/accounts/${{accountId}}/d1/database/{cfg['d1_id']}/query`,body:{{sql}}}})).result);}}catch(e){{out.migrations.push({{already_applied:true}});}}
 }}
 const metadata={json.dumps(metadata)};
 const form=new FormData();
 form.append("metadata",new Blob([JSON.stringify(metadata)],{{type:"application/json"}}));
 const gz=Uint8Array.from(atob({json.dumps(worker_gz)}),c=>c.charCodeAt(0));
 const workerSrc=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
 form.append("worker.js",new Blob([workerSrc],{{type:"application/javascript+module"}}),"worker.js");
 out.worker=(await cloudflare.request({{method:"PUT",path:`/accounts/${{accountId}}/workers/scripts/{cfg['worker_name']}`,body:form}})).result;
 out.subdomain=(await cloudflare.request({{method:"POST",path:`/accounts/${{accountId}}/workers/scripts/{cfg['worker_name']}/subdomain`,body:{{enabled:true,previews_enabled:false}}}})).result;
 const consumers=(await cloudflare.request({{method:"GET",path:`/accounts/${{accountId}}/queues/{cfg['queue_id']}/consumers`}})).result;
 out.consumers_before=consumers;
 if(!consumers.some(c=>c.type==="worker"&&c.script==="{cfg['worker_name']}")){{
   out.consumer=(await cloudflare.request({{method:"POST",path:`/accounts/${{accountId}}/queues/{cfg['queue_id']}/consumers`,body:{{type:"worker",script_name:"{cfg['worker_name']}",settings:{{batch_size:10,max_wait_time_ms:1000,max_retries:10,retry_delay:10}}}}}})).result;
 }}
 try{{out.schedules=(await cloudflare.request({{method:"PUT",path:`/accounts/${{accountId}}/workers/scripts/{cfg['worker_name']}/schedules`,body:[{{cron:"* * * * *"}}]}})).result;}}catch(e){{out.schedules={{error:String(e&&e.message||e)}};}}
 out.secrets=(await cloudflare.request({{method:"GET",path:`/accounts/${{accountId}}/workers/scripts/{cfg['worker_name']}/secrets`}})).result;
 return out;
}}
'''
r=subprocess.run(['/opt/hatch/bin/cloudflare','execute','--arguments-json',json.dumps({'code':code})],text=True,capture_output=True)
print(r.stdout); print(r.stderr,file=sys.stderr); sys.exit(r.returncode)
