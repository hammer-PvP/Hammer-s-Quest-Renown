export const ID = "hammer-s-quest-renown";
export const FOLDER_FACTIONS = "Hammer's Factions";
export const LEGACY_FOLDER_FACTIONS = "Factions - Hammer's Quest & Renown";
export const FOLDER_QUESTS = "Hammer's Quests";
export const LEGACY_FOLDER_QUESTS = "Quests - Hammer's Quest & Renown";
export const STATUS = ["unavailable", "available", "inactive"];
export const CHARACTER_PROGRESS = ["accepted", "in-progress", "completed", "failed", "abandoned"];
export const TERMINAL_STATES = ["completed", "failed", "abandoned"];
export const DEFAULT_RANKS = [
  {name:"Hostile", min:-25}, {name:"Unfriendly",min:-10},
  {name:"Neutral",min:0}, {name:"Friendly",min:10},
  {name:"Honored",min:25}, {name:"Exalted",min:50}
];
export const CURRENCIES = ["pp","gp","ep","sp","cp"];
export const CLONE = value => foundry.utils.deepClone(value);
export const isGM = () => Boolean(game.user?.isGM);
export const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export const htmlText = value => esc(value).replaceAll(/\r?\n/g,"<br>");
export function assertGM() { if (!isGM()) throw new Error("GM permission required."); }
export function report(error, context="Operation failed") { console.error(`${ID} | ${context}`, error); ui.notifications.error(`${context}: ${error.message ?? error}`); }
export function eligible(actor) { return actor?.type === "character" && game.users.some(user => !user.isGM && Number(actor.ownership?.[user.id]) === CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER); }
export function groupMembers(group) {
  if (!group || group.type !== "group") return [];
  return (group.system?.members ?? []).map(m => m.actor).filter(eligible).filter((a,i,all)=>all.findIndex(x=>x.id===a.id)===i);
}
export function ownerUsers(actor) {
  if (!actor) return [];
  return game.users.filter(u=>!u.isGM && Number(actor.ownership?.[u.id])===CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
}
export const factions = () => game.journal.filter(j=>j.getFlag(ID,"kind")==="faction").sort((a,b)=>a.name.localeCompare(b.name));
export const quests = () => game.journal.filter(j=>j.getFlag(ID,"kind")==="quest").sort((a,b)=>a.name.localeCompare(b.name));
/**
 * Rank for a balance, counted outward from zero. A positive rank starts when Renown climbs to its value and a
 * negative one when Renown falls to it: with Unfriendly at -10, everything from -9 up to Friendly is Neutral.
 */
export function rankAt(ranks, value) {
  const renown = Number(value), rows = [...(ranks ?? [])].sort((a,b)=>Number(a.min)-Number(b.min));
  const fallen = renown < 0 ? rows.find(r=>Number(r.min)<0 && Number(r.min)>=renown) : null;
  return fallen ?? rows.filter(r=>Number(r.min)>=0 && Number(r.min)<=Math.max(renown,0)).at(-1) ?? null;
}
export function rankFor(faction, value) {
  return rankAt(faction?.getFlag(ID,"ranks") ?? DEFAULT_RANKS, value)?.name ?? "Unranked";
}
/** World state labels. Stored values are unchanged since 0.1.x. */
export const STATUS_LABELS=Object.freeze({unavailable:"Draft",available:"Available",inactive:"Finished"});
export const signed=value=>Number(value)>0?`+${Number(value)}`:String(Number(value));
