// Behavioral harness for stuck queued_local tasks: counts exclude stale
// rows, the scheduled recovery returns payload-retained tasks to 'ready',
// cleans up payload-less legacy rows as 'failed', and never resurrects
// cancelled/done tasks. Ack retains the task payload for recovery.
import {DatabaseSync} from "node:sqlite";

let failures=0;
function check(name,cond){
  if(cond)console.log("PASS "+name);
  else{failures++;console.log("FAIL "+name);}
}
const SCHEMA=`
CREATE TABLE updates (update_id INTEGER PRIMARY KEY,kind TEXT NOT NULL,status TEXT NOT NULL,payload TEXT,summary TEXT,status_message_id INTEGER,current_stage INTEGER NOT NULL DEFAULT 3,stage_detail TEXT,details_expanded INTEGER NOT NULL DEFAULT 0,spinner_frame INTEGER NOT NULL DEFAULT 0,status_lock_until INTEGER NOT NULL DEFAULT 0,status_failures INTEGER NOT NULL DEFAULT 0,status_sig TEXT,status_edits INTEGER NOT NULL DEFAULT 0,lease_token TEXT,lease_until INTEGER,attempts INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,draft_id INTEGER,draft_state TEXT,draft_updated_at INTEGER,draft_hash TEXT,draft_text TEXT);
CREATE TABLE bot_messages (message_id INTEGER PRIMARY KEY,update_id INTEGER,role TEXT NOT NULL,text TEXT NOT NULL,reply_to_message_id INTEGER,created_at INTEGER NOT NULL);
CREATE TABLE menu_state (message_id INTEGER PRIMARY KEY,page TEXT NOT NULL,signature TEXT NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE controls (update_id INTEGER PRIMARY KEY,action TEXT NOT NULL,created_at INTEGER NOT NULL);
`;
const db=new DatabaseSync(":memory:");
db.exec(SCHEMA);
const queue=[];
globalThis.fetch=async(url,opts={})=>{
  const method=String(url).split("/").pop();
  let result=true;
  if(method==="sendMessage")result={message_id:2000};
  if(method==="getMe")result={id:0,has_topics_enabled:false};
  return {ok:true,json:async()=>({ok:true,result})};
};
const wrap=sql=>({
  bind:(...args)=>({
    run:async()=>{const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};},
    first:async()=>db.prepare(sql).get(...args)||null,
    all:async()=>({results:db.prepare(sql).all(...args)}),
  }),
  run:async()=>{const r=db.prepare(sql).run();return {meta:{changes:Number(r.changes),last_row_id:Number(r.lastInsertRowid)}};},
  first:async()=>db.prepare(sql).get()||null,
  all:async()=>({results:db.prepare(sql).all()}),
});
const env={DB:{prepare:wrap},INBOX_QUEUE:{send:async m=>{queue.push(m);}},
  TELEGRAM_BOT_TOKEN:"test-token",AI:{run:async()=>({response:"Test title"})}};
const worker=(await import("../src/worker/worker.js?queue=1")).default;
const muse=async(path,body={},method="POST")=>{
  const req=new Request("https://example.test"+path,{method,headers:{authorization:"Bearer CHANGE_ME_PULL_SECRET","content-type":"application/json"},body:method==="GET"?undefined:JSON.stringify(body)});
  const resp=await worker.fetch(req,env);
  return {status:resp.status,body:await resp.json().catch(()=>({}))};
};
const now=Date.now(),STALE=now-3*60*60*1000;
const seed=(id,status,updated,payload='{"message":{"text":"hi"}}',lease=null)=>{
  db.prepare("INSERT INTO updates(update_id,kind,status,payload,summary,current_stage,lease_token,attempts,created_at,updated_at) VALUES(?,'task',?,?,?,3,?,1,?,?)")
    .run(id,status,payload,"seed "+id,lease,updated,updated);
};
const get=id=>db.prepare("SELECT status,payload FROM updates WHERE update_id=?").get(id);

seed(1,"queued_local",now);            // fresh: genuinely in queue
seed(2,"queued_local",STALE);          // stale with payload: recoverable
seed(3,"queued_local",STALE,null);     // stale legacy, no payload: cleanup
seed(4,"cancelled",STALE);             // must never resurrect
seed(5,"done",STALE);                  // must never resurrect
seed(6,"processing",now,'{"message":{"text":"ack me"}}',"lease-6");

const stats=await muse("/muse/stats",{},"GET");
check("counts: only fresh queued_local counted",stats.body.counts.queued===1);
check("counts: stale reported separately",stats.body.counts.stuck_queued_local===2);
check("counts: open excludes stale",stats.body.counts.open===2); // fresh queued + processing

const ack=await muse("/muse/ack",{update_id:6,lease_token:"lease-6"});
check("ack: ok and payload retained for recovery",ack.body.ok===true&&get(6).status==="queued_local"&&!!get(6).payload);

const waits=[];
await worker.scheduled({},env,{waitUntil:p=>waits.push(p)});
await Promise.all(waits);
check("recovery: stale with payload back to ready",get(2).status==="ready");
check("recovery: re-enqueued to inbox queue",queue.some(m=>m.update_id===2));
check("cleanup: stale without payload marked failed",get(3).status==="failed");
check("recovery: fresh queued_local untouched",get(1).status==="queued_local");
check("recovery: cancelled not resurrected",get(4).status==="cancelled");
check("recovery: done not resurrected",get(5).status==="done");

const stats2=await muse("/muse/stats",{},"GET");
check("counts after recovery: no stuck rows",stats2.body.counts.stuck_queued_local===0);
check("counts after recovery: recovered task counted ready",stats2.body.counts.ready===1);

console.log(failures===0?"ALL QUEUE HARNESS CHECKS PASSED":failures+" QUEUE HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
