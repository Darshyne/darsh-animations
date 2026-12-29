/**
 * The effects of potions and consumables (SPEC §13–§14, table data/consumables.mjs). A deliberate exception to "BLFX triggers, not
 * us", like traps and walls: BLFX recognizes no potion, and the effect must exist without it. A single entry point for the three
 * renderers (runtime/renderer.mjs): the **usage card** (dnd5e `usage` message), on the active GM — it exists even when the potion
 * was destroyed by being drunk (`ChatMessage5e#getAssociatedItem` reads it back from `system.deltas.deleted`,
 * documents/chat-message.mjs:725-740), and the GM can put filters on any token.
 */

import { MODULE_ID, log } from "./shared.mjs";
import { classify, filtersDuration, fill, tokenMagicFilters } from "../core/consumables.mjs";
import { BLFX_BUILTIN, BLFX_RECIPES, BY_IDENTIFIER, COLORS, IMPACT, KINDS, MOODS, SIGNATURES, TOKENMAGIC_RECIPES }
  from "../data/consumables.mjs";
import * as JB2A from "../data/jb2a.mjs";
import { animations, identifierIn, silenced } from "./registry.mjs";
import { renderer } from "./renderer.mjs";
import { playNative } from "./native.mjs";
import { aaPlays } from "./aa.mjs";
import { addEffect, addSound, known } from "./sequencer.mjs";
import { variantOf } from "./psfx-presets.mjs";

const isExecutor = () => game.users.activeGM?.isSelf === true;

/** The summary of an item that `classify` reads. */
function summary(item) {
  const activities = [...(item?.system?.activities ?? [])];
  return {
    type: item?.type, subtype: item?.system?.type?.value, identifier: identifierIn(item, BY_IDENTIFIER) ?? "",
    activities: activities.map(a => ({
      type: a.type,
      damageTypes: (a.damage?.parts ?? []).flatMap(p => [...(p.types ?? [])]),
      healingTypes: a.healing ? [...(a.healing.types ?? [])] : []
    }))
  };
}

/** The token of this speaker, or of this actor, on the viewed scene. */
function tokenOnScene(message, actor) {
  const scene = canvas.scene;
  if ( !scene ) return null;
  const speaker = message?.speaker ?? {};
  if ( (speaker.scene === scene.id) && speaker.token ) return scene.tokens.get(speaker.token)?.object ?? null;
  return actor?.getActiveTokens?.(false, false)?.find(t => t.scene === scene) ?? null;
}

/** The card's targets, on the viewed scene. */
function targetsOf(message) {
  return (message?.system?.targets ?? [])
    .map(t => fromUuidSync(t.token, { strict: false })?.object)
    .filter(t => t && (t.scene === canvas.scene));
}

/**
 * What to play for a use: `{ kind, color, mood, damage, signature, user, targets }`, or `{ skipped }`.
 * `targets`: the creatures touched (a flask's target; who drinks, or receives, a potion).
 * @param {{ item: Item, activity?: object, user: Token|null, targets: Token[] }} use
 */
export function planConsumable({ item, activity=null, user=null, targets=[] }, backend) {
  if ( silenced(item) ) return { skipped: "no animation chosen for this object" };
  const what = classify(summary(item), { kinds: KINDS, byIdentifier: BY_IDENTIFIER });
  if ( !what ) return { skipped: "not an animated consumable" };
  const identifier = item.system?.identifier;
  // BLFX already plays these consumables, or the custom Auto-Rec (our table) does: not twice.
  if ( (backend === "blfx") && (BLFX_BUILTIN.includes(identifier) || animations()[identifier]) ) {
    return { skipped: "played by BLFX" };
  }
  // Automated Animations plays it (an entry of its Auto-Rec, or flags on the object): not twice.
  if ( aaPlays(item, { activity, domain: "consumables" }) ) return { skipped: "played by Automated Animations" };
  if ( !user ) return { skipped: "no token on the viewed scene" };
  // On self: a "self" activity, or with no designated target. A thrown flask needs a target.
  const self = (activity?.target?.affects?.type === "self") || !targets.length;
  const on = (what.kind === "thrown") ? targets : (self ? [user] : targets);
  if ( !on.length ) return { skipped: "no target on the viewed scene" };
  return { ...what, user, targets: on };
}

