import {ID,isGM,report,esc,factions} from "./constants.mjs";
import {roots,reconcileAccess,synchronizeQuestFolders} from "./services/documents.mjs";
import {FactionApp} from "./apps/faction-app.mjs";
import {QuestApp} from "./apps/quest-app.mjs";
import {ReputationApp} from "./apps/reputation-app.mjs";
import {RankRedemptionApp} from "./apps/rank-redemption-app.mjs";
import {installRankRedemptionHooks} from "./services/rank-redemption.mjs";
import {QuestManagerApp} from "./apps/quest-manager-app.mjs";
import {QuestLifecycleApp} from "./apps/quest-lifecycle-app.mjs";
import {installRankLossHooks,actorsNeedingAttention} from "./services/rank-loss.mjs";
import {installReputationTabs,registerTidyTabs} from "./sheets/reputation-tab.mjs";
import {renderQuestStatus} from "./sheets/quest-status.mjs";
import {registerReputationSettings,migrateReputationSchema,isRenownBatchRunning} from "./services/batch-reputation.mjs";
import {registerClassCatalogSettings} from "./services/class-catalog.mjs";
import {registerFolderColorSettings} from "./services/folder-settings.mjs";
import {questDeletionStatus} from "./services/quest-deletion.mjs";
import {HQRModuleSettingsApp} from "./apps/module-settings-app.mjs";

function startFaction(doc=null){ if(!isGM())return;new FactionApp(doc).render(true); }
function startQuest(doc=null){ if(!isGM())return;new QuestApp(doc).render(true); }
function startQuestManager(){if(!isGM())return;new QuestManagerApp().render(true);}
function startQuestLifecycle(doc,mode='giving'){if(!isGM())return;new QuestLifecycleApp(doc,mode).render(true);}
function startReputation(actor=null,faction=null){new ReputationApp(actor,{hqrFactionUuid:faction?.uuid??""}).render(true);}
function startRankRewards(actor=null,faction=null){if(!isGM())return;new RankRedemptionApp(actor,faction).render(true);}
/** The asterisk stays until the GM has reviewed every loss in Quartermaster. */
function markAttention(button){
  const names=actorsNeedingAttention().map(a=>a.name);
  button.querySelector('.hqr-asterisk')?.remove();
  button.title=names.length?`Something left the sheet of: ${names.join(', ')}`:`Hammer's Quest & Renown — Quartermaster`;
  if(names.length){const mark=document.createElement('span');mark.className='hqr-asterisk';mark.textContent='*';button.append(mark);}
}
function refreshAttention(){if(isGM())document.querySelectorAll('[data-hqr-attention]').forEach(markAttention);}
function addDirectoryButtons(app,html){
  if(!isGM())return;
  const root=html?.[0]??html??app?.element;
  if(!(root instanceof HTMLElement) || root.querySelector('.hqr-directory-tools'))return;
  const header=root.querySelector('.directory-header');
  const actions=header?.querySelector('.header-actions');
  // V14: .header-actions is the native *horizontal* Create Entry / Create Folder
  // flex row. Do not append HQR buttons to it: they collide at sidebar width.
  const row=document.createElement('div');row.className='hqr-directory-tools';
  const buttons=[['fa-shield-halved','Factions',()=>startFaction()],['fa-list-check','Quest Manager',()=>startQuestManager()],['fa-warehouse','Quartermaster',()=>startRankRewards()],['fa-book-open','Renown',()=>startReputation()]];
  for(const [icon,label,cb] of buttons){
    const btn=document.createElement('button');btn.type='button';
    btn.className='hqr-directory-button';
    btn.setAttribute('aria-label',label);
    btn.title=`Hammer's Quest & Renown — ${label}`;
    btn.innerHTML=`<i class="fa-solid ${icon}" aria-hidden="true"></i><span class="hqr-directory-label">${label}</span>`;
    if(label==='Quartermaster'){btn.dataset.hqrAttention='';markAttention(btn);}
    btn.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();cb();});
    row.append(btn);
  }
  if(header && actions){
    // Put the custom row directly after the native actions' top-level wrapper,
    // never inside the native actions themselves (which caused v0.1.9 overlap).
    let nativeRow=actions;
    while(nativeRow.parentElement && nativeRow.parentElement!==header)nativeRow=nativeRow.parentElement;
    if(nativeRow.parentElement===header){
      nativeRow.after(row);
      header.classList.add('hqr-directory-header-stacked');
      return;
    }
  }
  if(header){
    header.append(row);
    header.classList.add('hqr-directory-header-stacked');
    return;
  }
  // Fallback for nonstandard sidebar DOM: a separate sibling below the toolbar.
  const fallback=root.querySelector('.header-actions')??root.querySelector('header');
  if(fallback)fallback.after(row);
}

