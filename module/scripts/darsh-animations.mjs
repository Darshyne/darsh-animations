/**
 * darsh-dnd · Animations: the animation table (data/animations.mjs, plus those other modules register — runtime/registry.mjs)
 * poured into BLFX's custom Auto-Rec. The module plays nothing itself during play: BLFX triggers, with its own hooks — except
 * traps, which BLFX cannot play without a token (runtime/traps.mjs), spell walls placed by points, which it does not see
 * (runtime/walls.mjs), potions and consumables, which it does not recognize and which must also animate without it
 * (runtime/consumables.mjs), and spell areas it does not animate, in Token Magic FX (runtime/areas.mjs). What this module plays
 * itself goes through BLFX, otherwise Token Magic FX, otherwise a standalone rendering (runtime/renderer.mjs, runtime/native.mjs) —
 * with, between BLFX and Token Magic FX, free JB2A and PSFX sounds.
 * Automated Animations recognizes objects in every language, and stays silent before BLFX (runtime/aa.mjs). The smites DAS · Core
 * adds to a weapon attack play their spell's BLFX animation, otherwise Automated Animations' (runtime/smites.mjs). The weapon
 * attacks neither BLFX nor AA animates are played with JB2A + PSFX (runtime/strikes.mjs). BLFX is recommended, not required.
 */

import { MODULE_ID } from "./runtime/shared.mjs";
import { collectItems, currentSignature, sync } from "./runtime/sync.mjs";
import { awaitedTeleports, playGuarded, registerBlfxGuards } from "./runtime/blfx-guards.mjs";
import { guardBlfx, laidGuards, registerBlfxList } from "./runtime/blfx-list.mjs";
import { preview, previewAll } from "./runtime/preview.mjs";
import { startRecording, stopRecording } from "./runtime/recorder.mjs";
import { animations, collectRegistrations, items as itemChoices, register, registered, unregister } from "./runtime/registry.mjs";
import { catalogue, describe, media, playBearer, previewChoice, registerItems } from "./runtime/items.mjs";
import { checkItems } from "./core/items.mjs";
import { playTrap, previewTrap, registerTraps } from "./runtime/traps.mjs";
import { drawWall, registerWalls } from "./runtime/walls.mjs";
import { previewConsumable, registerConsumables } from "./runtime/consumables.mjs";
import { registerRenderer, renderer, rendererSetting } from "./runtime/renderer.mjs";
import { registerNative } from "./runtime/native.mjs";
import { areaState, drawArea, registerAreas } from "./runtime/areas.mjs";
import { castingEffects, castingSounds, previewCancelledCast, previewCastingSound, registerCasting } from "./runtime/casting.mjs";
import { aaPlays, aaResolve, addNames, registerAA } from "./runtime/aa.mjs";
import { playSmite, registerSmites } from "./runtime/smites.mjs";
import { playDoor, previewDoor, registerDoors } from "./runtime/doors.mjs";
import { playStrike, previewStrike, registerStrikes, strikesWouldPlay } from "./runtime/strikes.mjs";
import { previewCondition, reconcile as reconcileConditions, reconcileScene as reconcileConditionScene, registerConditions }
  from "./runtime/conditions.mjs";
import { previewSummon, registerSummons } from "./runtime/summons.mjs";
import { previewSummonArt, registerSummonArt, summonArtVariants } from "./runtime/summon-art.mjs";
import { registerSources, sourcesSetting, sourcesValue, detection } from "./runtime/sources.mjs";
import { openSources, registerSourcesMenu } from "./ui/sources-window.mjs";
import { precastSetting, precastState, previewPrecast, registerPrecast } from "./runtime/precast.mjs";
import { openPrecast, registerPrecastMenu } from "./ui/precast-window.mjs";

