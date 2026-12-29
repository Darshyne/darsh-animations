/**
 * SPEC §18: the BLFX animation of a smite that DAS · Core added to a weapon attack (GitHub issue #1, Divine Smite). The engine adds
 * the spell's dice to the weapon's damage roll and notes the smite on the damage card:
 * `flags.dnd5e-combat.smite = { item, target, name, … }` (uuid of the smite object, uuid of the targeted token; dnd5e-combat,
 * runtime/smite.mjs, `onPreRollDamage`). BLFX only sees the weapon: when this card is created, the client that rolled plays the
 * "after damage" animation BLFX has for the spell (`ANIMATION_MAP`), with its parameters — Sequencer broadcasts it to all.
 * The effects the spell applies afterwards (Searing, Blinded…) remain with BLFX, which sees them (`afterActiveEffects`).
 * Without a BLFX animation for this spell (BLFX absent, Auto-Rec off, nothing "after damage"): Automated Animations, through its
 * public API, if it has an entry for the spell (GitHub issue #5, SPEC §18 bis). Never both.
 * Without either: our JB2A + PSFX rendering (SPEC §21, lot 3: `SMITES` of data/strikes.mjs, otherwise the damage type's impact).
 */
import { BLFX, MODULE_ID, aaActive, blfxActive, log } from "./shared.mjs";
import { smiteFlag } from "../adapter/engine.mjs";
import { addSound, known } from "./sequencer.mjs";
import { chooseSmite } from "../core/strikes.mjs";
import { ANIMATION_MAP_PATH } from "../core/blfx.mjs";
import { smiteAnimation } from "../core/smites.mjs";
import { SMITE_MARK, aaKind, aaOverrideNames, englishKeysOf } from "./aa.mjs";
import { chain, domainOn } from "./sources.mjs";
import { silenced } from "./registry.mjs";

let map = null;

async function animationMap() {
  if ( map ) return map;
  try { map = (await import(foundry.utils.getRoute(ANIMATION_MAP_PATH)))?.ANIMATION_MAP ?? null; }
  catch(err) { log("BLFX animation map unreadable", err); map = null; }
  return map;
}

/** Does BLFX play its own animations (Auto-Rec on)? */
function blfxAutoRec() {
  try { return game.settings.get(BLFX, "blfxAutoRecognition") !== false; } catch { return true; }
}

/** Our rendering of a smite, on the target (JB2A + PSFX). */
function playOwnSmite(item, targetTokens) {
  if ( !domainOn("strikes") || !chain("strikes").includes("jb2a") ) return null;
  const damageTypes = [...(item.system?.activities ?? [])].flatMap(a => (a.damage?.parts ?? []).flatMap(p => [...(p.types ?? [])]));
  const choice = chooseSmite(englishKeysOf(item), damageTypes);
  const file = choice?.animation.find(known);
  if ( !file || !targetTokens.length ) return null;
  const sequence = new Sequence({ moduleName: MODULE_ID });
  for ( const target of targetTokens ) {
    const fx = sequence.effect().file(file).atLocation(target).scaleToObject(choice.scale);
    if ( choice.tint ) fx.tint(choice.tint);
  }
  addSound(sequence, choice.sound);
  sequence.play();
  return file;
}

/**
 * Plays this smite's animation: BLFX, otherwise Automated Animations, otherwise ours. Returns what was played, or the reason.
 * `roll`: the rolls of the damage card, as a list, as BLFX gives them to its macros (`roll.at(-1)` reads the damage type).
 */
export async function playSmite(smite, { roll=[] }={}) {
  const blfxOn = blfxActive() && blfxAutoRec();
  const item = smite?.item ? await fromUuid(smite.item).catch(() => null) : null;
  if ( !item ) return { skipped: "smite item not found" };
  if ( silenced(item) ) return { skipped: "no animation chosen for this object" };
  const label = item.system?.identifier || item.name;
  const activity = item.system?.activities?.find?.(a => a.type === "damage") ?? item.system?.activities?.contents?.[0] ?? null;
  const anim = blfxOn
    ? smiteAnimation(await animationMap(), { type: item.type, name: item.name, identifier: item.system?.identifier })
    : null;
  // The first in the attack order ("Animation sources" window) that has something: BLFX (which this module launches itself here),
  // a custom AA animation, otherwise ours (JB2A).
  const has = { blfx: !!anim, aa: aaActive() && (aaKind(item, { activity }) === "custom"), jb2a: true };
  const first = domainOn("strikes") ? (chain("strikes").find(s => has[s]) ?? null) : null;
  const backend = ["blfx", "aa"].includes(first) ? first : null;
  const sourceToken = item.actor?.getActiveTokens(true)[0] ?? null;
  const target = smite.target ? await fromUuid(smite.target).catch(() => null) : null;
  const targetTokens = target?.object ? [target.object] : [];
  if ( !backend ) {
    const own = playOwnSmite(item, targetTokens);
    if ( !own ) return { skipped: `no BLFX, Automated Animations or JB2A animation for ${label}` };
    log(`smite animation (jb2a): ${item.name} → ${targetTokens.map(t => t.name).join(", ")}`);
    return { played: label, by: "jb2a", file: own, targets: targetTokens.map(t => t.name) };
  }
  if ( !sourceToken ) return { skipped: "caster token not on this scene" };
  if ( backend === "blfx" ) {
    await anim.macro({ sourceToken, targetTokens, templateDocument: null, item, roll, activity, effect: null, data: null,
      ...(anim.defaultParams ?? {}) });
  } else {
    // AA public API (7.1.x): it does not go through `aa.getRequiredData`, hence the English names given here (runtime/aa.mjs).
    await globalThis.AutomatedAnimations.playAnimation(sourceToken, item, {
      targets: targetTokens, hitTargets: targetTokens, hit: true, activity,
      overrideNames: aaOverrideNames(item, activity), [SMITE_MARK]: true
    });
  }
  log(`smite animation (${backend}): ${item.name} → ${targetTokens.map(t => t.name).join(", ") || "no target"}`);
  return { played: label, by: backend, source: sourceToken.name, targets: targetTokens.map(t => t.name) };
}

function onCreateMessage(message) {
  const smite = smiteFlag(message);
  if ( !smite?.item || !message.isAuthor ) return;
  playSmite(smite, { roll: message.rolls ?? [] }).catch(err => console.error(`${MODULE_ID} | smite animation`, err));
}

export function registerSmites() {
  Hooks.on("createChatMessage", onCreateMessage);
}
