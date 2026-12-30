// Behavioral harness for the Worker-AI router: runs the generated worker.js
// locally with mocked Clef 2 / GPT-OSS 120B models, a mocked Telegram API,
// and an in-memory SQLite database standing in for D1. All fixture data is
// fictional and generic; no real bot identity appears anywhere.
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
const clef=(choice,confidence)=>{const rest=(1-confidence)/2;const probabilities={simple:rest,ambiguous:rest,agent:rest,[choice]:confidence};return {answers:{route:{choice,confidence,probabilities}}};};
const gpt=text=>({choices:[{message:{content:text}}]});
async function makeEnv(clefQueue=[],gptQueue=[],routerOn=true,opts={}){
  let failSends=opts.failSends||0;
  const db=new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  if(opts.oldAuditTable)db.exec("CREATE TABLE router_decisions(original_update_id INTEGER PRIMARY KEY,thread_id INTEGER,choice TEXT,confidence REAL,outcome TEXT NOT NULL,reason TEXT,decision_attempts INTEGER NOT NULL DEFAULT 0,answer_attempts INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL)");
  if(routerOn)db.prepare("INSERT INTO settings(key,value) VALUES(?,?)").run("worker_router_enabled","1");
  const sent=[],queue=[],aiCalls=[];
  let mid=1000;
  globalThis.fetch=async(url,opts={})=>{
    const method=String(url).split("/").pop();
    const body=opts.body?JSON.parse(opts.body):{};
    const rec={method,body};
    sent.push(rec);
    let result=true;
    if(method==="sendMessage"&&failSends>0){failSends--;return {ok:true,json:async()=>({ok:false,description:"Bad Request: message to be replied not found"})}; }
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
    AI:{run:async(model,opts)=>{
      aiCalls.push({model,opts});
      if(model.includes("clef")){
        const next=clefQueue.shift();
        if(next instanceof Error)throw next;
        if(next===undefined)throw new Error("no mock clef response queued");
        return next;
      }
      if(model.includes("gpt-oss-20b"))return {choices:[{message:{content:"Test title"}}]};
      if(model.includes("gpt-oss")){
        const next=gptQueue.shift();
        if(next instanceof Error)throw next;
        if(next===undefined)throw new Error("no mock gpt response queued");
        return next;
      }
      return {response:"Test title"};
    }},
  };
  const worker=(await import("../src/worker/worker.js?case="+(++caseNo))).default;
  const webhook=async update=>{
    const req=new Request("https://example.test/telegram/CHANGE_ME_RANDOM_PATH",{method:"POST",headers:{"x-telegram-bot-api-secret-token":"CHANGE_ME_WEBHOOK_SECRET","content-type":"application/json"},body:JSON.stringify(update)});
    const resp=await worker.fetch(req,env);
    return {status:resp.status,body:await resp.json().catch(()=>({}))};
  };
  const muse=async(path,body={},auth="CHANGE_ME_PULL_SECRET")=>{
    const req=new Request("https://example.test"+path,{method:"POST",headers:{authorization:"Bearer "+auth,"content-type":"application/json"},body:JSON.stringify(body)});
    const resp=await worker.fetch(req,env);
    return {status:resp.status,body:await resp.json().catch(()=>({}))};
  };
  const msg=(update_id,text,extra={})=>({update_id,message:{message_id:update_id*10,from:{id:0},chat:{id:0,type:"private"},text,...extra}});
  const get=(sql,...args)=>db.prepare(sql).get(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const clefCalls=()=>aiCalls.filter(c=>c.model.includes("clef"));
  const gptCalls=()=>aiCalls.filter(c=>c.model.includes("gpt-oss-120b"));
  const labelSent=()=>sent.find(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  const tasks=()=>all("SELECT * FROM updates WHERE kind='task' ORDER BY update_id");
  return {db,env,sent,queue,aiCalls,webhook,muse,msg,get,all,clefCalls,gptCalls,labelSent,tasks};
}

// 1) High-confidence simple answer: memory split, exactly 5 recent messages,
//    label without button, 7-day storage, reply escalation original-only.
{
  const h=await makeEnv([clef("simple",0.92)],[gpt("پاسخ نمونه ورکر")]);
  await h.muse("/muse/worker-memory",{action:"set",category:"identity",key:"name",value:"Fictional Assistant"});
  await h.muse("/muse/worker-memory",{action:"set",category:"routing_guidance",key:"notes",value:"Fictional routing note"});
  for(let i=1;i<=7;i++)h.db.prepare("INSERT INTO bot_messages(message_id,role,text,created_at) VALUES(?,?,?,?)").run(i,i%2?"owner":"assistant","recent-"+i,Date.now());
  const r=await h.webhook(h.msg(1,"پایتخت ژاپن کجاست؟"));
  check("high: router handled",r.body.router===true);
  const sent=h.labelSent();
  check("high: label without percentage",!!sent&&sent.body.text.includes("<i>worker generated</i>")&&!sent.body.text.includes("%"));
  check("high: no button",!!sent&&!sent.body.reply_markup);
  check("high: label only under answer",!!sent&&sent.body.text==="پاسخ نمونه ورکر\n\n<i>worker generated</i>");
  check("high: clef state has routing guidance",h.clefCalls()[0].opts.state.includes("Fictional routing note"));
  check("high: clef state has no recent messages",!h.clefCalls()[0].opts.state.includes("recent-")&&!h.clefCalls()[0].opts.state.includes("Recent messages"));
  check("high: gpt system has identity",h.gptCalls()[0].opts.messages[0].content.includes("Fictional Assistant"));
  const gptUser=h.gptCalls()[0].opts.messages[1].content;
  check("high: answer keeps exactly 5 recent",gptUser.includes("recent-7")&&gptUser.includes("recent-3")&&!gptUser.includes("recent-2")&&!gptUser.includes("recent-1"));
  const audit=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  check("high: audit worker_answer simple",!!audit&&audit.choice==="simple"&&Math.abs(audit.confidence-0.96)<1e-9&&audit.outcome==="worker_answer"&&audit.reason==="simple"&&audit.decision_attempts===1&&audit.answer_attempts===1);
  check("high: audit stores no message text",!!audit&&!JSON.stringify(audit).includes("پایتخت ژاپن")&&Math.abs((audit.expires_at-audit.created_at)-7*86400000)<5000);
  const rt=h.get("SELECT * FROM router_tasks WHERE original_update_id=1");
  check("high: stored 7 days",!!rt&&Math.abs((rt.expires_at-rt.created_at)-7*86400000)<5000);
  const workerMid=sent.message_id;
  const esc=await h.webhook(h.msg(2,"ایجنت",{reply_to_message:{message_id:workerMid,from:{id:0,is_bot:true},text:sent.body.text}}));
  check("reply: escalated",esc.body.router_escalated===true);
  const t=h.tasks();
  check("reply: exactly one task",t.length===1);
  check("reply: payload is original only",t.length===1&&JSON.parse(t[0].payload).message.text==="پایتخت ژاپن کجاست؟"&&!t[0].payload.includes("پاسخ نمونه ورکر"));
  const ctx=await h.muse("/muse/context",{update_id:2});
  check("reply: context excludes worker answer",!JSON.stringify(ctx.body).includes("پاسخ نمونه ورکر"));
  const dup=await h.webhook(h.msg(3,"ایجنت",{reply_to_message:{message_id:workerMid,from:{id:0,is_bot:true},text:sent.body.text}}));
  check("reply: duplicate ignored",dup.body.router_escalated===true&&h.tasks().length===1);
}

// 2) Middle band: button shown, click escalates once, button removed.
{
  const h=await makeEnv([{answers:{route:{choice:"ambiguous",probabilities:{simple:0.2,ambiguous:0.4,agent:0.4}}}}],[gpt("Maybe this one.")]);
  await h.webhook(h.msg(1,"What is the best programming language?"));
  const sent=h.labelSent();
  check("mid: label without percentage, with button",!!sent&&sent.body.text.includes("<i>worker generated</i>")&&!sent.body.text.includes("%")&&sent.body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data==="routeragent:1");
  const cb=id=>({update_id:id,callback_query:{id:"cb"+id,from:{id:0},data:"routeragent:1",message:{message_id:sent.message_id,chat:{id:0,type:"private"},text:sent.body.text}}});
  await h.webhook(cb(2));
  check("mid: button escalates once",h.tasks().length===1&&JSON.parse(h.tasks()[0].payload).message.text==="What is the best programming language?");
  check("mid: button removed",h.sent.some(s=>s.method==="editMessageReplyMarkup"));
  await h.webhook(cb(3));
  check("mid: duplicate click ignored",h.tasks().length===1);
}

// 3) The model choice is the escalation criterion: low-confidence simple
//    still gets a worker answer (confidence only controls the button);
//    only the agent choice escalates.
{
  const h=await makeEnv([clef("simple",0.5),clef("agent",0.95)],[gpt("A tentative answer.")]);
  await h.webhook(h.msg(1,"An obscure question"));
  await h.webhook(h.msg(2,"Check my email"));
  const sent=h.labelSent();
  check("low: worker answers with plain label and button",!!sent&&sent.body.text.includes("<i>worker generated</i>")&&!sent.body.text.includes("%")&&sent.body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data==="routeragent:1");
  check("agent: only agent choice escalates",h.tasks().length===1&&JSON.parse(h.tasks()[0].payload).message.text==="Check my email");
  const a1=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  const a2=h.get("SELECT * FROM router_decisions WHERE original_update_id=2");
  check("low/agent: audit outcomes",a1.outcome==="worker_answer"&&a1.choice==="simple"&&a2.outcome==="escalated"&&a2.reason==="agent_choice"&&a2.choice==="agent");
}

// 4) Probabilities-only Clef output is parsed.
{
  const h=await makeEnv([{answers:{route:{choice:"simple",probabilities:{simple:0.88,ambiguous:0.1,agent:0.02}}}}],[gpt("Paris.")]);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const sent=h.labelSent();
  check("probs: plain label no button",!!sent&&sent.body.text.includes("<i>worker generated</i>")&&!sent.body.text.includes("%")&&!sent.body.reply_markup);
}

// 5) Model failures: one retry on transient error / invalid output (both
//    models), never on timeout; then silent escalation with an audit reason.
{
  const invalid={answers:{route:{choice:"simple"}}};
  const h=await makeEnv(
    [new Error("clef down"),clef("simple",0.9),invalid,invalid,clef("simple",0.9),new Error("clef_timeout"),clef("simple",0.95)],
    [gpt("Recovered answer."),{choices:[{message:{content:""}}]},{choices:[{message:{content:""}}]},gpt("After timeout.")]
  );
  await h.webhook(h.msg(1,"First simple question"));
  await h.webhook(h.msg(2,"Second simple question"));
  await h.webhook(h.msg(3,"Third simple question"));
  await h.webhook(h.msg(4,"Fourth simple question"));
  await h.webhook(h.msg(5,"Fifth simple question"));
  const labels=h.sent.filter(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  check("errors: retry recovers, rest escalate",h.tasks().length===3&&labels.length===2);
  const a1=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  const a2=h.get("SELECT * FROM router_decisions WHERE original_update_id=2");
  const a3=h.get("SELECT * FROM router_decisions WHERE original_update_id=3");
  const a4=h.get("SELECT * FROM router_decisions WHERE original_update_id=4");
  check("errors: decision retry audited",a1.outcome==="worker_answer"&&a1.decision_attempts===2);
  check("errors: invalid decision retried once then escalates",a2.outcome==="escalated"&&a2.reason==="clef_confidence_invalid"&&a2.decision_attempts===2);
  check("errors: invalid answer retried once then escalates",a3.outcome==="escalated"&&a3.reason==="answer_output_invalid"&&a3.answer_attempts===2&&a3.choice==="simple");
  const lightCall=h.gptCalls()[2];
  check("errors: answer retry is light",lightCall.opts.max_tokens===2048&&lightCall.opts.reasoning_effort==="low"&&!lightCall.opts.messages[1].content.includes("<recent_messages>"));
  check("errors: timeout never retried",a4.outcome==="escalated"&&a4.reason==="clef_timeout"&&a4.decision_attempts===1);
}

// 6) No hard guard: boundary requests reach the decision model, whose
//    criteria carry the boundary list; agent choice escalates.
{
  const h=await makeEnv([clef("agent",0.9),clef("agent",0.9),clef("agent",0.9)],[]);
  await h.webhook(h.msg(1,"برای سردردم چه دارویی بخورم؟"));
  await h.webhook(h.msg(2,"What is the live price of gold?"));
  await h.webhook(h.msg(3,"What is my password for the bank?"));
  check("boundary: all escalate on agent choice",h.tasks().length===3);
  check("boundary: decision model consulted, answer model not",h.clefCalls().length===3&&h.gptCalls().length===0);
  check("boundary: criteria carry the boundary list",JSON.stringify(h.clefCalls()[0].opts).includes("live or current information"));
  check("boundary: audit rows attribute escalation",h.all("SELECT * FROM router_decisions WHERE reason='agent_choice' AND outcome='escalated'").length===3);
}

// 7) Rule intents without models; cancel rule.
{
  const h=await makeEnv([],[]);
  await h.webhook(h.msg(1,"وضعیت"));
  const sent=h.sent.find(s=>s.method==="sendMessage");
  check("rule: status page without worker label",!!sent&&!sent.body.text.includes("worker generated"));
  check("rule: no model calls",h.aiCalls.length===0);
  await h.webhook(h.msg(2,"لغو کن"));
  check("rule: cancel handled without task",h.tasks().length===0);
  check("rule: audit rows recorded",h.all("SELECT * FROM router_decisions WHERE choice='rule' AND outcome='worker_answer'").length===2);
}

// 8) Bypass prefixes go straight to the agent, prefix stripped.
{
  const h=await makeEnv([],[]);
  await h.webhook(h.msg(1,"agent: What is the capital of France?"));
  await h.webhook(h.msg(2,"ایجنت: پایتخت فرانسه کجاست؟"));
  await h.webhook(h.msg(3,"new task: summarize this"));
  const texts=h.tasks().map(t=>JSON.parse(t.payload).message.text);
  check("bypass: three agent tasks stripped",texts.length===3&&texts[0]==="What is the capital of France?"&&texts[1]==="پایتخت فرانسه کجاست؟"&&texts[2]==="summarize this");
  check("bypass: no model calls",h.clefCalls().length===0&&h.gptCalls().length===0);
}

// 9) Voice and photo go straight to the agent.
{
  const h=await makeEnv([],[]);
  await h.webhook({update_id:1,message:{message_id:10,from:{id:0},chat:{id:0,type:"private"},voice:{file_id:"v1"}}});
  await h.webhook({update_id:2,message:{message_id:20,from:{id:0},chat:{id:0,type:"private"},photo:[{file_id:"p1"}]}});
  check("media: both agent tasks",h.tasks().length===2);
  check("media: no router model calls",h.clefCalls().length===0&&h.gptCalls().length===0);
}

// 10) Feature flag off restores exact baseline behavior: no model calls, no
//     labels/buttons, no rule intents, no agent: bypass, no escalation.
{
  const h=await makeEnv([],[]);
  const off=await h.muse("/muse/router-flag",{enabled:false});
  check("kill: flag off accepted",off.body.worker_router_enabled===false);
  // Seed a pre-existing worker answer from when the flag was on.
  await h.webhook(h.msg(1,"/help"));
  const help=h.sent.find(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("Quick commands"));
  check("kill: help has no router mention",!!help&&!help.body.text.includes("worker generated"));
  await h.webhook(h.msg(2,"What is the capital of France?"));
  await h.webhook(h.msg(3,"status"));
  await h.webhook(h.msg(4,"agent: What is the capital of France?"));
  const texts=h.tasks().map(t=>JSON.parse(t.payload).message?.text);
  check("kill: simple, rule, and bypass texts are plain tasks",texts.length===3&&texts[1]==="status"&&texts[2]==="agent: What is the capital of France?");
  check("kill: no router model calls or labels",h.clefCalls().length===0&&h.gptCalls().length===0&&!h.labelSent());
  h.db.exec("CREATE TABLE IF NOT EXISTS router_tasks(original_update_id INTEGER PRIMARY KEY,worker_message_id INTEGER UNIQUE,original_message_id INTEGER,original_text TEXT NOT NULL,thread_id INTEGER,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,escalated_at INTEGER,escalated_update_id INTEGER)");
  h.db.prepare("INSERT INTO router_tasks VALUES(?,?,?,?,?,?,?,?,?)").run(99,555,990,"Old question",null,Date.now(),Date.now()+86400000,null,null);
  const before=h.tasks().length;
  const reply=await h.webhook(h.msg(5,"ایجنت",{reply_to_message:{message_id:555,from:{id:0,is_bot:true},text:"Old worker answer"}}));
  check("kill: reply is ordinary task, no escalation",!reply.body.router_escalated&&h.tasks().length===before+1&&!h.get("SELECT escalated_at FROM router_tasks WHERE original_update_id=99").escalated_at);
  await h.webhook({update_id:6,callback_query:{id:"cb6",from:{id:0},data:"routeragent:99",message:{message_id:555,chat:{id:0,type:"private"},text:"Old worker answer"}}});
  check("kill: stale button does not escalate",!h.get("SELECT escalated_at FROM router_tasks WHERE original_update_id=99").escalated_at);
}

// 11) Worker memory: structured categories, forbidden rejection, auth.
{
  const h=await makeEnv([],[]);
  const okId=await h.muse("/muse/worker-memory",{action:"set",category:"identity",key:"name",value:"Fictional Assistant"});
  check("memory: structured identity allowed",okId.body.ok===true&&okId.body.structured===true);
  const okFree=await h.muse("/muse/worker-memory",{action:"set",category:"preferences",key:"units",value:"metric"});
  check("memory: free-form category allowed",okFree.body.ok===true);
  const badCat=await h.muse("/muse/worker-memory",{action:"set",category:"medical",key:"notes",value:"x"});
  check("memory: forbidden category rejected",badCat.status===400&&badCat.body.error==="forbidden_category");
  const badVal=await h.muse("/muse/worker-memory",{action:"set",category:"general",key:"note",value:"password: hunter2"});
  check("memory: credential value rejected",badVal.status===400&&badVal.body.error==="forbidden_category");
  const noAuth=await h.muse("/muse/worker-memory",{action:"list"},"wrong-secret");
  check("memory: auth required",noAuth.status===401);
  const list=await h.muse("/muse/worker-memory",{action:"list"});
  check("memory: list shows entries",list.body.entries.length===2);
}

// 12) Expired escalation window and ordinary follow-up replies.
{
  const h=await makeEnv([clef("simple",0.9)],[gpt("Short answer.")]);
  await h.webhook(h.msg(1,"What is 12 x 8?"));
  const sent=h.labelSent();
  h.db.prepare("UPDATE router_tasks SET expires_at=? WHERE original_update_id=1").run(Date.now()-1000);
  const esc=await h.webhook(h.msg(2,"agent",{reply_to_message:{message_id:sent.message_id,from:{id:0,is_bot:true},text:sent.body.text}}));
  check("expiry: late escalation ignored",esc.body.router_escalated===true&&h.tasks().length===0);
  await h.webhook(h.msg(3,"Explain more please",{reply_to_message:{message_id:sent.message_id,from:{id:0,is_bot:true},text:sent.body.text}}));
  check("follow-up: ordinary reply is a new task",h.tasks().length===1);
}

// 13) Six-question live checklist, mocked: 3 worker, 3 agent.
{
  const h=await makeEnv(
    [clef("simple",0.95),clef("simple",0.9),clef("simple",0.99),clef("agent",0.9),clef("agent",0.9),{answers:{route:{choice:"ambiguous",probabilities:{simple:0.2,ambiguous:0.4,agent:0.4}}}}],
    [gpt("Paris."),gpt("A happy chance discovery."),gpt("96."),gpt("It depends on the job.")]
  );
  await h.webhook(h.msg(1,"What is the capital of France?"));
  await h.webhook(h.msg(2,"What does serendipity mean?"));
  await h.webhook(h.msg(3,"What is 12 x 8?"));
  await h.webhook(h.msg(4,"قیمت دلار امروز چنده؟"));
  await h.webhook(h.msg(5,"Check my email"));
  await h.webhook(h.msg(6,"What is the best programming language?"));
  const labels=h.sent.filter(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  check("six: three worker answers plus middle band",labels.length===4);
  check("six: dollar and email escalate",h.tasks().length===2);
  check("six: best language has button",labels[3].body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data==="routeragent:6");
}

// 14) Default OFF: a fresh bot with no flag setting follows baseline flow.
{
  const h=await makeEnv([],[],false);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  await h.webhook(h.msg(2,"status"));
  check("default-off: plain tasks, no router",h.tasks().length===2&&!h.labelSent());
  check("default-off: no router model calls",h.clefCalls().length===0&&h.gptCalls().length===0);
  const auditTable=h.get("SELECT name FROM sqlite_master WHERE type='table' AND name='router_decisions'");
  check("default-off: no audit rows",!auditTable||h.all("SELECT * FROM router_decisions").length===0);
}

// 15) Answer timeout gets one light retry; send failure gets one fallback
//     send without reply parameters; both sends failing escalates.
{
  const h=await makeEnv([clef("simple",0.96)],[new Error("answer_model_timeout"),gpt("Paris.")]);
  await h.muse("/muse/worker-memory",{action:"set",category:"identity",key:"name",value:"Fictional "+"x".repeat(1500)});
  for(let i=1;i<=3;i++)h.db.prepare("INSERT INTO bot_messages(message_id,role,text,created_at) VALUES(?,?,?,?)").run(i,"owner","recent-"+i,Date.now());
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const sent=h.labelSent();
  check("timeout: light retry answers",!!sent&&sent.body.text.includes("Paris.")&&h.tasks().length===0);
  const light=h.gptCalls()[1];
  check("timeout: light prompt has no recent, same cap, low reasoning, truncated memory",!!light&&light.opts.max_tokens===2048&&light.opts.reasoning_effort==="low"&&!light.opts.messages[1].content.includes("recent-")&&light.opts.messages[0].content.length<2500);
  const audit=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  check("timeout: audit attempts",audit.outcome==="worker_answer"&&audit.answer_attempts===2);
}
{
  const h=await makeEnv([clef("simple",0.9)],[gpt("Paris.")],true,{failSends:1});
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const sends=h.sent.filter(s=>s.method==="sendMessage");
  check("send: fallback without reply parameters delivers",sends.length===2&&!!sends[0].body.reply_parameters&&!sends[1].body.reply_parameters&&h.tasks().length===0);
  check("send: fallback audit worker_answer",h.get("SELECT * FROM router_decisions WHERE original_update_id=1").outcome==="worker_answer");
}
{
  const h=await makeEnv([],[],true,{failSends:1});
  await h.webhook(h.msg(1,"status"));
  const sends=h.sent.filter(s=>s.method==="sendMessage");
  check("send: rule page fallback delivers without label",sends.length===2&&!sends[1].body.reply_parameters&&!sends[1].body.text.includes("worker generated")&&h.tasks().length===0);
}
{
  const h=await makeEnv([clef("simple",0.9)],[gpt("Paris.")],true,{failSends:2});
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const audit=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  check("send: both sends failing escalates",h.tasks().length===1&&audit.outcome==="escalated"&&audit.reason==="send_failed");
}

// 16) Lenient final-field extraction; reasoning-only output audits its
//     redacted shape and is never shown.
{
  const h=await makeEnv([clef("simple",0.9),clef("simple",0.9)],
    [{response:"Paris."},
     {choices:[{message:{content:"",reasoning_content:"secret chain of thought"},finish_reason:"length"}]},
     {choices:[{message:{content:"",reasoning_content:"more secret"},finish_reason:"length"}]}]);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  check("extract: alternate final field answers",!!h.labelSent()&&h.labelSent().body.text.includes("Paris."));
  await h.webhook(h.msg(2,"What is the capital of France?"));
  const audit=h.get("SELECT * FROM router_decisions WHERE original_update_id=2");
  const shape=JSON.parse(audit.output_shape||"{}");
  check("extract: reasoning-only escalates with shape",audit.reason==="answer_output_invalid"&&shape.content_len===0&&shape.reasoning_present===true&&shape.reasoning_len>0&&shape.finish_reason==="length");
  check("extract: reasoning never shown or stored",!JSON.stringify(h.sent).includes("secret")&&!String(audit.output_shape).includes("secret"));
}

// 17) Quota exhaustion: latch until next UTC day, one agent notice, rule
//     intents still answer, fast path returns after the reset day.
{
  const h=await makeEnv([new Error("429 quota exceeded: neurons allocation"),clef("simple",0.9)],[gpt("Paris.")]);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const notices=()=>h.all("SELECT * FROM updates WHERE kind='task' AND summary='Workers AI quota exhausted'");
  check("quota: first failure escalates and notifies once",h.tasks().length===2&&notices().length===1);
  check("quota: audit reason",h.get("SELECT * FROM router_decisions WHERE original_update_id=1").reason==="quota_exhausted");
  await h.webhook(h.msg(2,"What is the capital of France?"));
  check("quota: latched message escalates without model calls",h.clefCalls().length===1&&h.gptCalls().length===0&&notices().length===1);
  check("quota: latched audit reason",h.get("SELECT * FROM router_decisions WHERE original_update_id=2").reason==="quota_exhausted");
  await h.webhook(h.msg(3,"status"));
  check("quota: rule intent still answers",h.get("SELECT outcome FROM router_decisions WHERE original_update_id=3")?.outcome==="worker_answer");
  h.db.prepare("UPDATE settings SET value='2000-01-01' WHERE key='router_quota_exhausted_day'").run();
  await h.webhook(h.msg(4,"What is the capital of France?"));
  check("quota: fast path returns after reset day",h.clefCalls().length===2&&h.sent.some(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("Paris.")));
// 18) Button threshold boundary and button language. Confidence is the
// worker probability (simple + ambiguous) versus agent.
{
  const probs=(s,a,g)=>({answers:{route:{choice:"simple",probabilities:{simple:s,ambiguous:a,agent:g}}}});
  const h=await makeEnv([probs(0.5,0.25,0.25),probs(0.5,0.26,0.24),probs(0.2,0.3,0.5)],
    [gpt("A."),gpt("B."),gpt("پاسخ فارسی.")]);
  await h.webhook(h.msg(1,"First question"));
  await h.webhook(h.msg(2,"Second question"));
  await h.webhook(h.msg(3,"پایتخت فرانسه کجاست؟"));
  const labels=h.sent.filter(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  check("button: worker probability 0.75 shows button",!!labels[0].body.reply_markup);
  check("button: worker probability above 0.75 hides button",!labels[1].body.reply_markup);
  const audit=h.get("SELECT confidence FROM router_decisions WHERE original_update_id=1");
  check("confidence: simple+ambiguous summed",Math.abs(audit.confidence-0.75)<1e-9);
  check("button: Persian answer gets Persian button",labels[2].body.reply_markup?.inline_keyboard?.[0]?.[0]?.text==="پاسخ ایجنت");
  check("button: English answer gets English button",labels[0].body.reply_markup?.inline_keyboard?.[0]?.[0]?.text==="Agent answer");
}

// 26) No per-option probabilities: raw score kept, button forced.
{
  const h=await makeEnv([{answers:{route:{choice:"simple",confidence:0.99}}}],[gpt("Paris.")]);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const sent=h.labelSent();
  check("confidence: raw fallback forces button",!!sent.body.reply_markup);
  check("confidence: raw fallback audited",h.get("SELECT confidence FROM router_decisions WHERE original_update_id=1").confidence===0.99);
}

// 18) Button threshold boundary and button language.
{
  const h=await makeEnv([clef("simple",0.85),clef("simple",0.86),clef("simple",0.5)],
    [gpt("A."),gpt("B."),gpt("پاسخ فارسی.")]);
  await h.webhook(h.msg(1,"First question"));
  await h.webhook(h.msg(2,"Second question"));
  await h.webhook(h.msg(3,"پایتخت فرانسه کجاست؟"));
  const labels=h.sent.filter(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  check("button: 0.85 shows button",!!labels[0].body.reply_markup);
  check("button: 0.86 hides button",!labels[1].body.reply_markup);
  check("button: Persian answer gets Persian button",labels[2].body.reply_markup?.inline_keyboard?.[0]?.[0]?.text==="پاسخ ایجنت");
  check("button: English answer gets English button",labels[0].body.reply_markup?.inline_keyboard?.[0]?.[0]?.text==="Agent answer");
}

// 19) Duplicate webhook delivery answers once; thread id is preserved.
{
  const h=await makeEnv([clef("simple",0.9)],[gpt("Paris.")]);
  h.db.prepare("INSERT INTO settings(key,value) VALUES('parallel_enabled','1')").run();
  await h.webhook(h.msg(1,"What is the capital of France?",{message_thread_id:77}));
  await h.webhook(h.msg(1,"What is the capital of France?",{message_thread_id:77}));
  const labels=h.sent.filter(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  check("dedupe: one worker answer",labels.length===1&&h.clefCalls().length===1);
  check("thread: answer stays in thread",labels[0].body.message_thread_id===77);
  check("dedupe: one audit row",h.all("SELECT * FROM router_decisions").length===1);
}

// 20) Quota error from the answer model: no light retry, latch, one notice.
{
  const err=new Error("Too Many Requests");err.status=429;
  const h=await makeEnv([clef("simple",0.9)],[err]);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const audit=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  check("quota-answer: escalates, attempts 1,1",audit.reason==="quota_exhausted"&&audit.decision_attempts===1&&audit.answer_attempts===1&&h.gptCalls().length===1);
  check("quota-answer: one notice task",h.all("SELECT * FROM updates WHERE summary='Workers AI quota exhausted'").length===1);
  await h.webhook(h.msg(2,"agent: do it directly"));
  check("quota-answer: bypass still reaches agent while latched",h.tasks().some(t=>JSON.parse(t.payload).message?.text==="do it directly"));
}

// 21) Old audit table without output_shape migrates in place.
{
  const h=await makeEnv([clef("simple",0.9)],
    [{choices:[{message:{content:"",reasoning_content:"x"},finish_reason:"length"}]},
     {choices:[{message:{content:"",reasoning_content:"y"},finish_reason:"length"}]}],
    true,{oldAuditTable:true});
  await h.webhook(h.msg(1,"What is the capital of France?"));
  const audit=h.get("SELECT * FROM router_decisions WHERE original_update_id=1");
  check("migration: output_shape column added and filled",!!audit&&JSON.parse(audit.output_shape||"{}").finish_reason==="length");
}

// 22) Answer hygiene: HTML escaped, length capped, prompt text truncated.
{
  const h=await makeEnv([clef("simple",0.9)],[gpt("<b>bold</b> "+"x".repeat(4000))]);
  await h.webhook(h.msg(1,"q".repeat(3900)));
  const sent=h.labelSent();
  check("hygiene: answer HTML escaped",sent.body.text.includes("&lt;b&gt;")&&!sent.body.text.includes("<b>bold</b>"));
  check("hygiene: answer length capped",sent.body.text.length<=3100);
  check("hygiene: prompt message truncated",h.gptCalls()[0].opts.messages[1].content.length<4600&&h.clefCalls()[0].opts.state.length<5400);
}

// 23) Audit completeness invariant across a mixed workflow, and no owner
//     message text anywhere in the audit table.
{
  const h=await makeEnv(
    [clef("simple",0.9),clef("agent",0.9),clef("ambiguous",0.6)],
    [gpt("Paris."),gpt("It depends.")]);
  await h.webhook(h.msg(1,"What is the capital of France?"));
  await h.webhook(h.msg(2,"Check my secret mailbox"));
  await h.webhook(h.msg(3,"What is the best language?"));
  await h.webhook(h.msg(4,"status"));
  const rows=h.all("SELECT * FROM router_decisions ORDER BY original_update_id");
  check("audit: one row per routed message",rows.length===4);
  check("audit: outcomes match workflow",rows[0].outcome==="worker_answer"&&rows[1].reason==="agent_choice"&&rows[2].outcome==="worker_answer"&&rows[3].choice==="rule");
  check("audit: no owner text stored",!JSON.stringify(rows).includes("secret mailbox")&&!JSON.stringify(rows).includes("capital of France"));
}

// 24) Soak: fifty simple messages all worker-answered on first attempt.
{
  const clefs=Array.from({length:50},()=>clef("simple",0.9));
  const gpts=Array.from({length:50},(_,i)=>gpt("Answer "+i+"."));
  const h=await makeEnv(clefs,gpts);
  for(let i=1;i<=50;i++)await h.webhook(h.msg(i,"Simple question number "+i));
  const labels=h.sent.filter(s=>s.method==="sendMessage"&&String(s.body.text||"").includes("worker generated"));
  const rows=h.all("SELECT * FROM router_decisions WHERE outcome='worker_answer' AND answer_attempts=1");
  check("soak: 50/50 worker answers first attempt",labels.length===50&&rows.length===50&&h.tasks().length===0);
  check("soak: every answer call low reasoning, cap 2048",h.gptCalls().every(c=>c.opts.reasoning_effort==="low"&&c.opts.max_tokens===2048));
}

// 25) Task title generation: gpt-oss-20b, low reasoning, 12-word prompt.
{
  const h=await makeEnv([],[]);
  await h.webhook(h.msg(1,"agent: plan a detailed marketing campaign for the new shoe product launch"));
  await new Promise(r=>setTimeout(r,50));
  const call=h.aiCalls.find(c=>c.model.includes("gpt-oss-20b"));
  check("title: gpt-oss-20b with low reasoning",!!call&&call.opts.reasoning_effort==="low"&&call.opts.max_tokens>=256);
  check("title: prompt allows 12 words",!!call&&call.opts.messages[0].content.includes("maximum 12 words"));
  const row=h.get("SELECT task_title FROM updates WHERE update_id=1");
  check("title: stored from choices content",row.task_title==="Test title");
}

console.log(failures===0?"ALL HARNESS CHECKS PASSED":failures+" HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
