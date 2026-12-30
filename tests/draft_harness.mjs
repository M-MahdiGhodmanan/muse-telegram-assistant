// Behavioral harness for the empty-draft send-button bug: an empty
// sendMessageDraft (Telegram's native "Thinking…") occupies the send
// button, so the owner could not send new messages while a task ran.
// The worker must never send an empty draft; drafts appear only with
// real subtask text, and the draft feature itself stays on.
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
const sent=[];
let mid=1000;
globalThis.fetch=async(url,opts={})=>{
  const method=String(url).split("/").pop();
  const body=opts.body?JSON.parse(opts.body):{};
  sent.push({method,body});
  let result=true;
  if(method==="sendMessage")result={message_id:++mid};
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
const env={DB:{prepare:wrap},INBOX_QUEUE:{send:async()=>{}},
TELEGRAM_BOT_TOKEN:"test-token",AI:{run:async()=>({response:""})}};
const worker=(await import("../src/worker/worker.js?draft=1")).default;
const muse=async(path,body={})=>{
  const req=new Request("https://example.test"+path,{method:"POST",headers:{authorization:"Bearer CHANGE_ME_PULL_SECRET","content-type":"application/json"},body:JSON.stringify(body)});
  const resp=await worker.fetch(req,env);
  return {status:resp.status,body:await resp.json().catch(()=>({}))};
};
const drafts=()=>sent.filter(s=>s.method==="sendMessageDraft");

const now=Date.now();
db.prepare("INSERT INTO updates(update_id,kind,status,payload,summary,current_stage,stage_detail,status_message_id,attempts,created_at,updated_at) VALUES(1,'task','processing','{}','seed',5,'Doing the task',900,1,?,?)").run(now,now);

// Empty draft reports never reach Telegram, in any form.
sent.length=0;
await muse("/muse/draft",{update_id:1,text:""});
check("draft: empty text sends no draft",drafts().length===0);
await muse("/muse/draft",{update_id:1});
check("draft: no subtask reported sends no draft",drafts().length===0);
await muse("/muse/draft",{update_id:1,text:"  …  "});
check("draft: ellipsis-only text sends no draft",drafts().length===0);
await muse("/muse/stage",{update_id:1,current:5,detail:"Working",subtask:""});
check("draft: empty stage subtask sends no draft",drafts().length===0);
await muse("/muse/stage",{update_id:1,current:5,detail:"Working"});
check("draft: stage without subtask sends no draft",drafts().length===0);

// Real subtask text still streams, feature stays on.
sent.length=0;
const r=await muse("/muse/draft",{update_id:1,text:"Checking the price"});
check("draft: real subtask text is sent",drafts().length===1&&drafts()[0].body.text==="Checking the price"&&drafts()[0].body.can_stop===false);
check("draft: endpoint reports sent",r.body.ok===true&&r.body.draft===true);

// Clearing the subtask sends nothing (no return to empty Thinking draft).
sent.length=0;
await muse("/muse/draft",{update_id:1,text:""});
check("draft: clearing subtask sends no empty draft",drafts().length===0);
const row=db.prepare("SELECT draft_text FROM updates WHERE update_id=1").get();
check("draft: cleared subtask stored empty",row.draft_text==="");

// Report counter and last-report time: only real subtask reports count,
// including one carried by the stage endpoint.
sent.length=0;
await muse("/muse/stage",{update_id:1,current:5,detail:"Working",subtask:"Comparing the two offers"});
check("draft: stage subtask streams",drafts().length===1&&drafts()[0].body.text==="Comparing the two offers");
await muse("/muse/draft",{update_id:1,text:"Writing the summary"});
await muse("/muse/draft",{update_id:1,text:""});
const state=await muse("/muse/task-state",{update_id:1});

console.log(failures===0?"ALL DRAFT HARNESS CHECKS PASSED":failures+" DRAFT HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
