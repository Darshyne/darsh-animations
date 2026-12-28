/**
 * Dedicated PSFX sounds (runtime/psfx-presets.mjs): what Sequencer is asked for and what is heard, GM side and player side, with PSFX
 * then without. Test arena, the Wizard against the Zombie, the Player's Handbook, the free PSFX.
 *  1. every item of the Player's Handbook: a picked sound never brings in a part (caster, target, intro…) the recipe did not have;
 *     with the free PSFX, the lute is the only instrument with a sound;
 *  2. forced previews: parts stay, numbered variants vary, a sound given for one object is kept (silence included);
 *  3. BLFX off, both clients reloaded: the lute used by each client is heard by both, and is silenced by each user's own volume and
 *     Sequencer setting, by the « Animation sources » window and by « no animation » on the object; real attacks and spells play;
 *  4. PSFX off too: the first use of each client plays without sound and without error, the lute stays silent.
 * Turns modules off in the world's module configuration and reloads both clients: bench only (`players: true`). Without PSFX on this
 * install: not applicable.
 *
 * Run with the Core's launcher, or on the bench: `npm run banc:passe -- --module darsh-animations <repo> <this file>`.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PLAYER = "claude player";
const BLFX = "boss-loot-assets-premium";
const PSFX = ["psfx", "psfx-patreon"];
const PARTS = /\.(caster|target|intro|loop|outro|complete|beam|explosion|cast|primary|secondary|base-layers|flavour-layers)(\.|$)/;

/** The same on both clients: starts recording what this client plays, logs and complains about. */
const START = `const w = globalThis.__psfx = { errors: [], logs: [], heard: [] };
  // Nobody clicks on the bench's player page: Foundry opens the audio on the first gesture only.
  if ( game.audio.locked ) document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  const n = ui.notifications.error, ce = console.error, cl = console.log;
  ui.notifications.error = function(m, ...r) { w.errors.push("notification: " + m); return n.call(this, m, ...r); };
  console.error = (...a) => { w.errors.push(a.map(x => x?.message ?? String(x)).join(" ")); ce(...a); };
  console.log = (...a) => { if ( a[0] === "darsh-animations |" ) w.logs.push(a.slice(1).join(" ")); cl(...a); };
  const P = foundry.audio.Sound.prototype, play = P.play;
  P.play = function(...a) {
    if ( /psfx/i.test(this.src) ) {
      const h = { src: this.src.split("/").pop(), gain: null };
      w.heard.push(h);
      // The gain is read once the sound has started: a volume just changed is not applied at the call.
      setTimeout(() => { h.gain = this.context?.gainNode?.gain?.value ?? null; }, 400);
    }
    return play.apply(this, a);
  };
  w.undo = () => { ui.notifications.error = n; console.error = ce; console.log = cl; P.play = play; };
  game.modules.get("darsh-animations").api.startRecording();
  return true;`;
const STOP = `const w = globalThis.__psfx; w.undo();
  const rec = game.modules.get("darsh-animations").api.stopRecording();
  return { logs: w.logs, errors: w.errors.filter(x => /sequencer|darsh-anim|iterable/i.test(x)), heard: w.heard,
    effects: rec.effects.length, sounds: rec.sounds.map(String) };`;
const ENV = `const v = id => { const m = game.modules.get(id); return m ? (m.active ? m.version : "off") : null; };
  return { ready: !!(game.ready && canvas.ready), psfx: v("psfx"), patreon: v("psfx-patreon"), blfx: v("${BLFX}"),
    boot: performance.timeOrigin, entries: !!globalThis.Sequencer?.Database?.entryExists("psfx") };`;

