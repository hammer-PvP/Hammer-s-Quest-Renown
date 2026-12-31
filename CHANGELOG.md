# Hammer's Quest & Renown — Release Notes

## 0.4.1

- Fix negative ranks starting too early. A negative rank now starts when Renown falls to its value: with Unfriendly at -10, a Character from -9 to 9 is Neutral. This applies to the sheet, the Reputation Manager, Quartermaster, the Turn-In preview, and rank loss.
- Make the Reputation tab compact: each Faction takes one line, with benefits and Quests in progress below it only when there are any.
- Show progress as current Renown out of the Renown needed for the next rank. With negative Renown, the bar is red and counts toward the next rank down.

## 0.4.0

### New

- Edit Factions in steps: **Identity, Ranks, Benefits, Review**. Edit Quests in steps: **Story, Objectives, Rewards, Factions, Review**. Save and leave at any step.
- Rank benefits can now be an Item, a **Bonus** (native Active Effect, permanent or lasting for in-game time), **Currency**, or a **Privilege** (text). Class Specific blocks gain an **Any other class** slot.
- Add **Remove on rank loss** to each benefit. When a Character loses the rank, marked grants leave the sheet and the GM gets a notice that stays until marked as seen. Feats and Features that need the D&D5e Advancement window wait for GM confirmation. Coins are never taken back. A recovered rank makes the benefit available again.
- Add **Hidden** to each benefit and to Quest rewards. Hidden benefits are not shown to players and are stored on the Faction's private page.
- Replace Reward Redemption with **Quartermaster**, a GM window that lists pending benefits for every Character, with its own Journal Directory button.
- Set each Faction's reaction to a Quest in one table, **On success** and **On failure**. Failure may also give Renown.
- Deliver Quests in one **Turn-In** window: result per Character, shared or divided coins, Items for everyone or for one Character, a full preview, and a shortcut to Quartermaster.
- Add suggested level, tags, and an image to Quests; filter the Quest Manager by level and tag. Each Quest shows one main action for its current state.
- Add the Reputation tab to **Tidy 5e Sheets** Character and Group sheets. Items granted by a rank are placed in a sheet section named after the Faction.

### Changed

- Quest states now read Draft, Available, Accepted, and Finished.
- Negative ranks apply only while the Character is in them. Ranks from 0 upward still accumulate.
- Owning a similar consumable, weapon, or other physical Item no longer blocks a rank reward.
- The Quest & Faction Library exports the new fields and still imports 0.2.0 and 0.3.0 files.

### Fixed

- Failure Renown rows were also saved as success rewards when a Quest was edited. The Quest Manager marks affected Quests, and the editor offers a one-click correction.
- A Quest with the same Faction on success and failure could not be saved.
- Characters in Neutral or above could claim benefits of negative ranks.

Existing Factions, Quests, Renown, and claims are kept. Benefits granted before this version stay on the sheet when a rank is lost, unless the GM marks them in Quartermaster.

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
