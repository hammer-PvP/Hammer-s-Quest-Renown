import {ID,CLONE,CURRENCIES,assertGM,eligible,factions,rankFor,esc} from "../constants.mjs";
import {reputationOf,historyFor} from "./reputation.mjs";
import {getEnabledClasses,getSavedClassCatalog,classKey} from "./class-catalog.mjs";
import {factionRanks,rankReached,benefitKind,benefitKey,benefitIcon,benefitDetail,removesOnLoss,
  bonusEffectData,OTHER_CLASS_SLOT,OTHER_CLASS_LABEL,KIND_LABELS} from "./rank-benefits.mjs";

const flag=(actor,name)=>actor?.getFlag(ID,name);
const uid=()=>foundry.utils.randomID();
const claims=actor=>Array.isArray(flag(actor,"rankRedemptions"))?flag(actor,"rankRedemptions"):[];
/** A withdrawn receipt stays in the history but no longer blocks a new claim. */
export const isActiveClaim=claim=>!claim.revokedAt;
const activeClaims=actor=>claims(actor).filter(isActiveClaim);
const sourceKey=(faction,rank,block,slot,item)=>`rank:${faction.uuid}:${rank.id}:${block.id}:${slot}:${item.id??item.uuid}`;
const claimGroup=(faction,rank,block)=>`${faction.uuid}:${rank.id}:${block.id}`;
/** These are sheet features: a second copy is never useful. Other Items simply stack. */
const UNIQUE_TYPES=new Set(["feat","spell","class","subclass","race","background","facility","renown"]);
const liveManager=new Map();

function validate(actor,faction){
  if(!eligible(actor))throw new Error("Choose a Character owned by a player.");
  if(faction?.getFlag(ID,"kind")!=="faction")throw new Error("Choose an HQR Faction.");
}
function ownedClasses(actor,definitions){
  const known=new Set();
  for(const item of actor.items??[]){
    if(item.type!=="class")continue;
    const identifier=classKey(item.system?.identifier,item.name),name=classKey(null,item.name);
    for(const entry of definitions){
      const matches=[entry.key,...(entry.definitions??[]).flatMap(d=>[
        classKey(d.identifier,d.name),classKey(null,d.name)
      ])];
      if(matches.includes(identifier)||matches.includes(name))known.add(entry.key);
    }
  }
  return known;
}
/** Synchronous class lookup from the saved catalog; also safe on a player client. */
export function actorClassSlots(actor){
  const saved=getSavedClassCatalog();
  const definitions=saved.selected.map(key=>({key,definitions:[...(saved.bindings[key]?.definitions??[]),
    ...(saved.known[key]?.name?[{name:saved.known[key].name}]:[])]}));
  const known=ownedClasses(actor,definitions);
  for(const item of actor.items??[])if(item.type==="class"){
    known.add(classKey(item.system?.identifier,item.name));known.add(classKey(null,item.name));
  }
  return known;
}
/** Which slots of a Class Specific block belong to a Character. */
export function matchingSlots(block,classes){
  const filled=Object.entries(block.classes??{}).filter(([,list])=>Array.isArray(list)&&list.length).map(([slot])=>slot);
  const own=filled.filter(slot=>slot!==OTHER_CLASS_SLOT&&classes.has(slot));
  return new Set(own.length?own:filled.filter(slot=>slot===OTHER_CLASS_SLOT));
}
function isOwned(actor,source,uuid){
  if(!UNIQUE_TYPES.has(source.type))return false;
  const normalizedName=String(source.name??"").trim().toLocaleLowerCase();
  return actor.items.some(i=>i.getFlag(ID,"sourceUuid")===uuid
    ||i.flags?.core?.sourceId===uuid||i.flags?.dnd5e?.sourceId===uuid
    ||i._stats?.compendiumSource===uuid
    ||(i.type===source.type&&String(i.name).trim().toLocaleLowerCase()===normalizedName));
}
const grantFlag=doc=>doc.getFlag?.(ID,"rankGrantKey")||doc.getFlag?.(ID,"rankRedemptionKey");
function grantedKeys(actor){
  return new Set([...actor.items,...(actor.effects??[])].map(grantFlag).filter(Boolean));
}
export function grantEvidence(actor,key){
  return actor.items.find(i=>grantFlag(i)===key)??(actor.effects??[]).find(e=>grantFlag(e)===key)??null;
}
export function pendingRankRedemption(actor){return flag(actor,"rankRedemptionPending")??null;}
export function rankAdvancementWindowOpen(actor){return Boolean(actor&&liveManager.get(actor.id)?.rendered);}
export function rankRedemptionHistory(actor){return claims(actor).slice();}

