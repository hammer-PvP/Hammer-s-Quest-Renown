/**
 * Rank loss. Only grants marked "Remove on rank loss" are withdrawn, always with
 * a notice for the GM. Receipts are kept as history with a revokedAt date, so the
 * same benefit can be granted again if the Character recovers the rank.
 */
import {ID,assertGM,factions,report} from "../constants.mjs";
import {reputationOf} from "./reputation.mjs";
import {factionRanks,rankReached,currentRank} from "./rank-benefits.mjs";
import {isActiveClaim,grantEvidence,advancementManager,openAdvancement} from "./rank-redemption.mjs";

const uid=()=>foundry.utils.randomID();
const receipts=actor=>actor?.getFlag(ID,"rankRedemptions")??[];
const locks=new Map();
const isLossRow=r=>isActiveClaim(r)&&r.removeOnLoss===true&&r.kind!=="currency";
/** Currency can never be withdrawn, whatever its receipt says. */
export const canRemoveOnLoss=receipt=>receipt?.kind!=="currency";

export const rankLossNotices=actor=>actor?.getFlag(ID,"rankLossNotices")??[];
export const pendingRemovals=actor=>receipts(actor).filter(r=>isActiveClaim(r)&&r.removalPending);
export const needsGMAttention=actor=>rankLossNotices(actor).length>0||pendingRemovals(actor).length>0;
export const actorsNeedingAttention=()=>game.actors.filter(a=>a.type==="character"&&needsGMAttention(a));

function lostReceipts(actor,renownOf){
  const all=factions();
  return receipts(actor).filter(isLossRow).map(receipt=>{
    const faction=all.find(f=>f.uuid===receipt.factionUuid);
    if(!faction)return null;
    const ranks=factionRanks(faction),rank=ranks.find(r=>r.id===receipt.rankId);
    // A deleted Faction or rank is an editing decision, not a loss of standing.
    if(!rank)return null;
    return {receipt,faction,lost:!rankReached(rank,renownOf(faction),ranks)};
  }).filter(Boolean);
}
/** Before and after of a planned change. Nothing is written. */
export function previewRenownChange(actor,faction,delta){
  const ranks=factionRanks(faction),before=reputationOf(actor,faction.uuid),after=before+Number(delta);
  const from=currentRank(ranks,before),to=currentRank(ranks,after);
  const leaves=actor.type!=="character"?[]:lostReceipts(actor,f=>f.uuid===faction.uuid?after:reputationOf(actor,f.uuid))
    .filter(row=>row.lost&&row.faction.uuid===faction.uuid).map(row=>row.receipt.sourceName);
  return {before,after,rankBefore:from?.name??"Unranked",rankAfter:to?.name??"Unranked",
    changed:from?.id!==to?.id,up:from?.id!==to?.id&&after>before,leaves};
}
async function patchReceipt(actor,id,patch){
  await actor.setFlag(ID,"rankRedemptions",receipts(actor).map(r=>{
    if(r.id!==id)return r;
    const next={...r,...patch};
    for(const [k,v] of Object.entries(next))if(v===undefined)delete next[k];
    return next;
  }));
}
function removalManager(actor,item){
  if(game.settings.get("dnd5e","disableAdvancements"))return null;
  const Manager=advancementManager();
  if(!Manager?.forDeletedItem||!actor.system?.metadata?.supportsAdvancement)return null;
  const manager=Manager.forDeletedItem(actor,item.id);
  return manager.steps?.length?manager:null;
}
/** Returns removed, missing, or waiting (native Advancement choices need the GM). */
async function withdraw(actor,receipt){
  if(receipt.kind==="privilege")return "removed";
  const doc=grantEvidence(actor,receipt.key);
  if(!doc)return "missing";
  if(doc.documentName==="Item"){
    if(removalManager(actor,doc))return "waiting";
    // A player may have merged the reward into a larger stack: take back only the granted amount.
    const owned=Number(doc.system?.quantity),granted=Number(receipt.quantity);
    if(granted>0&&owned>granted){
      await doc.update({"system.quantity":owned-granted,[`flags.${ID}.rankGrantKey`]:"",[`flags.${ID}.rankRedemptionKey`]:""});
      return "removed";
    }
  }
  await doc.delete();
  return "removed";
}
const OUTCOME_TEXT={removed:"was removed",missing:"was no longer on the sheet",waiting:"is waiting for your confirmation"};

