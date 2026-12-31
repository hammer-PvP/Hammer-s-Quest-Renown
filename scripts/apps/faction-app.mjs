import {ID,DEFAULT_RANKS,assertGM,report,factions,esc} from "../constants.mjs";
import {saveFaction,getGMNotes,renameFactionFolders} from "../services/documents.mjs";
import {normalizeFactionRanks,newBenefitBlock,factionRanks,eachBenefit,benefitKind,benefitKey,benefitIcon,benefitDetail,
  removesOnLoss,validateBenefit,KIND_LABELS,OTHER_CLASS_SLOT,OTHER_CLASS_LABEL} from "../services/rank-benefits.mjs";
import {getEnabledClasses} from "../services/class-catalog.mjs";
import {BenefitEditorApp} from "./benefit-editor-app.mjs";
import {stepList,renderInPlace,droppedDocument,bindDropZones,pickImage} from "./view-state.mjs";
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const STEPS=[{id:"identity",label:"Identity"},{id:"ranks",label:"Ranks"},{id:"benefits",label:"Benefits"},{id:"review",label:"Review"}];

/** Step-by-step Faction editor. The whole draft lives in this.data; nothing is
 * written to the World until Save, which is available in every step. */
export class FactionApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS={classes:["hqr-app","hqr-faction"],position:{width:960,height:790},window:{title:"Faction Editor",resizable:true},tag:"section"};
  static PARTS={main:{template:`modules/${ID}/templates/faction.hbs`}};
  constructor(doc=null,options={}){
    super(options);
    this.step="identity";this._saving=false;
    this._load(doc);
  }
  _load(doc){
    this.doc=doc;
    this.data={name:doc?.name??"",description:doc?.getFlag(ID,"description")??"",image:doc?.getFlag(ID,"image")??"",
      notes:doc?getGMNotes(doc):"",ranks:normalizeFactionRanks(doc?factionRanks(doc):DEFAULT_RANKS)};
    this.rankId=(this.data.ranks.find(r=>r.min>0)??this.data.ranks[0])?.id??"";
    this._saved=JSON.stringify(this.data);
  }
  get dirty(){return JSON.stringify(this.data)!==this._saved;}
  _entry(item){
    const kind=benefitKind(item);
    return {key:benefitKey(item),name:item.name||item.uuid,img:benefitIcon(item),kindLabel:KIND_LABELS[kind],
      isItem:kind==="item",quantity:item.quantity??1,detail:kind==="item"?"":benefitDetail(item),
      canRemove:kind!=="currency",removeOnLoss:removesOnLoss(item),hidden:!!item.hidden};
  }
  _blockContext(block,classes){
    const isGeneral=block.type==="general";
    const slot=(key,name)=>({key,name,entries:(isGeneral?block.items:block.classes?.[key]??[]).map(i=>this._entry(i))});
    const shown=new Set([...classes.map(c=>c.key),OTHER_CLASS_SLOT]);
    const offline=isGeneral?0:Object.entries(block.classes??{}).filter(([k,l])=>!shown.has(k)&&l?.length).length;
    return {id:block.id,isGeneral,isChoice:block.choiceMode==="one",offline,
      slots:isGeneral?[slot("general","")]:[...classes.map(c=>slot(c.key,c.name)),slot(OTHER_CLASS_SLOT,OTHER_CLASS_LABEL)]};
  }
  _warnings(){
    const list=[],d=this.data;
    if(!d.name.trim())list.push("The Faction needs a name before it can be saved.");
    if(!d.image)list.push("No emblem: a shield icon is shown in the Reputation tab.");
    if(!d.description.trim())list.push("No public description.");
    const mins=d.ranks.map(r=>r.min);
    if(new Set(mins).size!==mins.length)list.push("Two ranks have the same Renown; only one of them is ever reached.");
    if(!d.ranks.some(r=>r.min===0))list.push("No rank starts at 0, so a Character near 0 is shown as Unranked.");
    for(const rank of d.ranks)for(const block of rank.benefits??[])
      if(!eachBenefit([{benefits:[block]}]).length)list.push(`${rank.name}: an empty ${block.type==="general"?"General":"Class Specific"} block.`);
    return list;
  }
  async _prepareContext(){
    assertGM();
    const d=this.data,classes=this.step==="benefits"?await getEnabledClasses():[];
    if(!d.ranks.some(r=>r.id===this.rankId))this.rankId=d.ranks[0]?.id??"";
    const selected=d.ranks.find(r=>r.id===this.rankId);
    const count=rank=>eachBenefit([rank]).length;
    return {...d,isEdit:!!this.doc,...stepList(STEPS,this.step),
      isIdentity:this.step==="identity",isRanks:this.step==="ranks",isBenefits:this.step==="benefits",isReview:this.step==="review",
      factions:factions().map(f=>({id:f.id,name:f.name,selected:f===this.doc})),
      ranks:d.ranks.map(r=>({id:r.id,name:r.name,min:r.min,count:count(r),selected:r.id===this.rankId,negative:r.min<0,
        benefits:eachBenefit([r]).map(i=>this._entry(i))})),
      rank:selected?{id:selected.id,name:selected.name,min:selected.min,negative:selected.min<0,
        blocks:(selected.benefits??[]).map(b=>this._blockContext(b,classes))}:null,
      noClasses:this.step==="benefits"&&!classes.length,
      warnings:this.step==="review"?this._warnings():[]};
  }
  /** Reads the fields of the visible step into the draft. */
  _sync(){
    const root=this.element,d=this.data;
    if(!root)return;
    const field=n=>root.querySelector(`[name="${n}"]`);
    for(const n of ["name","description","image","notes"])if(field(n))d[n]=field(n).value;
    for(const row of root.querySelectorAll(".hqr-rank-edit")){
      const rank=d.ranks.find(r=>r.id===row.dataset.rankId);
      if(!rank)continue;
      rank.name=row.querySelector('[data-field="rank-name"]').value;
      rank.min=Math.trunc(Number(row.querySelector('[data-field="rank-min"]').value)||0);
    }
    for(const row of root.querySelectorAll(".hqr-benefit-entry")){
      const found=this._find(row);
      if(!found)continue;
      const quantity=row.querySelector('[data-field="quantity"]'),remove=row.querySelector('[data-field="removeOnLoss"]');
      if(quantity)found.entry.quantity=Math.max(1,Math.trunc(Number(quantity.value)||1));
      // Store the choice only when it differs from what the entry already means.
      if(remove&&remove.checked!==removesOnLoss(found.entry))found.entry.removeOnLoss=remove.checked;
      const hidden=row.querySelector('[data-field="hidden"]').checked;
      if(hidden)found.entry.hidden=true;else delete found.entry.hidden;
    }
  }
  _rank(){return this.data.ranks.find(r=>r.id===this.rankId);}
  _slot(node){
    const block=this._rank()?.benefits?.find(b=>b.id===node.closest("[data-block-id]")?.dataset.blockId);
    const key=node.closest("[data-slot]")?.dataset.slot;
    if(!block||!key)return null;
    return {block,list:block.type==="general"?block.items:(block.classes[key]??=[])};
  }
  _find(node){
    const slot=this._slot(node),key=node.closest("[data-entry-key]")?.dataset.entryKey;
    const index=slot?.list.findIndex(e=>benefitKey(e)===key)??-1;
    return index<0?null:{...slot,index,entry:slot.list[index]};
  }
  async _go(step){
    this._sync();
    if(this.step==="ranks")this.data.ranks.sort((a,b)=>a.min-b.min);
    this.step=step;await renderInPlace(this,{top:true});
  }
  async _confirmDiscard(){
    this._sync();
    if(!this.dirty)return true;
    return foundry.applications.api.DialogV2.confirm({window:{title:"Unsaved Changes"},
      content:`<p>Discard the unsaved changes to <strong>${esc(this.data.name||"this Faction")}</strong>?</p>`,
      yes:{label:"Discard"},no:{label:"Keep Editing"}});
  }
  async _save(){
    assertGM();this._sync();
    if(!this.data.name.trim())throw new Error("Faction name is required.");
    if(this.data.ranks.some(r=>!r.name.trim()))throw new Error("Every rank needs a name.");
    if(!this.data.ranks.length)throw new Error("Keep at least one rank.");
    eachBenefit(this.data.ranks).forEach(validateBenefit);
    const oldName=this.doc?.name;
    const saved=await saveFaction(this.doc,this.data);
    const rankId=this.rankId;
    this._load(saved);this.rankId=rankId;
    if(oldName!==saved.name)await renameFactionFolders(saved,oldName);
    ui.notifications.info("Faction saved.");
  }
  _onRender(){
    const root=this.element;
    const on=(action,fn)=>root.querySelectorAll(`[data-action="${action}"]`).forEach(b=>b.addEventListener("click",()=>{
      Promise.resolve().then(()=>fn(b)).catch(error=>report(error,"Faction Editor"));}));
    root.querySelectorAll("[data-step]").forEach(b=>b.addEventListener("click",()=>void this._go(b.dataset.step)));
    root.querySelector('[name="existing"]')?.addEventListener("change",async event=>{
      const target=game.journal.get(event.target.value)??null;
      if(await this._confirmDiscard())this._load(target);
      await renderInPlace(this,{top:true});
    });
    on("new",async()=>{if(await this._confirmDiscard()){this._load(null);this.step="identity";await renderInPlace(this,{top:true});}});
    on("browse-image",()=>{this._sync();pickImage(this.data.image,path=>{this._sync();this.data.image=path;void renderInPlace(this);});});
    on("clear-image",async()=>{this._sync();this.data.image="";await renderInPlace(this);});
    root.querySelector('[name="image"]')?.addEventListener("change",()=>{this._sync();void renderInPlace(this);});
    // Ranks
    on("add-rank",async()=>{
      this._sync();
      const highest=Math.max(0,...this.data.ranks.map(r=>r.min));
      this.data.ranks.push(...normalizeFactionRanks([{name:"New Rank",min:highest+10}]));
      await renderInPlace(this);
      const field=[...this.element.querySelectorAll('[data-field="rank-name"]')].at(-1);field?.focus();field?.select();
    });
    on("remove-rank",async b=>{
      this._sync();
      const id=b.closest("[data-rank-id]").dataset.rankId,rank=this.data.ranks.find(r=>r.id===id);
      const count=eachBenefit([rank]).length;
      if(count&&!await foundry.applications.api.DialogV2.confirm({window:{title:"Remove Rank"},
        content:`<p>Remove <strong>${esc(rank.name)}</strong> and its ${count} benefit(s)? Rewards already granted stay with their Characters.</p>`,
        yes:{label:"Remove Rank"},no:{label:"Cancel"}}))return;
      this.data.ranks=this.data.ranks.filter(r=>r.id!==id);await renderInPlace(this);
    });
    // Benefits
    root.querySelectorAll("[data-select-rank]").forEach(b=>b.addEventListener("click",()=>{
      this._sync();this.rankId=b.dataset.selectRank;void renderInPlace(this,{top:true});
    }));
    on("add-block",async b=>{this._sync();(this._rank().benefits??=[]).push(newBenefitBlock(b.dataset.type));await renderInPlace(this);});
    on("remove-block",async b=>{
      this._sync();
      const rank=this._rank(),id=b.closest("[data-block-id]").dataset.blockId,block=rank.benefits.find(x=>x.id===id);
      const count=eachBenefit([{benefits:[block]}]).length;
      if(count&&!await foundry.applications.api.DialogV2.confirm({window:{title:"Remove Block"},
        content:`<p>Remove this block and its ${count} benefit(s)? Rewards already granted stay with their Characters.</p>`,
        yes:{label:"Remove Block"},no:{label:"Cancel"}}))return;
      rank.benefits=rank.benefits.filter(x=>x.id!==id);await renderInPlace(this);
    });
    root.querySelectorAll('[data-field="choice"]').forEach(s=>s.addEventListener("change",()=>{
      const block=this._rank().benefits.find(x=>x.id===s.closest("[data-block-id]").dataset.blockId);
      block.choiceMode=s.value==="one"?"one":"all";
    }));
    on("add-entry",b=>{
      this._sync();
      const slot=this._slot(b),kind=b.dataset.kind;
      new BenefitEditorApp({id:foundry.utils.randomID(),kind,name:"",img:"",...(kind==="currency"?{}:{removeOnLoss:true})},
        entry=>{this._sync();slot.list.push(entry);void renderInPlace(this);}).render(true);
    });
    on("edit-entry",b=>{
      this._sync();
      const found=this._find(b);
      if(found)new BenefitEditorApp(found.entry,entry=>{
        this._sync();
        const index=found.list.findIndex(e=>benefitKey(e)===benefitKey(entry));
        if(index>=0)found.list[index]={...entry,removeOnLoss:found.list[index].removeOnLoss,hidden:found.list[index].hidden};
        void renderInPlace(this);
      }).render(true);
    });
    on("view-entry",async b=>{(await fromUuid(this._find(b)?.entry.uuid))?.sheet?.render(true);});
    on("remove-entry",async b=>{this._sync();const found=this._find(b);if(found)found.list.splice(found.index,1);await renderInPlace(this);});
    bindDropZones(root,".hqr-benefit-slot",async(event,zone)=>{
      try{
        const source=await droppedDocument(event,["Item","ActiveEffect"]);
        this._sync();
        const {list}=this._slot(zone);
        if(source.documentName==="ActiveEffect"){
          const data=source.toObject();
          list.push({id:foundry.utils.randomID(),kind:"bonus",name:data.name,img:data.img,removeOnLoss:true,
            effect:{description:data.description??"",statuses:data.statuses??[],changes:data.system?.changes??data.changes??[],
              duration:Number(data.duration?.value)>0?{value:data.duration.value,units:data.duration.units}:null}});
        }else{
          if(list.some(row=>row.uuid===source.uuid)){ui.notifications.warn("This benefit is already present in this slot.");return;}
          list.push({id:foundry.utils.randomID(),kind:"item",uuid:source.uuid,name:source.name,img:source.img,quantity:1,removeOnLoss:false});
        }
        await renderInPlace(this);
      }catch(error){report(error,"Add rank benefit failed");}
    });
    on("save",()=>this._runSave(false));
    on("save-close",()=>this._runSave(true));
    on("open-journal",()=>this.doc?.sheet?.render(true));
  }
  async _runSave(close){
    if(this._saving)return;
    this._saving=true;
    try{await this._save();if(close)await this.close();else await renderInPlace(this);}
    catch(error){report(error,"Save Faction failed");}
    finally{this._saving=false;}
  }
}
