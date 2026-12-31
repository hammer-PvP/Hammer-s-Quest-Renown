/** Pure helpers for dividing rewards. Payment itself stays in reputation.mjs. */
import {CURRENCIES} from "../constants.mjs";

/** Every coin is delivered: leftovers go one by one to the first Characters. */
export function splitCurrency(currency,ids){
  const shares=Object.fromEntries(ids.map(id=>[id,{}]));
  for(const k of CURRENCIES){
    const total=Math.max(0,Math.trunc(Number(currency?.[k])||0)),base=ids.length?Math.floor(total/ids.length):0;
    let rest=ids.length?total-base*ids.length:0;
    for(const id of ids)shares[id][k]=base+(rest-->0?1:0);
  }
  return shares;
}
/** Quantities per Character, in the shape awardQuest expects as overrides. */
export function rewardShares({ids,currency,items,renown,coinMode="each",itemMode="each",assigned={}}){
  const coins=coinMode==="split"?splitCurrency(currency,ids):null;
  return Object.fromEntries(ids.map(id=>[id,{
    currency:Object.fromEntries(CURRENCIES.map(k=>[k,coins?coins[id][k]:Math.max(0,Math.trunc(Number(currency?.[k])||0))])),
    items:Object.fromEntries((items??[]).map((item,index)=>{
      const quantity=Math.max(1,Math.trunc(Number(item.quantity)||1));
      return [index,itemMode==="assign"&&(ids.includes(assigned[index])?assigned[index]:ids[0])!==id?0:quantity];
    })),
    renown:Object.fromEntries((renown??[]).map(row=>[row.id,Number(row.amount)]))
  }]));
}
