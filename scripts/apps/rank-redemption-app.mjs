import {ID,assertGM,eligible,ownerUsers,esc,factions,report} from "../constants.mjs";
import {rankRewardCatalog,redeemRankReward,reconcileRankRedemption,
  cancelPendingRankRedemption,pendingRankRedemption,rankAdvancementWindowOpen} from "../services/rank-redemption.mjs";

const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;

/** GM-operated counter for offering and redeeming faction rank benefits. */
export class RankRedemptionApp extends HandlebarsApplicationMixin(ApplicationV2){
  static DEFAULT_OPTIONS={classes:["hqr-app","hqr-redemption"],position:{width:850,height:770},
    window:{title:"Rank Reward Redemption",resizable:true},tag:"section"};
  static PARTS={main:{template:`modules/${ID}/templates/rank-redemption.hbs`}};
  constructor(actor=null,faction=null,options={}){
    super(options);
    this.actorId=actor?.type==="character"?actor.id:null;
    this.factionUuid=faction?.getFlag(ID,"kind")==="faction"?faction.uuid:null;
    this._busy=false;
  }
  async _prepareContext(){
    assertGM();
    const characters=game.actors.filter(eligible).sort((a,b)=>a.name.localeCompare(b.name));
    const facs=factions();
    let actor=characters.find(a=>a.id===this.actorId);
    if(!actor)actor=characters[0]??null;
    let faction=facs.find(f=>f.uuid===this.factionUuid);
    if(!faction)faction=facs[0]??null;
    this.actorId=actor?.id??null;
    this.factionUuid=faction?.uuid??null;
    if(actor && game.user.isGM)await reconcileRankRedemption(actor);
    const activePending=actor?pendingRankRedemption(actor):null;
    const catalog=actor&&faction?await rankRewardCatalog(actor,faction):null;
    return {
      hasCharacters:characters.length>0,hasFactions:facs.length>0,hasSelection:!!catalog,
      characters:characters.map(a=>({id:a.id,name:a.name,owners:ownerUsers(a).map(u=>u.name).join(", "),selected:a===actor})),
      factions:facs.map(f=>({uuid:f.uuid,name:f.name,selected:f===faction})),
      characterName:actor?.name??"",factionName:faction?.name??"",
      catalog,hasRewards:!!catalog?.ranks?.length,
      pending:activePending?{
        ...activePending,nativeOpen:rankAdvancementWindowOpen(actor),factionName:facs.find(f=>f.uuid===activePending.factionUuid)?.name??"Missing Faction"
      }:null,
      history:catalog?.history.filter(row=>row.factionUuid===faction.uuid).slice(0,12)??[]
    };
  }
  _onRender(){
    const root=this.element;
    root.querySelector('[name="redeemActor"]')?.addEventListener("change",event=>{
      this.actorId=event.target.value;void this.render();
    });
    root.querySelector('[name="redeemFaction"]')?.addEventListener("change",event=>{
      this.factionUuid=event.target.value;void this.render();
    });
    root.querySelectorAll('[data-action="view-reward"]').forEach(button=>button.addEventListener("click",async()=>{
      try{
        const source=await fromUuid(button.dataset.uuid);
        if(source?.documentName!=="Item")throw new Error("The reward Item could not be found.");
        source.sheet?.render(true);
      }catch(error){report(error,"Open reward failed");}
    }));
    root.querySelectorAll('[data-action="redeem-reward"]').forEach(button=>button.addEventListener("click",async()=>{
      if(this._busy)return;
      const actor=game.actors.get(this.actorId),faction=factions().find(f=>f.uuid===this.factionUuid);
      if(!actor||!faction)return;
      const key=button.dataset.key;
      const catalog=await rankRewardCatalog(actor,faction).catch(error=>{report(error,"Check reward failed");return null;});
      const row=catalog?.ranks.flatMap(r=>r.blocks.flatMap(b=>b.rewards)).find(r=>r.key===key);
      if(!row?.canClaim){ui.notifications.warn("This reward is no longer eligible. Refresh the catalog.");await this.render();return;}
      const confirm=await foundry.applications.api.DialogV2.confirm({window:{title:"Confirm Rank Reward"},
        content:`<p>Grant <strong>${esc(row.name)}</strong> to <strong>${esc(actor.name)}</strong> from <strong>${esc(faction.name)}</strong>?</p>
          <p>${row.mode==="one"?"This is a one-of-many choice. Other rewards in this group will no longer be available.":"Other cumulative rewards remain available for later claims."}</p>
          <p>No rewards are granted until you confirm. Items with native Advancements may require further choices.</p>`,
        yes:{label:"Confirm Redemption"},no:{label:"Cancel"}});
      if(!confirm)return;
      this._busy=true;button.disabled=true;
      try{
        const result=await redeemRankReward(actor,faction,key);
        if(result.advancement)ui.notifications.info("Complete the native D&D5e Advancement window to deliver the reward.");
        else ui.notifications.info("Rank reward granted and recorded.");
        await this.render();
      }catch(error){report(error,"Rank reward redemption failed");await this.render();}
      finally{this._busy=false;}
    }));
    root.querySelector('[data-action="resume-redemption"]')?.addEventListener("click",async event=>{
      if(this._busy)return;
      this._busy=true;event.currentTarget.disabled=true;
      try{
        const actor=game.actors.get(this.actorId),pending=pendingRankRedemption(actor);
        const faction=factions().find(f=>f.uuid===pending?.factionUuid);
        if(!pending||!faction)throw new Error("Pending reward or Faction cannot be found.");
        const result=await redeemRankReward(actor,faction,pending.key,{resume:true});
        if(result.advancement)ui.notifications.info("Complete the native D&D5e Advancement window.");
        else ui.notifications.info("Pending rank reward completed.");
        await this.render();
      }catch(error){report(error,"Resume redemption failed");await this.render();}
      finally{this._busy=false;}
    });
    root.querySelector('[data-action="cancel-redemption"]')?.addEventListener("click",async event=>{
      if(this._busy)return;
      const actor=game.actors.get(this.actorId);
      const pending=pendingRankRedemption(actor);
      if(!pending)return;
      const confirmed=await foundry.applications.api.DialogV2.confirm({window:{title:"Cancel Pending Reward"},
        content:`<p>Clear the unfinished claim for <strong>${esc(pending.sourceName)}</strong>?</p>
          <p>Only do this after closing any open Advancement window. Previously delivered rewards will not be removed.</p>`,
        yes:{label:"Clear Pending Claim"},no:{label:"Keep"}});
      if(!confirmed)return;
      this._busy=true;event.currentTarget.disabled=true;
      try{await cancelPendingRankRedemption(actor);ui.notifications.info("Pending claim cleared.");await this.render();}
      catch(error){report(error,"Cancel pending claim failed");await this.render();}
      finally{this._busy=false;}
    });
    root.querySelector('[data-action="refresh-rewards"]')?.addEventListener("click",()=>void this.render());
  }
}
