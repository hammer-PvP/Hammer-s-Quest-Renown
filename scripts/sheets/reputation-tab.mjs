import {ID,factions,quests,DEFAULT_RANKS} from '../constants.mjs';
import {reputationOf,historyFor} from '../services/reputation.mjs';
import {progressOf} from '../services/documents.mjs';
import {factionRanks,currentRank,nextRank,benefitKind,benefitIcon,benefitDetail,benefitKey,KIND_LABELS} from '../services/rank-benefits.mjs';
import {rankRedemptionHistory,isActiveClaim,actorClassSlots,matchingSlots} from '../services/rank-redemption.mjs';
import {needsGMAttention} from '../services/rank-loss.mjs';

const TEMPLATE=`modules/${ID}/templates/reputation-tab.hbs`;
const ICON=`modules/${ID}/assets/book-feather.svg`;
const TAB_ID='hqr-reputation';
let installed=false;

/** Benefits of one rank that this viewer may see and that fit the Character. */
function visibleBenefits(rank,classes,claimedEntry){
  return (rank?.benefits??[]).flatMap(block=>{
    const slots=block.type==='general'?null:matchingSlots(block,classes);
    const list=block.type==='general'?(block.items??[]):[...slots].flatMap(slot=>block.classes[slot]);
    // A player never learns that a Hidden benefit exists.
    return list.filter(e=>e.name&&(game.user.isGM||!e.hidden)&&!claimedEntry(rank,block,e)).map(e=>({
      name:e.name,img:benefitIcon(e),kind:KIND_LABELS[benefitKind(e)],detail:benefitDetail(e),
      hidden:!!e.hidden,choice:block.choiceMode==='one'}));
  });
}
function activeQuests(actor){
  if(actor.type!=='character')return [];
  return quests().filter(q=>['accepted','in-progress'].includes(progressOf(q,actor.id))&&(game.user.isGM||q.testUserPermission(game.user,'OBSERVER')))
    .map(q=>({id:q.id,name:q.name,factionUuid:q.getFlag(ID,'factionUuid')??''}));
}
/** Shared by the native sheet and Tidy 5e Sheets. Shows only this Actor's own ledger. */
export function reputationContext(actor){
  const ledger=historyFor(actor),isGM=!!game.user.isGM,isGroup=actor.type==='group';
  const active=activeQuests(actor),shown=new Set();
  const receipts=isGroup?[]:rankRedemptionHistory(actor).filter(isActiveClaim);
  const classes=isGroup?new Set():actorClassSlots(actor);
  const cards=factions().filter(f=>ledger.some(e=>e.factionUuid===f.uuid)).map(f=>{
    const value=reputationOf(actor,f.uuid),ranks=factionRanks(f);
    const rank=currentRank(ranks.length?ranks:DEFAULT_RANKS,value),next=nextRank(ranks,value);
    const claimed=(r,block,entry)=>receipts.some(c=>c.factionUuid===f.uuid&&c.rankId===r.id&&c.blockId===block.id
      &&c.key.endsWith(`:${benefitKey(entry)}`));
    const own=active.filter(q=>q.factionUuid===f.uuid);own.forEach(q=>shown.add(q.id));
    return {uuid:f.uuid,name:f.name,image:f.getFlag(ID,'image')??'',value,rank:rank?.name??'Unranked',negative:value<0,
      next:next?.name??'',nextMin:next?.min??'',progress:next?Math.round(value/Number(next.min)*100):100,
      granted:receipts.filter(c=>c.factionUuid===f.uuid).map(c=>({name:c.sourceName,img:c.img||benefitIcon(c),kind:KIND_LABELS[benefitKind(c)],detail:c.detail??''})),
      current:isGroup?[]:visibleBenefits(rank,classes,claimed),upcoming:isGroup||!next?[]:visibleBenefits(next,classes,()=>false),
      quests:own};
  });
  return {actorId:actor.id,isGM,isGroup,canRedeem:isGM&&!isGroup,cards,attention:isGM&&!isGroup&&needsGMAttention(actor),
    otherQuests:active.filter(q=>!shown.has(q.id))};
}
/** Native D&D5e Character and Group sheets. */
export function installReputationTabs(){
  if(installed)return;
  const target=game.dnd5e?.applications?.actor;
  if(!target?.CharacterActorSheet||!target?.GroupActorSheet){
    console.warn(`${ID} | Native D&D5e sheet classes unavailable; Reputation header control remains accessible.`);
    return;
  }
  installed=true;
  for(const sheetClass of [target.CharacterActorSheet,target.GroupActorSheet]){
    if(!sheetClass.TABS.some(tab=>tab.tab==='reputation')){
      const tab={tab:'reputation',label:'Reputation',icon:'fa-solid fa-book-open'};
      if(sheetClass===target.CharacterActorSheet){delete tab.icon;tab.svg=ICON;}
      else tab.icon='hqr-book-feather-tab-icon';
      sheetClass.TABS=[...sheetClass.TABS,tab];
    }
    sheetClass.PARTS={...sheetClass.PARTS,reputation:{container:{classes:['tab-body'],id:'tabs'},template:TEMPLATE,scrollable:['']}};
  }
  Hooks.on('dnd5e.prepareSheetContext',(app,partId,context)=>{
    if(partId!=='reputation')return;
    if(![target.CharacterActorSheet,target.GroupActorSheet].some(klass=>app instanceof klass))return;
    context.hqr=reputationContext(app.actor??app.document);
  });
}
/** Tidy 5e Sheets keeps its own tab registry and ignores the native TABS. */
export function registerTidyTabs(api){
  const tab=()=>new api.models.HandlebarsTab({title:'Reputation',iconClass:'fa-solid fa-book-open',tabId:TAB_ID,
    path:`/${TEMPLATE}`,tabContentsClasses:['hqr-tidy-tab'],
    getData:context=>({hqr:{...reputationContext(context.actor??context.document),tidy:true}})});
  api.registerCharacterTab(tab());
  api.registerGroupTab(tab());
}