/** Catalog is always recomputed from current rank, Character classes, and receipts.
 * With resolve=false, only already loaded documents and Compendium indexes are
 * read, which keeps the cross-Character queue fast.
 */
export async function rankRewardCatalog(actor,faction,{classDefinitions=null,resolve=true}={}){
  validate(actor,faction);
  classDefinitions??=await getEnabledClasses();
  const classes=ownedClasses(actor,classDefinitions);
  const nameOf=key=>key===OTHER_CLASS_SLOT?OTHER_CLASS_LABEL
    :classDefinitions.find(c=>c.key===key)?.name??String(key).replace(/^class:/,"");
  const knownFaction=historyFor(actor).some(row=>row.factionUuid===faction.uuid);
  const renown=reputationOf(actor,faction.uuid);
  const prior=claims(actor),active=prior.filter(isActiveClaim);
  const keys=grantedKeys(actor);
  const ranks=factionRanks(faction).sort((a,b)=>Number(a.min)-Number(b.min));
  const rankRows=[];
  const sourceCache=new Map();
  let available=0;
  const lookup=async uuid=>{
    if(!uuid)return null;
    if(!sourceCache.has(uuid)){
      try{sourceCache.set(uuid,resolve?await fromUuid(uuid):fromUuidSync(uuid,{strict:false}));}
      catch{sourceCache.set(uuid,null);}
    }
    return sourceCache.get(uuid);
  };
  for(const rank of ranks){
    const reached=rankReached(rank,renown,ranks);
    const blocks=[];
    for(const block of rank.benefits??[]){
      const slots=block.type==="general"?null:matchingSlots(block,classes);
      const entries=block.type==="general"
        ?(block.items??[]).map(item=>({item,slot:"general",className:"All Classes",matchesClass:true}))
        :Object.entries(block.classes??{}).flatMap(([slot,items])=>
          (Array.isArray(items)?items:[]).map(item=>({item,slot,className:nameOf(slot),matchesClass:slots.has(slot)})));
      if(!entries.length)continue;
      const mode=block.choiceMode==="one"?"one":"all";
      const group=claimGroup(faction,rank,block);
      const groupPrefix=`rank:${faction.uuid}:${rank.id}:${block.id}:`;
      const groupClaimed=mode==="one"&&(active.some(c=>c.group===group)
        ||[...keys].some(key=>key.startsWith(groupPrefix)));
      const rewards=[];
      for(const {item,slot,className,matchesClass} of entries){
        const kind=benefitKind(item),key=sourceKey(faction,rank,block,slot,item);
        const receipt=active.find(c=>c.key===key)??null;
        const claimed=!!receipt||keys.has(key);
        const uuid=kind==="item"?String(item.uuid??""):"";
        const source=kind==="item"?await lookup(uuid):null;
        const missing=kind==="item"&&(resolve?source?.documentName!=="Item":!uuid);
        const alreadyOwned=kind==="item"&&!!source&&isOwned(actor,source,uuid);
        let status="Available";
        if(claimed)status="Claimed";
        else if(!knownFaction)status="No Reputation Record";
        else if(!reached)status=Number(rank.min)<0?`Only while ${rank.name}`:`Requires ${rank.name} (${rank.min})`;
        else if(!matchesClass)status="Other Class";
        else if(groupClaimed)status="Alternative Claimed";
        else if(missing)status="Source Missing";
        else if(alreadyOwned)status="Already Owned";
        const canClaim=status==="Available";
        if(canClaim)available++;
        const quantity=Math.max(1,Math.trunc(Number(item.quantity)||1));
        rewards.push({key,entry:item,receipt,kind,kindLabel:KIND_LABELS[kind],isItem:kind==="item",
          detail:kind==="item"?"":benefitDetail(item),hidden:!!item.hidden,removeOnLoss:removesOnLoss(item),
          name:String(item.name??source?.name??uuid),img:item.img||source?.img||benefitIcon(item),sourceUuid:uuid,
          rankName:rank.name,rankMin:rank.min,slot,className,status,canClaim,claimed,alreadyOwned,missing,group,mode,
          isChoice:mode==="one",quantity,showQuantity:kind==="item"&&quantity>1});
      }
      blocks.push({id:block.id,type:block.type,mode,isChoice:mode==="one",isGeneral:block.type==="general",rewards});
    }
    if(blocks.length)rankRows.push({id:rank.id,name:rank.name,min:rank.min,reached,blocks});
  }
  return {actorId:actor.id,factionUuid:faction.uuid,renown,rank:rankFor(faction,renown),knownFaction,
    ranks:rankRows,available,pending:pendingRankRedemption(actor),history:prior.slice().reverse()};
}