/** The tokens where a recipe plays: the user, or the creatures touched. */
const placesOf = (plan, at) => ((at === "user") ? [plan.user] : plan.targets);

/* -------------------------------------------- */
/*  Sequencer renderers: BLFX, or JB2A + PSFX    */
/* -------------------------------------------- */

/**
 * What changes from one Sequencer renderer to the other: the recipes, the name of a color in the animations, the tint, the impact of
 * a flask's damage, the signature.
 */
const LIBRARIES = {
  blfx: {
    recipes: BLFX_RECIPES,
    color: plan => plan.color,
    tint: () => null,
    impact: plan => (plan.damage ? { animation: fill(IMPACT, plan), scale: 1.3 } : null),
    signature: plan => SIGNATURES[plan.signature]?.blfx ?? null
  },
  jb2a: {
    recipes: JB2A.CONSUMABLES,
    color: plan => JB2A.COLORS[plan.color]?.variant ?? "blue",
    // A flask (vial and splash, only one color in free JB2A) always takes the consumable's color; a glow only if JB2A lacks the variant.
    tint: (plan, part) => {
      if ( part?.tint !== true ) return part?.tint ?? null;
      if ( part.throw ) return `#${COLORS[plan.color].toString(16).padStart(6, "0")}`;
      return JB2A.COLORS[plan.color]?.tint ?? null;
    },
    impact: plan => (plan.damage ? { scale: 1.3, ...JB2A.IMPACTS[plan.damage] } : null),
    signature: plan => JB2A.SIGNATURES[plan.signature] ?? null
  }
};

/** Plays the Sequencer recipe of a plan (BLFX or JB2A), and its signature. Returns the list of what was launched. */
function playSequencer(plan, library) {
  const lib = LIBRARIES[library];
  const sequence = new Sequence({ moduleName: MODULE_ID });
  const played = [];
  const color = lib.color(plan);
  for ( const part of lib.recipes[plan.kind] ?? [] ) {
    const tint = lib.tint(plan, part);
    for ( const place of placesOf(plan, part.at) ) {
      if ( part.throw && known(part.throw) && (place !== plan.user) ) {
        const thrown = sequence.effect().file(part.throw).atLocation(plan.user).stretchTo(place).waitUntilFinished(-300);
        if ( tint ) thrown.tint(tint);
        played.push(part.throw);
      }
      if ( part.splash && known(part.splash) ) {
        addEffect(sequence, part.splash, place, { scale: 1.4, tint });
        played.push(part.splash);
        const impact = lib.impact(plan);
        if ( impact?.animation && known(impact.animation) ) {
          addEffect(sequence, impact.animation, place, { ...impact, delay: 200 });
          played.push(impact.animation);
          if ( (library === "jb2a") && addSound(sequence, impact.sound, { delay: 200 }) ) played.push(impact.sound);
        }
      }
      const animation = part.animation ? fill(part.animation, { color, damage: plan.damage }) : null;
      if ( animation && known(animation) ) { addEffect(sequence, animation, place, { ...part, tint }); played.push(animation); }
    }
    const sound = (library === "jb2a") ? variantOf(part.sound) : part.sound;
    if ( sound && addSound(sequence, sound, { delay: (part.delay && !part.throw) ? part.delay : 0 }) ) played.push(sound);
  }
  const signature = lib.signature(plan);
  if ( signature && known(signature.animation) ) {
    for ( const place of plan.targets ) addEffect(sequence, signature.animation, place, { delay: 700, ...signature });
    played.push(signature.animation);
  }
  if ( played.length ) sequence.play();
  return played;
}

/* -------------------------------------------- */
/*  Token Magic FX renderer                      */
/* -------------------------------------------- */

/**
 * Token Magic removes an `autoDestroy` filter at the end of its loops, but only in the animation loop of the client that added it
 * (fx/Anime.js, `autoDisableCheck`): with the GM's window in the background or the token out of its view, it does not run and the
 * filter would stay. We remove it ourselves at the planned end of its animation, plus this margin.
 */
const SAFETY_MARGIN_MS = 1500;

