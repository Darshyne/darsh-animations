/**
 * BLFX only animates, the Fly spell (« Arène des refus », GM then player, the Mage on itself): its effect lands on a creature on the
 * ground, only the spell's wind plays; the creature is lifted when its token takes off (movement mode "fly", as the HUD writes it), once;
 * put down when it lands; lifted again; and the image ends with the effect. BLFX never writes the movement mode itself.
 * Needs a DAS · Core with the rule « takesFlight »: not applicable otherwise.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FLIGHT = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await pause(4000); }
const token = canvas.tokens.get(args.token);
for ( let i = 0; (i < 20) && !token?.actor?.items.get(args.item); i++ ) await pause(250);
const item = token?.actor?.items.get(args.item);
if ( !item ) return { error: "item missing" };
const anim = game.modules.get("darsh-animations").api;
const activity = item.system.activities.contents[0];
const data = item.effects.contents.find(e => e.type !== "enchantment").toObject(); delete data._id;
const modes = [];
const hook = Hooks.on("updateToken", (doc, changes) => { if ( (doc.id === token.id) && ("movementAction" in changes) ) modes.push(changes.movementAction); });
let effect = null;
const out = { user: game.user.name, before: token.document._source.movementAction, modes };
const lifted = () => Sequencer.EffectManager.getEffects().filter(e => (e.data?.tiedDocuments ?? []).includes(effect.uuid) && e.data?.persist).length;
const mode = async m => { await token.document.update({ movementAction: m }); await pause(3500); return lifted(); };
try {
  anim.startRecording();
  [effect] = await token.actor.createEmbeddedDocuments("ActiveEffect", [foundry.utils.mergeObject(data, { origin: activity.uuid, disabled: false, transfer: false, system: { origin: { activity: activity.uuid, item: item.uuid } } })]);
  await pause(4000);
  out.cast = { mode: token.document._source.movementAction, lifted: lifted(), played: anim.stopRecording().effects };
  modes.length = 0;
  out.up = await mode("fly");
  out.down = await mode("walk");
  out.again = await mode("fly");
  await effect.delete(); effect = { uuid: effect.uuid };
  await pause(3500);
  out.end = lifted();
} finally {
  Hooks.off("updateToken", hook);
  const left = token.actor.effects.get(effect?.uuid?.split(".").at(-1)); if ( left ) await left.delete();
  await token.document.update({ movementAction: out.before ?? null });
}
return out;`;

export default {
  name: "BLFX only animates: Fly lifts the creature from take-off to landing, never at the cast",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result;
    const { sceneId } = await ctx.scene();
    const mage = await ctx.token("Mage des refus");
    const home = await gm(`const t = canvas.scene.tokens.get(args.t)._source; return { x: t.x, y: t.y, elevation: t.elevation, movementAction: t.movementAction };`, { t: mage.id });
    const item = await gm(`let doc = null; for ( const name of ["dnd-players-handbook.spells", "dnd5e.spells24"] ) { const pack = game.packs.get(name); const e = pack && (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === "fly"); if ( e ) { doc = await pack.getDocument(e._id); break; } }
      if ( !doc ) return null; const data = game.items.fromCompendium(doc, { keepId: false }); data.system.prepared = 1;
      const [item] = await canvas.scene.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [data]);
      return { id: item.id, rule: !!game.modules.get("dnd5e-combat").api.content.of(item)?.entry?.takesFlight, blfx: !!game.modules.get("boss-loot-assets-premium")?.active };`, { t: mage.id });
    ctx.restore(async () => {
      if ( item?.id ) await gm(`await canvas.scene.tokens.get(args.t).actor.items.get(args.i)?.delete(); await canvas.scene.tokens.get(args.t).update(args.home, { animate: false, teleport: true }); return true;`, { t: mage.id, i: item.id, home }).catch(() => {});
    });
    if ( !item?.rule || !item.blfx ) { ctx.log(`DAS · Core has no rule « takesFlight », or BLFX is off: not applicable (${JSON.stringify(item)})`); return; }
    const args = { scene: sceneId, token: mage.id, item: item.id };
    for ( const side of ["GM", "player"] ) {
      ctx.log(`--- ${side}`);
      let r;
      if ( side === "player" ) r = await ctx.asPlayer(FLIGHT, args).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
      else {
        await gm(`globalThis.__blfxProbe = null; (async () => { ${FLIGHT} })().then(r => { globalThis.__blfxProbe = r; }, e => { globalThis.__blfxProbe = { error: String(e?.stack ?? e).slice(0, 400) }; }); return true;`, args);
        for ( let i = 0; (i < 60) && !r; i++ ) { await pause(1000); r = await gm("return globalThis.__blfxProbe;").catch(() => null); }
      }
      ctx.log(`        ${JSON.stringify(r)}`);
      if ( !ctx.expect(!!r && !r.error, `${side} · played`) ) continue;
      ctx.expect((r.cast.mode !== "fly") && !r.cast.lifted, `${side} · cast on the ground: BLFX does not switch the token to flying, nobody is lifted (${r.cast.mode}, ${r.cast.lifted})`);
      ctx.expect(r.cast.played.some(f => String(f).includes("air_wind2")), `${side} · cast on the ground: the spell's wind plays`);
      ctx.expect((r.up > 0) && (r.again === r.up), `${side} · taking off, twice: lifted, the same way each time (${r.up}, ${r.again})`);
      ctx.expect((r.down === 0) && (r.end === 0), `${side} · landing, and the end of the spell: put down (${r.down}, ${r.end})`);
    }
  }
};
