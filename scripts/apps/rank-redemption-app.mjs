import {ID,assertGM,eligible,ownerUsers,esc,factions,report} from "../constants.mjs";
import {rankRewardCatalog,redeemRankReward,reconcileRankRedemption,pendingRewardQueue,
  cancelPendingRankRedemption,pendingRankRedemption,rankAdvancementWindowOpen} from "../services/rank-redemption.mjs";
import {rankLossNotices,pendingRemovals,needsGMAttention,setRemoveOnLoss,dismissRankLossNotices,
  confirmRemoval,canRemoveOnLoss} from "../services/rank-loss.mjs";
import {historyFor} from "../services/reputation.mjs";
import {renderInPlace} from "./view-state.mjs";

const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const OUTCOMES={removed:"Removed from the sheet",missing:"Was no longer on the sheet"};
const when=value=>{const date=new Date(value??"");return Number.isNaN(date.getTime())?"":date.toLocaleString();};

/** GM-only Quartermaster: grants faction rank benefits at the right story moment. */
export class RankRedemptionApp extends HandlebarsApplicationMixin(ApplicationV2){
  static DEFAULT_OPTIONS={classes:["hqr-app","hqr-redemption"],position:{width:980,height:780},
    window:{title:"Quartermaster",resizable:true},tag:"section"};
  static PARTS={main:{template:`modules/${ID}/templates/rank-redemption.hbs`}};
  constructor(actor=null,faction=null,options={}){
    super(options);
    this.actorId=actor?.type==="character"?actor.id:null;
    this.factionUuid=faction?.getFlag?.(ID,"kind")==="faction"?faction.uuid:null;
    this._busy=false;this._timer=null;
    const refresh=actor=>{if(actor?.type==="character"&&!this._busy)this._queueRefresh();};
    this._hooks=[["updateActor",Hooks.on("updateActor",(a,change)=>{if(change.flags?.[ID])refresh(a);})],
      ["deleteItem",Hooks.on("deleteItem",item=>refresh(item.parent))],
      ["createItem",Hooks.on("createItem",item=>refresh(item.parent))]];
  }
  _queueRefresh(){
    clearTimeout(this._timer);
    this._timer=setTimeout(()=>{if(this.rendered)void renderInPlace(this);},250);
  }
  async _onClose(options){
    clearTimeout(this._timer);
    for(const [event,id] of this._hooks)Hooks.off(event,id);
    this._hooks=[];
    await super._onClose?.(options);
  }
  async _prepareContext(){
    assertGM();
    const characters=game.actors.filter(eligible).sort((a,b)=>a.name.localeCompare(b.name));
    const facs=factions(),queue=await pendingRewardQueue();
    let actor=characters.find(a=>a.id===this.actorId);
    if(!actor){
      const first=queue[0];
      actor=characters.find(a=>needsGMAttention(a))??characters.find(a=>a.id===first?.actorId)??characters[0]??null;
    }
    const known=new Set(historyFor(actor).map(r=>r.factionUuid));
    let faction=facs.find(f=>f.uuid===this.factionUuid);
    if(!faction)faction=facs.find(f=>f.uuid===queue.find(q=>q.actorId===actor?.id)?.factionUuid)
      ??facs.find(f=>known.has(f.uuid))??facs[0]??null;
    this.actorId=actor?.id??null;this.factionUuid=faction?.uuid??null;
    if(actor)await reconcileRankRedemption(actor);
    const pending=actor?pendingRankRedemption(actor):null;
    const catalog=actor&&faction?await rankRewardCatalog(actor,faction):null;
    const rewards=(catalog?.ranks??[]).flatMap(r=>r.blocks.flatMap(b=>b.rewards));
    const receiptRow=r=>({...r,removable:!!r.receipt&&canRemoveOnLoss(r.receipt),receiptId:r.receipt?.id,
      leaves:r.receipt?.removeOnLoss===true,waiting:!!r.receipt?.removalPending,at:when(r.receipt?.at)});
    const listed=new Set(rewards.map(r=>r.receipt?.id).filter(Boolean));
    // Receipts whose benefit was later edited out of the Faction are still shown.
    const orphans=(catalog?.history??[]).filter(r=>r.factionUuid===faction?.uuid&&!r.revokedAt&&!listed.has(r.id))
      .map(r=>receiptRow({receipt:r,name:r.sourceName,img:r.img||"icons/svg/item-bag.svg",kindLabel:"",detail:r.detail,rankName:r.rankName}));
    const revoked=(catalog?.history??[]).filter(r=>r.factionUuid===faction?.uuid&&r.revokedAt).slice(0,12)
      .map(r=>({name:r.sourceName,rankName:r.rankName,reason:r.revokedReason,at:when(r.revokedAt)}));
    const queueByActor=new Map(characters.map(a=>[a.id,{id:a.id,name:a.name,owners:ownerUsers(a).map(u=>u.name).join(", "),
      selected:a===actor,attention:needsGMAttention(a),rows:[]}]));
    for(const row of queue)queueByActor.get(row.actorId)?.rows.push({...row,selected:row.actorId===actor?.id&&row.factionUuid===faction?.uuid});
    const others=facs.filter(f=>f!==faction).map(f=>f);
    return {hasSelection:!!catalog,hasCharacters:characters.length>0,hasFactions:facs.length>0,
      characters:[...queueByActor.values()].map(c=>({...c,total:c.rows.reduce((s,r)=>s+r.count,0)})),
      factions:[...(faction?[faction]:[]),...others].sort((a,b)=>a.name.localeCompare(b.name))
        .map(f=>({uuid:f.uuid,name:f.name,selected:f===faction,known:known.has(f.uuid)})),
      characterName:actor?.name??"",factionName:faction?.name??"",catalog,
      available:rewards.filter(r=>r.canClaim),
      claimed:[...rewards.filter(r=>r.claimed).map(receiptRow),...orphans],
      unavailable:rewards.filter(r=>!r.canClaim&&!r.claimed),revoked,
      notices:rankLossNotices(actor).map(n=>({...n,outcomeLabel:OUTCOMES[n.outcome]??n.outcome,at:when(n.at)})),
      waiting:actor?pendingRemovals(actor).map(r=>({id:r.id,name:r.sourceName,rankName:r.rankName,
        factionName:facs.find(f=>f.uuid===r.factionUuid)?.name??""})):[],
      locked:!!pending,
      pending:pending?{...pending,nativeOpen:rankAdvancementWindowOpen(actor),
        factionName:facs.find(f=>f.uuid===pending.factionUuid)?.name??"Missing Faction"}:null};
  }
  _selection(){
    return {actor:game.actors.get(this.actorId),faction:factions().find(f=>f.uuid===this.factionUuid)};
  }
  async _run(label,fn){
    if(this._busy)return;
    this._busy=true;
    try{await fn();}catch(error){report(error,label);}
    finally{this._busy=false;if(this.rendered)await renderInPlace(this);}
  }
  _onRender(){
    const root=this.element,{DialogV2}=foundry.applications.api;
    const on=(action,fn)=>root.querySelectorAll(`[data-action="${action}"]`).forEach(b=>b.addEventListener("click",()=>void fn(b)));
    root.querySelectorAll("[data-select-actor]").forEach(b=>b.addEventListener("click",()=>{
      const changed=this.actorId!==b.dataset.selectActor;
      this.actorId=b.dataset.selectActor;
      if(b.dataset.selectFaction)this.factionUuid=b.dataset.selectFaction;
      else if(changed)this.factionUuid=null;
      void renderInPlace(this,{top:true});
    }));
    root.querySelector('[name="redeemFaction"]')?.addEventListener("change",event=>{
      this.factionUuid=event.target.value;void renderInPlace(this,{top:true});
    });
    on("view-reward",async b=>{
      try{
        const source=await fromUuid(b.dataset.uuid);
        if(source?.documentName!=="Item")throw new Error("The reward Item could not be found.");
        source.sheet?.render(true);
      }catch(error){report(error,"Open reward failed");}
    });
    on("redeem-reward",b=>this._run("Rank reward redemption failed",async()=>{
      const {actor,faction}=this._selection();
      if(!actor||!faction)return;
      const catalog=await rankRewardCatalog(actor,faction);
      const row=catalog.ranks.flatMap(r=>r.blocks.flatMap(x=>x.rewards)).find(r=>r.key===b.dataset.key);
      if(!row?.canClaim){ui.notifications.warn("This reward is no longer eligible.");return;}
      const confirm=await DialogV2.confirm({window:{title:"Grant Reward"},
        content:`<p>Grant <strong>${esc(row.name)}</strong> to <strong>${esc(actor.name)}</strong> from <strong>${esc(faction.name)}</strong>?</p>
          ${row.detail?`<p>${esc(row.detail)}</p>`:""}
          ${row.isChoice?"<p>This is a choice: the alternatives in the same block will no longer be available.</p>":""}
          <p>${row.kind==="currency"?"Currency is never taken back.":row.removeOnLoss?"It leaves the sheet if the rank is lost.":"It stays even if the rank is lost."}</p>`,
        yes:{label:"Grant"},no:{label:"Cancel"}});
      if(!confirm)return;
      const result=await redeemRankReward(actor,faction,row.key);
      ui.notifications.info(result.advancement?"Complete the native D&D5e Advancement window to deliver the reward."
        :`${row.name} granted to ${actor.name}.`);
    }));
    root.querySelectorAll('[data-field="leaves"]').forEach(box=>box.addEventListener("change",()=>
      void this._run("Update reward failed",()=>setRemoveOnLoss(this._selection().actor,box.dataset.receiptId,box.checked))));
    on("dismiss-notices",()=>this._run("Update notices failed",()=>dismissRankLossNotices(this._selection().actor)));
    on("confirm-removal",b=>this._run("Removal failed",async()=>{
      const result=await confirmRemoval(this._selection().actor,b.dataset.receiptId);
      if(result.advancement)ui.notifications.info("Complete the native D&D5e window to undo the Feature's choices.");
    }));
    on("keep-reward",b=>this._run("Update reward failed",()=>setRemoveOnLoss(this._selection().actor,b.dataset.receiptId,false)));
    on("resume-redemption",()=>this._run("Resume redemption failed",async()=>{
      const {actor}=this._selection(),pending=pendingRankRedemption(actor);
      const faction=factions().find(f=>f.uuid===pending?.factionUuid);
      if(!pending||!faction)throw new Error("Pending reward or Faction cannot be found.");
      const result=await redeemRankReward(actor,faction,pending.key,{resume:true});
      ui.notifications.info(result.advancement?"Complete the native D&D5e Advancement window.":"Pending rank reward completed.");
    }));
    on("cancel-redemption",()=>this._run("Cancel pending claim failed",async()=>{
      const {actor}=this._selection(),pending=pendingRankRedemption(actor);
      if(!pending)return;
      const confirmed=await DialogV2.confirm({window:{title:"Clear Pending Claim"},
        content:`<p>Clear the unfinished claim for <strong>${esc(pending.sourceName)}</strong>?</p>
          <p>Close any open Advancement window first. Rewards already delivered are not removed.</p>`,
        yes:{label:"Clear Pending Claim"},no:{label:"Keep"}});
      if(!confirmed)return;
      await cancelPendingRankRedemption(actor);ui.notifications.info("Pending claim cleared.");
    }));
    on("refresh-rewards",()=>renderInPlace(this));
  }
}
