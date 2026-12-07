import {ID,assertGM,eligible,rankFor} from "../constants.mjs";
import {reputationOf,historyFor} from "./reputation.mjs";
import {getEnabledClasses,classKey} from "./class-catalog.mjs";

const flag=(actor,name)=>actor?.getFlag(ID,name);
const uid=()=>foundry.utils.randomID();
const claims=actor=>Array.isArray(flag(actor,"rankRedemptions"))?flag(actor,"rankRedemptions"):[];
const sourceKey=(faction,rank,block,slot,item)=>`rank:${faction.uuid}:${rank.id}:${block.id}:${slot}:${item.id??item.uuid}`;
const claimGroup=(faction,rank,block)=>`${faction.uuid}:${rank.id}:${block.id}`;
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
function isOwned(actor,source,uuid){
  const normalizedName=String(source.name??"").trim().toLocaleLowerCase();
  return actor.items.some(i=>i.getFlag(ID,"sourceUuid")===uuid
    ||i.flags?.core?.sourceId===uuid||i.flags?.dnd5e?.sourceId===uuid
    ||i._stats?.compendiumSource===uuid
    ||(i.type===source.type&&String(i.name).trim().toLocaleLowerCase()===normalizedName));
}
function grantedKeys(actor){
  return new Set(actor.items.map(i=>i.getFlag(ID,"rankGrantKey")||i.getFlag(ID,"rankRedemptionKey")).filter(Boolean));
}
function verifyClaimEvidence(actor,pending){
  return actor.items.find(i=>i.getFlag(ID,"rankGrantKey")===pending.key||i.getFlag(ID,"rankRedemptionKey")===pending.key);
}
export function pendingRankRedemption(actor){return flag(actor,"rankRedemptionPending")??null;}
export function rankAdvancementWindowOpen(actor){return Boolean(actor&&liveManager.get(actor.id)?.rendered);}
export function rankRedemptionHistory(actor){return claims(actor).slice();}

/** Catalog is always recomputed from current rank, Character classes, and permanent receipts. */
export async function rankRewardCatalog(actor,faction){
  validate(actor,faction);
  const classDefinitions=await getEnabledClasses();
  const classes=ownedClasses(actor,classDefinitions);
  const nameOf=key=>classDefinitions.find(c=>c.key===key)?.name??String(key).replace(/^class:/,"");
  const knownFaction=historyFor(actor).some(row=>row.factionUuid===faction.uuid);
  const renown=reputationOf(actor,faction.uuid);
  const prior=claims(actor);
  const keys=grantedKeys(actor);
  const rankRows=[];
  const sourceCache=new Map();
  let available=0;
  for(const rank of [...(faction.getFlag(ID,"ranks")??[])].sort((a,b)=>Number(a.min)-Number(b.min))){
    if(Number(rank.min)>renown)continue;
    const blocks=[];
    for(const block of rank.benefits??[]){
      const entries=block.type==="general"
        ?(block.items??[]).map(item=>({item,slot:"general",className:"All Classes",matchesClass:true}))
        :Object.entries(block.classes??{}).flatMap(([slot,items])=>
          (Array.isArray(items)?items:[]).map(item=>({item,slot,className:nameOf(slot),matchesClass:classes.has(slot)})));
      if(!entries.length)continue;
      const mode=block.choiceMode==="one"?"one":"all";
      const group=claimGroup(faction,rank,block);
      const groupPrefix=`rank:${faction.uuid}:${rank.id}:${block.id}:`;
      const groupClaimed=mode==="one"&&(prior.some(c=>c.group===group)
        ||[...keys].some(key=>key.startsWith(groupPrefix)));
      const rewards=[];
      for(const {item,slot,className,matchesClass} of entries){
        const key=sourceKey(faction,rank,block,slot,item);
        const claimed=prior.some(c=>c.key===key)||keys.has(key);
        const uuid=String(item.uuid??"");
        let source=null;
        if(uuid){
          if(!sourceCache.has(uuid)){
            try{sourceCache.set(uuid,await fromUuid(uuid));}catch{sourceCache.set(uuid,null);}
          }
          source=sourceCache.get(uuid);
        }
        const missing=source?.documentName!=="Item";
        const alreadyOwned=!missing&&isOwned(actor,source,uuid);
        let status="Available";
        if(claimed)status="Claimed";
        else if(!knownFaction)status="No Reputation Record";
        else if(!matchesClass)status="Other Class";
        else if(groupClaimed)status="Alternative Claimed";
        else if(missing)status="Source Missing";
        else if(alreadyOwned)status="Already Owned";
        const canClaim=status==="Available";
        if(canClaim)available++;
        const quantity=Math.max(1,Math.trunc(Number(item.quantity)||1));
        rewards.push({key,name:String(item.name??source?.name??uuid),img:item.img??source?.img??"",sourceUuid:uuid,
          rankName:rank.name,slot,className,status,canClaim,claimed,alreadyOwned,missing,group,mode,
          quantity,showQuantity:quantity>1});
      }
      blocks.push({id:block.id,type:block.type,mode,isChoice:mode==="one",isGeneral:block.type==="general",rewards});
    }
    if(blocks.length)rankRows.push({id:rank.id,name:rank.name,min:rank.min,blocks});
  }
  return {actorId:actor.id,factionUuid:faction.uuid,renown,rank:rankFor(faction,renown),knownFaction,
    ranks:rankRows,available,pending:pendingRankRedemption(actor),history:prior.slice().reverse()};
}

