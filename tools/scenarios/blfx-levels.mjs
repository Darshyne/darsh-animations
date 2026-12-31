/**
 * BLFX beside DAS · Core below the Full level (`--niveau assisted`, `--niveau essentials`): the Core's rules of each item are closed there,
 * so BLFX does the mechanic as before this module's guards (owner's decision of 2026-12-31), once, and nothing waits here for a jump of the
 * Core's. « Arène des refus », GM, then a player for three of them. At Full: not applicable (blfx-teleports, blfx-mechanics, blfx-creatures).
 *
 * Made to be played twice, with this module and with the version before the guards: every check but those marked « guards » must hold
 * on both, and the lines « = » must be the same.
 *  1. Teleports the Core only aims at Full (Player's Handbook: Misty Step, Dimension Door; Blink Dog, Fey Spirit): BLFX's picker, one move.
 *  2. Guards: a native « teleport » activity (Misty Step of the SRD 5.2), which the Core aims at every level: one move, no picker of BLFX's.
 *  3. Steel Wind Strike: BLFX's slash, then its picker.
 *  4. Thunderwave, Thunderous Smite, Gust of Wind, the vine: BLFX moves the creature, once.
 *  5. Shining Smite, Fire Shield, Fount of Moonlight: BLFX writes the token's light. Fly, Gaseous Form: it switches the token to flying.
 *  6. Warding Bond: its card. Mirror Image: a high die removes a duplicate. Demonic and Diabolical Restoration: the token is hidden.
 *  7. Guards: BLFX's deletion of areas, « None » while the Core resolves the actions (Assisted), BLFX's own default at Essentials.
 * Run on the bench: `npm run banc:passe -- --niveau assisted "<this repository>/tools/scenarios/blfx-levels.mjs"`, then `essentials`.
 */
import { PLACE } from "../lib/blfx-effect-page.mjs";
import { USE } from "../lib/blfx-teleport-page.mjs";

