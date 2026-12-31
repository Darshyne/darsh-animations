/**
 * BLFX beside DAS · Core at the Assisted level. One question: where the Core's rules of each item are closed, does BLFX's own macro really
 * run, once, with nothing left waiting here? (Owner's decision of 2026-12-31: below Full, as before this module's guards.)
 *
 * Which guard hands back at which level is a table, proven by tests/blfx-guards.test.mjs. This scenario plays one item of each KIND of guard,
 * not each spell: « Arène des refus », GM, and the player for the two kinds a player triggers on his own token.
 *  1. Teleport the Core aims at Full only (Player's Handbook's Misty Step, a « utility » activity): BLFX's picker, one move, where it was clicked.
 *  2. Teleport the Core aims at every level (a native « teleport » activity: Misty Step of the SRD 5.2): one move, its images, no picker of BLFX's.
 *  3. Strike (Steel Wind Strike): BLFX's slash, then the crosshair it opens for the arrival; closed here, nobody moves.
 *  4. Push (Thunderwave): BLFX moves the creature, once, 10 feet. Light (Shining Smite): BLFX writes the token's light, and puts it back.
 *  5. Duplicates (Mirror Image): a high die removes one of the three. Restoration (a demon): BLFX hides the token.
 *  6. BLFX's deletion of areas: « None », the Core removes them from Assisted.
 * What each must do is read in BLFX 3.6.3's macros. Not played: Dimension Door, Fey Step, Teleport, Thunderous Smite, Gust of Wind, Thorn Whip, the
 * vine, Fire Shield, Fount of Moonlight, Fly, Gaseous Form, Warding Bond — the same kinds, by the tests.
 * Run on the bench: `npm run banc:passe -- --niveau assisted "<this repository>/tools/scenarios/blfx-levels.mjs"`; not applicable at another level.
 */
import { PLACE } from "../lib/blfx-effect-page.mjs";
import { USE } from "../lib/blfx-teleport-page.mjs";