function attachItemTooltips(root){
  if(!(root instanceof HTMLElement) || root.dataset.hqrTooltips==='true')return;
  root.dataset.hqrTooltips='true';
  let current=null;let popup=null;
  const hide=()=>{popup?.remove();popup=null;current=null;};
  root.addEventListener('mouseover',async event=>{
    const link=event.target.closest?.('.hqr-journal a.content-link[data-uuid]');
    if(!link || link===current)return;
    hide();current=link;
    const uuid=link.dataset.uuid;
    try{
      const item=await fromUuid(uuid);
      if(current!==link || item?.documentName!=='Item')return;
      // A GM can see the entire document; a player only sees documents already accessible to that client.
      const details=String(item.system?.description?.value??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,500);
      popup=document.createElement('div');popup.className='hqr-reward-tooltip';
      const image=item.img?`<img src="${esc(item.img)}" alt="">`:'';
      popup.innerHTML=`${image}<div><strong>${esc(item.name)}</strong><small>${esc(item.type)}</small>${details?`<p>${esc(details)}</p>`:''}</div>`;
      document.body.append(popup);
      const rect=link.getBoundingClientRect();
      popup.style.left=`${Math.max(8,Math.min(window.innerWidth-330,rect.left))}px`;
      popup.style.top=`${Math.max(8,Math.min(window.innerHeight-190,rect.bottom+7))}px`;
    }catch{ /* Source Item may be inaccessible; the tooltip is optional. */ }
  });
  root.addEventListener('mouseout',event=>{
    if(current && event.target.closest?.('.hqr-journal a.content-link[data-uuid]')===current && !current.contains(event.relatedTarget))hide();
  });
  root.addEventListener('mouseleave',hide);
}
function addJournalSheetButton(app,html){
  const source=app?.document??app?.object;
  const journal=source?.documentName==="JournalEntryPage"?source.parent:source;
  if(journal?.documentName!=="JournalEntry"||!["quest","faction"].includes(journal.getFlag(ID,'kind')))return;
  const root=html?.[0]??html??app.element;
  if(!(root instanceof HTMLElement))return;
  attachItemTooltips(root);
  renderQuestStatus(app,root);
  // Foundry V14 renders JournalEntry windows through ApplicationV2. Their
  // header action is registered below with getHeaderControlsApplicationV2.
  // Do not inject a second legacy button into the chrome on render hooks:
  // that used to overlap header actions and retained detached page fragments.

}
function isDndActorSheet(app){
  const actor=app?.actor??app?.document;
  const sheetClass=foundry.applications.sheets?.ActorSheetV2;
  return !!(actor && ['group','character'].includes(actor.type) && app?.document===actor && (sheetClass ? app instanceof sheetClass : /ActorSheet/.test(app?.constructor?.name??'')));
}
Hooks.once('init',()=>{
  registerReputationSettings();
  registerClassCatalogSettings();
  registerFolderColorSettings();
  game.settings.registerMenu(ID,"worldConfiguration",{
    name:"World Configuration",label:"Open Settings",
    hint:"Configure eligible classes and native Journal folder names/colors for this World.",
    icon:"fa-solid fa-sliders",type:HQRModuleSettingsApp,restricted:true
  });
  console.info(`${ID} | Initializing v${game.modules.get(ID)?.version??''}`);
});
// Tidy fires this from inside its own asynchronous setup, so listen from module load.
Hooks.once('tidy5e-sheet.ready',api=>{
  if(game.system.id!=='dnd5e')return;
  try{registerTidyTabs(api);installReputationClickHandler();}catch(error){console.error(`${ID} | Tidy 5e Sheets tab`,error);}
});
Hooks.once('ready',async()=>{
  if(game.system.id!=="dnd5e"){ui.notifications.warn("Hammer's Quest & Renown is designed for D&D5e 6.x.");return;}
  installReputationTabs();
  if(isGM())installRankRedemptionHooks();
  installReputationClickHandler();
  game.modules.get(ID).api={openFactions:startFaction,newQuest:()=>startQuest(),editQuest:startQuest,
    openQuestManager:startQuestManager,openQuestLifecycle:startQuestLifecycle,openReputation:startReputation,openRankRewards:startRankRewards,openQuartermaster:startRankRewards,openSettings:()=>isGM()&&new HQRModuleSettingsApp().render(true),reconcileAccess};
  if(!isGM())return;
  try {const migrated=await migrateReputationSchema();if(!migrated)await synchronizeQuestFolders();await reconcileAccess();installRankLossHooks();}catch(error){report(error,'Initialization failed');}
});

