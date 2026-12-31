/**
 * BLFX only animates (owner's decision of 2026-12-31): its macros that teleport no longer run, DAS · Core moves the token and this
 * module plays BLFX's images and sounds (data/blfx-guards.mjs). « Arène des refus », the Mage des refus, on the GM's client and on the
 * player's who owns it, with real key and pointer events (tools/lib/blfx-teleport-page.mjs):
 *  1. Misty Step given up with Escape, then a left click on the scene: the caster does not move, nothing is spent, no picker of BLFX
 *     is left armed, no arrival is played.
 *  2. Misty Step confirmed: one move, to the space clicked, and the blink is played twice (where it left, where it landed).
 *  3. Dimension Door, the same: given up (its slot is DAS · Core's affair: told, not judged), then confirmed.
 *  4. GM only — a copy of Misty Step under a name nobody filed, given after the synchronization: guarded all the same.
 *  5. GM only — the monsters' « Teleport » and the Fey Steed's « Fey Step »: no picker, no move by BLFX; what DAS · Core does with
 *     each is told.
 *  6. GM only — Steel Wind Strike on two creatures: one attack for each, BLFX rolls none of its own.
 * BLFX's « Custom Auto-Rec Updates » is switched on for the scenario; the Auto-Rec is filed by a forced synchronization.
 * Run on the bench: `npm run banc:passe -- "<this repository>/tools/scenarios/blfx-teleports.mjs"`.
 */
import { USE } from "../lib/blfx-teleport-page.mjs";

const BLFX = "boss-loot-assets-premium";
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const BLINK = "blfx.spell.cast.blink.1.gravity.";
const DOOR = "blfx.spell.misc.portal.3.dimension_door.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const only = (process.env.PART ?? "").toLowerCase();
const wanted = name => !only || only.split(",").some(p => name.includes(p));