const BLFX = "boss-loot-assets-premium", CORE = "dnd5e-combat";
const MM = "dnd-monster-manual.actors", PHB = "dnd-players-handbook.actors";
const WARM = "YbUr13GTnMrootmf";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "BLFX below the Full level: it does the mechanic as before, once, and nothing is left waiting (GM and player)",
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
    const env = await gm(`return { blfx: !!game.modules.get("${BLFX}")?.active, sequencer: !!game.modules.get("sequencer")?.active, anim: !!game.modules.get("darsh-animations")?.active,
      guards: !!game.modules.get("darsh-animations")?.api?.playGuarded, level: game.modules.get("${CORE}")?.active ? game.modules.get("${CORE}").api.level() : null, paused: game.paused };`).catch(() => null);
    if ( !env?.blfx || !env.sequencer || !env.anim || !env.level ) { ctx.log(`BLFX, Sequencer, DAS · Core or DAS · Animations is not there: not applicable (${JSON.stringify(env)})`); return; }
    if ( !["assisted", "essentials"].includes(env.level) ) { ctx.log(`level « ${env.level} »: not applicable, this scenario is for the levels below Full`); return; }
    ctx.log(`DAS · Core's level: ${env.level}; this module's guards: ${env.guards ? "there" : "NOT there (the version before them)"}`);
    const { tokens, sceneId } = await ctx.scene();
    const names = ["Mage des refus", "Mannequin des refus"];
    if ( names.some(n => !tokens.some(t => t.name === n)) ) { ctx.log("a creature of the arena is missing: not applicable"); return; }
    const [mage, dummy] = await Promise.all(names.map(n => ctx.token(n)));
    const g = await ctx.gridSize();
    const ids = [mage.id, dummy.id];
    const home = await gm(`return Object.fromEntries(args.ids.map(id => { const t = canvas.scene.tokens.get(id); return [id, { x: t._source.x, y: t._source.y, light: t.toObject().light, movementAction: t._source.movementAction }]; }));`, { ids });
    const worn = await gm(`return Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)]));`, { ids });
    const spells = await gm(`return foundry.utils.deepClone(canvas.scene.tokens.get(args.mage).actor._source.system.spells ?? {});`, { mage: mage.id });
    const start = home[mage.id];
    const at = (cols, rows) => ({ x: start.x + ((cols + 0.5) * g), y: start.y + ((rows + 0.5) * g) });
    const corner = (cols, rows) => `${start.x + (cols * g)},${start.y + (rows * g)}`;
    /** Everyone in place, with the effects they had; `away`: the Mannequin so many cells to the right of the Mage. */
    const back = (away=0) => gm(`for ( const [id, at] of Object.entries(args.home) ) {
        const token = canvas.scene.tokens.get(id); if ( !token ) continue;
        const more = token.actor.effects.filter(e => !args.worn[id].includes(e.id)).map(e => e.id);
        if ( more.length ) await token.actor.deleteEmbeddedDocuments("ActiveEffect", more);
        const moved = args.away && (id === args.dummy);
        await token.update({ ...at, x: moved ? args.home[args.mage].x + (args.away * canvas.grid.size) : at.x, y: moved ? args.home[args.mage].y : at.y }, { animate: false, teleport: true });
      } await Sequencer.EffectManager.endAllEffects(); return true;`, { home, worn, away, dummy: dummy.id, mage: mage.id });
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
    await gm(`await canvas.scene.tokens.get(args.mage).actor.update({ "system.spells.spell2": { value: 6, override: 6 }, "system.spells.spell4": { value: 3, override: 3 } }); return true;`, { mage: mage.id });

    const lend = async uuid => {
      const id = uuid ? await gm(`const doc = await fromUuid(args.uuid); if ( !doc ) return null; const data = doc.isEmbedded ? doc.toObject() : game.items.fromCompendium(doc, { keepId: false });
        if ( data.type === "spell" ) data.system.prepared = 1;
        const [item] = await canvas.scene.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [data]); return item.id;`, { token: mage.id, uuid }) : null;
      if ( id ) lent.push(id);
      return id;
    };
    const find = (identifier, packs=["dnd-players-handbook.spells", "dnd5e.spells24"]) => gm(`for ( const name of args.packs ) { const pack = game.packs.get(name); if ( !pack ) continue;
        const e = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === args.identifier); if ( e ) return e.uuid; } return null;`, { identifier, packs });
    const count = (r, name) => (r.effects ?? []).filter(f => String(f ?? "").includes(name)).length;
    /** One line per case, the same on both versions of the module. */
    const same = (label, told) => ctx.log(`= ${label}: ${told}`);
    const run = async (side, code, args) => (side === "GM") ? long(code, { scene: sceneId, ...args })
      : ctx.asPlayer(code, { scene: sceneId, ...args }).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
    /** `null` and one failed check when it did not play; `undefined` when the item is not in the installed books. */
    const act = async (side, label, code, args) => {
      if ( !args.item ) { ctx.log(`${label}: not in the installed books, not applicable`); return undefined; }
      ctx.log(`--- ${side} · ${label}`);
      const r = await run(side, code, args);
      if ( r && !r.error ) {
        ctx.log(`        ${(r.steps ?? []).join(" → ")} moves ${JSON.stringify(r.moves)} · picker ${r.picker} · waiting ${JSON.stringify(r.awaited)} · light ${(r.light ?? []).join(" → ")} · mode ${r.mode} · cards ${(r.cards ?? []).join(" | ")} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
        ctx.expect(!r.awaited?.length, `${side} · ${label}: nothing waits here for a jump (${r.awaited?.length ?? "no guards"})`);
        return r;
      }
      ctx.expect(false, `${side} · ${label}: played (${r?.error ?? "no answer"})`);
      return null;
    };

    const teleport = async (side, label, args, goal) => {
      const r = await act(side, label, USE, { aimWait: 5000, ...args });
      if ( !r ) return r;
      same(`${side} · ${label}`, `${r.steps.includes("destination asked") ? "asked by the Core" : "not asked by the Core"}, ${r.moves.length} move(s), ends ${r.after2}`);
      ctx.expect(!r.steps.includes("destination asked") && (r.moves.length === 1) && (r.after1 === goal), `${side} · ${label}: BLFX's picker moves the token, once, where it was clicked (${r.moves.length}, ${r.after1} for ${goal})`);
      return r;
    };
    const misty = await lend(await find("misty-step")), door = await lend(await find("dimension-door")), native = await lend(await find("misty-step", ["dnd5e.spells24"]));
    for ( const side of ["GM", "player"] ) {
      await back();
      await teleport(side, "Misty Step (Player's Handbook)", { token: mage.id, item: misty, slot: "spell2", to: at(3, 1) }, corner(3, 1));
    }
    await back();
    await teleport("GM", "Dimension Door (Player's Handbook)", { token: mage.id, item: door, slot: "spell4", to: at(3, 1) }, corner(3, 1));
    await back();
    const n = await act("GM", "Misty Step (SRD 5.2, a native teleport activity)", USE, { token: mage.id, item: native, slot: "spell2", to: at(3, 1), aimWait: 8000, click: at(4, -2) });
    if ( n ) {
      ctx.log(`        asked by the Core: ${n.steps.includes("destination asked")}, ${n.moves.length} move(s), BLFX's picker ${n.picker}`);
      if ( env.guards ) ctx.expect(n.steps.includes("destination asked") && (n.moves.length === 1) && !n.picker && (n.effects ?? []).length, `GM · native Misty Step: aimed by the Core at this level, one move with its images, no picker of BLFX's (${n.moves.length}, ${n.picker}, ${(n.effects ?? []).length} image(s))`);
    }

    /** A creature of a book on the scene: `{ actor, token, item, activities }`. */
    const bring = async (pack, wanted, identifier) => {
      const c = await gm(`const pack = game.packs.get(args.pack); let doc = null;
        for ( const name of pack ? args.wanted : [] ) { const e = pack.index.find(i => String(i.originalName ?? i.name).includes(name) || (i._id === name)); if ( !e ) continue;
          const found = await pack.getDocument(e._id); if ( found.items.some(i => (i.type === "feat") && String(i.system.identifier ?? "").startsWith(args.identifier)) ) { doc = found; break; } }
        if ( !doc ) return null;
        const actor = await game.actors.importFromCompendium(pack, doc.id, { "ownership.default": 3 }, { renderSheet: false });
        const [token] = await canvas.scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false, actorLink: false, disposition: 1, elevation: 0 })).toObject()]);
        const item = token.actor.items.find(i => (i.type === "feat") && String(i.system.identifier ?? "").startsWith(args.identifier));
        if ( !item.system.activities.size ) await item.createActivity("utility", {}, { renderSheet: false });
        return { actor: actor.id, token: token.id, name: token.name, item: item.id };`, { pack, wanted, identifier, x: start.x + (8 * g), y: start.y - (4 * g) });
      if ( c?.actor ) actors.push(c.actor);
      await pause(1500);
      return c;
    };
    for ( const [label, pack, wanted, identifier] of [["Blink Dog", MM, ["Blink Dog"], "teleport"], ["Fey Spirit", PHB, ["phbmobFeySpirit0"], "fey-step"]] ) {
      const c = await bring(pack, wanted, identifier);
      await teleport("GM", label, { token: c?.token, item: c?.item, to: at(5, -4) }, corner(5, -4));
      await clear();
    }
    for ( const [label, wanted, identifier] of [["Demonic Restoration", ["Barlgura", "Vrock", "Hezrou"], "demonic-restoration"], ["Diabolical Restoration", ["Barbed Devil", "Bone Devil", "Horned Devil"], "diabolical-restoration"]] ) {
      const c = await bring(MM, wanted, identifier);
      const r = await act("GM", label, USE, { token: c?.token, item: c?.item, aim: false, wait: 5000 });
      if ( r ) {
        const hidden = await gm(`return canvas.scene.tokens.get(args.t).hidden;`, { t: c.token });
        same(label, `hidden ${hidden}`);
        ctx.expect(hidden === true, `${label}: BLFX hides the token (${hidden})`);
      }
      await clear();
    }

    const place = async (side, label, args, away=0) => { await back(away); await pause(400); return act(side, label, PLACE, { token: mage.id, ...args }); };
    const strike = await place("GM", "Steel Wind Strike, an attack that hits", { item: await lend(await find("steel-wind-strike")), target: dummy.id, step: "attack" }, 3);
    if ( strike ) {
      same("Steel Wind Strike", `${(strike.effects ?? []).join(", ")}, picker ${strike.picker}`);
      ctx.expect(count(strike, "impact.damage.slashing.") >= 1, `Steel Wind Strike: BLFX's slash (${count(strike, "impact.damage.slashing.")})`);
      ctx.expect(strike.picker, `Steel Wind Strike: BLFX's own picker opens (${strike.picker})`);
    }
    for ( const id of ["thunderwave", "thunderous-smite", "gust-of-wind", "thorn-whip"] ) {
      const r = await place("GM", id, { item: await lend(await find(id)), target: dummy.id, step: "effect" }, (id === "thorn-whip") ? 5 : 0);
      if ( !r ) continue;
      same(id, `${r.from} → ${r.to}, ${r.moves.length} move(s)`);
      // Thorn Whip: BLFX pulls from the effect of its own copy of the spell only; told, not checked.
      if ( id !== "thorn-whip" ) ctx.expect((r.moves.length === 1) && (r.to !== r.from), `${id}: BLFX moves the creature, once (${r.from} → ${r.to}, ${r.moves.length} move(s))`);
    }
    const vine = await gm(`for ( const pack of game.packs.filter(p => (p.documentName === "Actor") && p.collection.startsWith("dnd")) ) {
        const e = pack.index.find(i => /grasping vine|liane/i.test((i.originalName ?? "") + " " + i.name)); if ( !e ) continue;
        const item = (await pack.getDocument(e._id)).items.find(i => i.system.identifier === "vine-attack"); if ( item ) return item.uuid; } return null;`);
    const pulled = await place("GM", "the vine's attack", { item: await lend(vine), target: dummy.id, step: "attack" }, 5);
    if ( pulled ) { same("the vine", `${pulled.moves.length} move(s), ends ${pulled.to}`); ctx.expect(pulled.moves.length === 1, `the vine: BLFX pulls the creature, once (${pulled.moves.length})`); }

    const smite = await lend(await find("shining-smite")), shield = await lend(await find("fire-shield")), fount = await lend(await find("fount-of-moonlight"));
    for ( const [side, label, args] of [["GM", "Shining Smite", { item: smite, target: dummy.id }], ["GM", "Fire Shield", { item: shield, target: mage.id, effectId: WARM }],
      ["player", "Fire Shield", { item: shield, target: mage.id, effectId: WARM }], ["GM", "Fount of Moonlight", { item: fount, target: mage.id }]] ) {
      const r = await place(side, label, { step: "effect", ...args });
      if ( !r ) continue;
      same(`${side} · ${label}`, r.light.join(" → "));
      ctx.expect((r.light[1] !== r.light[0]) && (r.light.at(-1) === r.light[0]), `${side} · ${label}: BLFX writes the token's light, and puts it back at the end (${r.light.join(" → ")})`);
    }
    for ( const id of ["fly", "gaseous-form"] ) {
      const r = await place("GM", id, { item: await lend(await find(id)), target: mage.id, step: "effect" });
      if ( r ) { same(id, `mode ${r.mode}`); ctx.expect(r.mode === "fly", `${id}: BLFX switches the token to flying (${r.mode})`); }
    }
    const bond = await place("GM", "Warding Bond, then the bearer is hurt", { item: await lend(await find("warding-bond")), target: dummy.id, step: "damage" });
    if ( bond ) {
      const cards = bond.cards.filter(c => /same fate/i.test(c)).length;
      same("Warding Bond", `${cards} card(s) of BLFX's`);
      ctx.expect(cards === 1, `Warding Bond: BLFX posts its damage card, once (${cards})`);
    }
    const mirror = await lend(await find("mirror-image"));
    for ( const side of ["GM", "player"] ) {
      const r = await place(side, "Mirror Image, then a high die", { item: mirror, target: mage.id, step: "roll" });
      if ( r ) { same(`${side} · Mirror Image`, `die ${r.roll}, ${r.left} of 3 left`); ctx.expect(r.left === 2, `${side} · Mirror Image: BLFX removes one duplicate (${r.left} of 3 left)`); }
    }

    const areas = await gm(`return { own: game.settings.storage.get("world").getSetting("${BLFX}.blfxDeleteTemplateAutoRec")?.value ?? null, read: game.settings.get("${BLFX}", "blfxDeleteTemplateAutoRec") };`);
    ctx.log(`BLFX's deletion of areas: ${JSON.stringify(areas)} (0 all, 1 instantaneous, 2 none)`);
    if ( env.guards && (areas.own === null) ) ctx.expect(areas.read === ((env.level === "assisted") ? 2 : 1), `BLFX's deletion of areas: the Core removes them from Assisted, BLFX below (${areas.read})`);
  }
};
