/**
 * Condition loops with BLFX active follow BLFX's own world setting « BLFX Status Condition Animation » (`blfxConditionAnimation`,
 * default on; runtime/blfxmap.mjs, `blfxPlaysConditions`). Since 3.6.x, BLFX puts its own loop on a condition set without an item (its
 * `createActiveEffect` hook, `_afterActiveEffect` → `callConditionMacro`), but only with that setting on.
 *  1. BLFX setting on: Frightened set by hand on the Zombie — BLFX's loop plays, this module's does not (no double).
 *  2. Frightened removed: no loop left.
 *  3. BLFX setting off: Frightened set by hand — this module's loop plays (`darsh-condition-frightened`), BLFX's does not.
 *  4. BLFX setting back on while Frightened is set: this module's loop goes (the setting change reconciles the scene).
 *  5. Frightened removed: no loop left.
 * Needs BLFX, JB2A and the « conditions » domain on (otherwise not applicable). Put back: BLFX's setting, the Zombie's statuses.
 */
const BLFX = "boss-loot-assets-premium";
const SETTING = "blfxConditionAnimation";
const OURS = "darsh-condition-frightened";
const pause = ms => new Promise(r => setTimeout(r, ms));

/** Every Sequencer effect attached to the token, by name (any module), and the actor's statuses. */
const EFFECTS = `
  const token = canvas.tokens.get(args.token);
  const all = Sequencer.EffectManager.getEffects({ object: token });
  return { names: all.map(e => e.data?.name ?? e.data?.file ?? "?"), statuses: [...token.actor.statuses] };
`;

export default {
  name: "condition loops follow BLFX's setting « BLFX Status Condition Animation »",

  async run(ctx) {
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result ?? {});
    const env = await page(`
      const on = id => !!game.modules.get(id)?.active;
      const sources = game.modules.get("darsh-animations")?.api?.sourcesSetting ? await game.modules.get("darsh-animations").api.sourcesSetting() : null;
      return { blfx: on("${BLFX}") && !!globalThis.Sequence, jb2a: on("JB2A_DnD5e") || on("jb2a_patreon"),
        conditions: sources?.domains?.conditions !== false };`);
    if ( env.blfx !== true ) { ctx.log("BLFX not active: not applicable"); return; }
    if ( env.jb2a !== true ) { ctx.log("JB2A not active: not applicable"); return; }
    if ( env.conditions !== true ) { ctx.log("« conditions » domain off: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Zombi") ) { ctx.log("Zombi absent: not applicable"); return; }
    const zombie = await ctx.token("Zombi");

    const set = value => page(`await game.settings.set("${BLFX}", "${SETTING}", args.value); return game.settings.get("${BLFX}", "${SETTING}");`, { value });
    const toggle = active => page(`const t = canvas.tokens.get(args.token); await t.actor.toggleStatusEffect("frightened", { active: args.active });
      return [...t.actor.statuses];`, { token: zombie.id, active });
    const before = await page(`return game.settings.get("${BLFX}", "${SETTING}");`);
    ctx.restore(() => set(before));
    ctx.restore(() => toggle(false));
    const seen = async ms => { await pause(ms); return page(EFFECTS, { token: zombie.id }); };
    const ours = s => s.names.filter(n => n === OURS).length;
    const theirs = s => s.names.filter(n => (n !== OURS) && /frighten|fear/i.test(n)).length;
    const show = s => s.names.join(", ") || "none";

    await toggle(false);
    await seen(500);

    // 1. BLFX setting on: BLFX's loop alone.
    ctx.expect((await set(true)) === true, "BLFX setting on");
    await toggle(true);
    let s = await seen(3000);
    ctx.expect(s.statuses.includes("frightened"), "Frightened set by hand");
    ctx.expect(theirs(s) >= 1, `setting on: BLFX plays its Frightened loop (${show(s)})`);
    ctx.expect(ours(s) === 0, `setting on: this module leaves Frightened to BLFX (${show(s)})`);

    // 2. Removed: no loop left.
    await toggle(false);
    s = await seen(2500);
    ctx.expect((ours(s) === 0) && (theirs(s) === 0), `Frightened removed: no loop left (${show(s)})`);

    // 3. BLFX setting off: this module's loop alone.
    ctx.expect((await set(false)) === false, "BLFX setting off");
    await seen(1000);
    await toggle(true);
    s = await seen(3000);
    ctx.expect(ours(s) === 1, `setting off: this module plays one Frightened loop (${show(s)})`);
    ctx.expect(theirs(s) === 0, `setting off: BLFX plays none (${show(s)})`);

    // 4. BLFX setting back on while Frightened is set: this module's loop goes.
    await set(true);
    s = await seen(2500);
    ctx.expect(ours(s) === 0, `setting back on: this module's loop goes (${show(s)})`);

    // 5. Removed: no loop left.
    await toggle(false);
    s = await seen(2500);
    ctx.expect((ours(s) === 0) && (theirs(s) === 0), `Frightened removed: no loop left (${show(s)})`);
  }
};