export default {
  name: "BLFX only animates: a teleport given up moves nobody, confirmed it moves once, with BLFX's images (GM and player)",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result;
    /** Started in the GM's page, then read call after call: one connector call lasts 30 seconds at most. */
    const long = async (code, args={}, ms=90000) => {
      await gm(`globalThis.__blfxProbe = null; (async () => { ${code} })().then(r => { globalThis.__blfxProbe = { r }; }, e => { globalThis.__blfxProbe = { r: { error: String(e?.stack ?? e).slice(0, 400) } }; }); return true;`, args);
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(1000) ) {
        const done = await gm("return globalThis.__blfxProbe;").catch(() => null);
        if ( done ) return done.r;
      }
      return { error: `no answer in ${ms / 1000} s` };
    };

    const env = await gm(`return { blfx: game.modules.get("${BLFX}")?.active ? game.modules.get("${BLFX}").version : null, sequencer: !!game.modules.get("sequencer")?.active,
      anim: game.modules.get("darsh-animations")?.active ?? false, guards: !!game.modules.get("darsh-animations")?.api?.playGuarded,
      updates: game.settings.get("${BLFX}", "blfxCustomAutoRecUpdates"), paused: game.paused };`).catch(() => null);
    if ( !env?.blfx || !env.anim || !env.sequencer ) { ctx.log("BLFX, Sequencer or darsh-animations inactive: not applicable"); return; }
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Mage des refus", "Mannequin des refus", "Guerrier des refus"];
    if ( names.some(n => !tokens.some(t => t.name === n)) ) { ctx.log("a creature of the arena is missing: not applicable"); return; }
    const [mage, dummy, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    ctx.log(`BLFX ${env.blfx}, Custom Auto-Rec Updates ${env.updates}, guards ${env.guards ? "present" : "ABSENT (module before the change)"}`);

    const home = await gm(`const out = {}; for ( const id of args.ids ) { const t = canvas.scene.tokens.get(id); out[id] = { x: t.x, y: t.y, elevation: t.elevation }; }
      return { places: out, spells: foundry.utils.deepClone(canvas.scene.tokens.get(args.ids[0]).actor._source.system.spells ?? {}) };`, { ids: [mage.id, dummy.id, fighter.id] });
    const back = () => gm(`canvas.tokens._cancelMovementPlanning?.();
      for ( const [id, at] of Object.entries(args.places) ) await canvas.scene.tokens.get(id)?.update(at, { animate: false, teleport: true });
      const actor = canvas.scene.tokens.get(args.mage).actor;
      const held = [...(actor.concentration?.effects ?? [])]; for ( const e of held ) await actor.endConcentration(e);
      await actor.update({ "system.spells.spell2": { value: 3, override: 3 }, "system.spells.spell4": { value: 3, override: 3 }, "system.spells.spell5": { value: 2, override: 2 } }); return true;`,
    { places: home.places, mage: mage.id });
    const lent = [];
    ctx.restore(async () => {
      await gm(`const actor = canvas.scene.tokens.get(args.mage).actor; const ids = args.items.filter(id => actor.items.has(id)); if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
        for ( const [id, at] of Object.entries(args.places) ) await canvas.scene.tokens.get(id)?.update(at, { animate: false, teleport: true });
        await actor.update({ "system.spells": args.spells }); return true;`, { mage: mage.id, items: lent, places: home.places, spells: home.spells }).catch(err => ctx.log(`restore: ${err.message}`));
      if ( env.paused ) await gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`).catch(() => {});
      if ( !env.updates ) await gm(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", false); return true;`).catch(() => {});
    });
    // A paused game refuses a player's teleportation.
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    if ( !env.updates ) await gm(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", true); return true;`);
    for ( const [key, value] of [["automationLevel", "full"], ["reactionPrompts", "off"]] ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {}));
    }

    const report = await long(`return await game.modules.get("darsh-animations").api.sync({ force: true });`);
    if ( !ctx.expect(!!report?.imported, `BLFX's custom Auto-Rec filed (${JSON.stringify(report).slice(0, 260)})`) ) return;
    await pause(1000);

    const lend = async (uuid, changes={}) => {
      const id = await gm(`const actor = canvas.scene.tokens.get(args.token).actor; const doc = await fromUuid(args.uuid); if ( !doc ) return null;
        const data = doc.pack ? game.items.fromCompendium(doc, { keepId: false }) : doc.toObject(); foundry.utils.mergeObject(data, args.changes);
        if ( data.type === "spell" ) data.system.prepared = 1;
        const [item] = await actor.createEmbeddedDocuments("Item", [data]); return item.id;`, { token: mage.id, uuid, changes });
      if ( id ) lent.push(id);
      return id;
    };
    const g = await ctx.gridSize();
    const start = home.places[mage.id];
    const at = (cols, rows) => ({ x: start.x + (g / 2) + (cols * g), y: start.y + (g / 2) + (rows * g) });
    const cell = p => `${p.x - (g / 2)},${p.y - (g / 2)}`;
    // Free spaces near the Mage, within 30 ft and in sight: asked to the scene, the arena may change.
    const free = await gm(`const t = canvas.tokens.get(args.id); const g = canvas.grid.size; const out = [];
      for ( const [c, r] of [[2, 2], [3, 1], [2, -2], [3, -1], [-2, 2], [-2, -2], [4, 0], [0, 3], [0, -3], [-3, 0], [1, 3], [1, -3]] ) {
        const p = { x: t.center.x + c * g, y: t.center.y + r * g };
        if ( !canvas.dimensions.sceneRect.contains(p.x, p.y) ) continue;
        if ( canvas.tokens.placeables.some(o => (o.id !== t.id) && (Math.abs(o.center.x - p.x) < g) && (Math.abs(o.center.y - p.y) < g)) ) continue;
        if ( CONFIG.Canvas.polygonBackends.move.testCollision(t.center, p, { type: "move", mode: "any" }) ) continue;
        out.push([c, r]);
      } return out;`, { id: mage.id });
    if ( !ctx.expect(free?.length >= 2, `two free spaces near the Mage (${JSON.stringify(free)})`) ) return;
    const to = at(...free[0]), stray = at(...free.at(-1));

    const count = (r, name) => (r.effects ?? []).filter(f => String(f ?? "").includes(name)).length;
    const play = async (side, args) => {
      await back();
      await pause(500);
      const all = { scene: sceneId, token: mage.id, ...args };
      const r = await ((side === "GM") ? long(USE, all) : ctx.asPlayer(USE, all)).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
      if ( r?.error ) ctx.log(`        ${r.error}`);
      else ctx.log(`        ${r.user}, ${r.activity}: ${r.steps.join(" → ")} · use() ${r.returned ?? "pending"} · moves ${JSON.stringify(r.moves)} · BLFX's picker ${r.picker ? "ARMED" : "no"} · awaited ${r.awaited?.length ?? "-"} · played ${(r.effects ?? []).join(", ") || "nothing"} · cards ${r.cards.join(", ") || "none"}`);
      return r ?? { error: "no answer" };
    };

    const misty = await lend(PHB("phbsplMistyStep0"));
    const door = await lend(PHB("phbsplDimensionD"));
    ctx.expect(!!misty && !!door, `Misty Step and Dimension Door lent to the Mage (${misty}, ${door})`);

    for ( const side of ["GM", "player"] ) {
      for ( const [name, item, slot, image, judged] of [["Misty Step", misty, "spell2", BLINK, true], ["Dimension Door", door, "spell4", DOOR, false]] ) {
        if ( !item || !wanted(`${side} ${name}`.toLowerCase()) ) continue;
        ctx.log(`--- ${side} · ${name}, given up with Escape, then a left click on the scene`);
        const up = await play(side, { item, slot, to: null, click: stray });
        if ( ctx.expect(!up.error && up.steps.includes("destination asked"), `${side} · ${name}: DAS · Core asks for the destination`) ) {
          ctx.expect(!up.moves.length && (up.after2 === up.from), `${side} · ${name} given up, then a click: the caster does not move (${up.from} → ${up.after2})`);
          ctx.expect(!up.picker, `${side} · ${name} given up: no picker of BLFX left armed`);
          ctx.expect(!count(up, image), `${side} · ${name} given up: no departure nor arrival played (${count(up, image)})`);
          const spent = up.slots[slot] - up.slotsAfter[slot];
          if ( judged ) ctx.expect(spent === 0, `${side} · ${name} given up: nothing spent (${up.slots[slot]} → ${up.slotsAfter[slot]})`);
          else ctx.log(`        slot: ${up.slots[slot]} → ${up.slotsAfter[slot]} (DAS · Core's rule for a teleport that also deals damage: told, not judged)`);
        }
        ctx.log(`--- ${side} · ${name}, confirmed, then a left click on the scene`);
        const done = await play(side, { item, slot, to, click: stray });
        if ( ctx.expect(!done.error && done.steps.includes("destination clicked"), `${side} · ${name}: the destination is clicked`) ) {
          ctx.expect((done.moves.length === 1) && (done.moves[0].action === "blink") && (done.after2 === cell(to)), `${side} · ${name} confirmed: one arrival, on the space clicked (${done.after2}, expected ${cell(to)}; ${done.moves.length} move(s))`);
          ctx.expect(count(done, image) === 2, `${side} · ${name} confirmed: BLFX's image where it left and where it landed (${count(done, image)})`);
          ctx.expect((done.slots[slot] - done.slotsAfter[slot]) === 1, `${side} · ${name} confirmed: one slot spent (${done.slots[slot]} → ${done.slotsAfter[slot]})`);
        }
      }
    }

    if ( wanted("name") ) {
      ctx.log("--- GM · Misty Step under a name nobody filed, given after the synchronization");
      const odd = await lend(PHB("phbsplMistyStep0"), { name: "Pas du brouillard (essai)" });
      await pause(4000);
      const r = await play("GM", { item: odd, slot: "spell2", to: null, click: stray });
      ctx.expect(!r.error && !r.picker && !r.moves.length, `a new name: BLFX does not act either (picker ${r.picker}, ${r.moves?.length} move(s))`);
    }

    if ( wanted("feature") ) for ( const [label, pack, creature, identifier] of [["the Balor's Teleport", "dnd-monster-manual.actors", "Balor", "teleport"], ["the Fey Steed's Fey Step", "dnd-players-handbook.actors", "Fey Steed", "fey-step"]] ) {
      ctx.log(`--- GM · ${label}`);
      const uuid = await gm(`const pack = game.packs.get(args.pack); const e = pack?.index.find(i => i.name === args.creature || i.originalName === args.creature);
        return e ? (await pack.getDocument(e._id)).items.find(i => i.system.identifier === args.identifier)?.uuid ?? null : null;`, { pack, creature, identifier });
      const id = uuid ? await lend(uuid) : null;
      if ( !id ) { ctx.log(`        not found in ${pack}: not applicable`); continue; }
      await pause(3000);
      const rule = await gm(`const i = canvas.scene.tokens.get(args.t).actor.items.get(args.i); return game.modules.get("dnd5e-combat").api.content.of(i)?.entry?.teleport ?? null;`, { t: mage.id, i: id });
      const r = await play("GM", { item: id, to: null, aim: !!rule, click: stray });
      ctx.log(`        DAS · Core's rule for its destination: ${JSON.stringify(rule)}`);
      ctx.expect(!r.error && !r.picker && !r.moves.length, `${label}: BLFX does not act (picker ${r.picker}, ${r.moves?.length} move(s))`);
      if ( !rule ) ctx.expect((r.effects ?? []).length > 0, `${label}: not aimed by DAS · Core, its departure is played at once`);
    }

    if ( wanted("steel") ) {
      ctx.log("--- GM · Steel Wind Strike on two creatures");
      const steel = await lend(PHB("phbsplSteelWindS"));
      if ( !steel ) ctx.log("        Steel Wind Strike not found: not applicable");
      else {
        const seen = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
        let going = true;
        const used = play("GM", { item: steel, slot: "spell5", aim: false, wait: 20000, targets: [dummy.id, fighter.id], click: stray }).finally(() => { going = false; });
        while ( going ) {
          const open = await ctx.call("list-dialogs", { excludeIds: [...seen], waitMs: 1000, details: true }).catch(() => null);
          for ( const d of open?.windows ?? [] ) {
            seen.add(d.id);
            const stay = (d.buttons ?? []).find(b => b.action === "stay");
            ctx.log(`        window « ${d.title} » [${(d.buttons ?? []).map(b => b.label ?? b.action).join(" / ")}]${stay ? " → stay" : ""}`);
            if ( stay ) await ctx.call("answer-dialog", { id: d.id, button: "stay" }).catch(() => {});
          }
          await pause(300);
        }
        const r = await used;
        const attacks = (r.cards ?? []).filter(t => t === "attack").length;
        ctx.expect(!r.error && (attacks === 2), `Steel Wind Strike on two creatures: two attack rolls (${attacks})`);
        ctx.expect(!r.error && !r.moves.length && !r.picker, `Steel Wind Strike: BLFX moves nobody (${r.moves?.length} move(s))`);
        ctx.expect(count(r, "blfx.spell.impact.damage.slashing.") === 2, `Steel Wind Strike: one slash on each creature (${count(r, "blfx.spell.impact.damage.slashing.")})`);
      }
    }
    await back();
  }
};