Hooks.once("init", () => {
  // The last table poured (fingerprint): BLFX is only called again if it changed.
  game.settings.register(MODULE_ID, "applied", { scope: "world", config: false, type: String, default: "" });
  const api = { sync, preview, previewAll, startRecording, stopRecording, collectItems, signature: currentSignature,
    // Animations from other modules (see runtime/registry.mjs): `register(source, { animations, without, sources })`.
    register, registered, table: animations, unregister,
    // Per-item choices (journal §34): what a GM chose for one object, registered by another module as `register(source, { items })`.
    // `describe({ item, choice })` says what would play, `previewChoice({ item, choice, source, targets, part })` plays it here only,
    // `catalogue({ query, groups })` lists the « same as… » models installed, `media({ query, type })` the installed names for Advanced,
    // `checkItems(items)` validates a table of choices (a pack's `animations`), `itemChoices()` the choices in force,
    // `playBearer({ item, token })` plays what an object sets for the bearer of its effect.
    describe, previewChoice, catalogue, media, playBearer, itemChoices: () => itemChoices(),
    checkItems: data => { const { table, errors } = checkItems(data); return { identifiers: Object.keys(table), errors }; },
    // In place of the BLFX macros that act on the game (data/blfx-guards.mjs): called by our entries in BLFX's list
    // (runtime/blfx-list.mjs); `awaitedTeleports()` and `laidGuards()` for the scenarios.
    playGuarded, awaitedTeleports, laidGuards,
    // Traps: played by us on the `darsh-loot.trapFired` hook; `previewTrap({ actor, regionId, targets })` to check.
    // `trapChoices`: this version follows what the GM chose for a trap (an image, a sound, « none »), for the module that offers it.
    playTrap, previewTrap, trapChoices: true,
    // Spell walls placed by points (Wall of Fire): played by us as long as their region is there; `drawWall(regionId)` to check.
    drawWall: args => drawWall(canvas.scene?.regions.get(args?.regionId ?? args)),
    // Potions and consumables: played by us on the usage card ("renderer" setting: BLFX > Token Magic FX > standalone).
    previewConsumable, renderer: () => renderer(),
    // Animation sources (SPEC §23): the window, the value in force, what is detected; `sourcesSetting({ value })` for the scenarios.
    openSources, sources: () => sourcesValue(), detection: () => detection(), sourcesSetting,
    // For the scenarios: changes the "renderer" setting (GM), returns the old value.
    rendererSetting,
    // Spell areas without BLFX (or that it does not recognize): Token Magic effect by damage type on a companion region.
    areaState, drawArea: args => drawArea(canvas.scene?.regions.get(args?.regionId ?? args)),
    // BLFX casting of an area spell whose placement is cancelled: stopped (runtime/casting.mjs). For the scenarios.
    previewCancelledCast, castingEffects, previewCastingSound, castingSounds,
    // Precast (journal §35): the loop and the sound on a token while its action is being prepared (hook `dnd5e-combat.usage`), by
    // nature of the action. `openPrecast()` the GM's window; `previewPrecast({ tokenId, category, ms, value, local })` plays one entry;
    // `precastState()` what is open and plays here; `precastSetting({ value })` for the scenarios (returns the former value).
    openPrecast, previewPrecast, precastState, precastSetting,
    // Smites DAS · Core adds to an attack: the spell's BLFX animation, otherwise AA (runtime/smites.mjs). `playSmite({ item, target })`.
    playSmite: smite => playSmite(smite),
    // DAS · Core door locks (`noise` and `doorUnlocked` hooks): `previewDoor({ wallId, moment })` to check.
    playDoor, previewDoor,
    // Weapon attacks played by this module (JB2A + PSFX, SPEC §21): `previewStrike({ item, source, targets, miss, critical, attackMode })`.
    previewStrike, playStrike,
    // Conditions: a JB2A loop as long as the condition lasts (SPEC §21, lot 3 bis). `previewCondition({ token, status })` toggles the condition and returns what is running.
    previewCondition, reconcileConditions,
    // Appearance of a summoned creature without BLFX (JB2A + PSFX): `previewSummon({ tokenId })` to check.
    previewSummon,
    // Animated JB2A image on a summon's token (SPEC §26): `previewSummonArt({ tokenId, identifier, variant, restore })`,
    // `summonArtVariants({ identifier })` (what Sequencer's database offers on this client).
    previewSummonArt, summonArtVariants,
    // Automated Animations: `aaResolve({ item, activity, isTemplate })` (what it will find), `aaNames(map)` (names of a language
    // without a table, or of homebrew objects: local name → English name).
    aaResolve, aaNames: addNames, aaPlays: async ({ item, activity=null, isTemplate=false }={}) => {
      const doc = await fromUuid(item);
      return aaPlays(doc, { activity: activity ? doc?.system?.activities?.get(activity) : null, isTemplate });
    } };
  // `mcp`: what the MCP connector calls through `call-module-api`, as for the combat engine.
  game.modules.get(MODULE_ID).api = { ...api, mcp: api };
  // "Animation sources" window (SPEC §23): source order and domains; the button goes before the other settings.
  registerSources(() => reconcileConditionScene().catch(err => console.error(`${MODULE_ID} | condition animations`, err)));
  registerSourcesMenu();
  registerPrecast();
  registerPrecastMenu();
  registerRenderer();
  registerNative();
  registerTraps();
  registerWalls();
  registerConsumables();
  registerAreas();
  registerCasting();
  registerAA({ strikesWouldPlay });
  registerSmites();
  registerDoors();
  registerStrikes();
  registerBlfxGuards();
  registerBlfxList();
  registerConditions();
  registerSummons((item, activity) => aaPlays(item, { activity }));
  registerSummonArt();
  registerItems();
});

// After all the `init`: the other modules give their tables through the `darsh-animations.register` hook.
Hooks.once("setup", collectRegistrations);

Hooks.once("ready", () => {
  // BLFX registers its listeners at `init`: at `ready`, it hears our hook.
  guardBlfx().catch(err => console.error(`${MODULE_ID} | BLFX guards failed`, err));
  sync().catch(err => console.error(`${MODULE_ID} | sync failed`, err));
});
