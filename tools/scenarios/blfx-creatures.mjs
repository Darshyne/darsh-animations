/**
 * BLFX only animates, creatures of the Monster Manual and of the Player's Handbook with their own features (GM; « Arène des refus »):
 *  1. Demonic and Diabolical Restoration (Barlgura, Bearded or Barbed Devil…): the image plays, the token stays visible to the players.
 *  2. Blink Dog, Fey Steed with the Mage in its space: the aim given up, nobody moves and nothing plays; confirmed, one jump, the images at the
 *     jump, once; the rider goes along once, without an image of its own.
 *  2b. Fey Spirit (Player's Handbook), GM and player: a space out of range refused by DAS · Core, given up — the token stays where it is, no
 *     image, the use given back; the same refusal, then a space in range: one jump there, the images once. (Before this module's guards BLFX's own
 *     picker took the refused click and moved the token there: defect seen by the Core's session on 2026-12-31.)
 *  3. Balor, itself then a willing demon: one jump, of the one chosen, its images once, nothing left waiting.
 *  4. BLFX's deletion of areas: "None" while DAS · Core resolves the actions, unless the GM chose a value himself.
 *  5. The 2014 SRD, which BLFX animates from another table: Mirror Image keeps its images at the use; Fly, whose rule DAS · Core has, plays the
 *     wind of the 2024 one, once, and the token still walks.
 *  6. GM and player — Gaseous Form: made to fly once, by DAS · Core, the mist once; Fount of Moonlight: lit by DAS · Core's effect, nothing
 *     written on the token, its images once. The spell over, all is as before.
 * For the levels Full and Cinematic: DAS · Core has these rules there only (`contentOf`). Below, BLFX does it all (blfx-levels.mjs).
 */
import { USE } from "../lib/blfx-teleport-page.mjs";

