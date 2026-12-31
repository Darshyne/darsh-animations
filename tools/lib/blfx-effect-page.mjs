/**
 * Page-side code of tools/scenarios/blfx-mechanics.mjs: what BLFX does when an item's effect is placed, then removed, or when one of its
 * dice is rolled, on the client that runs it. The effect is created as dnd5e places it (its origin is the item's activity), which is
 * all BLFX looks at.
 *
 * `args`: `scene`, `token` (who has the item), `item`, `target`, `step`: "effect" | "damage" (then hurts the bearer) | "roll" (three
 * effects, then the item's formula with a high die) | "attack" (an attack roll that hits); `effectId` (which effect of the item).
 * Also told: `mode` (the bearer's movement mode while the effect lasts, then put back), `picker` (BLFX's own, or the Sequencer crosshair it
 * opens after Steel Wind Strike, left open by an attack and closed here), `awaited` (the jumps this module waits for).
 */
export const PLACE = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const anim = game.modules.get("darsh-animations").api;
if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await pause(4000); }
const actor = canvas.tokens.get(args.token)?.actor;
const target = canvas.tokens.get(args.target);
for ( let i = 0; (i < 20) && !actor?.items.get(args.item); i++ ) await pause(250);
const item = actor?.items.get(args.item);
if ( !item || !target?.actor?.isOwner ) return { error: "item missing or target not owned by this client" };
const place = () => target.document._source.x + "," + target.document._source.y;
const light = () => { const l = target.document._source.light; return l.bright + "/" + l.dim; };
const activities = item.system.activities.contents;
const out = { user: game.user.name, item: item.name, activities: activities.map(a => a.name + ":" + a.type).join(","), from: place(), light: [light()], moves: [] };
const mode = target.document._source.movementAction;
// A picker of BLFX's own: its right click handler, put on the view itself.
const view = canvas.app.view;
const picker = () => (typeof view.oncontextmenu === "function") && !canvas.tokens._placementContext;
// The crosshair of Sequencer, a placeable on the canvas: null when none is open.
const crosshair = (node=canvas.stage) => {
  if ( node?.crosshair && (typeof node.cancel === "function") && !node.destroyed ) return node;
  for ( const child of node?.children ?? [] ) { const found = crosshair(child); if ( found ) return found; }
  return null;
};
const moved = Hooks.on("moveToken", (doc, m) => { if ( doc.id === target.id ) out.moves.push((m.passed.waypoints.at(-1)?.action ?? "?") + " → " + doc._source.x + "," + doc._source.y); });
const uniform = CONFIG.Dice.randomUniform;
const own = item.effects.get(args.effectId) ?? item.effects.contents.find(e => e.type !== "enchantment") ?? null;
out.ownEffects = item.effects.map(e => e.name);
const activity = activities.find(a => a.effects?.some?.(e => (e._id ?? e.effect?.id) === own?.id)) ?? activities[0];
const known = new Set(game.messages.contents.map(m => m.id));
// The item's own effect (the n-th one for three duplicates), or a bare one: a spell of BLFX's own compendium carries a "Push".
const place1 = n => {
  const source = (args.step === "roll") ? item.effects.contents[n] : own;
  const data = source?.toObject() ?? { name: "BLFX test effect", img: item.img };
  delete data._id;
  return foundry.utils.mergeObject(data, { origin: activity.uuid, disabled: false, transfer: false, system: { origin: { activity: activity.uuid, item: item.uuid } } });
};
// BLFX's own warning when it finds a light already there.
const warn = ui.notifications.warn;
out.warnings = [];
ui.notifications.warn = function(message, ...rest) { out.warnings.push(String(message)); return warn.call(this, message, ...rest); };
let placed = [];
anim.startRecording();
try {
  if ( args.step === "attack" ) {
    canvas.tokens.setTargets([target.id]);
    CONFIG.Dice.randomUniform = () => 0.0001;
    const attack = activities.find(a => a.type === "attack");
    const rolls = await attack.rollAttack({}, { configure: false }, { create: true });
    out.attack = rolls?.[0]?.total ?? null;
    CONFIG.Dice.randomUniform = uniform;
    // DAS · Core pulls once the damage is applied, after the animation it waits for: up to 25 s, then a moment for a second pull.
    for ( let i = 0; (i < 100) && !out.moves.length; i++ ) await pause(250);
    await pause(5000);
  } else {
    for ( let i = 0; i < ((args.step === "roll") ? 3 : 1); i++ ) { placed.push(...await target.actor.createEmbeddedDocuments("ActiveEffect", [place1(i)])); await pause(500); }
    await pause(3500);
    out.light.push(light());
    out.mode = target.document._source.movementAction;
    if ( args.step === "damage" ) {
      const roll = await new CONFIG.Dice.DamageRoll("5", {}, { type: "fire" }).evaluate();
      const message = await CONFIG.Dice.DamageRoll.toMessage([roll], { speaker: ChatMessage.getSpeaker({ actor }), type: "damage" }).catch(() => null)
        ?? await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }) });
      known.add(message.id);
      const hp = target.actor.system.attributes.hp.value;
      await target.actor.applyDamage([{ value: 5, type: "fire" }], { originatingMessage: message });
      await pause(2500);
      await target.actor.update({ "system.attributes.hp.value": hp });
    }
    if ( args.step === "roll" ) {
      const roller = activities.find(a => a.roll?.formula) ?? activity;
      CONFIG.Dice.randomUniform = () => 0.0001;
      const rolls = await roller.rollFormula({}, { configure: false }, { create: true });
      CONFIG.Dice.randomUniform = uniform;
      out.roll = rolls?.[0]?.total ?? null;
      await pause(2000);
      out.left = placed.filter(e => target.actor.effects.has(e.id)).length;
    }
    out.playing = Sequencer.EffectManager.getEffects().filter(e => (e.data?.tiedDocuments ?? []).some(u => placed.some(p => p.uuid === u))).length;
    await target.actor.deleteEmbeddedDocuments("ActiveEffect", placed.filter(e => target.actor.effects.has(e.id)).map(e => e.id));
    await pause(2000);
    out.light.push(light());
  }
} finally {
  const aim = crosshair();
  out.picker = picker() || !!aim;
  if ( aim ) { aim.cancel(); await pause(1000); }
  if ( picker() ) await Promise.race([Promise.resolve(view.oncontextmenu(new MouseEvent("contextmenu", { cancelable: true }))).catch(() => null), pause(1500)]);
  CONFIG.Dice.randomUniform = uniform;
  Hooks.off("moveToken", moved);
  ui.notifications.warn = warn;
  const left = placed.filter(e => target.actor.effects.has(e.id)).map(e => e.id);
  if ( left.length ) await target.actor.deleteEmbeddedDocuments("ActiveEffect", left);
  if ( target.document._source.movementAction !== mode ) await target.document.update({ movementAction: mode });
  canvas.tokens.setTargets([]);
}
out.awaited = anim.awaitedTeleports?.().filter(w => fromUuidSync(w.token)) ?? null;
const rec = anim.stopRecording();
out.effects = rec.effects; out.sounds = rec.sounds;
out.to = place();
out.cards = game.messages.contents.filter(m => !known.has(m.id)).map(m => (m.flavor ?? "").replace(/<[^>]+>/g, "").slice(0, 200) || m.type);
return out;`;
