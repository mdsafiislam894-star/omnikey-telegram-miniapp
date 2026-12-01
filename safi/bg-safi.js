import './shared.js';
import { updateGlobalSafiBadge } from '../js/badge-coordinator.js';
import { mergeSafiState } from '../js/safi-merge.js';
const PROFILE_VERSION='26.1.0';
const PROFILE_KEYS=['fullName','dateOfBirth','sex','religion','maritalStatus','bloodGroup','quota','height','weight','chest','nationality','nid','birthRegistration','mobile','email','holding','village','post','postalCode','district','upazila','union','ward','presentAddress','permanentAddress','fatherName','fatherMobile','fatherOccupation','fatherNid','fatherDob','motherName','motherMobile','motherOccupation','motherNid','motherDob','jscGpa','jscYear','jscRoll','jscRegistration','jscInstitution','jscBoard','sscGpa','sscYear','sscRoll','sscRegistration','sscInstitution','sscBoard','sscGroup','hscGpa','hscYear','hscRoll','hscRegistration','hscInstitution','hscBoard','hscGroup','college','honoursSubject','honoursSession','honoursRoll','honoursRegistration','honoursStatus','birthRegDate','birthIssuanceDate','birthInWords','birthIssuingOffice','passportStatus','passportNumber','departmentalStatus'];
const blankProfile=()=>Object.fromEntries(PROFILE_KEYS.map(key=>[key,{en:'',bn:''}]));
function normalizeProfile(input={}) { const profile=blankProfile(); for(const key of PROFILE_KEYS){const value=input?.[key]; if(value&&typeof value==='object') profile[key]={en:String(value.en??'').slice(0,1000),bn:String(value.bn??'').slice(0,1000)}; else if(typeof value==='string') profile[key]={en:value.slice(0,1000),bn:''};} return profile; }
function mergeMissingProfileKeys(input={}) { const merged={...DEFAULT_PROFILE,...(input&&typeof input==='object'?input:{})}; return normalizeProfile(merged); }
const toBanglaDigits=value=>String(value||'').replace(/\d/g,digit=>'০১২৩৪৫৬৭৮৯'[Number(digit)]);
const BENGALI_DIGIT_DEFAULTS=new Set(['dateOfBirth','height','weight','chest','nid','birthRegistration','mobile','holding','postalCode','ward','presentAddress','permanentAddress','fatherMobile','fatherNid','fatherDob','motherMobile','motherNid','motherDob','jscGpa','jscYear','jscRoll','jscRegistration','sscGpa','sscYear','sscRoll','sscRegistration','hscGpa','hscYear','hscRoll','hscRegistration','honoursSession','honoursRoll','honoursRegistration','birthRegDate','birthIssuanceDate']);
function localizeBanglaDigits(profile) { const localized=normalizeProfile(profile); for(const key of BENGALI_DIGIT_DEFAULTS) localized[key].bn=toBanglaDigits(localized[key].bn); return localized; }
const DEFAULT_PROFILE=blankProfile();
function repairKnownProfileMistake(input){return localizeBanglaDigits(input||DEFAULT_PROFILE);}
// ---------------------------------------------------------------------------
// v37 runtime: storage, deadline alerts, keyboard commands, message router.
// ---------------------------------------------------------------------------
const SAFI=globalThis.SafiShared;
const DEFAULT_SETTINGS={highlight:true,guard:true,autoRescan:true,notify:true,autoRun:true,followUp:true,learn:true,captureId:true};
const STORE_KEYS=['profile','trackedApps','enabled','profileHistory','formMappings','reminders','jobApplications','settings'];
const INJECT_FILES=['safi/shared.js','safi/content.js'];
const arr=v=>Array.isArray(v)?v:[];
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};

async function state(){
  const saved=await chrome.storage.local.get(STORE_KEYS);
  return {ok:true,
    profile:repairKnownProfileMistake(saved.profile?mergeMissingProfileKeys(saved.profile):DEFAULT_PROFILE),
    trackedApps:arr(saved.trackedApps),enabled:saved.enabled!==false,
    settings:{...DEFAULT_SETTINGS,...obj(saved.settings)},
    profileHistory:arr(saved.profileHistory),formMappings:obj(saved.formMappings),
    reminders:arr(saved.reminders),jobApplications:arr(saved.jobApplications)};
}
async function saveProfileWithHistory(input){
  const saved=await chrome.storage.local.get(['profile','profileHistory']);
  const previous=saved.profile?normalizeProfile(saved.profile):null;
  const next=normalizeProfile(input);
  let history=arr(saved.profileHistory);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(next))history=[{at:new Date().toISOString(),profile:previous},...history].slice(0,5);
  await chrome.storage.local.set({profile:next,profileHistory:history});
  const warnings=SAFI.validateProfile(next).map(({key,lang,level,reason})=>({key,lang,level,reason}));
  return {ok:true,historyCount:history.length,warnings};
}
function validUrl(raw){try{const url=new URL(String(raw||'').trim());if(!/^https?:$/.test(url.protocol)||url.username||url.password)return null;return {origin:url.origin,path:url.pathname||'/'};}catch{return null;}}