async function finalizeClaim(actor,pending){
  const item=verifyClaimEvidence(actor,pending);
  if(!item)return false;
  const existing=claims(actor);
  if(!existing.some(row=>row.key===pending.key)){
    const receipt={id:uid(),key:pending.key,group:pending.group,factionUuid:pending.factionUuid,
      rankId:pending.rankId,rankName:pending.rankName,blockId:pending.blockId,
      slot:pending.slot,sourceUuid:pending.sourceUuid,sourceName:pending.sourceName,
      itemId:item.id,gmUserId:pending.gmUserId,at:new Date().toISOString()};
    await actor.setFlag(ID,"rankRedemptions",[...existing,receipt]);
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

/** The claim is saved BEFORE an Actor Item is created, so interrupted delivery can be resumed safely. */
export async function redeemRankReward(actor,faction,key,{resume=false}={}){
  assertGM();validate(actor,faction);
  await reconcileRankRedemption(actor);
  let pending=pendingRankRedemption(actor);
  if(pending && (!resume||pending.key!==key))throw new Error("Complete or cancel the pending reward before starting another.");
  if(resume&&!pending)throw new Error("There is no pending reward to resume.");
  let itemData;
  if(!pending){
    const catalog=await rankRewardCatalog(actor,faction);
    const selected=catalog.ranks.flatMap(r=>r.blocks.flatMap(b=>b.rewards)).find(r=>r.key===key);
    if(!selected?.canClaim)throw new Error(`Reward is not available: ${selected?.status??"Not found"}.`);
    const source=await fromUuid(selected.sourceUuid);
    if(source?.documentName!=="Item")throw new Error("The selected Item is no longer available.");
    const rank=catalog.ranks.find(r=>r.blocks.some(b=>b.rewards.some(i=>i.key===key)));
    const block=rank.blocks.find(b=>b.rewards.some(i=>i.key===key));
    pending={id:uid(),key,group:selected.group,factionUuid:faction.uuid,
      rankId:rank.id,rankName:rank.name,blockId:block.id,slot:selected.slot,
      sourceUuid:selected.sourceUuid,sourceName:source.name,quantity:selected.quantity,gmUserId:game.user.id,
      startedAt:new Date().toISOString()};
    await actor.setFlag(ID,"rankRedemptionPending",pending);
  }
  if(await reconcileRankRedemption(actor))return {completed:true,recovered:true};
  const source=await fromUuid(pending.sourceUuid);
  if(source?.documentName!=="Item")throw new Error("Reward source is unavailable. The pending claim is preserved.");
  itemData=source.toObject();delete itemData._id;
  if(itemData.system && "quantity" in itemData.system)
    itemData.system.quantity=Math.max(1,Math.trunc(Number(pending.quantity)||1));
  itemData.flags??={};itemData.flags[ID]={...(itemData.flags[ID]??{}),
    rankGrantKey:pending.key,rankRedemptionKey:pending.key,rankFactionUuid:pending.factionUuid,
    rankId:pending.rankId,rankBlockId:pending.blockId,sourceUuid:pending.sourceUuid};
  const advancements=source.system?.advancement;
  const hasAdvancement=Number(advancements?.size??0)>0 ||
    (Array.isArray(itemData.system?.advancement)?itemData.system.advancement.length>0:
      Object.keys(itemData.system?.advancement??{}).length>0);
  if(hasAdvancement){
    if(game.settings.get("dnd5e","disableAdvancements"))
      throw new Error("Native Advancements are disabled. The pending claim remains available to resume.");
    const Manager=game.dnd5e?.applications?.advancement?.AdvancementManager;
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
  if(verifyClaimEvidence(actor,pending))return {completed:await finalizeClaim(actor,pending),recovered:true};
  await actor.createEmbeddedDocuments("Item",[itemData]);
  if(!await finalizeClaim(actor,pending))
    throw new Error("Item was created, but its claim receipt needs recovery. Reopen this menu.");
  return {completed:true};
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
