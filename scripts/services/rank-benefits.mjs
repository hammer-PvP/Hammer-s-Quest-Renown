/**
 * Rank and benefit definitions. Persistent IDs and unknown keys are preserved,
 * and entries saved by older versions keep their original meaning.
 * Grants are performed only by an explicit GM action.
 */
import {ID,DEFAULT_RANKS,CURRENCIES,CLONE,assertGM,rankAt} from "../constants.mjs";

export const BENEFIT_TYPES=Object.freeze(["general","classSpecific"]);
export const BENEFIT_KINDS=Object.freeze(["item","bonus","currency","privilege"]);
export const KIND_LABELS=Object.freeze({item:"Item",bonus:"Bonus",currency:"Currency",privilege:"Privilege"});
/** Class Specific fallback, used when no class slot of the block fits the Character. */
export const OTHER_CLASS_SLOT="other";
export const OTHER_CLASS_LABEL="Any other class";
export const DURATION_UNITS=Object.freeze(["minutes","hours","days","months","years"]);
/** Common Active Effect targets. Older supported D&D5e versions use the "legacy" key. */
export const BONUS_PRESETS=Object.freeze([
  {id:"ac",label:"Armor Class",key:"system.attributes.ac.bonus",sample:"+1"},
  {id:"save",label:"All saving throws",key:"system.rolls.ability.save.bonus",legacy:"system.bonuses.abilities.save",sample:"+1"},
  {id:"check",label:"All ability checks",key:"system.rolls.ability.check.bonus",legacy:"system.bonuses.abilities.check",sample:"+1"},
  {id:"init",label:"Initiative",key:"system.attributes.init.bonus",sample:"+1"},
  {id:"hp",label:"Maximum hit points",key:"system.attributes.hp.bonuses.overall",sample:"+5"},
  {id:"walk",label:"Walking speed",key:"system.attributes.movement.walk",sample:"5"},
  {id:"mwak",label:"Melee weapon attacks",key:"system.rolls.attack.mwak.bonus",legacy:"system.bonuses.mwak.attack",sample:"+1"},
  {id:"rwak",label:"Ranged weapon attacks",key:"system.rolls.attack.rwak.bonus",legacy:"system.bonuses.rwak.attack",sample:"+1"},
  {id:"spelldc",label:"Spell save DC",key:"system.bonuses.spell.dc",sample:"1"},
  {id:"dr",label:"Damage resistance (e.g. fire)",key:"system.traits.dr.value",sample:"fire"},
  {id:"lang",label:"Language (e.g. dwarvish)",key:"system.traits.languages.value",sample:"dwarvish"}
]);
const newId=()=>foundry.utils.randomID();
const plain=value=>value&&typeof value==="object"&&!Array.isArray(value);

export function normalizeFactionRanks(rows=DEFAULT_RANKS){
  const source=Array.isArray(rows)&&rows.length?rows:DEFAULT_RANKS;
  const usedRanks=new Set();
  return source.filter(r=>String(r?.name??"").trim()&&Number.isFinite(Number(r.min))).map(r=>{
    let id=String(r.id??"").trim();
    if(!id||usedRanks.has(id))id=newId();
    usedRanks.add(id);
    const usedBlocks=new Set();
    const benefits=(Array.isArray(r.benefits)?r.benefits:[]).filter(b=>BENEFIT_TYPES.includes(b?.type)).map(b=>{
      let bid=String(b.id??"").trim();
      if(!bid||usedBlocks.has(bid))bid=newId();
      usedBlocks.add(bid);
      return {
        ...b,
        id:bid,
        type:b.type,
        items:Array.isArray(b.items)?b.items:[],
        choiceMode:b.choiceMode==="one"?"one":"all",
        classes:plain(b.classes)?b.classes:{}
      };
    });
    return {...r,id,name:String(r.name).trim(),min:Number(r.min),benefits};
  }).sort((a,b)=>a.min-b.min);
}

/** Additive and retry-safe; only Faction Journal flags are updated. */
export async function migrateFactionRankBenefits(){
  assertGM();
  let updated=0;
  for(const journal of game.journal.filter(j=>j.getFlag(ID,"kind")==="faction")){
    const current=journal.getFlag(ID,"ranks");
    const normalized=normalizeFactionRanks(current);
    if(JSON.stringify(normalized)!==JSON.stringify(current)){
      await journal.setFlag(ID,"ranks",normalized);
      updated++;
    }
  }
  return updated;
}

export function newBenefitBlock(type){
  if(!BENEFIT_TYPES.includes(type))throw new Error("Unsupported benefit block type.");
  return {id:newId(),type,items:[],classes:{},choiceMode:"all"};
}

/* ---------------------------------------------------------------- entries */

/** Entries saved before 0.4.0 have no kind: they are always Items. */
export const benefitKind=entry=>BENEFIT_KINDS.includes(entry?.kind)?entry.kind:"item";
export const benefitKey=entry=>String(entry?.id??entry?.uuid??"");
/** Currency is never withdrawn. Without an explicit choice, only Bonuses and
 * Privileges leave with the rank, so Items from older worlds always stay. */
