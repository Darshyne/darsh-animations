/**
 * The automation level changed in the middle of a session, BLFX active (GM, « Arène des refus »): who writes the light of Shining Smite?
 * DAS · Core reads its level when the page loads (Foundry asks for the reload), and this module asks the Core at each use.
 *  1. Full: the Core (its light is carried by the effect), BLFX writes nothing on the token.
 *  2. The setting on Assisted, not reloaded yet: the Core still runs at Full, so nothing changes.
 *  3. Reloaded: the Core has no rule any more, BLFX writes the light as before.
 *  4. Back to Full, reloaded: as in 1.
 * The level found is put back, with a reload. `npm run banc:passe -- "<this repository>/tools/scenarios/blfx-level-switch.mjs"`.
 */
import { PLACE } from "../lib/blfx-effect-page.mjs";

const CORE = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "BLFX and the automation level changed in the middle of a session: one of the two does the mechanic, never both, never nobody",
  scene: "Arène des refus",

  async run(ctx) {
    const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result;
    const api = fn => ctx.call("call-module-api", { moduleId: CORE, fn, args: {}, waitMs: 5000 }).then(r => r?.result).catch(() => null);
    const level = () => gm(`return game.modules.get("${CORE}")?.api?.level?.() ?? null;`);
    const write = value => gm(`await game.settings.set("${CORE}", "automationLevel", args.value); return true;`, { value });
    const reload = async () => {
      const before = await api("status");
      await api("reload");
      for ( const stop = Date.now() + 90000; Date.now() < stop; ) {
        await pause(2000);
        const now = await api("status");
        if ( now?.ready && (now.bootedAt !== before?.bootedAt) ) { await pause(4000); return true; }
      }
      return false;
    };
    const env = await gm(`return { blfx: !!game.modules.get("boss-loot-assets-premium")?.active, sequencer: !!game.modules.get("sequencer")?.active, guards: !!game.modules.get("darsh-animations")?.api?.playGuarded, paused: game.paused };`);
    const found = await level();
    if ( !env?.blfx || !env.sequencer || !env.guards || !found ) { ctx.log(`BLFX, Sequencer, DAS · Core or the guards are not there: not applicable (${JSON.stringify(env)}, ${found})`); return; }
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Mage des refus", "Mannequin des refus"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("a creature of the arena is missing: not applicable"); return; }
    const mage = await ctx.token("Mage des refus"), dummy = await ctx.token("Mannequin des refus");
    const light = await gm(`return canvas.scene.tokens.get(args.id).toObject().light;`, { id: dummy.id });
    const item = await gm(`for ( const name of ["dnd-players-handbook.spells", "dnd5e.spells24"] ) { const pack = game.packs.get(name); if ( !pack ) continue;
        const e = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === "shining-smite"); if ( !e ) continue;
        const [made] = await canvas.scene.tokens.get(args.mage).actor.createEmbeddedDocuments("Item", [game.items.fromCompendium(await pack.getDocument(e._id))]); return made.id; } return null;`, { mage: mage.id });
    ctx.restore(async () => {
      await write(found).catch(err => ctx.log(`restore: ${err.message}`));
      if ( await level() !== found ) await reload();
      await gm(`await game.scenes.get(args.scene).tokens.get(args.mage).actor.items.get(args.item)?.delete(); await game.scenes.get(args.scene).tokens.get(args.dummy).update({ light: args.light });
        if ( args.paused && !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`, { scene: sceneId, mage: mage.id, dummy: dummy.id, item, light, paused: env.paused });
    });
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    if ( !item ) { ctx.log("Shining Smite is not in the installed books: not applicable"); return; }

    const smite = async (label, running, blfx) => {
      const now = await level();
      ctx.expect(now === running, `${label}: DAS · Core runs at « ${running} » (${now})`);
      await gm(`globalThis.__blfxProbe = null; (async () => { ${PLACE} })().then(r => { globalThis.__blfxProbe = { r }; }, e => { globalThis.__blfxProbe = { r: { error: String(e?.stack ?? e).slice(0, 400) } }; }); return true;`,
        { scene: sceneId, token: mage.id, item, target: dummy.id, step: "effect" });
      let r = null;
      for ( const stop = Date.now() + 60000; !r && (Date.now() < stop); await pause(700) ) r = (await gm("return globalThis.__blfxProbe;").catch(() => null))?.r;
      const core = await gm(`return !!game.modules.get("${CORE}").api.content.of(canvas.scene.tokens.get(args.mage).actor.items.get(args.item))?.entry?.light;`, { mage: mage.id, item });
      ctx.log(`        ${label}: the token's own light ${r?.light?.join(" → ") ?? r?.error} · DAS · Core has a light for it: ${core}`);
      const wrote = new Set(r?.light ?? []).size > 1;
      ctx.expect(!r?.error && (wrote === blfx) && (core === !blfx), `${label}: ${blfx ? "BLFX writes the light" : "DAS · Core's light, BLFX writes nothing"} (BLFX ${wrote}, Core ${core})`);
    };
    if ( found !== "full" ) { await write("full"); await reload(); }
    await smite("Full", "full", false);
    await write("assisted");
    await smite("Assisted chosen, not reloaded", "full", false);
    ctx.expect(await reload(), "the GM's client is back after the reload");
    await smite("Assisted, reloaded", "assisted", true);
    await write("full");
    ctx.expect(await reload(), "the GM's client is back after the second reload");
    await smite("Full again", "full", false);
  }
};
