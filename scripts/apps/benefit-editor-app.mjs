import {ID,CURRENCIES,CLONE,assertGM,report} from "../constants.mjs";
import {BONUS_PRESETS,DURATION_UNITS,KIND_LABELS,benefitIcon,benefitKind,validateBenefit} from "../services/rank-benefits.mjs";
import {pickImage} from "./view-state.mjs";
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const MODES=[["add","Add"],["multiply","Multiply"],["override","Override"],["upgrade","Upgrade"],["downgrade","Downgrade"]];

/** Edits one Bonus, Currency or Privilege. The result goes back to the Faction draft. */
export class BenefitEditorApp extends HandlebarsApplicationMixin(ApplicationV2){
  static DEFAULT_OPTIONS={classes:["hqr-app","hqr-benefit-editor"],position:{width:560,height:"auto"},
    window:{title:"Rank Benefit",resizable:true},tag:"section"};
  static PARTS={main:{template:`modules/${ID}/templates/benefit-editor.hbs`}};
  constructor(entry,onSave,options={}){
    super(options);
    this.entry=CLONE(entry);this.onSave=onSave;
    if(benefitKind(entry)==="bonus"){
      this.entry.effect??={};this.entry.effect.changes??=[];
      if(!this.entry.effect.changes.length)this.entry.effect.changes.push({key:BONUS_PRESETS[0].key,type:"add",value:"+1"});
    }
  }
  get title(){return `Rank Benefit — ${KIND_LABELS[benefitKind(this.entry)]}`;}
  async _prepareContext(){
    assertGM();
    const e=this.entry,kind=benefitKind(e);
    const known=key=>BONUS_PRESETS.some(p=>p.key===key||p.legacy===key);
    return {name:e.name??"",img:benefitIcon(e),text:e.text??"",kindLabel:KIND_LABELS[kind],
      isBonus:kind==="bonus",isCurrency:kind==="currency",isPrivilege:kind==="privilege",
      currencies:CURRENCIES.map(id=>({id,label:id.toUpperCase(),value:e.currency?.[id]??0})),
      description:e.effect?.description??"",
      durationValue:e.effect?.duration?.value??"",
      units:DURATION_UNITS.map(id=>({id,selected:id===(e.effect?.duration?.units??"days")})),
      changes:(e.effect?.changes??[]).map((c,index)=>({index,key:c.key,value:c.value,custom:!known(c.key),
        presets:BONUS_PRESETS.map(p=>({key:p.key,label:p.label,selected:p.key===c.key||p.legacy===c.key})),
        modes:MODES.map(([id,label])=>({id,label,selected:id===(c.type??"add")}))}))};
  }
  _sync(){
    const root=this.element,value=n=>root.querySelector(`[name="${n}"]`)?.value??"";
    const e=this.entry,kind=benefitKind(e);
    e.name=value("name").trim();
    if(kind==="privilege")e.text=value("text").trim();
    if(kind==="currency")e.currency=Object.fromEntries(CURRENCIES.map(k=>[k,Math.max(0,Math.trunc(Number(value(`coin_${k}`))||0))]));
    if(kind==="bonus"){
      e.effect.description=value("description").trim();
      const amount=Math.trunc(Number(value("durationValue"))||0);
      e.effect.duration=amount>0?{value:amount,units:value("durationUnits")}:null;
      e.effect.changes=[...root.querySelectorAll(".hqr-change-row")].map(row=>{
        const previous=e.effect.changes[Number(row.dataset.index)]??{};
        const preset=row.querySelector('[data-field="preset"]').value;
        return {...previous,key:(preset||row.querySelector('[data-field="key"]').value).trim(),
          type:row.querySelector('[data-field="type"]').value,value:row.querySelector('[data-field="value"]').value.trim()};
      });
    }
  }
  _onRender(){
    const root=this.element;
    root.querySelector('[data-action="pick-image"]')?.addEventListener("click",()=>{
      this._sync();pickImage(this.entry.img??"",path=>{this.entry.img=path;void this.render();});
    });
    root.querySelector('[data-action="add-change"]')?.addEventListener("click",()=>{
      this._sync();this.entry.effect.changes.push({key:BONUS_PRESETS[1].key,type:"add",value:"+1"});void this.render();
    });
    root.querySelectorAll('[data-action="remove-change"]').forEach(b=>b.addEventListener("click",()=>{
      const index=Number(b.closest(".hqr-change-row").dataset.index);
      this._sync();this.entry.effect.changes.splice(index,1);void this.render();
    }));
    root.querySelectorAll('[data-field="preset"]').forEach(select=>select.addEventListener("change",()=>{
      const index=Number(select.closest(".hqr-change-row").dataset.index);
      this._sync();
      const preset=BONUS_PRESETS.find(p=>p.key===select.value);
      if(preset)Object.assign(this.entry.effect.changes[index],{type:"add",value:preset.sample});
      else this.entry.effect.changes[index].key="";
      void this.render();
    }));
    root.querySelector('[data-action="cancel"]')?.addEventListener("click",()=>void this.close());
    root.querySelector('[data-action="apply"]')?.addEventListener("click",()=>{
      try{this._sync();validateBenefit(this.entry);this.onSave(this.entry);void this.close();}
      catch(error){report(error,"Benefit is incomplete");}
    });
  }
}
