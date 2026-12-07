# Hammer's Quest & Renown — Release Notes

## 0.3.0

- Add a GM-controlled **Rank Reward Redemption** menu with Character/Faction selection and a full catalog of unlocked rewards, class restrictions, previously claimed choices, and Item details.
- Add a compact **Choose one reward** option to General and Class Specific blocks. Existing rank benefits remain cumulative by default; one-of-many groups lock after a reward is claimed.
- Replace the former bulk **Grant Eligible Rank Benefits** action with explicit one-at-a-time redemption and GM confirmation, without automatic grants or NPC integration.
- Record permanent redemption receipts on Character Actors. Preserve provenance of previously issued HQR Items and prevent duplicate claims after Item deletion.
- Integrate D&D5e native Advancement Manager for rewards requiring class/ability/proficiency/Item choices; only record the claim after the native flow completes. Support recovery and cancellation of incomplete attempts.
- Keep Quests, Renown ledgers, Faction and Class Source settings, imported libraries, and existing Actor histories intact.

## 0.2.0

- Add manual rank benefit grants from General and Class Specific blocks with Item drag-and-drop, per-Character class eligibility and duplicate-grant protection.
- Add **Duplicate Quest**, creating an independent, unavailable definition without participant or payment history.
- Add a JSON Quest & Faction Library for transferring reusable definitions and referenced Item sources between Worlds; optional configuration import does not replace character histories.
- Add **Objective Tracking** in shared or per-Character mode, with personal progress visible in accessible Quest Journals.
- Add individual currency, Item quantity, and personal Renown overrides during Success Turn-In.
- Expand optional Failure Penalties to coin and matching Item forfeitures; Undo Failure can return recorded forfeitures.
- Add **Undo Success**, using inventory and currency checks and auditable compensating Renown transactions.
- Extend the supported D&D5e version range through 6.1.x without changing the module's independent Renown system.

## 0.1.11

- Add GM-confirmed deletion of disposable Quests, with safeguards for finalized outcomes and transactions.

## 0.1.10

- Place the three HQR Journal Directory controls in a dedicated row below Foundry's native buttons.
- Permit changing or clearing a Quest's Owner Faction without modifying its participants or recorded rewards.

## 0.1.9

- Add Quests without a required Owner Faction.
- Update Class Sources and Enabled Classes filtering while retaining previous preferences.
- Simplify Journal Directory access to Factions, Quest Manager, and Renown.