/** Every player Character with something to receive, for the Quartermaster queue. */
export async function pendingRewardQueue(){
  assertGM();
  const classDefinitions=await getEnabledClasses(),all=factions(),rows=[];
  for(const actor of game.actors.filter(eligible)){
    const known=new Set(historyFor(actor).map(r=>r.factionUuid));
    for(const faction of all.filter(f=>known.has(f.uuid))){
      const catalog=await rankRewardCatalog(actor,faction,{classDefinitions,resolve:false});
      if(catalog.available)rows.push({actorId:actor.id,actorName:actor.name,factionUuid:faction.uuid,
        factionName:faction.name,rank:catalog.rank,count:catalog.available});
    }
  }
  return rows.sort((a,b)=>a.actorName.localeCompare(b.actorName)||a.factionName.localeCompare(b.factionName));
}

function receiptFor(pending,extra={}){
  const {startedAt,effect,...base}=pending;
  return {...base,id:uid(),...extra,at:new Date().toISOString()};
}
async function finalizeClaim(actor,pending){
  const doc=grantEvidence(actor,pending.key);
  if(!doc)return false;
  const existing=claims(actor);
  if(!existing.some(row=>row.key===pending.key&&isActiveClaim(row))){
    const evidence=doc.documentName==="ActiveEffect"?{effectId:doc.id}:{itemId:doc.id};
    await actor.setFlag(ID,"rankRedemptions",[...existing,receiptFor(pending,evidence)]);
  }
  // Do not remove a different transaction's marker after an interrupted update.
  if(pendingRankRedemption(actor)?.id===pending.id)await actor.unsetFlag(ID,"rankRedemptionPending");
  return true;
}
export async function reconcileRankRedemption(actor){
  assertGM();
  const pending=pendingRankRedemption(actor);
  return pending?finalizeClaim(actor,pending):false;
}
function grantFlags(pending){
  return {rankGrantKey:pending.key,rankRedemptionKey:pending.key,rankFactionUuid:pending.factionUuid,
    rankId:pending.rankId,rankBlockId:pending.blockId};
}