// A single delegated listener survives native partial renders, Tidy redraws and F5.
// Every target carries its own ids; never rely on timing of render hooks.
let reputationClickInstalled=false;
function installReputationClickHandler(){
  if(reputationClickInstalled)return;
  reputationClickInstalled=true;
  document.addEventListener('click',event=>{
    const target=event.target instanceof Element?event.target.closest('.hqr-native-reputation [data-hqr-action]'):null;
    if(!target)return;
    const action=target.dataset.hqrAction;
    const journal=game.journal.get(target.dataset.questId);
    const actor=game.actors.get(target.dataset.hqrActorId);
    const faction=factions().find(f=>f.uuid===target.dataset.factionUuid)??null;
    event.preventDefault();event.stopPropagation();
    if(action==='open-quest'){
      if(journal&&(isGM()||journal.testUserPermission(game.user,'OBSERVER')))journal.sheet?.render(true);
      return;
    }
    if(!isGM()||!actor||!['character','group'].includes(actor.type))return;
    if(action==='adjust')startReputation(actor,faction);
    else if(action==='redeem')startRankRewards(actor,faction);
    else if(action==='turnin'&&journal)new QuestLifecycleApp(journal,'turnin',{hqrActorId:actor.id}).render(true);
  },true);
}

// Native Journal Directory, including the V14 ApplicationV2 sidebar.
Hooks.on('renderJournalDirectory',(app,html)=>addDirectoryButtons(app,html));
Hooks.on('renderApplicationV2',(app,element)=>{
  if(app?.constructor?.name==='JournalDirectory')addDirectoryButtons(app,element);
  if(['JournalEntry','JournalEntryPage'].includes(app?.document?.documentName))addJournalSheetButton(app,element);
});
Hooks.on('renderJournalSheet',(app,html)=>addJournalSheetButton(app,html));
Hooks.on('renderJournalEntryPageSheet',(app,html)=>addJournalSheetButton(app,html));
Hooks.on('getHeaderControlsApplicationV2',(app,controls)=>{
  if(isDndActorSheet(app)){
    const actor=app.actor??app.document;
    if(game.user.isGM || actor.testUserPermission(game.user,'OBSERVER')){
      if(!controls.some(c=>c.action==='hqrOpenReputation'))controls.push({action:'hqrOpenReputation',label:'Reputation',icon:'fa-solid fa-book-open',visible:true,onClick:()=>startReputation(actor)});
    }
  }
  if(isGM() && app?.document?.documentName==='JournalEntry'){
    const journal=app.document;
    if(['faction','quest'].includes(journal.getFlag(ID,'kind'))){
      if(!controls.some(c=>c.action==='hqrEditJournal'))controls.push({action:'hqrEditJournal',label:journal.getFlag(ID,'kind')==='quest'?'Edit Quest':'Edit Faction',icon:'fa-solid fa-pen-to-square',visible:true,onClick:()=>journal.getFlag(ID,'kind')==='quest'?startQuest(journal):startFaction(journal)});
    }
  }
});
// Native permissions can be manually modified by a GM. Re-apply the Observer-only contract.
let checkQueued=false;
function queuePermissions(){
  if(!isGM()||checkQueued)return;checkQueued=true;
  queueMicrotask(async()=>{checkQueued=false;try{await reconcileAccess();}catch(e){console.error(`${ID} | permission check`,e);}});
}
Hooks.on('updateActor',(actor,change)=>{
  if(change.ownership||change.system?.members||(change.flags?.[ID]?.ledger && !isRenownBatchRunning()))queuePermissions();
});
Hooks.on('updateActor',(actor,change)=>{if(change.flags?.[ID])refreshAttention();});
Hooks.on('createUser',queuePermissions);
Hooks.on('updateUser',queuePermissions);
Hooks.on('updateJournalEntry',(journal,change)=>{
  if(journal.getFlag(ID,'kind')==='quest'){
    const sheet=journal.sheet;
    if(sheet?.rendered)renderQuestStatus(sheet,sheet.element);
  }
  if(['quest','faction'].includes(journal.getFlag(ID,'kind')) && (change.ownership||change.flags?.[ID]))queuePermissions();
});

Hooks.on('updateJournalEntryPage',page=>{if(page.getFlag(ID,'gmOnly'))queuePermissions();});

// Prevent native Journal Directory deletion from bypassing the same protection
// as Quest Manager (including paid Quests and interrupted transactions).
Hooks.on('preDeleteJournalEntry',journal=>{
  if(journal.getFlag(ID,'kind')!=='quest')return;
  const check=questDeletionStatus(journal);
  if(check.allowed)return;
  if(game.user?.isGM)ui.notifications.warn(`Cannot delete Quest: ${check.reason}`);
  return false;
});