function normalizeJob(item){
  const it=obj(item);
  const title=String(it.title||'').trim();
  if(!title)return null;
  const deadline=/^\d{4}-\d{2}-\d{2}$/.test(String(it.deadline||''))?String(it.deadline):'';
  return {id:String(it.id||crypto.randomUUID()).slice(0,60),title:title.slice(0,120),organization:String(it.organization||'').slice(0,120),deadline,
    status:String(it.status||'Planning').slice(0,40),applicationId:String(it.applicationId||'').slice(0,100),fee:String(it.fee||'').slice(0,40),
    payment:String(it.payment||'Not paid').slice(0,40),url:String(it.url||'').slice(0,1000),notes:String(it.notes||'').slice(0,1000),
    updatedAt:new Date().toISOString()};
}
function normalizeReminder(item){
  const it=obj(item),title=String(it.title||'').trim().slice(0,120),date=String(it.date||'').trim();
  if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  return {id:String(it.id||crypto.randomUUID()).slice(0,60),title,date,createdAt:String(it.createdAt||new Date().toISOString())};
}
function normalizeMappings(input){
  const out={};
  for(const [site,map] of Object.entries(obj(input))){
    const clean={};
    for(const [selector,key] of Object.entries(obj(map)))if(selector&&(PROFILE_KEYS.includes(key)||key==='age'||key==='__ignore__'))clean[String(selector).slice(0,300)]=key;
    if(Object.keys(clean).length)out[String(site).slice(0,500)]=clean;
  }
  return out;
}
const countMappings=m=>Object.values(m||{}).reduce((n,v)=>n+Object.keys(v||{}).length,0);

// ----- Deadline alerts: badge on the toolbar icon + desktop notifications -----
const ALARM='safi-deadline-check';
const NOTIFY_AT=[3,1,0];
async function deadlineItems(){
  const saved=await chrome.storage.local.get(['jobApplications','reminders']);
  const items=[];
  for(const job of arr(saved.jobApplications))if(SAFI.isOpenStatus(job.status)&&['Planning','Application in progress','Payment pending'].includes(job.status)){
    const days=SAFI.daysUntil(job.deadline);if(days!==null)items.push({key:'job:'+job.id,kind:'job',title:job.title,org:job.organization,url:job.url,days});
  }
  for(const rem of arr(saved.reminders)){const days=SAFI.daysUntil(rem.date);if(days!==null&&days>=0)items.push({key:'rem:'+(rem.id||rem.createdAt),kind:'reminder',title:rem.title,org:'',url:'',days});}
  return items;
}
async function updateBadge(){
  try{
    const urgent=(await deadlineItems()).filter(i=>i.days<=3);
    const overdue=urgent.some(i=>i.days<0);
    await updateGlobalSafiBadge(urgent.length, overdue);
  }catch(_){}
}
async function runDeadlineCheck(){
  await updateBadge();
  const saved=await chrome.storage.local.get(['settings','notified']);
  if({...DEFAULT_SETTINGS,...obj(saved.settings)}.notify===false)return {ok:true,sent:0};
  const notified=obj(saved.notified);let sent=0;const today=new Date().toISOString().slice(0,10);
  for(const item of await deadlineItems()){
    const stage=item.days<0?'overdue':String(item.days);
    if(item.days>=0&&!NOTIFY_AT.includes(item.days))continue;
    const id=`${item.key}:${stage}`;
    if(notified[id])continue;
    const when=item.days<0?`was due ${-item.days} day(s) ago`:item.days===0?'is due today':item.days===1?'is due tomorrow':`is due in ${item.days} days`;
    try{await chrome.notifications.create(id,{type:'basic',iconUrl:'icons/icon-128.png',title:item.kind==='job'?'Application deadline':'Reminder',message:`${item.title}${item.org?' ('+item.org+')':''} ${when}.`,priority:2});notified[id]=today;sent++;}catch(_){}
  }
  for(const [id,day] of Object.entries(notified))if(Date.parse(day)<Date.now()-90*86400000)delete notified[id];
  await chrome.storage.local.set({notified});
  return {ok:true,sent};
}
async function ensureAlarm(){try{if(!(await chrome.alarms.get(ALARM)))chrome.alarms.create(ALARM,{delayInMinutes:1,periodInMinutes:180});}catch(_){}}