const BLFX = "boss-loot-assets-premium", CORE = "dnd5e-combat";
const BLINK = "blfx.spell.cast.blink.1.gravity.", SLASH = "impact.damage.slashing.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "BLFX at the Assisted level: its own macro does the mechanic, once, and nothing is left waiting (GM and player)",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result;
    const long = async (code, args={}, ms=90000) => {
      await gm(`globalThis.__blfxProbe = null; (async () => { ${code} })().then(r => { globalThis.__blfxProbe = { r }; }, e => { globalThis.__blfxProbe = { r: { error: String(e?.stack ?? e).slice(0, 400) } }; }); return true;`, args);
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(700) ) {
        const done = await gm("return globalThis.__blfxProbe;").catch(() => null);
        if ( done ) return done.r;
      }
      return { error: `no answer in ${ms / 1000} s` };
    };
    const env = await gm(`return { blfx: !!game.modules.get("${BLFX}")?.active, sequencer: !!game.modules.get("sequencer")?.active, guards: !!game.modules.get("darsh-animations")?.api?.playGuarded,
      level: game.modules.get("${CORE}")?.active ? game.modules.get("${CORE}").api.level() : null, paused: game.paused };`).catch(() => null);
    if ( !env?.blfx || !env.sequencer || !env.guards || (env.level !== "assisted") ) { ctx.log(`BLFX, Sequencer, the guards and DAS · Core at the Assisted level are needed: not applicable (${JSON.stringify(env)})`); return; }
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Mage des refus", "Mannequin des refus"];
    if ( names.some(n => !tokens.some(t => t.name === n)) ) { ctx.log("a creature of the arena is missing: not applicable"); return; }
    const [mage, dummy] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const ids = [mage.id, dummy.id];
    const home = await gm(`return Object.fromEntries(args.ids.map(id => { const t = canvas.scene.tokens.get(id); return [id, { x: t._source.x, y: t._source.y, light: t.toObject().light }]; }));`, { ids });
    const worn = await gm(`return Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)]));`, { ids });
    const spells = await gm(`return foundry.utils.deepClone(canvas.scene.tokens.get(args.mage).actor._source.system.spells ?? {});`, { mage: mage.id });
    const start = home[mage.id];
    const at = (cols, rows) => ({ x: start.x + ((cols + 0.5) * g), y: start.y + ((rows + 0.5) * g) });
    const corner = (cols, rows) => `${start.x + (cols * g)},${start.y + (rows * g)}`;
    /** Everyone in place, with the effects they had. */
    const back = () => gm(`for ( const [id, at] of Object.entries(args.home) ) {
        const token = canvas.scene.tokens.get(id); if ( !token ) continue;
        const more = token.actor.effects.filter(e => !args.worn[id].includes(e.id)).map(e => e.id);
        if ( more.length ) await token.actor.deleteEmbeddedDocuments("ActiveEffect", more);
        await token.update(at, { animate: false, teleport: true });
      } await Sequencer.EffectManager.endAllEffects(); return true;`, { home, worn });
    const lent = [], actors = [];
    const clear = () => gm(`const gone = canvas.scene.tokens.filter(t => args.actors.includes(t.actorId)).map(t => t.id); if ( gone.length ) await canvas.scene.deleteEmbeddedDocuments("Token", gone);
        const dead = args.actors.filter(id => game.actors.has(id)); if ( dead.length ) await Actor.deleteDocuments(dead); return true;`, { actors });
    ctx.restore(async () => {
      const said = err => ctx.log(`restore: ${err.message}`);
      await clear().catch(said);
      await gm(`const actor = canvas.scene.tokens.get(args.mage).actor; const ids = args.items.filter(id => actor.items.has(id)); if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
        await actor.update({ "system.spells": args.spells }); return true;`, { mage: mage.id, items: lent, spells }).catch(said);
      await back().catch(said);
      if ( env.paused ) await gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`).catch(said);
    });
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    await gm(`await canvas.scene.tokens.get(args.mage).actor.update({ "system.spells.spell2": { value: 6, override: 6 } }); return true;`, { mage: mage.id });

    /** A spell of the installed books, given to the Mage; null when no book has it. */
    const lend = async (identifier, packs=["dnd-players-handbook.spells", "dnd5e.spells24"]) => {
      const id = await gm(`for ( const name of args.packs ) { const pack = game.packs.get(name); if ( !pack ) continue;
          const e = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === args.identifier); if ( !e ) continue;
          const data = game.items.fromCompendium(await pack.getDocument(e._id), { keepId: false }); data.system.prepared = 1;
          const [item] = await canvas.scene.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [data]); return item.id; } return null;`, { token: mage.id, identifier, packs });
      if ( id ) lent.push(id);
      return id;
    };
    const count = (r, name) => (r.effects ?? []).filter(f => String(f ?? "").includes(name)).length;
    /** Null when the item is not in the books, or when it did not play (one failed check). */
    const act = async (side, label, code, args) => {
      if ( !args.item ) { ctx.log(`${label}: not in the installed books, not applicable`); return null; }
      ctx.log(`--- ${side} · ${label}`);
      const all = { scene: sceneId, token: mage.id, ...args };
      const r = await ((side === "GM") ? long(code, all) : ctx.asPlayer(code, all)).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
      if ( !r || r.error ) { ctx.expect(false, `${side} · ${label}: played (${r?.error ?? "no answer"})`); return null; }
      ctx.log(`        ${(r.steps ?? []).join(" → ")} moves ${JSON.stringify(r.moves)} · picker ${r.picker} · waiting ${JSON.stringify(r.awaited)} · light ${(r.light ?? []).join(" → ")} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
      ctx.expect(!r.awaited?.length, `${side} · ${label}: nothing waits here for a jump (${r.awaited?.length})`);
      return r;
    };

    const misty = await lend("misty-step"), native = await lend("misty-step", ["dnd5e.spells24"]);
    for ( const side of ["GM", "player"] ) {
      await back();
      const r = await act(side, "Misty Step (Player's Handbook)", USE, { item: misty, slot: "spell2", to: at(3, 1), aimWait: 5000 });
      if ( r ) ctx.expect(!r.steps.includes("destination asked") && (r.moves.length === 1) && (r.after2 === corner(3, 1)),
        `${side} · Misty Step: not aimed by the Core; BLFX's picker moves the token, once, where it was clicked (${r.moves.length}, ${r.after2} for ${corner(3, 1)})`);
    }
    await back();
    const n = await act("GM", "Misty Step (SRD 5.2, a native « teleport » activity)", USE, { item: native, slot: "spell2", to: at(3, 1), aimWait: 8000, click: at(4, -2) });
    if ( n ) ctx.expect(n.steps.includes("destination asked") && (n.moves.length === 1) && !n.picker && (n.after2 === corner(3, 1)) && (count(n, BLINK) === 2),
      `native Misty Step: aimed by the Core at this level, one move, both images, no picker of BLFX's (${n.moves.length}, ${n.after2}, ${n.picker}, ${count(n, BLINK)})`);

    const place = async (side, label, args) => { await back(); await pause(400); return act(side, label, PLACE, args); };
    const strike = await place("GM", "Steel Wind Strike, an attack that hits", { item: await lend("steel-wind-strike"), target: dummy.id, step: "attack" });
    if ( strike ) ctx.expect((count(strike, SLASH) >= 1) && strike.picker, `Steel Wind Strike: BLFX's slash, then its own crosshair (${count(strike, SLASH)}, ${strike.picker})`);
    const wave = await place("GM", "Thunderwave, its effect", { item: await lend("thunderwave"), target: dummy.id, step: "effect" });
    if ( wave ) ctx.expect((wave.moves.length === 1) && (wave.to !== wave.from), `Thunderwave: BLFX pushes the creature, once (${wave.from} → ${wave.to}, ${wave.moves.length} move(s))`);
    const smite = await place("GM", "Shining Smite, its effect", { item: await lend("shining-smite"), target: dummy.id, step: "effect" });
    if ( smite ) ctx.expect((smite.light[1] !== smite.light[0]) && (smite.light.at(-1) === smite.light[0]), `Shining Smite: BLFX writes the token's light, and puts it back at the end (${smite.light.join(" → ")})`);
    const mirror = await lend("mirror-image");
    for ( const side of ["GM", "player"] ) {
      const r = await place(side, "Mirror Image, then a high die", { item: mirror, target: mage.id, step: "roll" });
      if ( r ) ctx.expect((r.roll >= 3) && (r.left === 2), `${side} · Mirror Image: BLFX removes one duplicate (die ${r.roll}, ${r.left} of 3 left)`);
    }

    const demon = await gm(`const pack = game.packs.get("dnd-monster-manual.actors"); let doc = null;
        for ( const name of pack ? ["Barlgura", "Vrock", "Hezrou"] : [] ) { const e = pack.index.find(i => String(i.originalName ?? i.name).includes(name)); if ( !e ) continue;
          const found = await pack.getDocument(e._id); if ( found.items.some(i => i.system.identifier?.startsWith("demonic-restoration")) ) { doc = found; break; } }
        if ( !doc ) return null;
        const actor = await game.actors.importFromCompendium(pack, doc.id, { "ownership.default": 3 }, { renderSheet: false });
        const [token] = await canvas.scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false, actorLink: false, disposition: 1, elevation: 0 })).toObject()]);
        const item = token.actor.items.find(i => i.system.identifier?.startsWith("demonic-restoration"));
        // The Monster Manual gives it no activity, and BLFX plays nothing without one.
        if ( !item.system.activities.size ) await item.createActivity("utility", {}, { renderSheet: false });
        return { actor: actor.id, token: token.id, item: item.id };`, { x: start.x + (8 * g), y: start.y - (4 * g) });
    if ( demon ) actors.push(demon.actor);
    await pause(1500);
    const gone = await act("GM", "Demonic Restoration", USE, { token: demon?.token, item: demon?.item, aim: false, wait: 5000 });
    if ( gone ) {
      // Hidden once its image has played.
      let hidden = false;
      for ( const stop = Date.now() + 10000; !hidden && (Date.now() < stop); await pause(700) ) hidden = await gm(`return canvas.scene.tokens.get(args.t).hidden;`, { t: demon.token });
      ctx.expect(hidden === true, `Demonic Restoration: BLFX hides the token (${hidden})`);
    }

    const areas = await gm(`return { own: game.settings.storage.get("world").getSetting("${BLFX}.blfxDeleteTemplateAutoRec")?.value ?? null, read: game.settings.get("${BLFX}", "blfxDeleteTemplateAutoRec") };`);
    ctx.expect(areas.read === (areas.own ?? 2), `BLFX's deletion of areas: « None », the Core removes them from Assisted (${JSON.stringify(areas)})`);
  }
};