async function run(actor){
  const notices=[];
  for(const {receipt,faction,lost} of lostReceipts(actor,f=>reputationOf(actor,f.uuid))){
    if(!lost){
      // The rank came back before the GM confirmed: nothing leaves the sheet.
      if(receipt.removalPending)await patchReceipt(actor,receipt.id,{removalPending:undefined});
      continue;
    }
    if(receipt.removalPending)continue;
    const outcome=await withdraw(actor,receipt);
    await patchReceipt(actor,receipt.id,outcome==="waiting"?{removalPending:true}
      :{revokedAt:new Date().toISOString(),revokedReason:"Rank lost"});
    if(outcome!=="waiting")await actor.setFlag(ID,"rankLossNotices",[...rankLossNotices(actor),{id:uid(),at:new Date().toISOString(),
      name:receipt.sourceName,factionName:faction.name,rankName:receipt.rankName,outcome}]);
    notices.push(`${receipt.sourceName} (${faction.name} · ${receipt.rankName}) ${OUTCOME_TEXT[outcome]}`);
  }
  if(notices.length)ui.notifications.warn(`${actor.name} lost a rank: ${notices.join("; ")}. Details in Quartermaster.`,{permanent:true});
  return notices.length;
}
/** Serialized per Character, so two quick Renown changes cannot withdraw twice. */
export function reconcileRankLoss(actor){
  assertGM();
  if(actor?.type!=="character")return Promise.resolve(0);
  const next=(locks.get(actor.id)??Promise.resolve()).catch(()=>{}).then(()=>run(actor));
  locks.set(actor.id,next);
  return next;
}

/* --------------------------------------------------------- GM decisions */

export async function setRemoveOnLoss(actor,receiptId,value){
  assertGM();
  const receipt=receipts(actor).find(r=>r.id===receiptId);
  if(!receipt||!canRemoveOnLoss(receipt))throw new Error("This reward is never removed.");
  await patchReceipt(actor,receiptId,{removeOnLoss:!!value,...(value?{}:{removalPending:undefined})});
  if(value)await reconcileRankLoss(actor);
}
export async function dismissRankLossNotices(actor){
  assertGM();
  await actor.unsetFlag(ID,"rankLossNotices");
}
/** Runs the native D&D5e flow that undoes a Feature's Advancement choices. */
export async function confirmRemoval(actor,receiptId){
  assertGM();
  const receipt=pendingRemovals(actor).find(r=>r.id===receiptId);
  if(!receipt)throw new Error("This removal is no longer pending.");
  const item=grantEvidence(actor,receipt.key);
  if(item){
    const manager=removalManager(actor,item);
    if(manager){openAdvancement(actor,manager);return {advancement:true};}
    await item.delete();
  }
  await finishRemoval(actor,receiptId);
  return {completed:true};
}
async function finishRemoval(actor,receiptId){
  await patchReceipt(actor,receiptId,{removalPending:undefined,revokedAt:new Date().toISOString(),revokedReason:"Rank lost"});
}

/* --------------------------------------------------------------- hooks */

const queued=new Set();
let scheduled=false;
/** Only one GM client acts, after the whole Turn-In or batch has settled. */
export function queueRankLoss(actors){
  if(!game.users.activeGM?.isSelf)return;
  for(const actor of actors)if(actor?.type==="character")queued.add(actor.id);
  if(scheduled||!queued.size)return;
  scheduled=true;
  setTimeout(async()=>{
    scheduled=false;
    const ids=[...queued];queued.clear();
    for(const id of ids){
      const actor=game.actors.get(id);
      if(!actor)continue;
      try{await reconcileRankLoss(actor);}catch(error){report(error,`Rank loss check failed for ${actor.name}`);}
    }
  },400);
}
export function installRankLossHooks(){
  Hooks.on("updateActor",(actor,change)=>{if(change.flags?.[ID]?.ledger)queueRankLoss([actor]);});
  Hooks.on("updateJournalEntry",(journal,change)=>{
    if(journal.getFlag(ID,"kind")==="faction"&&change.flags?.[ID]?.ranks)queueRankLoss(game.actors);
  });
  Hooks.on("dnd5e.advancementManagerComplete",manager=>{
    const actor=manager?.actor;
    if(!game.user?.isGM||!actor)return;
    void (async()=>{
      for(const receipt of pendingRemovals(actor))
        if(!grantEvidence(actor,receipt.key))await finishRemoval(actor,receipt.id);
    })().catch(error=>console.error(`${ID} | Rank loss receipt`,error));
  });
  queueRankLoss(game.actors);
}