chrome.runtime.onInstalled.addListener(async()=>{
  const saved=await chrome.storage.local.get('profile');
  if(!saved.profile)await chrome.storage.local.set({profile:DEFAULT_PROFILE,trackedApps:[],enabled:true});
  else await chrome.storage.local.set({profile:repairKnownProfileMistake(saved.profile)});
  await ensureAlarm();await updateBadge();await syncTrackedScripts();
});
chrome.runtime.onStartup?.addListener(()=>{ensureAlarm();updateBadge();syncTrackedScripts();});
chrome.alarms?.onAlarm.addListener(alarm=>{if(alarm.name===ALARM)runDeadlineCheck();});
chrome.storage.onChanged?.addListener((changes,area)=>{if(area==='local'&&(changes.jobApplications||changes.reminders))updateBadge();});
chrome.notifications?.onClicked.addListener(async id=>{
  const match=/^job:([^:]+):/.exec(id);if(!match)return;
  const saved=await chrome.storage.local.get('jobApplications');
  const job=arr(saved.jobApplications).find(j=>j.id===match[1]);
  if(job&&validUrl(job.url))chrome.tabs.create({url:job.url});
});

// ----- Tracked sites: register the page script so Auto Fill can run by itself on them -----
// Only sites you tracked AND granted access to are registered. Untrack removes them again.
const scriptId=app=>'safi-'+[...(app.origin+app.path)].reduce((h,c)=>((h*31+c.charCodeAt(0))>>>0),7).toString(36);
async function syncTrackedScripts(){
  if(!chrome.scripting?.registerContentScripts||!chrome.scripting?.getRegisteredContentScripts)return {ok:false};
  try{
    const wanted=new Map();
    for(const app of (await state()).trackedApps){
      if(!(await chrome.permissions.contains({origins:[app.origin+'/*']})))continue;
      wanted.set(scriptId(app),{id:scriptId(app),matches:[app.path==='/'?app.origin+'/*':app.origin+app.path+'*'],js:['safi/shared.js','safi/autorun-flag.js','safi/content.js'],runAt:'document_idle',allFrames:true,persistAcrossSessions:true});
    }
    const existing=(await chrome.scripting.getRegisteredContentScripts()).filter(item=>item.id.startsWith('safi-'));
    const stale=existing.filter(item=>!wanted.has(item.id)).map(item=>item.id);
    if(stale.length)await chrome.scripting.unregisterContentScripts({ids:stale});
    const have=new Set(existing.map(item=>item.id)),add=[...wanted.values()].filter(item=>!have.has(item.id));
    if(add.length)await chrome.scripting.registerContentScripts(add);
    return {ok:true,registered:wanted.size};
  }catch(error){return {ok:false,error:error.message};}
}

// ----- Opening and injecting -----
async function inject(tabId){await chrome.scripting.executeScript({target:{tabId,allFrames:true},files:INJECT_FILES});}
async function openAndScan(raw){
  const app=validUrl(raw);if(!app)return {ok:false,error:'Enter a valid http or https link without embedded credentials.'};
  const url=String(raw||'').trim();
  const tab=await chrome.tabs.create({url,active:true});
  const run=async()=>{try{await inject(tab.id);await new Promise(r=>setTimeout(r,500));await chrome.tabs.sendMessage(tab.id,{type:'FULL_SCAN'});}catch(_){/* Browser-restricted pages cannot be injected into. */}};
  if(tab.status==='complete'){void run();return {ok:true};}
  const listener=(tabId,change)=>{if(tabId!==tab.id||change.status!=='complete')return;chrome.tabs.onUpdated.removeListener(listener);void run();};
  chrome.tabs.onUpdated.addListener(listener);
  try{const latest=await chrome.tabs.get(tab.id);if(latest?.status==='complete'){chrome.tabs.onUpdated.removeListener(listener);void run();}}catch(_){}
  setTimeout(()=>chrome.tabs.onUpdated.removeListener(listener),120000);
  return {ok:true};
}
// Keyboard shortcuts work on any http(s) page: Chrome grants activeTab when the command runs.
const COMMAND_MESSAGES={'scan-page':'FULL_SCAN','fill-verified':'AUTO_FILL','undo-fill':'UNDO_LAST_FILL'};
chrome.commands?.onCommand.addListener(async command=>{
  const type=COMMAND_MESSAGES[command];if(!type)return;
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id||!/^https?:/i.test(tab.url||''))return;
  try{await inject(tab.id);await chrome.tabs.sendMessage(tab.id,{type});}catch(_){}
});

