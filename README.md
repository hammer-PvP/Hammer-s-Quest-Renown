# Hammer's Quest & Renown

Manage Quests, Factions, Renown, and rank benefits for **Foundry Virtual Tabletop V14** and **D&D5e**. The module uses native Journal entries for Quests and Factions, and records each Character's or Group's Renown separately. The interface is in English.

## Features

- **Factions and ranks:** build each Faction in four steps, with its own Renown thresholds and benefits per rank.
- **Rank benefits:** Items, Feats, Features, Spells, bonuses, currency, and privileges, for everyone or per class. Reaching a rank never grants anything automatically.
- **Quartermaster:** a GM window that lists the benefits waiting for each Character and grants them when the story allows.
- **Rank loss:** choose per benefit whether it leaves the sheet when the rank is lost. The GM is always notified.
- **Quests:** write them ahead of time as Drafts, filter them by level and tag, give them to Characters, and record individual results.
- **Objectives:** choose shared progress or separate progress for each assigned Character. The GM manages completion; players can view their personal progress in the Quest Journal.
- **One Turn-In window:** mark who succeeded and who failed, divide coins and Items, check the preview, and confirm.
- **Consequences:** each Faction can gain or lose Renown on success and on failure. Failure can also take coins or Items. Undo Failure restores what was recorded.
- **Undo Success:** reverse a completed Turn-In after checking whether the paid currency and original awarded Items can be recovered safely. Renown corrections are recorded without erasing the original history.
- **Duplicate Quest:** make a reusable Draft copy without importing participants or payout history.
- **Quest & Faction Library:** export and import reusable definitions as JSON between Worlds, including referenced Item sources when possible.
- **Reputation Manager and sheet integration:** view and adjust personal or Group Renown. The Reputation tab appears on the native D&D5e sheets and on Tidy 5e Sheets.
- **Journal organization:** GM Only, Active, and Finished folders follow the Quest's overall state without altering individual outcomes.
- **Protected deletion:** delete disposable Quests only when no final results, payments, or pending transactions block deletion.

## Compatibility

| Component | Range |
| --- | --- |
| Foundry Virtual Tabletop | V14, minimum build `14.367` |
| D&D5e game system | Minimum `6.0.0`; intended range through `6.1.x` |
| Tidy 5e Sheets | Optional |
| Other modules | None required |

Compatibility shown here describes the manifest's allowed range. Always back up your World and test new Foundry and D&D5e versions before using them in a live campaign.

The module's Reputation system is **independent of the D&D5e 6.1 native Faction/Renown feature**. It does not migrate or import native Faction Actors or native Renown Items.

## Installation

1. Open **Foundry Setup → Add-on Modules → Install Module**.
2. Enter the manifest URL:

   ```text
   https://github.com/hammer-PvP/Hammer-s-Quest-Renown/releases/latest/download/module.json
   ```

3. Enable **Hammer's Quest & Renown** in your D&D5e World.
4. As GM, open the **Journal Directory**. Four buttons appear under Foundry's own: **Factions**, **Quest Manager**, **Renown**, and **Quartermaster**.

For manual installation, place the contents of the release ZIP in `Data/modules/hammer-s-quest-renown/`, with `module.json` directly inside that folder. Close Foundry and back up the World before replacing an installed module.

## Quick start

1. Open **Factions** and create a Faction: identity, ranks, and the benefits of each rank.
2. Open **Quest Manager → New Quest**. Write the story, objectives, and rewards, and set how each Faction reacts. The Quest is saved as a **Draft** that only you see.
3. Choose **Make Available**, then **Give Quest** and select the Characters who accept it.
4. Open **Objectives** from the Quest's menu to record progress. Completing objectives does not finish the Quest.
5. Choose **Turn-In** when the Characters come back.
6. Open **Quartermaster** when the Characters are in the right place to receive their rank benefits.

### Quest states

| State | Meaning | Main button |
| --- | --- | --- |
| Draft | Only the GM knows about it | Make Available |
| Available | Ready to be given | Give Quest |
| Accepted | At least one Character is on it | Turn-In |
| Finished | Closed; each Character keeps their own result | Results |

The menu beside the main button holds the other actions, including Objectives, Duplicate, corrections, and Delete.

### Quests and Factions

One Quest is one shared native Journal. The optional Owner Faction is a reference, not a folder. The Factions step lists every Faction the Quest affects, with one amount **On success** and one **On failure**. Use positive or negative numbers, or 0 for no change. Players never see the failure column. You may change the Owner Faction after distribution or payouts without rewriting history. A missing owner reference is displayed as **Missing Faction**, not silently converted to an independent Quest.

Quests have a public briefing and a separate, private **GM Notes** page. A player's personalized status is visible only through Journals the player is permitted to open. Foundry Journal access is granted to Users rather than individual Characters.

