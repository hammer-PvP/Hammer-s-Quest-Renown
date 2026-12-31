import {ID,CURRENCIES,report,assertGM,eligible,esc,factions,signed} from "../constants.mjs";
import {questStateLabel} from "../services/quest-manager-view.mjs";
import {giveQuest,getQuestParticipants,progressOf,setQuestAvailability,copiedPenalties} from "../services/documents.mjs";
import {awardQuest,failQuest,candidateGroups} from "../services/reputation.mjs";
import {previewRenownChange} from "../services/rank-loss.mjs";
import {pendingRewardQueue} from "../services/rank-redemption.mjs";
import {rewardShares} from "../services/turn-in-plan.mjs";
import {currencyLabel} from "../services/rank-benefits.mjs";
import {renderInPlace} from "./view-state.mjs";
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const STATE_LABELS={accepted:"Accepted","in-progress":"In Progress",completed:"Completed",failed:"Failed",abandoned:"Abandoned",unassigned:"Not assigned"};
const legacyAutoFailed=p=>p?.status==="failed"&&p?.reason==="Quest became Inactive"&&!p?.failurePayoutId;
const memberIds=group=>(group.system?.members??[]).map(m=>m.actor?.id??m.actor);

/** Giving, and one Turn-In screen for success and failure together. */
export class QuestLifecycleApp extends HandlebarsApplicationMixin(ApplicationV2){
  static DEFAULT_OPTIONS={classes:["hqr-app","hqr-lifecycle"],position:{width:860,height:790},window:{title:"Quest",resizable:true},tag:"section"};
  static PARTS={main:{template:`modules/${ID}/templates/quest-lifecycle.hbs`}};
  constructor(doc,mode="giving",options={}){
    super(options);
    this.doc=doc;this.mode=mode==="giving"?"giving":"turnin";
    this.people=[];
    this.outcomes={};this.groupOutcomes={};
    // "failure" is kept as an entry point for older macros using the API.
    if(mode==="failure")for(const a of this._waiting())this.outcomes[a.id]="failure";
    if(options.hqrActorId&&this._waiting().some(a=>a.id===options.hqrActorId))this.outcomes[options.hqrActorId]="success";
    this.coinMode="each";this.itemMode="each";this.assigned={};this.overrides={};
    this.personalRenown=true;this.applyForfeits=true;this.finish=true;this.done=null;this._busy=false;
  }
  get title(){return `${this.mode==="giving"?"Give Quest":"Turn-In"} — ${this.doc.name}`;}
  _waiting(){
    const progress=this.doc.getFlag(ID,"progress")??{};
    return getQuestParticipants(this.doc).filter(a=>["accepted","in-progress"].includes(progressOf(this.doc,a.id))||legacyAutoFailed(progress[a.id]));
  }
  _ids(kind){return this._waiting().filter(a=>this.outcomes[a.id]===kind).map(a=>a.id);}
  _groups(kind){
    const rows=this._rows(kind);if(!rows.length)return [];
    const credited=this.doc.getFlag(ID,kind==="success"?"groupAwards":"groupFailures")??{};
    return candidateGroups(this._ids(kind)).filter(g=>!credited[g.id]);
  }
  _rows(kind){
    if(kind==="success")return this.doc.getFlag(ID,"renownRewards")??[];
    return this.doc.getFlag(ID,"failurePenaltiesEnabled")?(this.doc.getFlag(ID,"failurePenalties")??[]):[];
  }
  /** Base shares from the chosen split, with the GM's own edits on top. */
  _shares(){
    const base=rewardShares({ids:this._ids("success"),currency:this.doc.getFlag(ID,"currency"),items:this.doc.getFlag(ID,"items")??[],
      renown:this._rows("success"),coinMode:this.coinMode,itemMode:this.itemMode,assigned:this.assigned});
    for(const [id,share] of Object.entries(base)){
      const edit=this.overrides[id];
      if(edit)for(const part of ["currency","items","renown"])Object.assign(share[part],edit[part]??{});
    }
    return base;
  }
  _preview(shares){
    const all=factions(),find=uuid=>all.find(f=>f.uuid===uuid),items=this.doc.getFlag(ID,"items")??[];
    const renownLine=(actor,row,amount)=>{
      const faction=find(row.factionUuid);if(!faction||!amount)return null;
      const p=previewRenownChange(actor,faction,amount);
      return {...p,name:faction.name,amount:signed(amount),bad:amount<0,down:p.changed&&!p.up,leavesText:p.leaves.join(", ")};
    };
    const people=[];
    for(const id of this._ids("success")){
      const actor=game.actors.get(id),share=shares[id];
      people.push({id,name:actor.name,success:true,coins:currencyLabel(share.currency),
        items:items.map((it,i)=>({name:it.name,quantity:Number(share.items[i])})).filter(i=>i.quantity>0),
        renown:this.personalRenown?this._rows("success").map(r=>renownLine(actor,r,Number(share.renown[r.id]))).filter(Boolean):[]});
    }
    const forfeits=this._hasForfeits()&&this.applyForfeits;
    for(const id of this._ids("failure")){
      const actor=game.actors.get(id);
      people.push({id,name:actor.name,success:false,coins:forfeits&&currencyLabel(this.doc.getFlag(ID,"failureCurrency"))?`Loses ${currencyLabel(this.doc.getFlag(ID,"failureCurrency"))}`:"",
        items:forfeits?(this.doc.getFlag(ID,"failureItems")??[]).map(i=>({name:`Loses ${i.name}`,quantity:i.quantity})):[],
        renown:this.personalRenown?this._rows("failure").map(r=>renownLine(actor,r,Number(r.amount))).filter(Boolean):[]});
    }
    return people.map(p=>({...p,nothing:!p.coins&&!p.items.length&&!p.renown.length}));
  }
  _hasForfeits(){
    const d=this.doc.flags[ID];
    return !!d.failurePenaltiesEnabled&&(!!currencyLabel(d.failureCurrency)||(d.failureItems??[]).length>0);
  }
  async _prepareContext(){
    assertGM();
    const doc=this.doc,d=doc.flags[ID],status=d.status??"unavailable";
    const base={name:doc.name,statusLabel:questStateLabel(d),isGiving:this.mode==="giving",isDraft:status==="unavailable",isFinished:status==="inactive"};
    if(base.isGiving){
      const given=new Set(d.assignees??[]),all=game.actors.filter(eligible).sort((a,b)=>a.name.localeCompare(b.name));
      this.people=this.people.filter(id=>all.some(a=>a.id===id)&&!given.has(id));
      return {...base,canGive:status==="available",pcs:all.map(a=>({id:a.id,name:a.name,img:a.img,checked:given.has(a.id)||this.people.includes(a.id),
        already:given.has(a.id),state:STATE_LABELS[progressOf(doc,a.id)]})),selectedCount:this.people.length,
        suspicious:copiedPenalties(d).length>0};
    }
    const waiting=this._waiting(),progress=d.progress??{};
    for(const id of Object.keys(this.outcomes))if(!waiting.some(a=>a.id===id))delete this.outcomes[id];
    const canSucceed=status==="available";
    if(!canSucceed)for(const [id,v] of Object.entries(this.outcomes))if(v==="success")delete this.outcomes[id];
    const pending=d.activeTurnIn?"success":d.activeFailureTurnIn?"failure":null;
    const success=this._ids("success"),failure=this._ids("failure"),shares=this._shares();
    const groupsFor=kind=>this._groups(kind).map(g=>({id:g.id,kind,name:g.name,checked:this.groupOutcomes[`${kind}:${g.id}`]===true,
      people:memberIds(g).filter(id=>this.outcomes[id]===kind).map(id=>game.actors.get(id)?.name).filter(Boolean).join(", "),
      label:kind==="success"?"Success":"Failure"}));
    const items=d.items??[],hasCoins=!!currencyLabel(d.currency);
    return {...base,canTurnIn:["available","inactive"].includes(status),canSucceed,pending:!!pending,pendingLabel:pending==="failure"?"failure":"success",
      done:this.done,
      people:getQuestParticipants(doc).map(a=>{
        const open=waiting.some(w=>w.id===a.id);
        return {id:a.id,name:a.name,img:a.img,open,state:STATE_LABELS[progressOf(doc,a.id)],legacy:legacyAutoFailed(progress[a.id]),
          success:this.outcomes[a.id]==="success",failure:this.outcomes[a.id]==="failure",none:!this.outcomes[a.id],
          canSucceed:open&&canSucceed&&!legacyAutoFailed(progress[a.id])};
      }),
      waitingCount:waiting.length,hasSelection:success.length+failure.length>0,hasSuccess:success.length>0,
      showSplit:success.length>0&&(hasCoins||items.length>0),hasCoins,hasItems:items.length>0,several:success.length>1,
      coinSplit:this.coinMode==="split",itemAssign:this.itemMode==="assign",
      assignRows:this.itemMode==="assign"?items.map((it,index)=>({index,name:it.name,quantity:it.quantity,
        people:success.map(id=>({id,name:game.actors.get(id).name,selected:(success.includes(this.assigned[index])?this.assigned[index]:success[0])===id}))})):[],
      edited:Object.keys(this.overrides).length>0,
      editRows:success.map(id=>({id,name:game.actors.get(id).name,
        currency:CURRENCIES.map(k=>({key:k,label:k.toUpperCase(),amount:shares[id].currency[k]})),
        items:items.map((it,index)=>({index,name:it.name,quantity:shares[id].items[index]})),
        renown:this._rows("success").map(r=>({id:r.id,name:factions().find(f=>f.uuid===r.factionUuid)?.name??"Missing Faction",amount:shares[id].renown[r.id]}))})),
      groups:[...groupsFor("success"),...groupsFor("failure")],
      hasRenown:this._rows("success").length+this._rows("failure").length>0,personalRenown:this.personalRenown,
      showForfeits:failure.length>0&&this._hasForfeits(),applyForfeits:this.applyForfeits,
      preview:this._preview(shares),
      lastOnes:canSucceed&&waiting.length>0&&success.length+failure.length===waiting.length,finish:this.finish,
      suspicious:copiedPenalties(d).length>0&&success.length>0};
  }
  _onRender(){
    const root=this.element,refresh=()=>void renderInPlace(this);
    const on=(selector,event,fn)=>root.querySelectorAll(selector).forEach(el=>el.addEventListener(event,()=>fn(el)));
    // Giving
    const selected=()=>[...root.querySelectorAll('[name="assignees"]:checked:not(:disabled)')].map(x=>x.value);
    on('[name="assignees"]',"change",()=>{this.people=selected();refresh();});
    on('[data-action="select-giving"]',"click",()=>{this.people=[...root.querySelectorAll('[name="assignees"]:not(:disabled)')].map(x=>x.value);refresh();});
    on('[data-action="make-available"]',"click",()=>void this._run("Make Available failed",()=>setQuestAvailability(this.doc,"available")));
    on('[data-action="give"]',"click",()=>void this._run("Giving the Quest failed",async()=>{
      const count=await giveQuest(this.doc,{assignees:this.people});
      this.people=[];ui.notifications.info(`${count} Character(s) accepted ${this.doc.name}.`);
      await this.close();
    }));
    // Turn-In
    on("[data-outcome]","click",el=>{
      const {actorId,outcome}=el.dataset;
      if(outcome)this.outcomes[actorId]=outcome;else delete this.outcomes[actorId];
      refresh();
    });
    on("[data-all]","click",el=>{
      for(const a of this._waiting()){
        if(!el.dataset.all)delete this.outcomes[a.id];
        else if(el.dataset.all==="failure"||!legacyAutoFailed(this.doc.getFlag(ID,"progress")?.[a.id]))this.outcomes[a.id]=el.dataset.all;
      }
      refresh();
    });
    // A new split starts from clean numbers; keeping old edits would pay the wrong total.
    on('[name="coinMode"]',"change",el=>{this.coinMode=el.value;for(const o of Object.values(this.overrides))delete o.currency;refresh();});
    on('[name="itemMode"]',"change",el=>{this.itemMode=el.value;for(const o of Object.values(this.overrides))delete o.items;refresh();});
    on("[data-assign-item]","change",el=>{this.assigned[el.dataset.assignItem]=el.value;for(const o of Object.values(this.overrides))delete o.items;refresh();});
    on(".hqr-individual-reward input","change",el=>{
      const id=el.closest("[data-actor-id]").dataset.actorId,edit=this.overrides[id]??={},value=Number(el.value);
      if(el.dataset.currency)(edit.currency??={})[el.dataset.currency]=value;
      if(el.dataset.itemIndex!==undefined)(edit.items??={})[el.dataset.itemIndex]=value;
      if(el.dataset.renownId)(edit.renown??={})[el.dataset.renownId]=value;
      this._editOpen=true;refresh();
    });
    on('[data-action="reset-edits"]',"click",()=>{this.overrides={};refresh();});
    const details=root.querySelector(".hqr-edit-amounts");
    if(details){details.open=!!this._editOpen;details.addEventListener("toggle",()=>{this._editOpen=details.open;});}
    on('[name="groups"]',"change",el=>{this.groupOutcomes[el.value]=el.checked;});
    on('[name="personalRenown"]',"change",el=>{this.personalRenown=el.checked;refresh();});
    on('[name="applyForfeits"]',"change",el=>{this.applyForfeits=el.checked;refresh();});
    on('[name="finish"]',"change",el=>{this.finish=el.checked;});
    on('[data-action="issue"]',"click",()=>void this._run("Turn-In failed",()=>this._issue()));
    on('[data-action="open-quartermaster"]',"click",async el=>{
      const {RankRedemptionApp}=await import("./rank-redemption-app.mjs");
      new RankRedemptionApp(game.actors.get(el.dataset.actorId),factions().find(f=>f.uuid===el.dataset.factionUuid)).render(true);
    });
    on('[data-action="open"]',"click",()=>this.doc.sheet?.render(true));
    on('[data-action="edit"]',"click",async()=>{const {QuestApp}=await import("./quest-app.mjs");new QuestApp(this.doc).render(true);});
    on('[data-action="close"]',"click",()=>void this.close());
  }
  async _run(label,fn){
    if(this._busy)return;
    this._busy=true;
    try{await fn();}catch(error){report(error,label);}
    finally{this._busy=false;if(this.rendered)await renderInPlace(this);}
  }
  async _issue(){
    const doc=this.doc,{DialogV2}=foundry.applications.api;
    const pendingSuccess=!!doc.getFlag(ID,"activeTurnIn"),pendingFailure=!!doc.getFlag(ID,"activeFailureTurnIn");
    const success=this._ids("success"),failure=this._ids("failure");
    const frozen=(pendingSuccess?doc.getFlag(ID,"activeTurnIn"):doc.getFlag(ID,"activeFailureTurnIn"))?.participants??[];
    if(pendingSuccess||pendingFailure){
      const yes=await DialogV2.confirm({window:{title:"Resume Turn-In"},content:`<p>Finish the interrupted Turn-In of <strong>${esc(doc.name)}</strong>? Its Characters and amounts are frozen, and nothing is paid twice.</p>`,yes:{label:"Resume"},no:{label:"Cancel"}});
      if(!yes)return;
      if(pendingSuccess)await awardQuest(doc);else await failQuest(doc);
      this.outcomes=Object.fromEntries(Object.entries(this.outcomes).filter(([id])=>!frozen.includes(id)));
      if(this._waiting().length)return;
    }else{
      if(!success.length&&!failure.length)throw new Error("Choose Success or Failure for at least one Character.");
      const names=ids=>ids.map(id=>esc(game.actors.get(id).name)).join(", ");
      const yes=await DialogV2.confirm({window:{title:"Confirm Turn-In"},
        content:`${success.length?`<p><strong>Success:</strong> ${names(success)}</p>`:""}${failure.length?`<p><strong>Failure:</strong> ${names(failure)}</p>`:""}<p>Rewards and Renown are applied now, exactly as in the preview. You can undo a result later in Quest Manager.</p>`,
        yes:{label:"Confirm Turn-In"},no:{label:"Cancel"}});
      if(!yes)return;
      const targets=kind=>Object.fromEntries(this._rows(kind).map(r=>[r.id,{personal:this.personalRenown,group:true}]));
      const groups=kind=>this._groups(kind).filter(g=>this.groupOutcomes[`${kind}:${g.id}`]).map(g=>g.id);
      const shares=this._shares(),successGroups=groups("success"),failureGroups=groups("failure");
      if(success.length)await awardQuest(doc,{participantIds:success,groupIds:successGroups,rowTargets:targets("success"),individualOverrides:shares});
      if(failure.length)await failQuest(doc,{participantIds:failure,groupIds:failureGroups,rowTargets:targets("failure"),applyMaterialPenalties:this.applyForfeits});
    }
    const affected=new Set([...success,...failure,...frozen]);
    this.outcomes={};this.overrides={};this.groupOutcomes={};this.assigned={};
    let finished=false;
    if(this.finish&&doc.getFlag(ID,"status")==="available"&&!this._waiting().length){await setQuestAvailability(doc,"inactive");finished=true;}
    this.done={finished,remaining:this._waiting().length,rewards:(await pendingRewardQueue()).filter(r=>affected.has(r.actorId))};
  }
}
