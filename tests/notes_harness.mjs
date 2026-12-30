// Behavioral harness for the final mid-task note model: notes sent
// while a task runs attach to that same task immediately with only a
// 👀 reaction and never become a new task; an unseen note blocks
// finalize until the processor amends the answer; a note at the finish
// boundary corrects the previous final answer in place; new tasks in
// one session stay queued until their turn.
import {DatabaseSync} from "node:sqlite";

let failures=0,caseNo=0;
function check(name,cond){
  if(cond)console.log("PASS "+name);
  else{failures++;console.log("FAIL "+name);}
}
const SCHEMA=`
CREATE TABLE updates (update_id INTEGER PRIMARY KEY,kind TEXT NOT NULL,status TEXT NOT NULL,payload TEXT,summary TEXT,status_message_id INTEGER,current_stage INTEGER NOT NULL DEFAULT 3,stage_detail TEXT,details_expanded INTEGER NOT NULL DEFAULT 0,spinner_frame INTEGER NOT NULL DEFAULT 0,status_lock_until INTEGER NOT NULL DEFAULT 0,status_failures INTEGER NOT NULL DEFAULT 0,status_sig TEXT,status_edits INTEGER NOT NULL DEFAULT 0,lease_token TEXT,lease_until INTEGER,attempts INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,draft_id INTEGER,draft_state TEXT,draft_updated_at INTEGER,draft_hash TEXT,draft_text TEXT,thread_id INTEGER,task_title TEXT,transcript TEXT,task_summary TEXT,attached_to INTEGER,steer_seen INTEGER NOT NULL DEFAULT 0,final_text TEXT,final_message_id INTEGER,final_via TEXT,draft_chain_until INTEGER NOT NULL DEFAULT 0,router_escalated INTEGER NOT NULL DEFAULT 0);
CREATE TABLE bot_messages (message_id INTEGER PRIMARY KEY,update_id INTEGER,role TEXT NOT NULL,text TEXT NOT NULL,reply_to_message_id INTEGER,created_at INTEGER NOT NULL,thread_id INTEGER);
CREATE TABLE menu_state (message_id INTEGER PRIMARY KEY,page TEXT NOT NULL,signature TEXT NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE controls (update_id INTEGER PRIMARY KEY,action TEXT NOT NULL,created_at INTEGER NOT NULL);
`;
async function makeEnv(){
  const db=new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const sent=[],queue=[];
  let mid=1000,onSend=null;
  globalThis.fetch=async(url,opts={})=>{
    const method=String(url).split("/").pop();
    const body=opts.body?JSON.parse(opts.body):{};
    const rec={method,body};
    sent.push(rec);
    let result=true;
    if(method==="sendMessage"){result={message_id:++mid};rec.message_id=mid;if(onSend)onSend(body);}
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
  const worker=(await import("../src/worker/worker.js?notes="+(++caseNo))).default;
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
  const seed=(id,status,extra={})=>{
    const now=Date.now()-(extra.ageMs||0);
    db.prepare("INSERT INTO updates(update_id,kind,status,payload,summary,status_message_id,current_stage,lease_token,final_text,final_message_id,created_at,updated_at) VALUES(?,'task',?,'{}','seed task',?,?,?,?,?,?,?)")
      .run(id,status,extra.status_message_id??null,extra.stage??5,extra.lease??null,extra.final_text??null,extra.final_message_id??null,now,now);
  };
  const seedSteer=(id,attachedTo,text)=>{
    const now=Date.now();
    db.prepare("INSERT INTO updates(update_id,kind,status,payload,summary,current_stage,attached_to,created_at,updated_at) VALUES(?,'steer','steer_pending',?,'note',5,?,?,?)")
      .run(id,JSON.stringify({update_id:id,message:{message_id:id*10,text}}),attachedTo,now,now);
  };
  const get=(sql,...args)=>db.prepare(sql).get(...args);
  const reactions=()=>sent.filter(s=>s.method==="setMessageReaction");
  const sends=()=>sent.filter(s=>s.method==="sendMessage");
  const edits=()=>sent.filter(s=>s.method==="editMessageText");
  return {db,env,sent,queue,webhook,muse,msg,seed,seedSteer,get,reactions,sends,edits,
    setOnSend:f=>{onSend=f;}};
}

// 1) Notes during a running task attach immediately, 👀 only, no new task.
{
  const h=await makeEnv();
  h.seed(1,"processing_local",{status_message_id:500});
  const r1=await h.webhook(h.msg(10,"also check the blue one"));
  const r2=await h.webhook(h.msg(11,"and keep it under budget"));
  check("attach: both notes attach to running task",r1.body.steer===true&&r1.body.attached_to===1&&r2.body.attached_to===1);
  check("attach: notes stored pending on same task",h.get("SELECT COUNT(*) c FROM updates WHERE kind='steer' AND attached_to=1 AND status='steer_pending'").c===2);
  check("attach: no new task created",h.get("SELECT COUNT(*) c FROM updates WHERE kind='task'").c===1);
  check("attach: only 👀 reactions, no message or notification edit",
    h.reactions().length===2&&h.reactions().every(s=>s.body.reaction?.[0]?.emoji==="👀")&&h.sends().length===0&&h.edits().length===0);
  const st=await h.muse("/muse/steer",{update_id:1});
  check("attach: processor reads both notes at next step",st.body.steers?.length===2&&st.body.steers[0].text.includes("blue"));
  await h.muse("/muse/steer",{update_id:1,ack_ids:st.body.steers.map(s=>s.update_id)});
  check("attach: ack marks notes seen",h.get("SELECT COUNT(*) c FROM updates WHERE kind='steer' AND status='steer_seen'").c===2);
}

// 2) Running windows: pull lease and woken queued_local attach; a task
//    still queued behind (stage 3) does not swallow the message.
{
  const h=await makeEnv();
  h.seed(1,"processing",{status_message_id:500,stage:4,lease:"lease-1"});
  const r=await h.webhook(h.msg(10,"note during transfer"));
  check("window: processing lease attaches",r.body.steer===true&&r.body.attached_to===1);
}
{
  const h=await makeEnv();
  h.seed(1,"queued_local",{status_message_id:500,stage:4});
  const r=await h.webhook(h.msg(10,"note after wake"));
  check("window: woken queued_local attaches",r.body.steer===true&&r.body.attached_to===1);
}
{
  const h=await makeEnv();
  h.seed(1,"queued_local",{status_message_id:500,stage:3});
  const r=await h.webhook(h.msg(10,"a separate request please"));
  const row=h.get("SELECT kind,status FROM updates WHERE update_id=10");
  check("queue: message behind queued task queues as new task",r.body.steer!==true&&row.kind==="task"&&row.status==="ready");
}

// 3) Explicit new task queues in-session while a task runs.
{
  const h=await makeEnv();
  h.seed(1,"processing_local",{status_message_id:500});
  await h.webhook(h.msg(10,"new task: book the tickets"));
  const row=h.get("SELECT kind,status,summary FROM updates WHERE update_id=10");
  check("queue: new task: prefix queues, never attaches",row.kind==="task"&&row.status==="ready");
  check("queue: running task untouched",h.get("SELECT status FROM updates WHERE update_id=1").status==="processing_local");
}

// 4) Unseen note blocks finalize; amended answer then delivers once.
{
  const h=await makeEnv();
  h.seed(1,"processing_local",{status_message_id:500});
  h.seedSteer(10,1,"use the red one instead");
  const fin=await h.muse("/muse/finalize",{update_id:1,text:"blue answer"});
  check("finalize: unseen note refuses delivery",fin.body.ok===false&&fin.body.error==="unseen_notes"&&fin.body.unseen_steers?.[0]?.text.includes("red"));
  check("finalize: nothing sent, task still open, note not converted",
    h.sends().length===0&&h.get("SELECT status FROM updates WHERE update_id=1").status==="processing_local"&&h.get("SELECT kind FROM updates WHERE update_id=10").kind==="steer");
  const st=await h.muse("/muse/steer",{update_id:1});
  await h.muse("/muse/steer",{update_id:1,ack_ids:st.body.steers.map(s=>s.update_id)});
  const fin2=await h.muse("/muse/finalize",{update_id:1,text:"red answer"});
  check("finalize: amended answer delivers and completes",fin2.body.finalized===true&&h.sends().length===1&&h.get("SELECT status FROM updates WHERE update_id=1").status==="done");
}

// 5) Boundary: note right after finish corrects the final answer in place.
{
  const h=await makeEnv();
  h.seed(1,"done",{stage:7,final_text:"old answer",final_message_id:777});
  const r=await h.webhook(h.msg(10,"wait, the price changed"));
  check("boundary: note attaches as correction, 👀 only",
    r.body.steer===true&&r.body.correction===true&&h.reactions().length===1&&h.sends().length===0&&h.edits().length===0);
  check("boundary: same task reopened, no new task",
    h.get("SELECT status FROM updates WHERE update_id=1").status==="ready"&&h.get("SELECT COUNT(*) c FROM updates WHERE kind='task'").c===1);
  const pull=await h.muse("/muse/pull",{wait_ms:0});
  check("boundary: pull flags correction with previous final answer",
    pull.body.item?.update_id===1&&pull.body.item.correction===true&&pull.body.item.final_text==="old answer"&&pull.body.item.final_message_id===777);
  await h.muse("/muse/ack",{update_id:1,lease_token:pull.body.item.lease_token});
  const ctx=await h.muse("/muse/context",{update_id:1});
  check("boundary: context carries correction and note",ctx.body.correction===true&&ctx.body.steers?.length===1);
  const st=await h.muse("/muse/steer",{update_id:1});
  await h.muse("/muse/steer",{update_id:1,ack_ids:st.body.steers.map(s=>s.update_id)});
  const fin=await h.muse("/muse/finalize",{update_id:1,text:"corrected answer"});
  check("boundary: finalize edits previous final message, sends no new answer",
    fin.body.via==="correction_edit"&&h.edits().length===1&&h.edits()[0].body.message_id===777&&h.edits()[0].body.text==="corrected answer"&&h.sends().length===0);
  check("boundary: task done again after correction",h.get("SELECT status FROM updates WHERE update_id=1").status==="done");
}

// 6) Note long after finish is a new queued task, not a correction.
{
  const h=await makeEnv();
  h.seed(1,"done",{stage:7,final_text:"old answer",final_message_id:777,ageMs:10*60*1000});
  const r=await h.webhook(h.msg(10,"a fresh request please"));
  const row=h.get("SELECT kind,status FROM updates WHERE update_id=10");
  check("boundary: stale done task does not capture new message",r.body.steer!==true&&row.kind==="task"&&row.status==="ready"&&h.get("SELECT status FROM updates WHERE update_id=1").status==="done");
}

// 7) Race: note lands while the final answer is being sent.
{
  const h=await makeEnv();
  h.seed(1,"processing_local",{status_message_id:500});
  h.setOnSend(body=>{
    if(String(body.text||"").includes("first answer"))h.seedSteer(10,1,"late correction");
  });
  const fin=await h.muse("/muse/finalize",{update_id:1,text:"first answer"});
  check("race: delivery reports correction pending",fin.body.finalized===true&&fin.body.correction_pending===true&&fin.body.unseen_steers?.length===1);
  check("race: same task reopened for correction, note not converted",
    h.get("SELECT status FROM updates WHERE update_id=1").status==="ready"&&h.get("SELECT kind FROM updates WHERE update_id=10").kind==="steer");
}

// 8) steer-repair: delivered target corrects, cancelled target converts.
{
  const h=await makeEnv();
  h.seed(1,"done",{stage:7,final_text:"old",final_message_id:777});
  h.seedSteer(10,1,"orphan correction");
  h.seed(2,"cancelled",{stage:5});
  h.seedSteer(11,2,"orphan after cancel");
  const rep=await h.muse("/muse/steer-repair",{});
  check("repair: delivered target reopened for correction",rep.body.corrections?.includes(1)&&h.get("SELECT status FROM updates WHERE update_id=1").status==="ready");
  check("repair: cancelled target note becomes next task",rep.body.converted?.includes(11)&&h.get("SELECT kind,status FROM updates WHERE update_id=11").kind==="task");
  check("repair: correction note itself never converted",h.get("SELECT kind FROM updates WHERE update_id=10").kind==="steer");
}

console.log(failures===0?"ALL NOTES HARNESS CHECKS PASSED":failures+" NOTES HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