Rewards marked **Hidden** are left out of the players' briefing until the delivery. Suggested level and tags are used by the filters of the Quest Manager; a Quest without a level matches any level.

### Objectives

The Quest Editor offers two modes:

- **Shared across all Characters:** all participants see the same completed or incomplete objectives.
- **Separate for each Character:** the GM selects a recipient in **Quest Manager → Objectives** and checks progress for that Character. The player's Quest Journal shows **My Objectives** for the currently selected owned Character.

Objectives are informational. Their checkboxes do not automatically complete a Quest, distribute rewards, or change a Character's Accepted/Completed/Failed state.

### Turn-In

1. **Who:** mark Success, Failure, or Not now for each Character. Those left on Not now keep the Quest open.
2. **Split:** give the full amount of coins to each Character or divide them, and give a copy of each Item to everyone or each Item to one Character. **Change amounts by hand** adjusts any Character.
3. **Group Renown:** optional. The Group's own Renown changes once per Quest and is never inferred from its members.
4. **Preview:** shows what each Character receives or loses, and any rank change.
5. **Confirm Turn-In.** If someone now has rank benefits waiting, a button opens Quartermaster.

If a delivery is interrupted, resume it instead of starting another. Reward definitions are locked after payment to protect the records.

### Failure

In the Factions step, turn on **Apply the consequences of failure**. Besides Renown, you may set coins and Items to be lost. Each Character must have the coins and **exactly one matching Item stack** with enough quantity; otherwise the Turn-In refuses to take them. You can choose at the Turn-In to record the failure without taking coins and Items.

**Undo Failure** restores the previous unfinished state when available, restores currency and Item quantities that were actually confiscated, and offsets the recorded Renown through new ledger events. It does not erase the original history or reopen a globally Finished Quest.

### Undo Success

A GM can open **Undo Success** for a Quest with completed Characters and recorded payouts, select recipients, and provide a reason. The module checks that the Character still has the necessary coins and the original awarded Item instances, in the expected quantities and not equipped. If an Item was used, modified, or is missing, restore the original inventory conditions before reversing.

When eligible, the correction withdraws the recorded currency and awarded Item instances, writes compensating Renown entries, and restores those Characters to **Accepted**. Original payout records remain available for audit. The GM can optionally reverse eligible Group Renown. The Quest itself is not reopened automatically; use **Reopen** separately if it was Finished.

For interrupted operations, use the available **Resume** control instead of creating a new correction.

## Factions, ranks, and benefits

Open **Factions** in the Journal Directory. The editor has four steps, and you can save and leave at any of them.

- **Identity:** name, emblem, public description, and private GM Notes.
- **Ranks:** name and the Renown where each one starts. Ranks from 0 upward accumulate, so an Honored Character still has access to the Friendly benefits. A negative rank starts when Renown falls to its value, and applies only while the Character is in it. With the default ranks, -9 to 9 is Neutral, -10 to -24 is Unfriendly, and -25 or less is Hostile.
- **Benefits:** what each rank gives.
- **Review:** the whole Faction, with warnings about missing sources or empty blocks.

### Benefits

Add a **General** block for everyone, or a **Class Specific** block with one slot per enabled class and an **Any other class** slot. Each block gives all of its benefits or lets the Character choose one.

| Kind | How to add | What happens when granted |
| --- | --- | --- |
| Item | Drag an Item, Feat, Feature, or Spell into the slot | Added to the sheet, through D&D5e Advancements when it needs choices |
| Bonus | **Bonus** button, or drag an Active Effect | Added as a native Active Effect, permanent or for a period of in-game time |
| Currency | **Currency** button | Added to the Character's coins |
| Privilege | **Privilege** button | Shown as text on the Reputation tab |

Each benefit has two options:

- **Remove on rank loss:** the grant leaves the sheet when the Character no longer has the rank. It starts on for bonuses and privileges, and off for Items. Currency is never taken back.
- **Hidden:** players do not see the benefit in advance. It starts off. The definition is kept on the Faction's private page, and the benefit appears to the player once granted.

To choose the classes, open **Game Settings → Configure Settings → Module Settings → Hammer's Quest & Renown → Open Settings**. Select the **Class Sources**, then the **Enabled Classes**. Disabling a source hides its slots but keeps what was saved in them.

### Quartermaster

**Quartermaster** is a GM window, not an NPC. Open it from the Journal Directory, from a Reputation tab, or after a Turn-In.

1. The left side lists the Characters with benefits waiting. Choose one, or choose any Character and Faction.
2. Select **Redeem** on a benefit and confirm. When the D&D5e Advancement window opens, complete it before the grant is recorded.
3. If that window was closed too early, use **Resume Delivery**, or **Clear Pending Claim** to give up.

**Already claimed** lists earlier grants. There you can change **Remove on rank loss** for one Character. Each benefit is granted once per Character, even if the Item is later deleted.

### Losing and recovering a rank

