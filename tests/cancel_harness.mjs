// Behavioral harness for task cancellation: runs the generated worker.js
// locally with a mocked Telegram API and in-memory SQLite standing in for D1.
// Covers cancel-while-processing, finalize-after-cancel, the preserved
// "Task cancelled" notice for queued tasks, and related resurrection paths
// (ack, stage reports, cancelling a done task, duplicate cancel).
import {DatabaseSync} from "node:sqlite";

let failures=0,caseNo=0;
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
async function makeEnv(){
  const db=new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const sent=[],queue=[];
  let mid=1000;
  globalThis.fetch=async(url,opts={})=>{
    const method=String(url).split("/").pop();
    const body=opts.body?JSON.parse(opts.body):{};
    const rec={method,body};
    sent.push(rec);
    let result=true;
    if(method==="sendMessage"){result={message_id:++mid};rec.message_id=mid;}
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
  const env={
    DB:{prepare:wrap},
    INBOX_QUEUE:{send:async m=>{queue.push(m);}},
    TELEGRAM_BOT_TOKEN:"test-token",
    AI:{run:async()=>({response:"Test title"})},
  };
  const worker=(await import("../src/worker/worker.js?cancel="+(++caseNo))).default;
  const webhook=async update=>{
    const req=new Request("https://example.test/telegram/CHANGE_ME_RANDOM_PATH",{method:"POST",headers:{"x-telegram-bot-api-secret-token":"CHANGE_ME_WEBHOOK_SECRET","content-type":"application/json"},body:JSON.stringify(update)});
    const resp=await worker.fetch(req,env);
    return {status:resp.status,body:await resp.json().catch(()=>({}))};
  };
  const muse=async(path,body={})=>{
    const req=new Request("https://example.test"+path,{method:"POST",headers:{authorization:"Bearer CHANGE_ME_PULL_SECRET","content-type":"application/json"},body:JSON.stringify(body)});
    const resp=await worker.fetch(req,env);
    return {status:resp.status,body:await resp.json().catch(()=>({}))};
  };
  const msg=(update_id,text,extra={})=>({update_id,message:{message_id:update_id*10,from:{id:0},chat:{id:0,type:"private"},text,...extra}});
  const callback=(update_id,data)=>({update_id,callback_query:{id:"cb"+update_id,from:{id:0},message:{message_id:500,message_thread_id:null},data}});
  const seed=(id,status,extra={})=>{
    const now=Date.now();
    db.prepare("INSERT INTO updates(update_id,kind,status,payload,summary,status_message_id,current_stage,lease_token,created_at,updated_at) VALUES(?,'task',?,'{}','seed task',?,?,?, ?,?)")
      .run(id,status,extra.status_message_id??null,extra.stage??5,extra.lease??null,now,now);
  };
  const get=(sql,...args)=>db.prepare(sql).get(...args);
  const sends=()=>sent.filter(s=>s.method==="sendMessage");
  const cancelledNotice=()=>sends().filter(s=>String(s.body.text||"").includes("Task cancelled"));
  return {db,env,sent,queue,webhook,muse,msg,callback,seed,get,sends,cancelledNotice};
}

// 1) Cancel while processing: status cancelled immediately, finalize refused.
{
  const h=await makeEnv();
  h.seed(1,"processing_local",{status_message_id:500});
  await h.webhook(h.callback(10,"cancel:1"));
  check("processing: status cancelled",h.get("SELECT status FROM updates WHERE update_id=1").status==="cancelled");
  check("processing: status message edited to cancelled",h.sent.some(s=>s.method==="editMessageText"&&String(s.body.text||"").includes("Task cancelled")));
  const before=h.sends().length;
  const fin=await h.muse("/muse/finalize",{update_id:1,text:"late agent result"});
  check("processing: finalize refused as cancelled",fin.body.cancelled===true&&fin.body.finalized===false);
  check("processing: finalize sent nothing",h.sends().length===before);
  check("processing: still cancelled after finalize",h.get("SELECT status FROM updates WHERE update_id=1").status==="cancelled");
  const fin2=await h.muse("/muse/finalize",{update_id:1,text:"late agent result again"});
  check("processing: duplicate finalize also refused",fin2.body.cancelled===true&&h.sends().length===before);
}

// 2) Cancel queued task: "Task cancelled" notice still arrives, status cancelled.
{
  const h=await makeEnv();
  h.seed(2,"ready",{status_message_id:500,stage:3});
  await h.webhook(h.callback(11,"cancel:2"));
  check("queued: notice sent",h.cancelledNotice().length===1);
  check("queued: status cancelled (not done)",h.get("SELECT status FROM updates WHERE update_id=2").status==="cancelled");
  const fin=await h.muse("/muse/finalize",{update_id:2,text:"should not arrive"});
  check("queued: finalize after cancel refused",fin.body.cancelled===true&&h.cancelledNotice().length===1);
}

// 3) /cancel command on a processing task.
{
  const h=await makeEnv();
  h.seed(3,"processing",{status_message_id:500,lease:"lease-3"});
  await h.webhook(h.msg(12,"/cancel"));
  check("command: processing task cancelled",h.get("SELECT status FROM updates WHERE update_id=3").status==="cancelled");
  const ack=await h.muse("/muse/ack",{update_id:3,lease_token:"lease-3"});
  check("ack: cannot resurrect cancelled",ack.body.ok===false&&h.get("SELECT status FROM updates WHERE update_id=3").status==="cancelled");
}

// 4) Stage report after cancel cannot resurrect; stage>6 finalize refused.
{
  const h=await makeEnv();
  h.seed(4,"processing_local",{status_message_id:500});
  await h.webhook(h.callback(13,"cancel:4"));
  const st=await h.muse("/muse/stage",{update_id:4,current:5,detail:"still working"});
  check("stage: refused after cancel",st.body.cancelled===true&&h.get("SELECT status FROM updates WHERE update_id=4").status==="cancelled");
  const done=await h.muse("/muse/stage",{update_id:4,current:7,detail:"Done"});
  check("stage7: finalize refused after cancel",done.body.cancelled===true);
}

// 5) Cancelling a done task is a no-op; duplicate cancel sends one notice.
{
  const h=await makeEnv();
  h.seed(5,"done",{status_message_id:500,stage:7});
  await h.webhook(h.callback(14,"cancel:5"));
  check("done: stays done, no notice",h.get("SELECT status FROM updates WHERE update_id=5").status==="done"&&h.cancelledNotice().length===0);
  h.seed(6,"queued_local",{status_message_id:501,stage:3});
  await h.webhook(h.callback(15,"cancel:6"));
  await h.webhook(h.callback(16,"cancel:6"));
  check("duplicate cancel: exactly one notice",h.cancelledNotice().length===1&&h.get("SELECT status FROM updates WHERE update_id=6").status==="cancelled");
}

console.log(failures===0?"ALL CANCEL HARNESS CHECKS PASSED":failures+" CANCEL HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
