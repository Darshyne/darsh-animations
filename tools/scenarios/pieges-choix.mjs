/**
 * What the GM chose for a trap in DAS · Loot & Trade is followed (core/traps.mjs `trapLeft`), at the GM's. A real trap token is set off on a
 * creature, and everything Sequencer starts is written down, whoever asks for it — ours, or BLFX's from the trap's own token:
 *  1. « default »: our image and our sound;
 *  2. an image chosen in the zone: our sound alone; 3. a sound chosen: our image alone; 4. both on the trap: our image alone;
 *  5. « none » twice: nothing at all; 6. nothing either with the JB2A rendering;
 *  7. the same activity used by hand, no trap set off: played as any creature's attack.
 * Each time one image and one sound at most: the use of the trap's activity must not be played as a creature's attack on top.
 * The scene and the trap are those of Loot & Trade's own scenarios (its repository, beside this one).
 */
import { trapTokenScene } from "../../../Foundry dnd5e butin et commerce/tools/lib/trap-token-scene.mjs";

const LOCAL = `
  const { fireTrap } = await import(S + "runtime/traps.mjs"), states = await import(S + "runtime/trap-token-state.mjs");
  const ART = { mode: "pick", src: "icons/environment/traps/spiked-wall.webp" }, TUNE = { mode: "pick", src: "sounds/lock.wav" }, AUTO = { mode: "auto", src: "" }, NONE = { mode: "none", src: "" };
  const strike = async ({ animation=AUTO, sound=AUTO, onTrap={ animation: AUTO, sound: AUTO } }) => {
    await trap().update({ ["flags." + L + ".trap"]: { animation, sound, onTrap } }); await states.setTrapState(states.tokenTrap(trap()), "spotted"); await wait(300);
    const out = { effects: [], sounds: [], told: 0 };
    const hooks = [["createSequencerEffect", e => out.effects.push([e?.data?.moduleName ?? null, String(e?.data?.file ?? e?.data?.text ?? "")].join(" "))], ["createSequencerSound", s => out.sounds.push([s?.moduleName ?? null, String(s?.src ?? s?.file ?? s)].join(" "))], [L + ".trapFired", () => { out.told++; }]].map(([name, fn]) => [name, Hooks.on(name, fn)]);
    fireTrap(trapHandle(trap()), scene.tokens.get(args.walker)); await until(() => out.told, 4000); await wait(3000);
    for ( const [name, id] of hooks ) Hooks.off(name, id);
    return out;
  };`;

export default {
  name: "animations — a trap's own image and sound, chosen by the GM, replace ours; « none » is silence",
  levels: ["full", "essentials"],
  kind: "regression",

  async run(ctx) {
    const set = await trapTokenScene(ctx, "animations choices");
    if ( !set ) return;
    const gm = (code, extra) => set.gm(LOCAL + code, extra);
    const placed = await gm(`const api = game.modules.get("darsh-animations")?.api; const { token } = await drop("Actor", args.darts, 650, 650);
      return { trap: token?.id, renderer: api?.renderer?.(), follows: api?.trapChoices === true, blfx: game.modules.get("boss-loot-assets-premium")?.active === true };`);
    ctx.log(`placed: ${JSON.stringify(placed)}`);
    if ( !ctx.expect(placed?.trap && placed.follows, "a trap on the scene; the module says that it follows the choices") ) return;
    const plays = async (what, choices, [effect, sound]) => {
      const r = await gm(`return strike(${choices});`, { trap: placed.trap });
      ctx.log(`${what}: ${JSON.stringify(r)}`);
      ctx.expect(r?.told === 1 && r.effects.length === Number(effect) && r.sounds.length === Number(sound), `${what}: ${effect ? "one image" : "no image"}, ${sound ? "one sound" : "no sound"} of this module or of BLFX`);
    };
    await plays("« default »", "{}", [true, true]);
    await plays("an image chosen in the zone", "{ animation: ART }", [false, true]);
    await plays("a sound chosen in the zone", "{ sound: TUNE }", [true, false]);
    await plays("an image and a sound chosen on the trap", "{ onTrap: { animation: ART, sound: TUNE } }", [true, false]);
    await plays("« none », image and sound", "{ animation: NONE, sound: NONE }", [false, false]);

    const renderer = value => gm(`return game.modules.get("darsh-animations").api.rendererSetting(args.value === undefined ? {} : { value: args.value });`, { value });
    const before = await renderer();
    ctx.restore(() => renderer(before));
    await renderer("jb2a");
    await plays("JB2A rendering, « none »", "{ animation: NONE, sound: NONE }", [false, false]);
    const byHand = await gm(`const activity = trap().actor.items.map(i => i.system.activities?.contents[0]).find(Boolean);
      if ( !activity ) return { none: true };
      const effects = [], id = Hooks.on("createSequencerEffect", e => effects.push(String(e?.data?.file ?? "")));
      canvas.tokens.setTargets([args.walker], { mode: "replace" });
      try { const use = await activity.use({ consume: false, create: { measuredTemplate: false } }, { configure: false }); if ( !(await until(() => effects.length, 2500)) ) await activity.rollDamage({}, { configure: false }, { data: { system: { origin: use?.message?.id } } }); await until(() => effects.length, 3000); }
      finally { Hooks.off("createSequencerEffect", id); canvas.tokens.setTargets([], { mode: "replace" }); }
      return { effects };`, { trap: placed.trap });
    ctx.log(`by hand: ${JSON.stringify(byHand)}`);
    ctx.expect(byHand?.effects?.length > 0, "the same activity used by hand, no trap set off: animated like any attack");
  }
};