// ----- Message router -----
const handlers={
  async GET_STATE(){return state();},
  async SAVE_PROFILE(m){if(!m.profile||typeof m.profile!=='object'||Array.isArray(m.profile))return {ok:false,error:'Invalid profile data.'};return saveProfileWithHistory(m.profile);},
  async RESTORE_PROFILE_VERSION(m){
    const saved=await chrome.storage.local.get(['profileHistory','profile']);const history=arr(saved.profileHistory);const index=Number(m.index);
    if(!Number.isInteger(index)||index<0||index>=history.length)return {ok:false,error:'That profile history version is unavailable.'};
    const target=history[index]?.profile;if(!target)return {ok:false,error:'Saved version is invalid.'};
    const current=saved.profile?normalizeProfile(saved.profile):null;
    const nextHistory=[...(current?[{at:new Date().toISOString(),profile:current}]:[]),...history.filter((_,i)=>i!==index)].slice(0,5);
    await chrome.storage.local.set({profile:normalizeProfile(target),profileHistory:nextHistory});
    return {ok:true};
  },
  async SAVE_FIELD_MAPPING(m){
    const saved=await chrome.storage.local.get('formMappings');const mappings=obj(saved.formMappings);
    const host=String(m.host||'').slice(0,255),path=String(m.path||'/').slice(0,500),selector=String(m.selector||'').slice(0,300),profileKey=String(m.profileKey||'').slice(0,100);
    if(!host||!selector||!(PROFILE_KEYS.includes(profileKey)||profileKey==='age'||profileKey==='__ignore__'))return {ok:false,error:'Choose a valid profile field and a named form control.'};
    const key=host+path;mappings[key]={...(mappings[key]||{}),[selector]:profileKey};
    await chrome.storage.local.set({formMappings:mappings});return {ok:true,mappingCount:countMappings(mappings)};
  },
  async DELETE_FIELD_MAPPING(m){
    const saved=await chrome.storage.local.get('formMappings');const mappings=obj(saved.formMappings);
    const key=m.key?String(m.key):String(m.host||'')+String(m.path||'/');
    if(mappings[key]){delete mappings[key][String(m.selector||'')];if(!Object.keys(mappings[key]).length)delete mappings[key];}
    await chrome.storage.local.set({formMappings:mappings});return {ok:true,mappingCount:countMappings(mappings)};
  },
  async SAVE_FORM_MAPPING(m){
    const key=String(m.key||'').slice(0,500);const mapping=m.mapping;
    if(!key||!mapping||typeof mapping!=='object'||Array.isArray(mapping))return {ok:false,error:'Invalid form mapping.'};
    const saved=await chrome.storage.local.get('formMappings');const mappings=obj(saved.formMappings);
    mappings[key]=normalizeMappings({[key]:mapping})[key]||{};await chrome.storage.local.set({formMappings:mappings});return {ok:true};
  },
  async SAVE_JOB_APPLICATION(m){
    const item=normalizeJob(m.item);if(!item)return {ok:false,error:'Enter an application or job title.'};
    const saved=await chrome.storage.local.get('jobApplications');
    const items=[item,...arr(saved.jobApplications).filter(x=>x.id!==item.id)].slice(0,100);
    await chrome.storage.local.set({jobApplications:items});return {ok:true,jobApplications:items};
  },
  async DELETE_JOB_APPLICATION(m){
    const saved=await chrome.storage.local.get('jobApplications');const items=arr(saved.jobApplications).filter(x=>x.id!==m.id);
    await chrome.storage.local.set({jobApplications:items});return {ok:true,jobApplications:items};
  },
  async SAVE_REMINDER(m){
    const item=normalizeReminder({title:m.title,date:m.date});if(!item)return {ok:false,error:'Enter a reminder title and valid date.'};
    const saved=await chrome.storage.local.get('reminders');const reminders=[...arr(saved.reminders),item].slice(-100);
    await chrome.storage.local.set({reminders});return {ok:true,reminders};
  },
  async DELETE_REMINDER(m){
    const saved=await chrome.storage.local.get('reminders');const reminders=arr(saved.reminders).filter(r=>(r.id||r.createdAt)!==m.id);
    await chrome.storage.local.set({reminders});return {ok:true,reminders};
  },
  async OPEN_AND_SCAN(m){return openAndScan(m.url);},
  async TRACK_CURRENT(m){
    const app=validUrl(m.url);if(!app)return {ok:false,error:'Only HTTP/HTTPS application pages can be tracked.'};
    const current=await state();
    const trackedApps=current.trackedApps.some(x=>x.origin===app.origin&&x.path===app.path)?current.trackedApps:[...current.trackedApps,app];
    await chrome.storage.local.set({trackedApps});const sync=await syncTrackedScripts();return {ok:true,trackedApps,autoRun:Boolean(sync.registered)};
  },
  async UNTRACK(m){
    const current=await state();const trackedApps=current.trackedApps.filter(x=>!(x.origin===m.origin&&x.path===m.path));
    await chrome.storage.local.set({trackedApps});await syncTrackedScripts();return {ok:true,trackedApps};
  },
  async SET_ENABLED(m){await chrome.storage.local.set({enabled:Boolean(m.enabled)});return {ok:true};},
  async SET_SETTINGS(m){
    const current=await state();const next={...current.settings};
    for(const key of Object.keys(DEFAULT_SETTINGS))if(typeof obj(m.settings)[key]==='boolean')next[key]=m.settings[key];
    await chrome.storage.local.set({settings:next});if(next.notify)runDeadlineCheck();return {ok:true,settings:next};
  },
  async IMPORT_ALL(m){
    const data=obj(m.data);const patch={};
    if(data.profile&&typeof data.profile==='object'&&!Array.isArray(data.profile)){const result=await saveProfileWithHistory(data.profile);if(!result.ok)return result;}
    if(Array.isArray(data.jobApplications))patch.jobApplications=data.jobApplications.map(normalizeJob).filter(Boolean).slice(0,100);
    if(Array.isArray(data.reminders))patch.reminders=data.reminders.map(normalizeReminder).filter(Boolean).slice(-100);
    if(data.formMappings)patch.formMappings=normalizeMappings(data.formMappings);
    if(Array.isArray(data.trackedApps))patch.trackedApps=data.trackedApps.map(x=>validUrl(String(obj(x).origin||'')+String(obj(x).path||'/'))).filter(Boolean).slice(0,100);
    if(data.settings)patch.settings={...DEFAULT_SETTINGS,...Object.fromEntries(Object.entries(obj(data.settings)).filter(([k,v])=>k in DEFAULT_SETTINGS&&typeof v==='boolean'))};
    await chrome.storage.local.set(patch);await updateBadge();await syncTrackedScripts();
    return {ok:true,imported:Object.keys(patch).concat(data.profile?['profile']:[])};
  },
  async SYNC_TRACKED(){return syncTrackedScripts();},
  async CAPTURE_APPLICATION(m){
    const id=String(m.applicationId||'').trim().slice(0,100);
    if(!id)return {ok:false,error:'No application ID.'};
    const saved=await chrome.storage.local.get('jobApplications');let items=arr(saved.jobApplications);
    if(items.some(job=>job.applicationId===id))return {ok:true,created:false,jobApplications:items};
    const app=validUrl(m.url);
    const match=app&&items.find(job=>{const u=validUrl(job.url);return u&&u.origin===app.origin&&SAFI.isOpenStatus(job.status);});
    let created=false;
    if(match){match.applicationId=id;if(['Planning','Application in progress'].includes(match.status))match.status='Submitted';match.updatedAt=new Date().toISOString();}
    else{const job=normalizeJob({title:String(m.title||m.host||'Application').slice(0,120),organization:String(m.host||''),status:'Submitted',applicationId:id,url:String(m.url||'')});items=[job,...items].slice(0,100);created=true;}
    await chrome.storage.local.set({jobApplications:items});return {ok:true,created,jobApplications:items};
  },
  async MERGE_ALL(m){
    const current=await state();
    const next=mergeSafiState(current,obj(m.data));
    await chrome.storage.local.set({
      profile:next.profile,
      jobApplications:next.jobApplications,
      reminders:next.reminders,
      trackedApps:next.trackedApps,
      formMappings:next.formMappings,
      settings:next.settings
    });
    await updateBadge();
    await syncTrackedScripts();
    return {ok:true};
  },
  async RUN_DEADLINE_CHECK(){return runDeadlineCheck();}
};

export const safiHandlers = handlers;
export { runDeadlineCheck, syncTrackedScripts };
