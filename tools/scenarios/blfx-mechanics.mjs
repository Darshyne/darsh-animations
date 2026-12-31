/**
 * BLFX only animates, second lot (data/blfx-guards.mjs): what DAS · Core already does is no longer done by BLFX too. « Arène des refus »,
 * the Mage des refus; each effect is placed as dnd5e places it, on the client that would place it (tools/lib/blfx-effect-page.mjs):
 *  1. GM — Thunderwave, Thunderous Smite, Gust of Wind, Thorn Whip: an effect of the spell on the Mannequin does not move it.
 *  2. GM — the vine's attack that hits, five cells away: pulled into contact once (DAS · Core's pull is not lost), the lash is played.
 *  3. GM — Shining Smite: BLFX neither writes the token's light nor warns that the token already shines.
 *  4. GM and player — Fire Shield, warm then cold: the token's own light is the same before, during and after; the flames burn as
 *     long as the effect. (DAS · Core's light is carried by its effect, never written on the token.)
 *  5. GM and player — Warding Bond: the bearer hurt, BLFX posts no card; the bond is still drawn.
 *  6. GM and player — Mirror Image: a high die rolled by hand does not remove a duplicate; the three duplicates are drawn.
 * It also tells which items of the installed compendiums carry an effect BLFX would have acted on.
 * Run on the bench: `npm run banc:passe -- "<this repository>/tools/scenarios/blfx-mechanics.mjs"`.
 */
import { PLACE } from "../lib/blfx-effect-page.mjs";