const BLFX = "boss-loot-assets-premium";
const MM = "dnd-monster-manual.actors", PHB = "dnd-players-handbook.actors";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "BLFX only animates: demons stay visible, a creature's own teleport plays at the jump, on the one that jumps; flight and light are DAS · Core's",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=25000) => (await ctx.call("run-script", { code, args, waitMs }))?.result;
    const env = await gm(`return { blfx: game.modules.get("${BLFX}")?.active, sequencer: !!game.modules.get("sequencer")?.active, anim: game.modules.get("darsh-animations")?.active ?? false, paused: game.paused };`);
    if ( !env?.blfx || !env.anim || !env.sequencer ) { ctx.log("BLFX, Sequencer or darsh-animations inactive: not applicable"); return; }
    const { tokens, sceneId } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Mage des refus") ) { ctx.log("the arena is missing: not applicable"); return; }
    if ( !(await gm(`return game.modules.get("dnd5e-combat").api.levelAtLeast("full");`)) ) { ctx.log("below the Full level, BLFX does it: see blfx-levels, not applicable"); return; }
    const mage = await ctx.token("Mage des refus");
    const home = await ctx.position(mage);
    const g = await ctx.gridSize();
    const actors = [];
    const put = (id, { x, y }) => gm(`await canvas.scene.tokens.get(args.id)?.update({ x: args.x, y: args.y }, { animate: false, teleport: true }); return true;`, { id, x, y });
    const leftover = [];
    const noted = (who, r) => { if ( r?.left?.length ) leftover.push(`${who}: ${r.left.join(", ")}`); return r; };
    const clear = () => gm(`const tokens = canvas.scene.tokens.filter(t => args.actors.includes(t.actorId)).map(t => t.id); if ( tokens.length ) await canvas.scene.deleteEmbeddedDocuments("Token", tokens);
      const gone = args.actors.filter(id => game.actors.has(id)); if ( gone.length ) await Actor.deleteDocuments(gone); return true;`, { actors });
    ctx.restore(async () => {
      await clear().catch(err => ctx.log(`restore: ${err.message}`));
      await put(mage.id, home).catch(() => {});
      if ( env.paused ) await gm(`if ( !game.paused ) await game.togglePause(true, { broadcast: true }); return true;`).catch(() => {});
    });
    if ( env.paused ) await gm(`await game.togglePause(false, { broadcast: true }); return true;`);
    for ( const [key, value] of [["automationLevel", "full"], ["reactionPrompts", "off"]] ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }).catch(() => {}));
    }

    const areas = await gm(`const own = game.settings.storage.get("world").getSetting("${BLFX}.blfxDeleteTemplateAutoRec")?.value ?? null;
      return { own, read: game.settings.get("${BLFX}", "blfxDeleteTemplateAutoRec") };`);
    if ( areas.own !== null ) ctx.log(`BLFX's deletion of areas was chosen by the GM of this world (${areas.own}): his value stays (${areas.read})`);
    ctx.expect(areas.read === (areas.own ?? 2), `BLFX's deletion of areas: "None" by default beside DAS · Core (${JSON.stringify(areas)})`);

    /** A creature that has this feature, found in the pack, on the scene: its token and the feature. */
    const bring = async (pack, wanted, identifier, cols, rows=-4) => {
      const c = await gm(`const pack = game.packs.get(args.pack); if ( !pack ) return null;
        let doc = null;
        for ( const name of args.wanted ) { const e = pack.index.find(i => String(i.originalName ?? i.name).includes(name) || i._id.toLowerCase().includes(name.toLowerCase().replace(/ /g, ""))); if ( !e ) continue;
          const found = await pack.getDocument(e._id); if ( !args.identifier || found.items.some(i => (i.type === "feat") && String(i.system.identifier ?? "").startsWith(args.identifier)) ) { doc = found; break; } }
        if ( !doc ) return null;
        const actor = await game.actors.importFromCompendium(pack, doc.id, { "ownership.default": 3 }, { renderSheet: false });
        const [token] = await canvas.scene.createEmbeddedDocuments("Token", [(await actor.getTokenDocument({ x: args.x, y: args.y, hidden: false, actorLink: false, disposition: 1, elevation: 0 })).toObject()]);
        const item = args.identifier ? token.actor.items.find(i => (i.type === "feat") && String(i.system.identifier ?? "").startsWith(args.identifier)) : null;
        const content = item ? game.modules.get("dnd5e-combat").api.content.of(item)?.entry : null;
        return { actor: actor.id, token: token.id, name: token.name, item: item?.id ?? null, itemName: item?.name, rule: content?.teleport ?? null,
          activities: (item?.system.activities?.contents ?? []).map(a => a.name + " (" + a.type + ")") };`,
      { pack, wanted, identifier, x: home.x + (cols * g), y: home.y + (rows * g) });
      if ( c?.actor ) actors.push(c.actor);
      ctx.log(c ? `--- ${c.name}: ${c.itemName ?? "no feature asked"} [${c.activities}] · DAS · Core's teleport ${JSON.stringify(c.rule)}` : `--- ${wanted.join(", ")}: not in ${pack}, not applicable`);
      await pause(1500);
      return c;
    };
    /** The page code run on the GM's client, the windows that open answered by the button of this name. */
    const use = async (args, button=null, ms=60000) => {
      const seen = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      await gm(`globalThis.__blfxProbe = null; (async () => { ${USE} })().then(r => { globalThis.__blfxProbe = { r }; }, e => { globalThis.__blfxProbe = { r: { error: String(e?.stack ?? e).slice(0, 400) } }; }); return true;`, { scene: sceneId, ...args });
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(700) ) {
        const open = await ctx.call("list-dialogs", { excludeIds: [...seen], waitMs: 100, details: true }).catch(() => null);
        for ( const d of open?.windows ?? [] ) {
          seen.add(d.id);
          const hit = (d.buttons ?? []).find(b => button && ((b.label ?? "").includes(button) || (b.action === button)));
          ctx.log(`        window « ${d.title} » [${(d.buttons ?? []).map(b => b.label ?? b.action).join(" / ")}]${hit ? ` → ${button}` : ""}`);
          if ( hit ) await ctx.call("answer-dialog", { id: d.id, button: hit.action }).catch(() => {});
        }
        const done = await gm("return globalThis.__blfxProbe;").catch(() => null);
        if ( !done ) continue;
        const r = done.r;
        ctx.log(r.error ? `        ${r.error}` : `        ${r.steps.join(" → ")} · moves ${JSON.stringify(r.moves)} · others ${(r.others ?? []).join(" | ") || "none"} · awaited ${r.awaited?.length} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
        return noted("GM", r);
      }
      return { error: "no answer" };
    };
    const at = (cols, rows) => ({ x: home.x + ((cols + 0.5) * g), y: home.y + ((rows + 0.5) * g) });
    const played = (r, name) => (r.effects ?? []).filter(f => String(f ?? "").includes(name)).length;

    for ( const [wanted, identifier, image] of [[["Barlgura", "Vrock", "Hezrou"], "demonic-restoration", "splatter.ink1"], [["Barbed Devil", "Bone Devil", "Horned Devil"], "diabolical-restoration", "mist1.storm1"]] ) {
      const c = await bring(MM, wanted, identifier, 8);
      if ( !c?.item ) continue;
      // The Monster Manual gives it no activity, and BLFX plays nothing without one: a GM who adds a « use » gets the image, and got the hiding.
      if ( !c.activities.length ) await gm(`const item = canvas.scene.tokens.get(args.t).actor.items.get(args.i); await item.createActivity("utility", {}, { renderSheet: false }); return true;`, { t: c.token, i: c.item });
      const r = await use({ token: c.token, item: c.item, aim: false, wait: 5000 });
      const hidden = await gm(`return canvas.scene.tokens.get(args.t).hidden;`, { t: c.token });
      ctx.expect(!r.error && (hidden === false), `${c.name}, ${c.itemName}: the token stays visible to the players (hidden: ${hidden})`);
      ctx.expect(played(r, image) === 1, `${c.name}, ${c.itemName}: the image plays (${played(r, image)})`);
      await clear();
    }

    // `images`: BLFX's blink, once where it lands for the monsters' feature, at both ends for the steed's. `ridden`: the Mage in its space.
    for ( const { pack, wanted, identifier, images, cols, to, ridden } of [{ pack: MM, wanted: ["Blink Dog"], identifier: "teleport", images: 1, cols: 8, to: at(5, -4) },
      { pack: PHB, wanted: ["phbostFey0000000"], identifier: "fey-step", images: 2, cols: 12, to: at(6, -3), ridden: true }] ) {
      const c = await bring(pack, wanted, identifier, cols);
      if ( !c?.item ) continue;
      const watch = ridden ? [mage.id] : [];
      const seat = { x: home.x + (cols * g), y: home.y - (4 * g) };
      if ( ridden ) await put(mage.id, seat);
      const up = await use({ token: c.token, item: c.item, to: null, aimWait: 6000, click: to, watch });
      if ( !ctx.expect(!!up.steps?.includes("destination asked"), `${c.name}: DAS · Core asks for the destination (${up.error ?? up.steps})`) ) { await clear(); await put(mage.id, home); continue; }
      ctx.expect(!up.moves.length && !up.others?.length && !up.picker && !up.effects?.some(f => String(f).includes("blink.1")) && !up.awaited?.length, `${c.name} given up: nobody moves, nothing plays, nothing left waiting (${up.moves.length}, ${up.awaited?.length})`);
      const r = await use({ token: c.token, item: c.item, to, aimWait: 6000, click: at(12, -1), watch });
      ctx.expect((r.moves?.length === 1) && !r.picker, `${c.name} confirmed: one jump (${r.moves?.length})`);
      ctx.expect((played(r, "blink.1.gravity") === images) && !r.awaited?.length, `${c.name} confirmed: the images at the jump, once (${played(r, "blink.1.gravity")} for ${images})`);
      if ( ridden ) {
        const [x, y] = String(r.after2).split(",").map(Number), rider = await ctx.position(mage);
        ctx.expect((r.others?.length === 1) && (rider.x === x) && (rider.y === y), `${c.name}: its rider goes along, once, at the same place on it (${(r.others ?? []).join(" | ")}; the steed ${r.after2})`);
        await put(mage.id, home);
      }
      await clear();
    }

    for ( const side of ["GM", "player"] ) {
      const c = await bring(PHB, ["phbmobFeySpirit0"], "fey-step", 8);
      if ( !c?.item ) break;
      const act = async args => {
        if ( side === "GM" ) return use(args);
        const r = await ctx.asPlayer(USE, { scene: sceneId, ...args }).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) }));
        ctx.log(r?.error ? `        ${r.error}` : `        ${r.user}: ${r.steps.join(" → ")} · moves ${JSON.stringify(r.moves)} · awaited ${r.awaited?.length} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
        return noted("player", r) ?? { error: "no answer" };
      };
      const who = `${side} · ${c.name}`, far = at(0, -4);
      const no = await act({ token: c.token, item: c.item, refused: far, to: null, aimWait: 8000, click: far });
      if ( !no.steps?.includes("destination asked") ) { ctx.expect(false, `${who}: DAS · Core asks for the destination (${no.error ?? no.steps})`); await clear(); continue; }
      ctx.expect(!!no.refusal?.window, `${who}: 8 squares away, out of range — refused by DAS · Core (« ${no.refusal?.window} »)`);
      ctx.expect(!no.moves.length && (no.after2 === no.from) && !no.picker, `${who} refused, given up, then a click there: the token stays where it is (${no.from} → ${no.after2}; ${no.moves.length} move(s))`);
      ctx.expect(!played(no, "blink.1") && !no.awaited?.length, `${who} refused: no image, nothing left waiting (${played(no, "blink.1")}, ${no.awaited?.length})`);
      // The card of the use alone: DAS · Core may also whisper to the GM what it leaves to him (the mood of this spirit).
      ctx.expect(!no.cards.includes("usage") && (no.uses === no.usesAfter), `${who} refused, given up: the use is given back (cards ${no.cards.join(", ") || "none"}; uses ${no.uses} → ${no.usesAfter})`);
      const yes = await act({ token: c.token, item: c.item, refused: far, to: at(5, -4), aimWait: 8000, click: at(12, -1) });
      const goal = `${home.x + (5 * g)},${home.y - (4 * g)}`;
      ctx.expect(!!yes.refusal?.window && (yes.moves?.length === 1) && (yes.after2 === goal), `${who} refused, then a space in range: one jump, there (${yes.moves?.length}, ${yes.after2} for ${goal})`);
      ctx.expect((played(yes, "blink.1") === 2) && !yes.awaited?.length, `${who} refused, then a space in range: the images once, where it left and where it landed (${played(yes, "blink.1")}, ${yes.awaited?.length})`);
      await clear();
    }

    for ( const [id, name, seen] of [["yfbK8gZqESlaoY5t", "Fly", r => (played(r, "air_wind2") === 1) && !(r.sounds ?? []).some(f => String(f ?? "").includes("cast.fly.2"))],
      ["X4c8xCkmF8U9HUMz", "Mirror Image", r => (r.effects ?? []).length === 3]] ) {
      const item = await gm(`const pack = game.packs.get("dnd5e.spells"); if ( !pack?.index.has(args.id) ) return null;
        const actor = canvas.scene.tokens.get(args.mage).actor; const data = game.items.fromCompendium(await pack.getDocument(args.id)); data.system.prepared = 1; data.system.method = "atwill";
        const [made] = await actor.createEmbeddedDocuments("Item", [data]); return { id: made.id, source: made.system.source?.slug };`, { id, mage: mage.id });
      if ( !item ) { ctx.log(`${name} of the 2014 SRD: not there, not applicable`); continue; }
      ctx.log(`--- ${name} of the 2014 SRD (source ${item.source})`);
      const r = await use({ token: mage.id, item: item.id, aim: false, wait: 12000, targets: [mage.id] });
      const mode = await gm(`const t = canvas.scene.tokens.get(args.mage); const mode = t.movementAction; const a = t.actor;
        const gone = a.effects.filter(e => String(e.origin ?? "").includes(args.item) || String(e.system?.origin?.item ?? "").includes(args.item)).map(e => e.id); if ( gone.length ) await a.deleteEmbeddedDocuments("ActiveEffect", gone);
        for ( const e of [...(a.concentration?.effects ?? [])] ) await a.endConcentration(e); await a.items.get(args.item)?.delete(); await Sequencer.EffectManager.endEffects({ object: canvas.tokens.get(args.mage) }); return mode;`, { mage: mage.id, item: item.id });
      ctx.expect(!r.error && seen(r), `${name} of the 2014 SRD: its images, once (${(r.effects ?? []).length} image(s); ${(r.sounds ?? []).join(", ")})`);
      ctx.expect(mode !== "fly", `${name} of the 2014 SRD: nobody switches the token to flying (${mode})`);
    }

    for ( const [uuid, name, images, over] of [
      ["Compendium.dnd-players-handbook.spells.Item.phbsplGaseousFor", "Gaseous Form", ["flash_rays1.color2", "smoke2.mist2.storm2"], { mode: "fly", elevation: 5, light: "0/0", writes: "mode fly", moves: "displace" }],
      ["Compendium.dnd-players-handbook.spells.Item.phbsplFountofMoo", "Fount of Moonlight", ["circles1.energy1.blue", "moonlight.1.loop"], { mode: "walk", elevation: 0, light: "20/40", writes: "", moves: "" }]
    ] ) for ( const side of ["GM", "player"] ) {
      const item = await gm(`const doc = await fromUuid(args.uuid); if ( !doc ) return null; const actor = canvas.scene.tokens.get(args.mage).actor; const data = game.items.fromCompendium(doc);
        data.system.prepared = 1; data.system.method = "atwill"; const t = canvas.scene.tokens.get(args.mage);
        return { id: (await actor.createEmbeddedDocuments("Item", [data]))[0].id, mode: t.movementAction, elevation: t._source.elevation, light: t.light.bright + "/" + t.light.dim };`, { uuid, mage: mage.id });
      if ( !item ) { ctx.log(`${name}: not installed, not applicable`); break; }
      ctx.log(`--- ${side} · ${name}`);
      const args = { scene: sceneId, token: mage.id, item: item.id, aim: false, wait: 12000, targets: [mage.id] };
      const r = (side === "GM") ? await use(args) : noted("player", await ctx.asPlayer(USE, args).catch(err => ({ error: String(err?.message ?? err).slice(0, 300) })));
      if ( side === "player" ) ctx.log(r?.error ? `        ${r.error}` : `        ${r.user}: ${r.steps.join(" → ")} · played ${(r.effects ?? []).join(", ") || "nothing"}`);
      const end = await gm(`const t = canvas.scene.tokens.get(args.mage), a = t.actor; for ( const e of [...a.concentration.effects] ) await a.endConcentration(e);
        await new Promise(r => setTimeout(r, 4000)); const left = a.effects.filter(e => String(e.system?.origin?.item ?? e.origin ?? "").includes(args.item)).map(e => e.id);
        const out = { mode: t.movementAction, elevation: t._source.elevation, light: t.light.bright + "/" + t.light.dim, effects: left.length,
          playing: Sequencer.EffectManager.getEffects({ object: t.object }).map(e => String(e.data?.file)).filter(f => args.images.some(i => f.includes(i))).length };
        if ( left.length ) await a.deleteEmbeddedDocuments("ActiveEffect", left); await a.items.get(args.item)?.delete(); return out;`, { mage: mage.id, item: item.id, images });
      if ( !ctx.expect(!!r && !r.error, `${side} · ${name}: played`) ) continue;
      const told = JSON.stringify({ ...r.state, writes: r.writes, moves: r.moves.map(m => m.action) });
      ctx.expect((r.state.mode === over.mode) && (r.state.elevation === over.elevation) && (r.state.light === over.light), `${side} · ${name}: what DAS · Core does (${told})`);
      ctx.expect((r.writes.join() === over.writes) && (r.moves.map(m => m.action).join() === over.moves) && (r.from === r.after2), `${side} · ${name}: done once, nothing else written on the token (${told})`);
      ctx.expect(images.every(i => played(r, i) === 1), `${side} · ${name}: BLFX's images, once each (${images.map(i => played(r, i)).join(", ")})`);
      ctx.expect((end.mode === item.mode) && (end.elevation === item.elevation) && (end.light === item.light) && !end.effects && !end.playing, `${side} · ${name} over: as before, no image left (${JSON.stringify(end)})`);
    }

    for ( const chosen of ["itself", "a demon"] ) {
      const balor = await bring(MM, ["Balor"], "teleport", 12);
      const friend = balor?.item ? await bring(MM, ["Quasit"], null, 11) : null;
      if ( !friend?.token ) break;
      const itself = chosen === "itself";
      const r = await use({ token: balor.token, item: balor.item, watch: [friend.token], to: itself ? at(6, -3) : at(7, -3), aimWait: 12000, click: at(5, -1) }, itself ? balor.name : friend.name);
      ctx.expect(!!r.steps?.includes("destination asked"), `Balor, ${chosen}: DAS · Core asks who, then where (${r.error ?? r.steps})`);
      ctx.expect((r.moves?.length === (itself ? 1 : 0)) && ((r.others ?? []).length === (itself ? 0 : 1)) && !r.picker, `Balor, ${chosen}: one jump, nobody else, no picker (Balor ${r.moves?.length}; ${(r.others ?? []).join(" | ") || "nobody else"})`);
      ctx.expect((played(r, "emanating.aura2") === 1) && (played(r, "blink.1.gravity") === 1) && !r.awaited?.length, `Balor, ${chosen}: the images of the jump, once, nothing left waiting (${(r.effects ?? []).join(", ")}; ${JSON.stringify((r.places ?? []).filter(p => p)).slice(0, 200)})`);
      await clear();
    }
    ctx.expect(!leftover.length, `no window left open after a use (${leftover.join(" | ") || "none"})`);
  }
};