export default {
  name: "animations — dedicated PSFX sounds, GM and player, with and without PSFX",
  players: true,

  async run(ctx) {
    const gm = async (code, args={}, waitMs=28000) => {
      const r = await ctx.call("run-script", { code, args, waitMs });
      if ( r?.error ) throw new Error(JSON.stringify(r.error).slice(0, 300));
      return r.result;
    };
    // A read longer than one connector call: started in the page, then asked for until it is done.
    const long = async code => {
      await gm(`const job = globalThis.__psfxJob = { done: false };
        (async () => { ${code} })().then(v => Object.assign(job, { done: true, value: v }), e => Object.assign(job, { done: true, error: e.message }));
        return true;`);
      for ( const stop = Date.now() + 240000; Date.now() < stop; ) {
        await pause(2000);
        const job = await gm(`return globalThis.__psfxJob;`);
        if ( job.error ) throw new Error(job.error);
        if ( job.done ) return job.value;
      }
      throw new Error("a read of the packs did not finish");
    };
    const show = (label, value) => ctx.log(`${label}: ${JSON.stringify(value)}`);
    const { sceneId, tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi absent: not applicable"); return; }
    const env = await gm(ENV);
    const envPlayer = await ctx.asPlayer(ENV);
    show("env at the GM", env);
    show("env at the player", envPlayer);
    const active = e => [e.psfx, e.patreon].some(v => v && (v !== "off"));
    if ( !active(env) || !active(envPlayer) ) { ctx.log("PSFX absent: not applicable (GM side and player side)"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp));

    const find = await gm(`const out = {};
      for ( const p of ["spells", "equipment", "classes"] ) {
        const pack = game.packs.get("dnd-players-handbook." + p); if ( !pack ) continue;
        for ( const e of await pack.getIndex({ fields: ["system.identifier"] }) ) {
          if ( args.ids.includes(e.system?.identifier) ) out[e.system.identifier] ??= e.uuid;
        }
      }
      return out;`, { ids: ["sacred-flame", "shield", "misty-step", "tashas-hideous-laughter", "fire-bolt", "produce-flame", "chill-touch",
      "shocking-grasp", "longsword", "longbow", "spear", "mace", "lute", "bardic-inspiration"] });
    if ( !["fire-bolt", "sacred-flame", "shocking-grasp", "longsword", "lute"].every(id => find[id]) ) {
      ctx.log("Player's Handbook absent: not applicable");
      return;
    }

    // The player plays the Wizard.
    const own = await gm(`const a = game.actors.get(args.id), u = game.users.getName(args.user);
      const before = a._source.ownership[u.id] ?? null;
      await a.update({ ownership: { [u.id]: 3 } });
      return { user: u.id, before };`, { id: mage.actorId, user: PLAYER });
    ctx.restore(() => gm(`const a = game.actors.get(args.id), ownership = { ...a._source.ownership };
      if ( args.before === null ) delete ownership[args.user];
      else ownership[args.user] = args.before;
      await a.update({ ownership }, { diff: false, recursive: false });
      return true;`, { id: mage.actorId, ...own }));

    // 1. Every item of the Player's Handbook, 25 picks each, against the sounds its recipe plays.
    const all = await long(`
      const { itemSound } = await import("/modules/darsh-animations/scripts/runtime/psfx-presets.mjs");
      const { strikeSummary } = await import("/modules/darsh-animations/scripts/runtime/strikes.mjs");
      const { chooseAction } = await import("/modules/darsh-animations/scripts/core/strikes.mjs");
      const out = {}; let items = 0;
      for ( const pack of game.packs.filter(p => (p.documentName === "Item") && (p.metadata.packageName === "dnd-players-handbook")) ) {
        for ( const item of await pack.getDocuments() ) {
          items++;
          for ( const activity of item.system?.activities ?? [] ) {
            const c = chooseAction(strikeSummary(item, activity)); if ( !c ) continue;
            const current = [c.swoosh, c.impact?.sound, c.sound].filter(Boolean);
            const got = new Set();
            for ( let i = 0; i < 25; i++ ) got.add(itemSound(item, current)?.sound ?? null);
            got.delete(null);
            if ( got.size ) out[item.type + ":" + item.system.identifier] = { was: (c.action === "weapon") ? current : [c.sound], now: [...got] };
          }
        }
      }
      return { items, out };`);
    const partOf = s => s?.match(PARTS)?.[1] ?? null;
    const bad = Object.entries(all.out).filter(([, v]) => v.now.some(s => partOf(s) && !v.was.some(w => partOf(w) === partOf(s))));
    ctx.log(`Player's Handbook: ${all.items} items, ${Object.keys(all.out).length} with a dedicated sound`);
    ctx.expect(Object.keys(all.out).length && !bad.length, `no part of a sound where the recipe had another (${bad.map(b => b[0]).join(", ") || "none"})`);

    // Which tools, equipment and loot of the system and of the premium packs have a sound of their own.
    if ( !env.patreon || (env.patreon === "off") ) {
      const lone = await long(`
        const { itemSound } = await import("/modules/darsh-animations/scripts/runtime/psfx-presets.mjs");
        const found = [];
        for ( const pack of game.packs.filter(p => (p.documentName === "Item") && /^(dnd5e|dnd-)/.test(p.metadata.packageName)) ) {
          for ( const e of await pack.getIndex({ fields: ["system.identifier", "system.type"] }) ) {
            if ( ["tool", "equipment", "loot"].includes(e.type) && itemSound(e) ) found.push(e.system.identifier);
          }
        }
        return [...new Set(found)];`);
      ctx.expect((lone.length === 1) && (lone[0] === "lute"), `free PSFX: only the lute has a lone sound (${lone.join(", ") || "none"})`);
    } else ctx.log("Patreon PSFX active: the list of lone sounds is not checked");

    // 2. Forced previews on the GM's client.
    const preview = args => gm(`const api = game.modules.get("darsh-animations").api;
      const out = await api.previewStrike(args);
      await new Promise(r => setTimeout(r, 500));
      return { sounds: out.sounds, skipped: out.skipped };`, { source: "Magicien", targets: ["Zombi"], ...args });
    const several = async (id, n, activity=null) => {
      const got = new Set();
      for ( let i = 0; i < n; i++ ) got.add(((await preview({ item: find[id], activity })).sounds ?? ["(nothing)"]).join(" + "));
      ctx.log(`preview ${id} x${n}: ${[...got].join(" || ")}`);
      return [...got];
    };
    ctx.expect((await several("sacred-flame", 8)).every(s => /caster \+ .*target$/.test(s)), "Sacred Flame: caster and target sounds, 8 times");
    ctx.expect((await several("shield", 8)).every(s => /intro/.test(s)), "Shield: its intro, 8 times");
    ctx.expect((await several("misty-step", 8)).every(s => /intro/.test(s)), "Misty Step: its intro on departure, 8 times");
    ctx.expect((await several("shocking-grasp", 10)).length > 1, "Shocking Grasp: its numbered variants vary");
    for ( const id of ["produce-flame", "chill-touch", "tashas-hideous-laughter", "bardic-inspiration"] ) if ( find[id] ) await several(id, 3);
    for ( const id of ["longsword", "longbow", "spear", "mace"] ) if ( find[id] ) await several(id, 2, "attack");
    ctx.expect((await several("lute", 8)).every(s => /^psfx\.musical-instruments\.lute\.[^+]+$/.test(s)), "Lute: one chord alone, 8 times");

    // Sounds given for one object.
    const chosen = "psfx.conditions.boon.002.01", play = { kind: "onTarget", animation: "jb2a.impact.011.blue" };
    const forget = `game.modules.get("darsh-animations").api.unregister(args.source); return true;`;
    const give = items => gm(`game.modules.get("darsh-animations").api.register("psfx-check", { items: args.items }); return true;`, { items });
    ctx.restore(() => gm(forget, { source: "psfx-check" }));
    await give({ "chill-touch": { play: { ...play, sound: chosen } }, "longsword": { play: { ...play, sound: chosen } },
      "shocking-grasp": { play }, "lute": { play: { ...play, sound: chosen } } });
    for ( const id of ["chill-touch", "longsword", "lute"] ) {
      if ( find[id] ) ctx.expect((await several(id, 3, (id === "lute") ? null : "attack")).join() === chosen, `the sound given for ${id} is the one played`);
    }
    ctx.expect((await several("shocking-grasp", 3, "attack")).join() === "", "a choice without a sound stays silent");
    await gm(forget, { source: "psfx-check" });
    await give({ lute: { play } });
    ctx.expect((await several("lute", 3)).join() === "", "a choice without a sound for the lute: no chord");
    await gm(forget, { source: "psfx-check" });

    // 3. Real uses by both clients, modules turned off then both pages reloaded.
    const items = {};
    for ( const id of ["fire-bolt", "sacred-flame", "shocking-grasp"] ) items[id] = await ctx.ensureItem(mage, find[id]);
    items.longsword = await ctx.ensureItem(mage, find.longsword, { system: { equipped: true } });
    items.lute = await ctx.ensureItem(mage, find.lute, { system: { equipped: true } });

    const config = await gm(`return game.settings.get("core", "moduleConfiguration");`);
    const until = async (read, before) => {
      for ( const stop = Date.now() + 100000; Date.now() < stop; ) {
        await pause(1500);
        const now = await read().catch(() => null);
        if ( now?.ready && (now.boot !== before) ) return now;
      }
      throw new Error("a client did not come back");
    };
    const reloadWith = async (off, player=true) => {
      const g0 = (await gm(ENV)).boot, p0 = player ? (await ctx.asPlayer(ENV)).boot : null;
      await gm(`await game.settings.set("core", "moduleConfiguration", args.config); return true;`,
        { config: { ...config, ...Object.fromEntries(off.map(id => [id, false])) } });
      await ctx.call("reload-client", {}).catch(() => {});
      await until(() => gm(ENV, {}, 4000), g0);
      if ( !player ) return { g: await gm(ENV) };
      // The player's page may already have reloaded with the setting: asking again is harmless.
      await ctx.asPlayer(`setTimeout(() => location.reload(), 200); return true;`).catch(() => {});
      await pause(3000);
      await until(() => ctx.asPlayer(ENV), p0);
      await ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) await game.scenes.get(args.scene).view();
        for ( let i = 0; (i < 60) && !(canvas.ready && canvas.tokens.get(args.token)?.actor?.isOwner); i++ ) await new Promise(r => setTimeout(r, 250));
        return true;`, { scene: sceneId, token: mage.id });
      await pause(4000);   // Sequencer fills its database after `ready`
      return { g: await gm(ENV), p: await ctx.asPlayer(ENV) };
    };

    // The lute really used by one of the clients: what each of them hears.
    const luteBy = async (who, label, { gm: atGm=1, player: atPlayer=1 }={}) => {
      await gm(START); await ctx.asPlayer(START);
      const code = `const a = canvas.tokens.get(args.token).actor.items.get(args.item).system.activities.contents[0];
        a.use({ consume: false, "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }).catch(err => console.error(err));
        return true;`;
      const args = { token: mage.id, item: items.lute };
      if ( who === "gm" ) await gm(code, args);
      else await ctx.asPlayer(code, args);
      await pause(6000);
      const r = { gm: await gm(STOP), player: await ctx.asPlayer(STOP) };
      const audible = x => x.heard.filter(h => h.gain > 0.001).length;
      show(`lute by ${who}, ${label}`, { gm: r.gm.heard, player: r.player.heard, logs: [...r.gm.logs, ...r.player.logs] });
      ctx.expect((audible(r.gm) === atGm) && (audible(r.player) === atPlayer),
        `lute by ${who}, ${label}: heard ${audible(r.gm)} at the GM (expected ${atGm}), ${audible(r.player)} at the player (expected ${atPlayer})`);
      ctx.expect(!r.gm.errors.length && !r.player.errors.length,
        `lute by ${who}, ${label}: no error (${[...r.gm.errors, ...r.player.errors].join(" / ").slice(0, 300) || "none"})`);
    };

    const setting = `const before = game.settings.get(args.ns, args.key);
      await game.settings.set(args.ns, args.key, args.value);
      await new Promise(r => setTimeout(r, 500));
      return before;`;
    const luteChecks = async () => {
      for ( const who of ["gm", "player"] ) await luteBy(who, "all on");
      // Each user's own settings: Foundry's interface volume, then Sequencer's « Enable Sounds ».
      for ( const [ns, key, value] of [["core", "globalInterfaceVolume", 0], ["sequencer", "soundsEnabled", false]] ) {
        const atGm = await gm(setting, { ns, key, value });
        ctx.restore(() => gm(setting, { ns, key, value: atGm }));
        await luteBy("player", `${key} off at the GM`, { gm: 0 });
        await gm(setting, { ns, key, value: atGm });
        const atPlayer = await ctx.asPlayer(setting, { ns, key, value });
        ctx.restorePlayer(setting, { ns, key, value: atPlayer });
        await luteBy("gm", `${key} off at the player`, { player: 0 });
        await ctx.asPlayer(setting, { ns, key, value: atPlayer });
      }
      // The table's settings: the « Animation sources » window (a world setting).
      const sources = await gm(`return game.modules.get("darsh-animations").api.sourcesSetting();`);
      const save = value => gm(`await game.modules.get("darsh-animations").api.sourcesSetting({ value: args.value }); return true;`, { value });
      ctx.restore(() => save(sources));
      await save({ ...sources, domains: { ...sources.domains, strikes: false } });
      for ( const who of ["gm", "player"] ) await luteBy(who, "attacks and spells off in Animation sources", { gm: 0, player: 0 });
      await save({ ...sources, off: [...sources.off, "jb2a"] });
      await luteBy("player", "JB2A + PSFX off in Animation sources", { gm: 0, player: 0 });
      await save(sources);
      // « No animation » for this object (registered in memory, so on each client).
      const none = `game.modules.get("darsh-animations").api.register("psfx-none", { items: { lute: { none: true } } }); return true;`;
      await gm(none); await ctx.asPlayer(none);
      ctx.restore(() => gm(forget, { source: "psfx-none" }));
      for ( const who of ["gm", "player"] ) await luteBy(who, "no animation chosen for the lute", { gm: 0, player: 0 });
      await gm(forget, { source: "psfx-none" }); await ctx.asPlayer(forget, { source: "psfx-none" });
    };

    const real = async (who, id, type) => {
      await ctx.setHp(zombi, 80);
      await gm(START); await ctx.asPlayer(START);
      // A hit: the impact sound is only played on a hit.
      if ( type === "attack" ) await ctx.engine("rigD20", { face: 19, count: 1 }).catch(err => ctx.log(err.message));
      if ( who === "gm" ) {
        await ctx.use({ tokenId: mage.id, itemId: items[id], activityType: type, targetTokenIds: [zombi.id], consume: false })
          .catch(err => ctx.log(`${id}: ${err.message}`));
      } else {
        await ctx.asPlayer(`canvas.tokens.setTargets([args.target]);
          const a = canvas.tokens.get(args.token).actor.items.get(args.item).system.activities.contents.find(x => x.type === args.type);
          a.use({ consume: false, "dnd5e-combat": { confirmed: true, autoReact: "none", cost: "free" } }, { configure: false }, {})
            .catch(err => console.error(err));
          return true;`, { target: zombi.id, token: mage.id, item: items[id], type });
        // The engine may warn before a player's melee attack: go on anyway.
        await pause(2500);
        await ctx.asPlayer(`[...document.querySelectorAll("dialog button, .dialog button, .application button")]
          .find(b => /attack anyway/i.test(b.innerText))?.click(); return true;`);
      }
      await pause(10000);
      const r = { gm: await gm(STOP), player: await ctx.asPlayer(STOP) };
      const label = `${who} uses ${id}`;
      show(label, { gm: r.gm.sounds, player: r.player.sounds, effects: [r.gm.effects, r.player.effects] });
      ctx.expect(!r.gm.errors.length && !r.player.errors.length,
        `${label}: no Sequencer or module error on either client (${[...r.gm.errors, ...r.player.errors].join(" / ").slice(0, 300) || "none"})`);
      ctx.expect([...r.gm.logs, ...r.player.logs].some(l => /^(spell|weapon) \(/.test(l)), `${label}: its animation plays`);
      ctx.expect((r.gm.effects > 0) && (r.player.effects > 0), `${label}: effects on both clients (${r.gm.effects}, ${r.player.effects})`);
      return r;
    };

    try {
      show("BLFX off", await reloadWith([BLFX]));
      await luteChecks();
      for ( const who of ["gm", "player"] ) {
        for ( const [id, type] of [["sacred-flame", "save"], ["shocking-grasp", "attack"], ["longsword", "attack"]] ) {
          const r = await real(who, id, type);
          ctx.expect(r.gm.heard.length && r.player.heard.length, `${who} uses ${id}: heard on both clients`);
        }
      }

      // 4. Without PSFX.
      const without = await reloadWith([BLFX, ...PSFX]);
      show("BLFX and PSFX off", without);
      ctx.expect(!without.g.entries && !without.p.entries, "no psfx entry on either client");
      for ( const who of ["gm", "player"] ) {
        const r = await real(who, "fire-bolt", "attack");   // the first use of that client since it loaded
        ctx.expect(!r.gm.sounds.length && !r.player.sounds.length, `${who}, first use without PSFX: silent`);
      }
      await real("player", "longsword", "attack");
      for ( const who of ["gm", "player"] ) await luteBy(who, "without PSFX", { gm: 0, player: 0 });
    } finally {
      show("modules put back", await reloadWith([], false).catch(err => err.message));
    }
  }
};