/** Adds Token Magic filters on these tokens, and schedules their removal. Returns the list of filters added. */
export async function placeTokenMagic(tokens, recipe, color, tag, signature=null) {
  const played = [];
  for ( const token of tokens ) {
    const filterId = `${MODULE_ID}.${tag}.${foundry.utils.randomID(8)}`;
    const filters = tokenMagicFilters(recipe, color, filterId, signature);
    if ( !filters.length ) continue;
    await TokenMagic.addFilters(token, filters);
    played.push(...filters.map(f => `${f.filterType}:${token.name}`));
    setTimeout(() => {
      if ( token.document?.getFlag("tokenmagic", "filters")?.some(f => f.tmFilters?.tmFilterId === filterId) ) {
        TokenMagic.deleteFilters(token, filterId).catch(() => {});
      }
    }, filtersDuration(filters) + SAFETY_MARGIN_MS);
  }
  return played;
}

/** Adds the filters of a plan's Token Magic FX recipe, signature included. */
function playTokenMagic(plan) {
  const recipe = TOKENMAGIC_RECIPES[plan.kind];
  if ( !recipe ) return [];
  // The signature goes on the creatures touched; if the recipe plays on the user, they are the same.
  const signature = SIGNATURES[plan.signature]?.tokenmagic ?? null;
  return placeTokenMagic(placesOf(plan, recipe.at), recipe, COLORS[plan.color], plan.kind, signature);
}

/* -------------------------------------------- */
/*  Entries                                      */
/* -------------------------------------------- */

/** Plays a plan with this renderer. Returns `{ backend, kind, color, mood, played }`. */
export async function playConsumable(plan, backend) {
  let played = [];
  if ( (backend === "blfx") || (backend === "jb2a") ) played = playSequencer(plan, backend);
  else if ( backend === "tokenmagic" ) played = await playTokenMagic(plan);
  else if ( backend === "native" ) {
    const tokens = placesOf(plan, TOKENMAGIC_RECIPES[plan.kind]?.at ?? "targets");
    const drawn = playNative(tokens, COLORS[MOODS[plan.mood]]);
    played = tokens.slice(0, drawn).map(t => `ring:${MOODS[plan.mood]}:${t.name}`);
  }
  return { backend, kind: plan.kind, color: plan.color, mood: plan.mood, signature: plan.signature, played };
}

/** On a consumable's usage card, on the active GM. */
async function onUsage(message) {
  if ( (message.type !== "usage") || !isExecutor() ) return;
  const backend = renderer();
  if ( !backend ) return;
  const item = message.getAssociatedItem?.();
  if ( item?.type !== "consumable" ) return;
  const activity = message.getAssociatedActivity?.() ?? null;
  const plan = planConsumable({ item, activity, user: tokenOnScene(message, item.actor), targets: targetsOf(message) }, backend);
  if ( plan.skipped ) return;
  const result = await playConsumable(plan, backend);
  log(`${item.name}: ${result.kind} (${result.color}, ${result.mood}) by ${backend}, ${result.played.length} part(s)`);
}

export function registerConsumables() {
  Hooks.on("createChatMessage", message => {
    onUsage(message).catch(err => console.error(`${MODULE_ID} | consumable effect`, err));
  });
}

/**
 * To check in game (GM, or MCP connector): plays a consumable's effect without using it. `item`: uuid (compendium accepted);
 * `source`, `targets`: tokens of the viewed scene, by name or id; `backend`: "blfx", "jb2a", "tokenmagic", "native" (default: the
 * setting), with the same fallback order.
 */
export async function previewConsumable({ item, source, targets=[], backend=null }={}) {
  const doc = await fromUuid(item);
  if ( !doc ) throw new Error(`item not found: ${item}`);
  const find = ref => canvas.scene?.tokens.find(t => (t.id === ref) || (t.name === ref))?.object ?? null;
  const chosen = renderer(backend ?? undefined);
  if ( !chosen ) return { skipped: "renderer set to none" };
  const activity = [...(doc.system?.activities ?? [])][0] ?? null;
  const plan = planConsumable({ item: doc, activity, user: find(source), targets: targets.map(find).filter(Boolean) }, chosen);
  if ( plan.skipped ) return plan;
  return playConsumable(plan, chosen);
}