const BLFX = "boss-loot-assets-premium";
const PUSHES = ["thunderwave", "thunderous-smite", "gust-of-wind", "thorn-whip"];
const WARM = "YbUr13GTnMrootmf", COLD = "CMEUOmIT16kjGT5J";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "BLFX only animates: no push, light, card or removal of its own beside DAS · Core's, its images still play (GM and player)",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result;
    const long = async (code, args={}, ms=90000) => {
      await gm(`globalThis.__blfxProbe = null; (async () => { ${code} })().then(r => { globalThis.__blfxProbe = { r }; }, e => { globalThis.__blfxProbe = { r: { error: String(e?.stack ?? e).slice(0, 400) } }; }); return true;`, args);
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(1000) ) {
        const done = await gm("return globalThis.__blfxProbe;").catch(() => null);
        if ( done ) return done.r;
      }
      return { error: `no answer in ${ms / 1000} s` };
    };
    const env = await gm(`return { blfx: game.modules.get("${BLFX}")?.active ? game.modules.get("${BLFX}").version : null, sequencer: !!game.modules.get("sequencer")?.active,
      anim: game.modules.get("darsh-animations")?.active ?? false, updates: game.settings.get("${BLFX}", "blfxCustomAutoRecUpdates"), paused: game.paused };`).catch(() => null);
    if ( !env?.blfx || !env.anim || !env.sequencer ) { ctx.log("BLFX, Sequencer or darsh-animations inactive: not applicable"); return; }
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Mage des refus", "Mannequin des refus"];
    if ( names.some(n => !tokens.some(t => t.name === n)) ) { ctx.log("a creature of the arena is missing: not applicable"); return; }
    const [mage, dummy] = await Promise.all(names.map(n => ctx.token(n)));
    const home = await gm(`return Object.fromEntries(args.ids.map(id => { const t = canvas.scene.tokens.get(id); return [id, { x: t._source.x, y: t._source.y, light: t.toObject().light }]; }));`, { ids: [mage.id, dummy.id] });
    const worn = await gm(`return Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)]));`, { ids: [mage.id, dummy.id] });
    /** Everyone in place, with the effects they had; `away`: the Mannequin so many cells to the right of the Mage. */
    const back = (away=0) => gm(`for ( const [id, at] of Object.entries(args.home) ) {
        const token = canvas.scene.tokens.get(id); if ( !token ) continue;
        const more = token.actor.effects.filter(e => !args.worn[id].includes(e.id)).map(e => e.id);
        if ( more.length ) await token.actor.deleteEmbeddedDocuments("ActiveEffect", more);
        const x = (args.away && (id === args.dummy)) ? args.home[args.mage].x + (args.away * canvas.grid.size) : at.x;
        await token.update({ ...at, x, y: args.away ? args.home[args.mage].y : at.y }, { animate: false, teleport: true });
      } return true;`, { home, worn, away, dummy: dummy.id, mage: mage.id });
    const custom = await gm(`return foundry.utils.deepClone(game.settings.get("${BLFX}", "blfxCustomAutoRecognition") ?? {});`);
    const lent = [];
    ctx.restore(async () => {
      await gm(`const actor = canvas.scene.tokens.get(args.mage).actor; const ids = args.items.filter(id => actor.items.has(id)); if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids); return true;`,
        { mage: mage.id, items: lent }).catch(err => ctx.log(`restore: ${err.message}`));
      await back().catch(() => {});
      if ( env.paused ) await gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`).catch(() => {});
      await gm(`await (await import(foundry.utils.getRoute("modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js"))).BlfxMacroExecutor.setCustomAutoRecognition(args.custom);
        await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", args.updates); return true;`, { custom, updates: env.updates }).catch(() => {});
    });
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    // BLFX's own defaults: « Custom Auto-Rec Updates » off, nothing in its custom Auto-Rec (the player's client reads it again, as a reload would).
    await gm(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", false);
      await (await import(foundry.utils.getRoute("modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js"))).BlfxMacroExecutor.setCustomAutoRecognition({}); return true;`);
    await pause(1000);
    await ctx.asPlayer(`(await import(foundry.utils.getRoute("modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js"))).BlfxMacroExecutor.reloadCustomAutoRecognition(); return true;`, {});

    // Which items of the compendiums carry an effect of their own for these entries: where BLFX really acted.
    const survey = await long(`const out = []; const ids = args.ids;
      for ( const pack of game.packs.filter(p => p.documentName === "Item") ) {
        const index = await pack.getIndex({ fields: ["system.identifier", "effects"] });
        for ( const e of index ) if ( ids.includes(e.system?.identifier) ) out.push(pack.collection + " · " + e.name + ": " + ((await pack.getDocument(e._id)).effects.map(x => x.name).join(", ") || "no effect"));
      } return out;`, { ids: [...PUSHES, "vine-attack", "shining-smite", "fire-shield", "mirror-image", "warding-bond"] });
    for ( const line of Array.isArray(survey) ? survey : [JSON.stringify(survey)] ) ctx.log(`        ${line}`);

    const lend = async uuid => {
      const id = await gm(`const doc = await fromUuid(args.uuid); if ( !doc ) return null; const data = doc.pack && !doc.isEmbedded ? game.items.fromCompendium(doc, { keepId: false }) : doc.toObject();
        if ( data.type === "spell" ) data.system.prepared = 1;
        const [item] = await canvas.scene.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [data]); return item.id;`, { token: mage.id, uuid });
      if ( id ) lent.push(id);
      return id;
    };
    const find = identifier => gm(`for ( const name of ["dnd-players-handbook.spells", "dnd5e.spells24"] ) { const pack = game.packs.get(name); if ( !pack ) continue;
        const e = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === args.identifier); if ( e ) return e.uuid; } return null;`, { identifier });
    const play = async (side, { away=0, ...args }) => {
      await back(away);
      await pause(400);
      const all = { scene: sceneId, token: mage.id, ...args };
      const r = await ((side === "GM") ? long(PLACE, all) : ctx.asPlayer(PLACE, all)).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
      if ( r?.error ) ctx.log(`        ${r.error}`);
      else ctx.log(`        ${r.user}, ${r.item} [${r.activities}]: moves ${r.moves.join(", ") || "none"} · light ${r.light.join(" → ")} · warnings ${r.warnings.join(" | ") || "none"} · cards ${r.cards.join(" | ") || "none"}${r.left === undefined ? "" : ` · die ${r.roll}, ${r.left} duplicate(s) left`}${r.attack === undefined ? "" : ` · attack ${r.attack}`} · still playing ${r.playing ?? "-"} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
      ctx.expect(!r?.error, `${side} · played`);
      return r?.error ? null : r;
    };

    const shines = r => r.warnings.some(w => /already emit/i.test(w));

    for ( const id of PUSHES ) {
      const uuid = await find(id);
      if ( !uuid ) { ctx.log(`${id}: not in the installed books: not applicable`); continue; }
      ctx.log(`--- GM · ${id}: its effect on the Mannequin`);
      const r = await play("GM", { item: await lend(uuid), target: dummy.id, step: "effect", away: (id === "thorn-whip") ? 5 : 0 });
      if ( r ) ctx.expect(!r.moves.length && (r.to === r.from), `${id}: BLFX does not move the target (${r.from} → ${r.to})`);
    }

    ctx.log("--- GM · the vine's attack");
    const vine = await gm(`for ( const pack of game.packs.filter(p => (p.documentName === "Actor") && p.collection.startsWith("dnd")) ) {
        const e = pack.index.find(i => /grasping vine|liane/i.test((i.originalName ?? "") + " " + i.name)); if ( !e ) continue;
        const item = (await pack.getDocument(e._id)).items.find(i => i.system.identifier === "vine-attack"); if ( item ) return item.uuid; } return null;`);
    if ( !vine ) ctx.log("        no creature with « vine-attack » in the installed books: not applicable");
    else {
      const r = await play("GM", { item: await lend(vine), target: dummy.id, step: "attack", away: 5 });
      if ( r ) {
        ctx.expect(r.moves.length === 1, `the vine: the target is pulled exactly once (${r.moves.join(", ") || "not moved"}, from ${r.from})`);
        ctx.expect((r.effects ?? []).some(f => String(f).includes("thorn.whip1")), "the vine: its lash is played");
      }
    }

    ctx.log("--- GM · shining-smite: its effect on the Mannequin");
    const smite = await play("GM", { item: await lend(await find("shining-smite")), target: dummy.id, step: "effect" });
    if ( smite ) ctx.expect((new Set(smite.light).size === 1) && !shines(smite), `shining-smite: BLFX does not touch the token's light (${smite.light.join(" → ")}; ${shines(smite) ? "it warns" : "no warning"})`);

    const [shield, bond, mirror] = [await lend(await find("fire-shield")), await lend(await find("warding-bond")), await lend(await find("mirror-image"))];
    for ( const side of ["GM", "player"] ) {
      for ( const [label, effectId] of [["warm", WARM], ["cold", COLD]] ) {
        ctx.log(`--- ${side} · fire-shield, ${label}`);
        const r = await play(side, { item: shield, target: mage.id, step: "effect", effectId });
        if ( !r ) continue;
        ctx.expect((new Set(r.light).size === 1) && !shines(r), `${side} · fire-shield, ${label}: BLFX does not touch the token's light (${r.light.join(" → ")}; ${shines(r) ? "it warns" : "no warning"})`);
        ctx.expect((r.effects ?? []).some(f => String(f).includes("shield1.flame1")) && (r.playing > 0), `${side} · fire-shield, ${label}: the flames burn while the effect lasts (${r.playing})`);
      }
      ctx.log(`--- ${side} · warding-bond, then the bearer is hurt`);
      const b = await play(side, { item: bond, target: (side === "GM") ? dummy.id : mage.id, step: "damage" });
      if ( b ) {
        ctx.expect(!b.cards.some(c => /same fate/i.test(c)), `${side} · warding-bond: BLFX posts no damage card (${b.cards.join(" | ") || "none"})`);
        ctx.expect((b.effects ?? []).some(f => String(f).includes("holy_light2")), `${side} · warding-bond: its light is played`);
        if ( side === "GM" ) ctx.expect(b.playing > 0, `GM · warding-bond: the bond is drawn while it lasts (${b.playing})`);
      }
      ctx.log(`--- ${side} · mirror-image, then a high die rolled by hand`);
      const m = await play(side, { item: mirror, target: mage.id, step: "roll" });
      if ( m ) {
        ctx.expect((m.roll ?? 0) >= 3, `${side} · mirror-image: a high die (${m.roll})`);
        ctx.expect(m.left === 3, `${side} · mirror-image: BLFX removes no duplicate (${m.left} of 3 left)`);
        ctx.expect(m.playing >= 3, `${side} · mirror-image: the duplicates are drawn (${m.playing})`);
      }
    }
  }
};