export function removesOnLoss(entry){
  const kind=benefitKind(entry);
  if(kind==="currency")return false;
  if(typeof entry?.removeOnLoss==="boolean")return entry.removeOnLoss;
  return kind==="bonus"||kind==="privilege";
}
export function currencyLabel(currency){
  return CURRENCIES.filter(k=>Number(currency?.[k])>0).map(k=>`${Number(currency[k])} ${k.toUpperCase()}`).join(", ");
}
export function durationLabel(duration){
  const value=Number(duration?.value);
  if(!(value>0))return "Permanent";
  const units=String(duration.units??"days");
  return `${value} ${value===1?units.replace(/s$/,""):units}`;
}
export function benefitDetail(entry){
  const kind=benefitKind(entry);
  if(kind==="currency")return currencyLabel(entry.currency);
  if(kind==="privilege")return String(entry.text??"");
  if(kind==="bonus")return [String(entry.effect?.description??"").replace(/<[^>]*>/g," ").trim(),durationLabel(entry.effect?.duration)].filter(Boolean).join(" · ");
  const quantity=Math.max(1,Math.trunc(Number(entry.quantity)||1));
  return quantity>1?`Qty ${quantity}`:"";
}
export function benefitIcon(entry){
  return entry?.img||{item:"icons/svg/item-bag.svg",bonus:"icons/svg/aura.svg",
    currency:"systems/dnd5e/icons/currency/gold.webp",privilege:"icons/svg/book.svg"}[benefitKind(entry)];
}
export function validateBenefit(entry){
  const kind=benefitKind(entry),name=String(entry?.name??"").trim();
  if(!name)throw new Error("Every benefit needs a name.");
  if(kind==="item"&&!entry.uuid)throw new Error(`${name}: the source Item is missing.`);
  if(kind==="currency"&&!CURRENCIES.some(k=>Number(entry.currency?.[k])>0))throw new Error(`${name}: enter at least one coin amount.`);
  if(kind==="bonus"){
    const changes=entry.effect?.changes??[];
    if(!changes.length&&!(entry.effect?.statuses??[]).length)throw new Error(`${name}: add at least one change to the Bonus.`);
    if(changes.some(c=>!String(c.key??"").trim()||!String(c.value??"").trim()))throw new Error(`${name}: every change needs a target and a value.`);
  }
  return true;
}
/** Uses the current D&D5e key when the system has it, or the older equivalent. */
function supportedKey(key){
  const preset=BONUS_PRESETS.find(p=>p.key===key&&p.legacy);
  if(!preset)return key;
  const path=key.replace(/^system\./,"");
  return CONFIG.Actor?.dataModels?.character?.schema?.getField?.(path)?key:preset.legacy;
}
/** Native Active Effect source data for a Bonus. */
export function bonusEffectData(entry,{description="",flags={}}={}){
  const effect=entry.effect??{},duration=effect.duration??{};
  const data={type:"base",name:entry.name,img:benefitIcon(entry),disabled:false,
    description:[effect.description,description].filter(Boolean).join("<br>"),
    statuses:[...(effect.statuses??[])],
    system:{changes:(effect.changes??[]).map(({_id,...c})=>({priority:null,...c,key:supportedKey(String(c.key).trim()),
      type:c.type||"add",value:String(c.value)}))},
    flags};
  if(Number(duration.value)>0)data.duration={value:Number(duration.value),units:DURATION_UNITS.includes(duration.units)?duration.units:"days"};
  return data;
}

/* ------------------------------------------------------- hidden benefits */

const secretPage=faction=>faction?.pages?.find(p=>p.getFlag(ID,"gmOnly"))??null;
const mapEntries=(ranks,fn)=>(ranks??[]).map(rank=>({...rank,benefits:(rank.benefits??[]).map(block=>({...block,
  items:(block.items??[]).map(fn),
  classes:Object.fromEntries(Object.entries(block.classes??{}).map(([k,list])=>[k,Array.isArray(list)?list.map(fn):list]))}))}));
export function eachBenefit(ranks){
  const rows=[];
  mapEntries(ranks,entry=>{rows.push(entry);return entry;});
  return rows;
}
/** Hidden definitions leave the public Journal flags; only an ID remains there. */
export function splitHiddenBenefits(ranks){
  const secrets={};
  const visible=mapEntries(ranks,entry=>{
    if(!entry?.hidden)return entry;
    const id=entry.id??entry.uuid??newId();
    secrets[id]={...entry,id};
    return {id,hidden:true};
  });
  return {ranks:visible,secrets};
}
/** GM view of the ranks, with the hidden definitions restored from the private page. */
export function factionRanks(faction){
  const ranks=CLONE(faction?.getFlag(ID,"ranks")??DEFAULT_RANKS);
  if(!game.user?.isGM)return ranks;
  const secrets=secretPage(faction)?.getFlag(ID,"secrets")??{};
  return mapEntries(ranks,entry=>entry?.hidden&&secrets[entry.id]?CLONE(secrets[entry.id]):entry);
}

/* ------------------------------------------------------------ rank rules */

const ordered=ranks=>[...(ranks??[])].sort((a,b)=>Number(a.min)-Number(b.min));
export const currentRank=(ranks,renown)=>rankAt(ranks,renown);
/** The next rank away from zero: upward with positive Renown, downward with negative. */
export function nextRank(ranks,renown){
  const value=Number(renown),rows=ordered(ranks);
  return (value<0?rows.filter(r=>Number(r.min)<value).at(-1):rows.find(r=>Number(r.min)>value))??null;
}
/** Ranks from zero upward accumulate. A negative rank applies only while it is current. */
export function rankReached(rank,renown,ranks){
  const min=Number(rank.min);
  return (min>=0&&Number(renown)>=min)||currentRank(ranks,renown)?.id===rank.id;
}
