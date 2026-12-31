import {ID,CURRENCIES,CLONE,assertGM,report,factions,esc,signed} from "../constants.mjs";
import {questStateLabel} from "../services/quest-manager-view.mjs";
import {saveQuest,getGMNotes,questOwnerUuid,setQuestAvailability,copiedPenalties,questLevelLabel,questFactionLabel} from "../services/documents.mjs";
import {currencyLabel} from "../services/rank-benefits.mjs";
import {stepList,renderInPlace,droppedDocument,bindDropZones,pickImage} from "./view-state.mjs";
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const STEPS=[{id:"story",label:"Story"},{id:"objectives",label:"Objectives"},{id:"rewards",label:"Rewards"},{id:"factions",label:"Factions"},{id:"review",label:"Review"}];
const coins=()=>Object.fromEntries(CURRENCIES.map(k=>[k,0]));
const defaults=()=>({name:"",factionUuid:null,flavor:"",image:"",levelMin:null,levelMax:null,tags:[],objectives:[],objectiveTracking:"global",
  items:[],currency:coins(),currencyHidden:false,renownRewards:[],failurePenaltiesEnabled:true,failurePenalties:[],failureCurrency:coins(),failureItems:[],notes:"",definitionVersion:4});
const FIELDS=Object.keys(defaults());

/** One row per Faction. Stored arrays keep their IDs, so payouts and reversals still match. */
export function factionRows(success,failure){
  const rows=new Map();
  const row=uuid=>{if(!rows.has(uuid))rows.set(uuid,{factionUuid:uuid,success:0,failure:0,successId:null,failureId:null,hidden:false});return rows.get(uuid);};
  for(const r of success??[])Object.assign(row(r.factionUuid),{success:Number(r.amount),successId:r.id,hidden:!!r.hidden});
  for(const r of failure??[])Object.assign(row(r.factionUuid),{failure:Number(r.amount),failureId:r.id});
  return [...rows.values()];
}
export function rewardArrays(rows,{keepZeroSuccess=false}={}){
  const id=value=>value??foundry.utils.randomID();
  return {
    renownRewards:rows.filter(r=>r.success!==0||(keepZeroSuccess&&r.successId)).map(r=>({id:id(r.successId),factionUuid:r.factionUuid,amount:r.success,...(r.hidden?{hidden:true}:{})})),
    failurePenalties:rows.filter(r=>r.failure!==0).map(r=>({id:id(r.failureId),factionUuid:r.factionUuid,amount:r.failure}))
  };
}

