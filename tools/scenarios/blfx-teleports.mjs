/**
 * BLFX only animates (owner's decision of 2026-12-31): its macros that teleport no longer run, DAS · Core moves the token and this
 * module plays BLFX's images and sounds (data/blfx-guards.mjs). « Arène des refus », the Mage des refus, on the GM's client and on the
 * player's who owns it, with real key and pointer events (tools/lib/blfx-teleport-page.mjs):
 *  1. Misty Step given up with Escape, then a left click on the scene: the caster does not move, nothing is spent, no picker of BLFX
 *     is left armed, no arrival is played.
 *  2. Misty Step confirmed: one move, to the space clicked, and the blink is played twice (where it left, where it landed).
 *  3. Dimension Door, the same: given up (its slot is DAS · Core's affair: told, not judged), then confirmed.
 *  4. GM and player — Misty Step just given under a name nobody knows, used at once: guarded all the same, on the client that uses it.
 *  5. GM only, features lent to the Mage — the Balor's « Teleport », a rule DAS · Core declares: given up, no picker, no move. The Fey Steed's
 *     « Fey Step », a rule it reads in a creature's text only: on a character it has none, BLFX does it. On the creatures: blfx-creatures.
 *  6. GM only — Steel Wind Strike on two creatures: one attack for each, BLFX rolls none of its own.
 *  7. GM only — used « without DAS »: nobody moves the token, the departure plays at once, the arrival when it is moved by hand.
 *  8. GM only — Steel Wind Strike answered « stay », then another teleport (a homebrew one, no guard of its own): not the strike's dust.
 *  9. GM only — Dimension Door with a passenger: each moves once. Steel Wind Strike on five creatures, the arrival chosen.
 * A right click while the destination is asked (GM and player) arms nothing and moves nobody; whether it closes the aim is DAS · Core's
 * and Foundry's affair: told, not judged.
 * Played as on a world with BLFX's own defaults: « Custom Auto-Rec Updates » off, nothing in its custom Auto-Rec, and nothing written there.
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
      return { places: out, spells: foundry.utils.deepClone(canvas.scene.tokens.get(args.ids[0]).actor._source.system.spells ?? {}),
        custom: foundry.utils.deepClone(game.settings.get("${BLFX}", "blfxCustomAutoRecognition") ?? {}) };`, { ids: [mage.id, dummy.id, fighter.id] });
    const back = () => gm(`canvas.tokens._cancelMovementPlanning?.();
      for ( const [id, at] of Object.entries(args.places) ) await canvas.scene.tokens.get(id)?.update(at, { animate: false, teleport: true });
      const actor = canvas.scene.tokens.get(args.mage).actor;
      const held = [...(actor.concentration?.effects ?? [])]; for ( const e of held ) await actor.endConcentration(e);
      await actor.update({ "system.spells.spell2": { value: 3, override: 3 }, "system.spells.spell4": { value: 3, override: 3 }, "system.spells.spell5": { value: 2, override: 2 } }); return true;`,
    { places: home.places, mage: mage.id });
    const lent = [], extra = [];
    ctx.restore(async () => {
      await gm(`const actor = canvas.scene.tokens.get(args.mage).actor; const ids = args.items.filter(id => actor.items.has(id)); if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
        const more = args.extra.filter(id => canvas.scene.tokens.has(id)); if ( more.length ) await canvas.scene.deleteEmbeddedDocuments("Token", more);
        for ( const [id, at] of Object.entries(args.places) ) await canvas.scene.tokens.get(id)?.update(at, { animate: false, teleport: true });
        await actor.update({ "system.spells": args.spells }); return true;`, { mage: mage.id, items: lent, extra, places: home.places, spells: home.spells }).catch(err => ctx.log(`restore: ${err.message}`));
      if ( env.paused ) await gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`).catch(() => {});
      await gm(`const { BlfxMacroExecutor } = await import(foundry.utils.getRoute("modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js")); await BlfxMacroExecutor.setCustomAutoRecognition(args.custom); return true;`, { custom: home.custom }).catch(() => {});
      if ( env.updates ) await gm(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", true); return true;`).catch(() => {});
    });
    // A paused game refuses a player's teleportation.
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    for ( const [key, value] of [["automationLevel", "full"], ["reactionPrompts", "off"]] ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {}));
    }

    // BLFX's own defaults: its setting off, nothing filed. A client reads that list once: the player's is made to read it again, as a reload would.
    const RELOAD = `(await import(foundry.utils.getRoute("modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js"))).BlfxMacroExecutor.reloadCustomAutoRecognition(); return true;`;
    await gm(`await game.settings.set("${BLFX}", "blfxCustomAutoRecUpdates", false);
      await (await import(foundry.utils.getRoute("modules/${BLFX}/scripts/apps/BlfxMacroExecutor.js"))).BlfxMacroExecutor.setCustomAutoRecognition({}); return true;`);
    await pause(1000);
    await ctx.asPlayer(RELOAD, {});
    const WORLD = `return { filed: JSON.stringify(game.settings.get("${BLFX}", "blfxCustomAutoRecognition") ?? {}), updates: game.settings.get("${BLFX}", "blfxCustomAutoRecUpdates") };`;
    const bare = await gm(WORLD);
    if ( !ctx.expect((bare.filed === "{}") && !bare.updates, `BLFX's defaults: its setting off, nothing in its custom Auto-Rec (${bare.filed.slice(0, 80)}, ${bare.updates})`) ) return;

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
      for ( const [c, r] of [[2, 2], [3, 1], [2, -2], [3, -1], [-2, 2], [-2, -2], [4, 0], [0, 3], [0, -3], [-3, 0], [1, 3], [1, -3], [4, 2], [4, -2], [-4, 0]] ) {
        const p = { x: t.center.x + c * g, y: t.center.y + r * g };
        if ( !canvas.dimensions.sceneRect.contains(p.x, p.y) ) continue;
        if ( canvas.tokens.placeables.some(o => (o.id !== t.id) && (Math.abs(o.center.x - p.x) < g) && (Math.abs(o.center.y - p.y) < g)) ) continue;
        if ( CONFIG.Canvas.polygonBackends.move.testCollision(t.center, p, { type: "move", mode: "any" }) ) continue;
        out.push([c, r]);
      } return out;`, { id: mage.id });
    if ( !ctx.expect(free?.length >= 5, `five free spaces near the Mage (${JSON.stringify(free)})`) ) return;
    const to = at(...free[0]), stray = at(...free.at(-1));

    const count = (r, name) => (r.effects ?? []).filter(f => String(f ?? "").includes(name)).length;
    const leftover = [];
    const play = async (side, args, ms=90000) => {
      await back();
      await pause(500);
      const all = { scene: sceneId, token: mage.id, ...args };
      const r = await ((side === "GM") ? long(USE, all, ms) : ctx.asPlayer(USE, all)).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
      if ( r?.left?.length ) leftover.push(`${side}, ${r.activity}: ${r.left.join(", ")}`);
      if ( r?.error ) ctx.log(`        ${r.error}`);
      else ctx.log(`        ${r.user}, ${r.activity}: ${r.steps.join(" → ")} · use() ${r.returned ?? "pending"} · moves ${JSON.stringify(r.moves)} · BLFX's picker ${r.picker ? "ARMED" : "no"} · awaited ${r.awaited?.length ?? "-"} · played ${(r.effects ?? []).join(", ") || "nothing"} · cards ${r.cards.join(", ") || "none"}`);
      return r ?? { error: "no answer" };
    };

    /** The same, with the windows DAS · Core opens answered by this button (« stay », « move », a creature's id). */
    const answering = async (side, args, button) => {
      const seen = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      let going = true;
      const used = play(side, args, 140000).finally(() => { going = false; });
      while ( going ) {
        const open = await ctx.call("list-dialogs", { excludeIds: [...seen], waitMs: 1000, details: true }).catch(() => null);
        for ( const d of open?.windows ?? [] ) {
          seen.add(d.id);
          const has = (d.buttons ?? []).some(b => b.action === button);
          ctx.log(`        window « ${d.title} » [${(d.buttons ?? []).map(b => b.label ?? b.action).join(" / ")}]${has ? ` → ${button}` : ""}`);
          if ( has ) await ctx.call("answer-dialog", { id: d.id, button }).catch(() => {});
        }
        await pause(300);
      }
      return used;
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
          if ( !judged ) ctx.expect(!up.awaited?.length || (spent === 1), `${side} · ${name} given up: nothing left waiting, unless its card stays (${up.awaited?.length ?? 0})`);
          if ( !judged ) ctx.log(`        slot: ${up.slots[slot]} → ${up.slotsAfter[slot]} (DAS · Core's rule for a teleport that also deals damage: told, not judged)`);
        }
        if ( judged ) {
          ctx.log(`--- ${side} · ${name}, a right click while the destination is asked, then Escape and a left click`);
          const r = await play(side, { item, slot, to: null, right: stray, click: stray });
          ctx.log(`        ${r.steps?.find(s => s.startsWith("right click"))}`);
          ctx.expect(!r.error && !r.pickerRight && !r.picker && !r.moves.length && !count(r, image), `${side} · ${name}, right click: no picker armed, nobody moves, nothing plays (${r.moves?.length} move(s))`);
          ctx.expect((r.slots?.[slot] === r.slotsAfter?.[slot]) && !r.awaited?.length, `${side} · ${name}, right click then Escape: nothing spent, nothing left waiting (${r.slots?.[slot]} → ${r.slotsAfter?.[slot]}, ${r.awaited?.length})`);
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

    if ( wanted("name") ) for ( const [side, name] of [["GM", "Pas du brouillard (essai)"], ["player", "Bond dans la brume (essai)"]] ) {
      ctx.log(`--- ${side} · Misty Step just given as « ${name} », used at once`);
      const odd = await lend(PHB("phbsplMistyStep0"), { name });
      const r = await play(side, { item: odd, slot: "spell2", to: null, click: stray });
      ctx.expect(!r.error && !r.picker && !r.moves.length, `${side} · a new name: BLFX does not act (picker ${r.picker}, ${r.moves?.length} move(s))`);
      const done = await play(side, { item: odd, slot: "spell2", to, click: stray });
      ctx.expect((done.moves?.length === 1) && (count(done, BLINK) === 2), `${side} · a new name, confirmed: one move, both images (${done.moves?.length}, ${count(done, BLINK)})`);
    }

    if ( wanted("without") ) {
      ctx.log("--- GM · Misty Step « without DAS », then the token moved by hand");
      const r = await play("GM", { item: misty, slot: "spell2", vanilla: true, aim: false, wait: 3000, hand: { x: to.x - (g / 2), y: to.y - (g / 2) }, click: stray });
      ctx.expect(!r.error && !r.picker && (r.moves.length === 1) && (r.after2 === cell(to)), `without DAS: only the hand moves the token (${r.moves?.length} move(s), ${r.after2})`);
      ctx.expect(count(r, BLINK) === 2, `without DAS: the departure at once, the arrival where the hand put it (${count(r, BLINK)})`);
      ctx.expect(!r.awaited?.length, `without DAS: nothing left waiting (${r.awaited?.length})`);
    }

    if ( wanted("passenger") ) {
      ctx.log("--- GM · Dimension Door with the Guerrier, targeted beside the Mage");
      await back();
      const before = home.places[fighter.id];
      home.places[fighter.id] = { ...before, x: start.x, y: start.y - g };
      const r = await answering("GM", { item: door, slot: "spell4", to, click: stray, targets: [fighter.id], watch: [fighter.id], aimWait: 25000 }, fighter.id);
      home.places[fighter.id] = before;
      ctx.expect(!r.error && (r.moves.length === 1) && (r.others?.length === 1), `Dimension Door with a passenger: each moves once (${r.moves?.length}, ${(r.others ?? []).join(" | ") || "nobody"})`);
      ctx.expect((count(r, DOOR) === 2) && !r.picker, `Dimension Door with a passenger: two doors, no picker (${count(r, DOOR)})`);
      ctx.expect((r.slots?.spell4 - r.slotsAfter?.spell4) === 1, `Dimension Door with a passenger: one slot (${r.slots?.spell4} → ${r.slotsAfter?.spell4})`);
    }

    if ( wanted("feature") ) for ( const [label, pack, creature, identifier, ruled] of [["the Balor's Teleport", "dnd-monster-manual.actors", "Balor", "teleport", true], ["the Fey Steed's Fey Step", "dnd-players-handbook.actors", "Fey Steed", "fey-step", false]] ) {
      ctx.log(`--- GM · ${label}`);
      const uuid = await gm(`const pack = game.packs.get(args.pack); const e = pack?.index.find(i => i.name === args.creature || i.originalName === args.creature);
        return e ? (await pack.getDocument(e._id)).items.find(i => i.system.identifier === args.identifier)?.uuid ?? null : null;`, { pack, creature, identifier });
      const id = uuid ? await lend(uuid) : null;
      if ( !id ) { ctx.log(`        not found in ${pack}: not applicable`); continue; }
      await pause(3000);
      const rule = await gm(`const i = canvas.scene.tokens.get(args.t).actor.items.get(args.i); return game.modules.get("dnd5e-combat").api.content.of(i)?.entry?.teleport ?? null;`, { t: mage.id, i: id });
      const r = await play("GM", { item: id, to: null, aim: !!rule, click: stray });
      ctx.log(`        DAS · Core's rule for its destination: ${JSON.stringify(rule)}`);
      ctx.expect(!!rule === ruled, `${label}, on a character: DAS · Core ${ruled ? "has" : "has not"} a rule for its destination`);
      if ( rule ) ctx.expect(!r.error && !r.picker && !r.moves.length, `${label}: BLFX does not act (picker ${r.picker}, ${r.moves?.length} move(s))`);
      // No rule in DAS · Core for this item: BLFX's own macro does it, as before (owner's decision of 2026-12-31).
      else ctx.expect(!r.error && !r.awaited?.length && (r.picker || (r.moves?.length === 1)), `${label}: not aimed by DAS · Core, BLFX's own picker opens, nothing waits here (picker ${r.picker}, ${r.moves?.length} move(s), ${r.awaited?.length})`);
    }

    if ( wanted("steel") ) {
      const steel = await lend(PHB("phbsplSteelWindS"));
      const SLASH = "blfx.spell.impact.damage.slashing.", DUST = "explosion3.dust.smoke.puff";
      const attacks = r => (r.cards ?? []).filter(t => t === "attack").length;
      if ( !steel ) ctx.log("        Steel Wind Strike not found: not applicable");
      else {
        ctx.log("--- GM · Steel Wind Strike on two creatures, « stay »");
        const r = await answering("GM", { item: steel, slot: "spell5", aim: false, wait: 20000, targets: [dummy.id, fighter.id], click: stray }, "stay");
        ctx.expect(!r.error && (attacks(r) === 2), `Steel Wind Strike on two creatures: two attack rolls (${attacks(r)})`);
        ctx.expect(!r.error && !r.moves.length && !r.picker, `Steel Wind Strike: BLFX moves nobody (${r.moves?.length} move(s))`);
        ctx.expect(count(r, SLASH) === 2, `Steel Wind Strike: one slash on each creature (${count(r, SLASH)})`);

        ctx.log("--- GM · then a teleport of another item, that BLFX does not know");
        const other = await lend(PHB("phbsplMistyStep0"), { name: "Saut sans image (essai)", type: "spell", "system.identifier": "saut-sans-image-essai" });
        const jump = await play("GM", { item: other, slot: "spell2", to, click: null });
        ctx.expect((jump.moves?.length === 1) && !count(jump, DUST), `another teleport after « stay »: it moves, without the strike's dust (${jump.moves?.length} move(s), ${count(jump, DUST)})`);
        ctx.expect(!jump.awaited?.length, `another teleport after « stay »: nothing left waiting (${jump.awaited?.length})`);

        ctx.log("--- GM · Steel Wind Strike on five creatures, the arrival chosen beside one");
        await back();
        extra.push(...(await gm(`const src = canvas.scene.tokens.get(args.dummy).toObject(); delete src._id; const g = canvas.grid.size;
          return (await canvas.scene.createEmbeddedDocuments("Token", args.cells.map((c, i) => ({ ...src, name: "Mannequin " + (i + 2), x: args.start.x + c[0] * g, y: args.start.y + c[1] * g })))).map(d => d.id);`,
        { dummy: dummy.id, cells: free.slice(1, 5), start }) ?? []));
        await pause(1500);
        const near = await gm(`const t = canvas.tokens.get(args.id); const g = canvas.grid.size;
          for ( const [c, r] of [[1, 0], [0, 1], [1, 1], [0, -1], [1, -1], [-1, 0], [-1, 1], [-1, -1]] ) {
            const p = { x: t.center.x + c * g, y: t.center.y + r * g };
            if ( canvas.dimensions.sceneRect.contains(p.x, p.y) && !canvas.tokens.placeables.some(o => (Math.abs(o.center.x - p.x) < g) && (Math.abs(o.center.y - p.y) < g))
              && !CONFIG.Canvas.polygonBackends.move.testCollision(t.center, p, { type: "move", mode: "any" }) ) return p;
          } return null;`, { id: extra[0] });
        if ( ctx.expect((extra.length === 4) && !!near, `five creatures, a free space beside one (${extra.length + 1}, ${JSON.stringify(near)})`) ) {
          const five = await answering("GM", { item: steel, slot: "spell5", aimWait: 60000, targets: [dummy.id, ...extra], to: near, click: stray }, "move");
          ctx.expect(!five.error && (attacks(five) === 5) && (count(five, SLASH) === 5), `five creatures: five attacks, five slashes (${attacks(five)}, ${count(five, SLASH)})`);
          ctx.expect((five.moves?.length === 1) && (five.after2 === cell(near)) && (count(five, DUST) === 2), `the arrival chosen: one move, there, the dust at both ends (${five.moves?.length}, ${five.after2} for ${cell(near)}, ${count(five, DUST)})`);
          ctx.expect(!five.picker && !five.awaited?.length && ((five.slots?.spell5 - five.slotsAfter?.spell5) === 1), `no picker, nothing waiting, one slot (${five.slots?.spell5} → ${five.slotsAfter?.spell5})`);
        }
      }
    }
    const end = await gm(WORLD);
    ctx.expect((end.filed === "{}") && !end.updates, `nothing was written in BLFX's settings (${end.filed.slice(0, 120)})`);
    await back();
    ctx.expect(!leftover.length, `no window left open after a use (${leftover.join(" | ") || "none"})`);
  }
};