When Renown falls below a rank, the grants marked **Remove on rank loss** leave the sheet. The GM receives a notification, and an asterisk stays on the Quartermaster button until the notice is marked as seen. Feats and Features that need the D&D5e Advancement window are not removed until the GM confirms them in Quartermaster. Items that no longer exist on the sheet are only reported.

When the rank is recovered, the removed benefits become available again and are granted in Quartermaster. Currency is not paid twice.

Benefits granted before version 0.4.0 stay on the sheet unless you mark them in **Already claimed**.

## Managing Quest definitions

### Duplicate Quest

Choose **Duplicate** in the Quest's menu. The copy starts as a **Draft**, with refreshed definition identifiers and no assignees, individual progress, payouts, failure records, or payment operations. The original Quest remains unchanged.

### Quest & Faction Library

Open **Quest Manager → Library → Export JSON** to save a reusable collection of all HQR Faction and Quest definitions, rank benefit blocks, and referenced Item source snapshots. The export intentionally **excludes Actor Renown ledgers, individual outcomes, assignments, payouts, and compensation history**.

In another World, select **Import JSON**. Imported Factions and Quests receive new native Journal identifiers; Faction references are updated to the imported records, and missing source Items are recreated as World Items. Reimporting the same library skips records previously imported from that source rather than duplicating them. Existing Journal content is not overwritten.

Folder names/colors and Class Source/Enabled Class preferences are **optional** imports; select the checkbox only when the destination World has the required class sources installed. Always back up the destination World first. This feature is a **definition library**, not a complete World backup or a native D&D5e Faction importer.

### Delete Quest

A GM may confirm deletion when the Quest has no finalized outcome, payouts, reversal history, or pending transaction. A Quest assigned to Characters but not yet resolved may be deleted; this removes their access to that Journal and their unfinished Quest progress. Quests with recorded results or payouts are protected, including when deleting the Journal through Foundry's native controls.

## Reputation and Renown

Renown is stored in HQR's Actor ledger per Actor and Faction. A Character's value is distinct from a Group Actor's. The **Reputation** tab shows each known Faction, the progress to the next rank, active benefits, the benefits of the next rank, and Quests in progress. With negative Renown the bar turns red and counts toward the next rank down. Players do not see Hidden benefits or the Quartermaster, Adjust, Redeem, and Turn-In buttons. With Tidy 5e Sheets, Items granted by a rank appear in a section named after the Faction; **Renown** in the Journal Directory opens the GM's Reputation Manager.

The GM can make positive, negative, or zero-point adjustments to one or many Actors, with a reason, and inspect the recorded transaction history. Players can view permitted information but cannot use the GM management tools. A zero-point adjustment can establish that an Actor knows a Faction without changing its balance.

## World organization and safety

The module manages two Journal roots, **Hammer's Factions** and **Hammer's Quests**. Quest Journals are filed in the latter's **GM Only**, **Active**, and **Finished** subfolders according to global availability. A single Quest may have successful, failed, and unfinished Characters simultaneously; folders never represent a Character's individual outcome.

Back up the World before updating or importing a library. Avoid triggering the same reward or correction from two GM browser sessions concurrently: Foundry does not offer an atomic cross-Actor transaction for this workflow. Never delete Actor ledger flags or payout metadata manually to resolve interrupted operations.

## Troubleshooting

| Issue | What to check |
| --- | --- |
| Character missing from Give Quest | Character Actor must have explicit Owner permission granted to a non-GM User. |
| Turn-In unavailable | Give the Quest to a Character first; reopen a Finished Quest when necessary. |
| Group not credited | Select the Group in the Group Renown section of the Turn-In. |
| Rank reward unavailable | Check the Character's Renown record and rank, enabled Class Sources, class, previous claims, and Item source in **Quartermaster**. |
| An Advancement was closed before completion | Open Quartermaster to resume or clear the pending claim. Do not manually duplicate the reward. |
| Failure refuses to take an Item | Character needs one unambiguous Item stack matching the source name/type with sufficient quantity. |
| Undo Success refuses a correction | Restore missing coins or original, unequipped reward Items in their awarded quantities. |
| A transaction was interrupted | Resume the frozen operation; do not issue the same award again as a new operation. |
| Quest marked with a failure loss saved as a success loss | Open the editor and choose **Keep It Only on Failure**, or confirm that it is intentional. |
| Benefit removed after a rank loss | Open Quartermaster to read the notice. Recover the rank to grant it again. |
| Reputation tab absent from a custom sheet | The native D&D5e sheets and Tidy 5e Sheets are supported. For others, use **Renown** in the Journal Directory. |

Report issues at [GitHub Issues](https://github.com/hammer-PvP/Hammer-s-Quest-Renown/issues). Include the module, Foundry, and D&D5e versions, but avoid posting private campaign information.

## License

MIT. Copyright Raphael Andrade. Foundry VTT and the D&D5e game system are separate products and are not bundled with this module.