/** Step-by-step Quest editor. The draft lives in this.data and this.rows until Save. */
export class QuestApp extends HandlebarsApplicationMixin(ApplicationV2){
  static DEFAULT_OPTIONS={classes:["hqr-app","hqr-quest"],position:{width:920,height:790},window:{title:"Quest Editor",resizable:true},tag:"section"};
  static PARTS={main:{template:`modules/${ID}/templates/quest.hbs`}};
  constructor(doc=null,options={}){super(options);this.step="story";this._saving=false;this._load(doc);}
  _load(doc){
    this.doc=doc;
    const source=doc?.flags?.[ID]??{},base=defaults();
    this.data=Object.fromEntries(FIELDS.map(k=>[k,CLONE(source[k]??base[k])]));
    if(doc){this.data.name=doc.name;this.data.notes=getGMNotes(doc);this.data.definitionVersion=source.definitionVersion??0;
      // Older Quests without failure changes simply have nothing to apply.
      if(!source.failurePenaltiesEnabled&&!this._hasFailure(source))this.data.failurePenaltiesEnabled=true;
      else this.data.failurePenaltiesEnabled=!!source.failurePenaltiesEnabled;}
    if(this.failureClaimed)this.data.failurePenaltiesEnabled=!!source.failurePenaltiesEnabled;
    this.rows=factionRows(this.data.renownRewards,this.data.failurePenalties);
  }
  _hasFailure(d){return (d.failurePenalties??[]).length>0||(d.failureItems??[]).length>0||CURRENCIES.some(k=>Number(d.failureCurrency?.[k])>0);}
  get claimed(){return !!this.doc&&((this.doc.getFlag(ID,"payouts")??[]).length>0||!!this.doc.getFlag(ID,"activeTurnIn"));}
  get failureClaimed(){return !!this.doc&&((this.doc.getFlag(ID,"failurePayouts")??[]).length>0||!!this.doc.getFlag(ID,"activeFailureTurnIn"));}
  _warnings(){
    const d=this.data,list=[];
    if(!d.name.trim())list.push("The Quest needs a name before it can be saved.");
    if(!d.flavor.trim())list.push("No story text for the players to read.");
    if(!d.objectives.length)list.push("No objectives.");
    if(!d.items.length&&!currencyLabel(d.currency)&&!this.rows.some(r=>r.success!==0))list.push("Success gives nothing.");
    if(this._hasFailure({...d,failurePenalties:rewardArrays(this.rows).failurePenalties})&&!d.failurePenaltiesEnabled)list.push("Failure changes are configured but switched off.");
    if(d.levelMin&&d.levelMax&&d.levelMin>d.levelMax)list.push("The minimum level is higher than the maximum.");
    return list;
  }
  async _prepareContext(){
    assertGM();
    const d=this.data,options=factions(),owner=questOwnerUuid(d.factionUuid),claimed=this.claimed,failureClaimed=this.failureClaimed;
    const missingOwner=!!owner&&!options.some(f=>f.uuid===owner);
    const status=this.doc?.getFlag(ID,"status")??"unavailable";
    const name=uuid=>options.find(f=>f.uuid===uuid)?.name??"Missing Faction";
    const copied=copiedPenalties({...d,...rewardArrays(this.rows)});
    const item=(o,index)=>({...o,index,img:o.img||"icons/svg/item-bag.svg"});
    return {...d,isEdit:!!this.doc,...stepList(STEPS,this.step),claimed,failureClaimed,
      isStory:this.step==="story",isObjectives:this.step==="objectives",isRewards:this.step==="rewards",isFactions:this.step==="factions",isReview:this.step==="review",
      statusLabel:questStateLabel(this.doc?.flags[ID]),isDraft:status==="unavailable",tagText:d.tags.join(", "),
      factions:options.map(f=>({uuid:f.uuid,name:f.name,selected:f.uuid===owner})),noOwner:!owner,missingOwner,missingOwnerUuid:missingOwner?owner:"",
      individualTracking:d.objectiveTracking==="individual",
      items:d.items.map(item),failureItems:d.failureItems.map(item),
      currencies:CURRENCIES.map(id=>({id,label:id.toUpperCase(),value:d.currency?.[id]??0})),
      failureCurrencies:CURRENCIES.map(id=>({id,label:id.toUpperCase(),value:d.failureCurrency?.[id]??0})),
      hasForfeits:d.failureItems.length>0||!!currencyLabel(d.failureCurrency),
      rows:this.rows.map((r,index)=>({...r,index,name:name(r.factionUuid),missing:!options.some(f=>f.uuid===r.factionUuid),
        successLocked:claimed,failureLocked:failureClaimed,
        fixed:(claimed&&!!r.successId)||(failureClaimed&&!!r.failureId),
        choices:options.map(f=>({uuid:f.uuid,name:f.name,selected:f.uuid===r.factionUuid,taken:f.uuid!==r.factionUuid&&this.rows.some(x=>x.factionUuid===f.uuid)}))})),
      canAddRow:options.some(f=>!this.rows.some(r=>r.factionUuid===f.uuid)),hasFactions:options.length>0,
      copied:copied.length>0&&!claimed,copiedNames:this.rows.filter(r=>copied.includes(r.successId)).map(r=>name(r.factionUuid)).join(", "),
      review:this.step==="review"?{warnings:this._warnings(),owner:questFactionLabel(d.factionUuid),level:questLevelLabel(d)||"Any",
        coins:currencyLabel(d.currency),
        renown:this.rows.map(r=>({name:name(r.factionUuid),success:r.success?signed(r.success):"—",failure:r.failure?signed(r.failure):"—",
          successBad:r.success<0,failureBad:r.failure<0,hidden:r.hidden}))}:null};
  }
  _sync(){
    const root=this.element,d=this.data;
    if(!root)return;
    const field=n=>root.querySelector(`[name="${n}"]`);
    for(const n of ["name","flavor","image","notes","objectiveTracking"])if(field(n))d[n]=field(n).value;
    if(field("factionUuid"))d.factionUuid=questOwnerUuid(field("factionUuid").value);
    for(const n of ["levelMin","levelMax"])if(field(n))d[n]=Math.trunc(Number(field(n).value))||null;
    if(field("tags"))d.tags=[...new Set(field("tags").value.split(",").map(t=>t.trim()).filter(Boolean))];
    for(const n of ["currencyHidden","failurePenaltiesEnabled"])if(field(n))d[n]=field(n).checked;
    for(const [prefix,target] of [["currency","currency"],["failureCurrency","failureCurrency"]])
      if(field(`${prefix}_gp`))d[target]=Object.fromEntries(CURRENCIES.map(k=>[k,Number(field(`${prefix}_${k}`).value)||0]));
    if(root.querySelector(".hqr-objectives"))d.objectives=[...root.querySelectorAll(".hqr-objective")].map(row=>{
      const old=d.objectives.find(o=>o.id===row.dataset.objectiveId)??{};
      return {...old,id:row.dataset.objectiveId,text:row.querySelector('input[type="text"]').value,done:row.querySelector('input[type="checkbox"]').checked};
    });
    for(const row of root.querySelectorAll(".hqr-item-row[data-list]")){
      const entry=d[row.dataset.list][Number(row.dataset.index)];if(!entry)continue;
      entry.quantity=Math.trunc(Number(row.querySelector('[data-field="quantity"]').value));
      const hidden=row.querySelector('[data-field="hidden"]');
      if(hidden){if(hidden.checked)entry.hidden=true;else delete entry.hidden;}
    }
    for(const node of root.querySelectorAll(".hqr-faction-row[data-index]")){
      const row=this.rows[Number(node.dataset.index)];if(!row)continue;
      row.factionUuid=node.querySelector('[data-field="faction"]').value;
      row.success=Number(node.querySelector('[data-field="success"]').value||0);
      row.failure=Number(node.querySelector('[data-field="failure"]').value||0);
      row.hidden=node.querySelector('[data-field="hidden"]').checked;
    }
  }
  async _save(){
    this._sync();
    const d=this.data;
    if(!d.name.trim())throw new Error("Quest name is required.");
    if(d.objectives.some(x=>!x.text.trim()))throw new Error("Fill or remove empty objectives.");
    if([...d.items,...d.failureItems].some(x=>!x.uuid||!Number.isSafeInteger(x.quantity)||x.quantity<1))throw new Error("Items need a quantity of at least 1.");
    for(const set of [d.currency,d.failureCurrency])if(CURRENCIES.some(k=>set[k]<0||!Number.isSafeInteger(set[k])))throw new Error("Coin amounts must be whole numbers, 0 or more.");
    if(this.rows.some(r=>!Number.isSafeInteger(r.success)||!Number.isSafeInteger(r.failure)))throw new Error("Renown must be a whole number.");
    if(new Set(this.rows.map(r=>r.factionUuid)).size!==this.rows.length)throw new Error("Each Faction can appear only once.");
    if(d.levelMin&&d.levelMax&&d.levelMin>d.levelMax)throw new Error("The minimum level is higher than the maximum.");
    Object.assign(d,rewardArrays(this.rows,{keepZeroSuccess:this.claimed}));
    const isNew=!this.doc;
    this._load(await saveQuest(this.doc,d));
    ui.notifications.info(isNew?"Quest created as a Draft.":"Quest saved.");
  }
  async _runSave(after=null){
    if(this._saving)return;
    this._saving=true;
    try{await this._save();if(after)await after();if(this.rendered)await renderInPlace(this);}
    catch(error){report(error,"Save Quest failed");}
    finally{this._saving=false;}
  }
  _onRender(){
    const root=this.element;
    const refresh=()=>renderInPlace(this);
    const on=(action,fn)=>root.querySelectorAll(`[data-action="${action}"]`).forEach(b=>b.addEventListener("click",()=>{
      Promise.resolve().then(()=>fn(b)).catch(error=>report(error,"Quest Editor"));}));
    root.querySelectorAll("[data-step]").forEach(b=>b.addEventListener("click",()=>{this._sync();this.step=b.dataset.step;void renderInPlace(this,{top:true});}));
    on("browse-image",()=>{this._sync();pickImage(this.data.image,path=>{this._sync();this.data.image=path;void refresh();});});
    on("clear-image",()=>{this._sync();this.data.image="";return refresh();});
    root.querySelector('[name="image"]')?.addEventListener("change",()=>{this._sync();void refresh();});
    on("add-objective",async()=>{
      this._sync();this.data.objectives.push({id:foundry.utils.randomID(),text:"",done:false});await refresh();
      [...this.element.querySelectorAll('.hqr-objective input[type="text"]')].at(-1)?.focus();
    });
    on("remove-objective",b=>{this._sync();const id=b.closest(".hqr-objective").dataset.objectiveId;this.data.objectives=this.data.objectives.filter(o=>o.id!==id);return refresh();});
    on("remove-item",b=>{this._sync();const row=b.closest(".hqr-item-row");this.data[row.dataset.list].splice(Number(row.dataset.index),1);return refresh();});
    bindDropZones(root,"[data-item-drop]",async(event,zone)=>{
      const list=zone.dataset.itemDrop;
      if(list==="items"?this.claimed:this.failureClaimed){ui.notifications.warn("Locked: this part of the Quest was already paid.");return;}
      try{
        const item=await droppedDocument(event);
        this._sync();
        const existing=this.data[list].find(r=>r.uuid===item.uuid);
        if(existing)existing.quantity+=1;else this.data[list].push({uuid:item.uuid,name:item.name,img:item.img,quantity:1});
        await refresh();
      }catch(error){report(error,"Item drop failed");}
    });
    on("add-row",()=>{
      this._sync();
      const free=factions().find(f=>!this.rows.some(r=>r.factionUuid===f.uuid));
      if(free)this.rows.push({factionUuid:free.uuid,success:0,failure:0,successId:null,failureId:null,hidden:false});
      return refresh();
    });
    root.querySelectorAll('[data-field="faction"]').forEach(s=>s.addEventListener("change",()=>{this._sync();void refresh();}));
    on("remove-row",b=>{this._sync();this.rows.splice(Number(b.closest("[data-index]").dataset.index),1);return refresh();});
    on("fix-copied",()=>{
      this._sync();
      const ids=copiedPenalties({...this.data,...rewardArrays(this.rows)});
      for(const row of this.rows)if(ids.includes(row.successId)){row.success=0;row.successId=null;}
      this.data.definitionVersion=4;return refresh();
    });
    on("keep-copied",()=>{this._sync();this.data.definitionVersion=4;return refresh();});
    on("save",()=>this._runSave());
    on("save-close",()=>this._runSave(()=>this.close()));
    on("save-available",()=>this._runSave(async()=>{await setQuestAvailability(this.doc,"available");ui.notifications.info(`${this.doc.name} is Available. Players still do not see it.`);}));
    on("open-journal",()=>this.doc?.sheet?.render(true));
    on("manage",async()=>{const {QuestManagerApp}=await import("./quest-manager-app.mjs");new QuestManagerApp().render(true);});
  }
}