/** The claim is saved BEFORE an Item or Effect is created, so interrupted delivery can be resumed safely. */
export async function redeemRankReward(actor,faction,key,{resume=false}={}){
  assertGM();validate(actor,faction);
  await reconcileRankRedemption(actor);
  let pending=pendingRankRedemption(actor);
  if(pending && (!resume||pending.key!==key))throw new Error("Complete or cancel the pending reward before starting another.");
  if(resume&&!pending)throw new Error("There is no pending reward to resume.");
  if(!pending){
    const catalog=await rankRewardCatalog(actor,faction);
    const selected=catalog.ranks.flatMap(r=>r.blocks.flatMap(b=>b.rewards)).find(r=>r.key===key);
    if(!selected?.canClaim)throw new Error(`Reward is not available: ${selected?.status??"Not found"}.`);
    const rank=catalog.ranks.find(r=>r.blocks.some(b=>b.rewards.some(i=>i.key===key)));
    const block=rank.blocks.find(b=>b.rewards.some(i=>i.key===key));
    const entry=selected.entry;
    pending={id:uid(),key,kind:selected.kind,group:selected.group,factionUuid:faction.uuid,factionName:faction.name,
      rankId:rank.id,rankName:rank.name,blockId:block.id,slot:selected.slot,
      sourceUuid:selected.sourceUuid,sourceName:selected.name,img:selected.img,detail:selected.detail,
      quantity:selected.quantity,removeOnLoss:selected.removeOnLoss,gmUserId:game.user.id,
      startedAt:new Date().toISOString()};
    if(selected.kind==="currency"||selected.kind==="privilege"){
      // Coins and receipt are written together: there is no half-delivered state.
      const currency=selected.kind==="currency"
        ?Object.fromEntries(CURRENCIES.map(k=>[k,Math.max(0,Math.trunc(Number(entry.currency?.[k])||0))]).filter(([,v])=>v>0)):null;
      const changes={[`flags.${ID}.rankRedemptions`]:[...claims(actor),receiptFor(pending,currency?{currency}:{})]};
      for(const [k,v] of Object.entries(currency??{}))changes[`system.currency.${k}`]=Number(actor.system?.currency?.[k]??0)+v;
      await actor.update(changes);
      return {completed:true};
    }
    if(selected.kind==="bonus")pending.effect=CLONE(entry.effect??{});
    await actor.setFlag(ID,"rankRedemptionPending",pending);
  }
  if(await reconcileRankRedemption(actor))return {completed:true,recovered:true};
  if(pending.kind==="bonus"){
    const data=bonusEffectData({name:pending.sourceName,img:pending.img,kind:"bonus",effect:pending.effect},
      {description:`Granted by ${esc(pending.factionName)} · ${esc(pending.rankName)}`,flags:{[ID]:grantFlags(pending)}});
    await actor.createEmbeddedDocuments("ActiveEffect",[data]);
    if(!await finalizeClaim(actor,pending))
      throw new Error("The Bonus was created, but its claim receipt needs recovery. Reopen Quartermaster.");
    return {completed:true};
  }
  const source=await fromUuid(pending.sourceUuid);
  if(source?.documentName!=="Item")throw new Error("Reward source is unavailable. The pending claim is preserved.");
  const itemData=source.toObject();delete itemData._id;
  if(itemData.system && "quantity" in itemData.system)
    itemData.system.quantity=Math.max(1,Math.trunc(Number(pending.quantity)||1));
  itemData.flags??={};itemData.flags[ID]={...(itemData.flags[ID]??{}),...grantFlags(pending),sourceUuid:pending.sourceUuid};
  // Tidy 5e Sheets groups rewards under the Faction's name; ignored by other sheets.
  if(game.modules.get("tidy5e-sheet")?.active)
    itemData.flags["tidy5e-sheet"]={section:faction.name,...(itemData.flags["tidy5e-sheet"]??{})};
  const advancements=source.system?.advancement;
  const hasAdvancement=Number(advancements?.size??0)>0 ||
    (Array.isArray(itemData.system?.advancement)?itemData.system.advancement.length>0:
      Object.keys(itemData.system?.advancement??{}).length>0);
  if(hasAdvancement){
    if(game.settings.get("dnd5e","disableAdvancements"))
      throw new Error("Native Advancements are disabled. The pending claim remains available to resume.");
    const Manager=advancementManager();
    if(!Manager?.forNewItem||!actor.system?.metadata?.supportsAdvancement)
      throw new Error("Native D&D5e Advancement delivery is unavailable. Nothing has been granted.");
    const running=liveManager.get(actor.id);
    if(running?.rendered)throw new Error("Finish or close the current Advancement window first.");
    const manager=Manager.forNewItem(actor,itemData);
    if(!manager.steps?.length)throw new Error("No valid native Advancement flow is available for this reward. Nothing has been granted.");
    liveManager.set(actor.id,manager);
    manager.render(true);
    return {pending:true,advancement:true};
  }
  // Recheck the receipt and Actor after the awaited source load.
  if(await reconcileRankRedemption(actor))return {completed:true,recovered:true};
  await actor.createEmbeddedDocuments("Item",[itemData]);
  if(!await finalizeClaim(actor,pending))
    throw new Error("Item was created, but its claim receipt needs recovery. Reopen this menu.");
  return {completed:true};
}
export const advancementManager=()=>game.dnd5e?.applications?.advancement?.AdvancementManager;
/** Shared with rank loss: one native Advancement window per Character at a time. */
export function openAdvancement(actor,manager){
  if(liveManager.get(actor.id)?.rendered)throw new Error("Finish or close the current Advancement window first.");
  liveManager.set(actor.id,manager);
  manager.render(true);
}

export async function cancelPendingRankRedemption(actor){
  assertGM();const pending=pendingRankRedemption(actor);
  if(!pending)return false;
  if(liveManager.get(actor.id)?.rendered)throw new Error("Close the native Advancement window before clearing the pending claim.");
  if(await finalizeClaim(actor,pending))throw new Error("The reward was delivered and its claim has been recorded.");
  await actor.unsetFlag(ID,"rankRedemptionPending");
  return true;
}

/** The D&D5e manager commits to the Actor only after all native choices have been completed. */
export function installRankRedemptionHooks(){
  Hooks.on("dnd5e.advancementManagerComplete",manager=>{
    if(!game.user?.isGM||!manager?.actor)return;
    const actor=manager.actor;
    if(liveManager.get(actor.id)===manager)liveManager.delete(actor.id);
    if(!pendingRankRedemption(actor))return;
    void reconcileRankRedemption(actor).catch(error=>console.error(`${ID} | Reward receipt`,error));
  });
}
export {activeClaims};
