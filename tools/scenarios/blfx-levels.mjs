/**
 * BLFX beside DAS · Core below the Full level (`--niveau assisted`, `--niveau essentials`): the Core is there but its per-item rules are
 * closed. « Arène des refus », GM. At Full it is not applicable: tools/scenarios/blfx-teleports, blfx-mechanics and blfx-creatures say it.
 *  1. Misty Step (a native « teleport » activity, which the Core aims at every level): given up, nobody moves and nothing waits; confirmed,
 *     one jump, the images once.
 *  2. Steel Wind Strike: its attack is animated, and nothing waits for a jump that the Core will not make.
 *  3. What only the Core's per-item rules do (Shining Smite's and Fire Shield's light, Warding Bond's card, Mirror Image's duplicate, the
 *     vine's pull, the Blink Dog's Teleport): who does it at this level is told, not judged; in every case, no wait for a jump.
 * Run on the bench: `npm run banc:passe -- --niveau assisted "<this repository>/tools/scenarios/blfx-levels.mjs"`, then `essentials`.
 */
import { PLACE } from "../lib/blfx-effect-page.mjs";
import { USE } from "../lib/blfx-teleport-page.mjs";

const BLFX = "boss-loot-assets-premium", CORE = "dnd5e-combat";
const WARM = "YbUr13GTnMrootmf";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "BLFX only animates, below the Full level: native teleports still aimed, nothing left waiting (GM)",
  scene: "Arène des refus",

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
    const env = await gm(`return { blfx: !!game.modules.get("${BLFX}")?.active, sequencer: !!game.modules.get("sequencer")?.active, guards: !!game.modules.get("darsh-animations")?.api?.playGuarded,
      level: game.modules.get("${CORE}")?.active ? game.modules.get("${CORE}").api.level() : null, paused: game.paused };`).catch(() => null);
    if ( !env?.blfx || !env.sequencer || !env.guards || !env.level ) { ctx.log(`BLFX, Sequencer, DAS · Core or the guards are not there: not applicable (${JSON.stringify(env)})`); return; }
    if ( !["assisted", "essentials"].includes(env.level) ) { ctx.log(`level « ${env.level} »: not applicable, this scenario is for the levels below Full`); return; }
    ctx.log(`DAS · Core's level: ${env.level}`);
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Mage des refus", "Mannequin des refus"];
    if ( names.some(n => !tokens.some(t => t.name === n)) ) { ctx.log("a creature of the arena is missing: not applicable"); return; }
    const [mage, dummy] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const home = await gm(`return Object.fromEntries(args.ids.map(id => { const t = canvas.scene.tokens.get(id); return [id, { x: t._source.x, y: t._source.y, light: t.toObject().light }]; }));`, { ids: [mage.id, dummy.id] });
    const worn = await gm(`return Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)]));`, { ids: [mage.id, dummy.id] });
    const spells = await gm(`return foundry.utils.deepClone(canvas.scene.tokens.get(args.mage).actor._source.system.spells ?? {});`, { mage: mage.id });
    const start = home[mage.id];
    const at = (cols, rows) => ({ x: start.x + ((cols + 0.5) * g), y: start.y + ((rows + 0.5) * g) });
    /** Everyone in place, with the effects they had; `away`: the Mannequin so many cells to the right of the Mage. */
    const back = (away=0) => gm(`for ( const [id, at] of Object.entries(args.home) ) {
        const token = canvas.scene.tokens.get(id); if ( !token ) continue;
        const more = token.actor.effects.filter(e => !args.worn[id].includes(e.id)).map(e => e.id);
        if ( more.length ) await token.actor.deleteEmbeddedDocuments("ActiveEffect", more);
        const moved = args.away && (id === args.dummy);
        await token.update({ ...at, x: moved ? args.home[args.mage].x + (args.away * canvas.grid.size) : at.x, y: moved ? args.home[args.mage].y : at.y }, { animate: false, teleport: true });
      } await Sequencer.EffectManager.endAllEffects(); return true;`, { home, worn, away, dummy: dummy.id, mage: mage.id });
    const lent = [], actors = [];
    ctx.restore(async () => {
      await gm(`const actor = canvas.scene.tokens.get(args.mage).actor; const ids = args.items.filter(id => actor.items.has(id)); if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
        const gone = canvas.scene.tokens.filter(t => args.actors.includes(t.actorId)).map(t => t.id); if ( gone.length ) await canvas.scene.deleteEmbeddedDocuments("Token", gone);
        const dead = args.actors.filter(id => game.actors.has(id)); if ( dead.length ) await Actor.deleteDocuments(dead);
        await actor.update({ "system.spells": args.spells }); return true;`, { mage: mage.id, items: lent, actors, spells }).catch(err => ctx.log(`restore: ${err.message}`));
      await back().catch(err => ctx.log(`restore: ${err.message}`));
      if ( env.paused ) await gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`);
    });
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    await gm(`await canvas.scene.tokens.get(args.mage).actor.update({ "system.spells.spell2": { value: 3, override: 3 } }); return true;`, { mage: mage.id });

    const lend = async uuid => {
      const id = uuid ? await gm(`const doc = await fromUuid(args.uuid); if ( !doc ) return null; const data = doc.isEmbedded ? doc.toObject() : game.items.fromCompendium(doc, { keepId: false });
        if ( data.type === "spell" ) data.system.prepared = 1;
        const [item] = await canvas.scene.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [data]); return item.id;`, { token: mage.id, uuid }) : null;
      if ( id ) lent.push(id);
      return id;
    };
    const find = identifier => gm(`for ( const name of ["dnd-players-handbook.spells", "dnd5e.spells24"] ) { const pack = game.packs.get(name); if ( !pack ) continue;
        const e = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === args.identifier); if ( e ) return e.uuid; } return null;`, { identifier });
    const count = (r, name) => (r.effects ?? []).filter(f => String(f ?? "").includes(name)).length;
    /** Entries that wait for a jump of DAS · Core's. One that waits for a hand move has `blink: false` and leaves within a minute. */
    const jumps = r => (r.awaited ?? []).filter(w => w.blink).length;
    const use = async args => {
      const r = await long(USE, { scene: sceneId, ...args });
      ctx.log(r?.error ? `        ${r.error}` : `        ${r.activity}: ${r.steps.join(" → ")} · moves ${JSON.stringify(r.moves)} · BLFX's picker ${r.picker ? "ARMED" : "no"} · waiting ${JSON.stringify(r.awaited)} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
      ctx.expect(!r?.error, "played");
      return r?.error ? null : r;
    };
    const place = async (item, { away=0, ...args }) => {
      if ( !item ) { ctx.log("        not in the installed books: not applicable"); return null; }
      await back(away);
      await pause(400);
      const r = await long(PLACE, { scene: sceneId, token: mage.id, item, ...args });
      ctx.log(r?.error ? `        ${r.error}` : `        moves ${r.moves.join(", ") || "none"} · own light ${r.light.join(" → ")} · cards ${r.cards.join(" | ") || "none"}${r.left === undefined ? "" : ` · die ${r.roll}, ${r.left} of 3 left`} · waiting ${JSON.stringify(r.awaited)} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
      ctx.expect(!r?.error, "played");
      return r?.error ? null : r;
    };

    ctx.log("--- 1. Misty Step, given up then confirmed");
    const misty = await lend(await find("misty-step"));
    if ( !misty ) ctx.log("        not in the installed books: not applicable");
    else {
      const up = await use({ token: mage.id, item: misty, slot: "spell2", to: null, click: at(4, -2) });
      if ( up ) {
        ctx.expect(up.steps.includes("destination asked"), `Misty Step: DAS · Core asks for the destination at this level (${up.steps.join(" → ")})`);
        ctx.expect(!up.moves.length && !up.picker && !count(up, "blink") && !up.awaited?.length, `Misty Step given up: nobody moves, nothing plays, nothing waits (${up.moves.length}, ${up.awaited?.length})`);
      }
      await back();
      const r = await use({ token: mage.id, item: misty, slot: "spell2", to: at(3, 1), click: at(4, -2) });
      if ( r ) ctx.expect((r.moves.length === 1) && !r.picker && (r.effects ?? []).length && !r.awaited?.length, `Misty Step confirmed: one jump with its images, nothing waits (${r.moves.length}, ${(r.effects ?? []).length} image(s), ${r.awaited?.length})`);
    }

    ctx.log("--- 2. Steel Wind Strike: an attack that hits");
    const steel = await place(await lend(await find("steel-wind-strike")), { target: dummy.id, step: "attack", away: 3 });
    if ( steel ) {
      ctx.expect(count(steel, "impact.damage.slashing.") === 1, `Steel Wind Strike: one slash on the creature (${count(steel, "impact.damage.slashing.")})`);
      ctx.expect(!steel.awaited?.length, `Steel Wind Strike: nothing waits for a jump DAS · Core will not make (${steel.awaited?.length})`);
    }

    ctx.log("--- 3. who does the rest at this level");
    const said = [];
    const smite = await place(await lend(await find("shining-smite")), { target: dummy.id, step: "effect" });
    if ( smite ) said.push(`Shining Smite's light written by BLFX: ${new Set(smite.light).size > 1}`);
    const shield = await place(await lend(await find("fire-shield")), { target: mage.id, step: "effect", effectId: WARM });
    if ( shield ) said.push(`Fire Shield's light written by BLFX: ${new Set(shield.light).size > 1}`);
    const bond = await place(await lend(await find("warding-bond")), { target: dummy.id, step: "damage" });
    if ( bond ) said.push(`Warding Bond's card posted by BLFX: ${bond.cards.some(c => /same fate/i.test(c))}`);
    const mirror = await place(await lend(await find("mirror-image")), { target: mage.id, step: "roll" });
    if ( mirror ) said.push(`Mirror Image, duplicates left after a high die: ${mirror.left} of 3`);
    const vine = await gm(`for ( const pack of game.packs.filter(p => (p.documentName === "Actor") && p.collection.startsWith("dnd")) ) {
        const e = pack.index.find(i => /grasping vine|liane/i.test((i.originalName ?? "") + " " + i.name)); if ( !e ) continue;
        const item = (await pack.getDocument(e._id)).items.find(i => i.system.identifier === "vine-attack"); if ( item ) return item.uuid; } return null;`);
    const pulled = await place(await lend(vine), { target: dummy.id, step: "attack", away: 5 });
    if ( pulled ) { said.push(`the vine's pulls: ${pulled.moves.length}`); ctx.expect(pulled.moves.length <= 1, `the vine: never pulled twice (${pulled.moves.length})`); }
    await back();
    const dog = await gm(`const pack = game.packs.get("dnd-monster-manual.actors"); const e = pack?.index.find(i => String(i.originalName ?? i.name).includes("Blink Dog")); if ( !e ) return null;
      const actor = await game.actors.importFromCompendium(pack, e._id, { "ownership.default": 3 }, { renderSheet: false });
      const [token] = await canvas.scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false, actorLink: false, disposition: 1, elevation: 0 })).toObject()]);
      return { actor: actor.id, token: token.id, item: token.actor.items.find(i => (i.type === "feat") && String(i.system.identifier ?? "").startsWith("teleport"))?.id ?? null };`, { x: start.x + (8 * g), y: start.y - (4 * g) });
    if ( dog?.actor ) actors.push(dog.actor);
    if ( !dog?.item ) ctx.log("        no Blink Dog in the installed books: not applicable");
    else {
      await pause(1500);
      const r = await use({ token: dog.token, item: dog.item, to: null, aimWait: 6000, click: at(11, -4) });
      if ( r ) {
        said.push(`the Blink Dog's Teleport: ${r.steps.join(" → ")}, BLFX's picker ${r.picker ? "armed" : "no"}, ${r.moves.length} move(s)`);
        ctx.expect(!jumps(r), `the Blink Dog: nothing waits for a jump of DAS · Core's (${jumps(r)})`);
        ctx.expect(r.moves.length <= 1, `the Blink Dog: never moved twice (${r.moves.length})`);
      }
    }
    for ( const line of said ) ctx.log(`    ${env.level} · ${line}`);
  }
};
