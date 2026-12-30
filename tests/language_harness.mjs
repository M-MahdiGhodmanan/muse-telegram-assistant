// Behavioral harness for the bilingual menu/dashboard UI: English is the
// template default, the home-menu language button switches to Persian and
// persists in settings, the dashboard follows, and the mini app exposes the
// same persisted choice with a set-language action. Mini app HTML carries
// the toggle button, both string sets, and RTL switching.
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
const worker=(await import("../src/worker/worker.js?lang=1")).default;
const webhook=async update=>{
  const req=new Request("https://example.test/telegram/CHANGE_ME_RANDOM_PATH",{method:"POST",headers:{"x-telegram-bot-api-secret-token":"CHANGE_ME_WEBHOOK_SECRET","content-type":"application/json"},body:JSON.stringify(update)});
  const resp=await worker.fetch(req,env);
  return {status:resp.status,body:await resp.json().catch(()=>({}))};
};
const msg=(update_id,text)=>({update_id,message:{message_id:update_id*10,from:{id:0},chat:{id:0,type:"private"},text}});
const callback=(update_id,data)=>({update_id,callback_query:{id:"cb"+update_id,from:{id:0},message:{message_id:500,chat:{id:0}},data}});
const lastSend=()=>sent.filter(s=>s.method==="sendMessage").at(-1);
const lastEdit=()=>sent.filter(s=>s.method==="editMessageText").at(-1);
const btnTexts=m=>JSON.stringify(m?.body?.reply_markup||{});

// Default English home with a Persian language button.
await webhook(msg(1,"/start"));
check("default: home in English",String(lastSend().body.text).includes("Hello! I am Muse"));
check("default: language button offers Persian",btnTexts(lastSend()).includes("فارسی"));

// Toggle to Persian from the menu; choice persists in settings.
await webhook(callback(2,"lang:fa:home:"));
check("toggle: home re-rendered in Persian",String(lastEdit().body.text).includes("سلام! من Muse هستم"));
check("toggle: button now offers English",btnTexts(lastEdit()).includes("English"));
check("toggle: command descriptions follow language",
  sent.some(s=>s.method==="setMyCommands"&&s.body.commands?.some(c=>c.command==="dashboard"&&c.description.includes("داشبورد"))));
check("toggle: persisted in settings",
  db.prepare("SELECT value FROM settings WHERE key='ui_language'").get()?.value==="fa");

// Dashboard follows the persisted language.
await webhook(msg(3,"/dashboard"));
check("dashboard: Persian after toggle",String(lastSend().body.text).includes("داشبورد بات"));

// Mini app: state carries the language; set-language persists both ways.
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
const miniapp=async(action,extra={})=>{
  const req=new Request("https://example.test/miniapp/api/"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({initData:initData(),...extra})});
  const resp=await worker.fetch(req,env);
  return {status:resp.status,body:await resp.json().catch(()=>({}))};
};
const state1=await miniapp("state");
check("miniapp: state language is fa",state1.body.language==="fa"&&state1.body.dashboard.language==="fa");
const setEn=await miniapp("set-language",{language:"en"});
check("miniapp: set-language en ok",setEn.body.ok===true&&setEn.body.language==="en");
const state2=await miniapp("state");
check("miniapp: state language persisted en",state2.body.language==="en");
const bad=await miniapp("set-language",{language:"de"});
check("miniapp: bad language rejected",bad.status===400&&bad.body.ok===false);

// Mini app HTML: toggle button, both string sets, RTL switching.
const htmlResp=await worker.fetch(new Request("https://example.test/miniapp"),env);
const html=await htmlResp.text();
check("miniapp html: language toggle button",html.includes('id="lang-toggle"'));
check("miniapp html: Persian strings present",html.includes("داشبورد بات")&&html.includes("تسک‌های باز"));
check("miniapp html: English strings present",html.includes("Bot dashboard")&&html.includes("Open tasks"));
check("miniapp html: RTL switching",html.includes('document.documentElement.dir=curLang==="fa"?"rtl":"ltr"'));

console.log(failures===0?"ALL LANGUAGE HARNESS CHECKS PASSED":failures+" LANGUAGE HARNESS CHECKS FAILED");
process.exit(failures===0?0:1);
