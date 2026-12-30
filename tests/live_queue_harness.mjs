// Behavioral harness for the live queue count: stage_detail written at
// task creation carried a baked-in ahead count ("12 task(s) ahead") that
// went stale, so the mini app and the status notification showed it for
// the only running task. The ahead count must always be computed live
// from the open tasks; stored text is never the source of the number.
import {DatabaseSync} from "node:sqlite";
import {createHmac} from "node:crypto";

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
  TELEGRAM_BOT_TOKEN:"test-token",AI:{run:async()=>({response:"Test title"})}};
const worker=(await import("../src/worker/worker.js?livequeue=1")).default;
const muse=async(path,body={})=>{
  const req=new Request("https://example.test"+path,{method:"POST",headers:{authorization:"Bearer CHANGE_ME_PULL_SECRET","content-type":"application/json"},body:JSON.stringify(body)});
  const resp=await worker.fetch(req,env);
  return {status:resp.status,body:await resp.json().catch(()=>({}))};
};
function initData(){
  const params=new URLSearchParams({
    auth_date:String(Math.floor(Date.now()/1000)),
    query_id:"test",
    user:JSON.stringify({id:0,first_name:"Owner"}),
  });
  const pairs=[...params.entries()].map(([k,v])=>k+"="+v).sort().join("\n");
  const secret=createHmac("sha256","WebAppData").update("test-token").digest();
  const hash=createHmac("sha256",secret).update(pairs).digest("hex");
  params.set("hash",hash);
  return params.toString();
}
const miniappState=async()=>{
  const req=new Request("https://example.test/miniapp/api/state",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({initData:initData()})});
  const resp=await worker.fetch(req,env);
  return resp.json();
};
const webhook=async update=>{
  const req=new Request("https://example.test/telegram/CHANGE_ME_RANDOM_PATH",{method:"POST",headers:{"x-telegram-bot-api-secret-token":"CHANGE_ME_WEBHOOK_SECRET","content-type":"application/json"},body:JSON.stringify(update)});
  const resp=await worker.fetch(req,env);
  return {status:resp.status,body:await resp.json().catch(()=>({}))};
};

const now=Date.now();
const seed=(id,status,detail,statusMessageId=null)=>{
  db.prepare("INSERT INTO updates(update_id,kind,status,payload,summary,current_stage,stage_detail,status_message_id,attempts,created_at,updated_at) VALUES(?,'task',?,?,'seed',3,?,?,1,?,?)")
    .run(id,status,'{"message":{"text":"hi"}}',detail,statusMessageId,now,now);
};
seed(1,"processing","Doing the task");
seed(2,"ready","In queue; 12 task(s) ahead",900);          // stale baked-in count
seed(3,"ready","Queued in this thread; 12 task(s) ahead",901);
seed(4,"ready","In queue");                                 // new numberless detail

// Mini app: ahead count is the live position, never the stored number.
let state=await miniappState();
const byId=id=>state.tasks.find(t=>t.update_id===id);
check("miniapp: stale detail shows live count 1",byId(2).ahead===1&&byId(2).detail==="In queue; 1 task(s) ahead");
check("miniapp: thread stale detail shows live count 2",byId(3).ahead===2&&byId(3).detail.includes("2 task(s) ahead")&&!byId(3).detail.includes("12"));
check("miniapp: numberless detail gains live count 3",byId(4).ahead===3&&byId(4).detail==="In queue; 3 task(s) ahead");
check("miniapp: non-queue detail unchanged",byId(1).detail==="Doing the task");

// Queue drains: counts move with it, stale text cannot leak back.
db.prepare("UPDATE updates SET status='done' WHERE update_id=1").run();
state=await miniappState();
check("miniapp: after drain front task ahead 0",byId(2).ahead===0&&!byId(2).detail.includes("12")&&!byId(2).detail.includes("task(s) ahead"));
check("miniapp: after drain next task ahead 1",byId(3).ahead===1&&byId(3).detail.includes("1 task(s) ahead"));

// Status notification: renderStatus recomputes live even when the stage
// report itself carries the stale stored text.
sent.length=0;
await muse("/muse/stage",{update_id:3,current:4,detail:"In queue; 12 task(s) ahead"});
const edit=sent.filter(s=>s.method==="editMessageText").at(-1);
check("status: stale detail rendered with live count",!!edit&&String(edit.body.text).includes("1 task(s) ahead")&&!String(edit.body.text).includes("12 task(s) ahead"));

// Queue page: same live treatment.
sent.length=0;
await webhook({update_id:50,message:{message_id:500,from:{id:0},chat:{id:0,type:"private"},text:"/queue"}});
const queueMsg=sent.filter(s=>s.method==="sendMessage").at(-1);
check("queue page: live counts, no stale 12",!!queueMsg&&String(queueMsg.body.text).includes("1 task(s) ahead")&&!String(queueMsg.body.text).includes("12 task(s) ahead"));

console.log(failures===0?"ALL LIVE QUEUE HARNESS CHECKS PASSED":failures+" LIVE QUEUE HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
