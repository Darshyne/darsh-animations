/**
 * Precast (journal §35): what plays on a token while its action is being prepared, and the window where the GM chooses it.
 * Needs DAS · Core with the `dnd5e-combat.usage` hook. Test arena, the Sorcerer:
 *  1. Fire Bolt used without a target (the engine aims): after the short delay a precast of the evocation school plays on the
 *     Sorcerer, whatever library animates the spell itself afterwards (BLFX included: the precast is independent of it); the
 *     same with the Fighter's weapon (a pulse);
 *  2. Escape: the precast stops;
 *  3. the GM's choices are followed: the built-in drawing chosen for evocation plays as a drawing; the spell group switched off
 *     plays nothing;
 *  4. the launch: Fire Bolt aimed again, the target clicked — the precast played during the aiming, ends at the use (`used`) and
 *     is gone within its fade-out while the spell's own animation plays (the hand-over is measured and logged);
 *  5. a use that leaves at once (target given, confirmed) ends with the card and leaves nothing playing;
 *  6. the window: one row per nature with its test and reset buttons, the dnd5e look, the test button plays on this screen, a
 *     change marks its row, « reset all » takes it back, closing without « Save » writes nothing;
 *  7. the four shipped defaults (§35.2), each played as the test button plays it: the strands of energy (JB2A) recoloured to the
 *     school, the flare of light (BLFX), the marker (JB2A) and the wind (BLFX) of weapon attacks — drawn about twice the token
 *     (2.04), the two files that are not seamless loops doubled by a second copy half a cycle later; and a launch with the
 *     flare: both copies fade at the use;
 *  8. an item set to « no animation » by a per-item choice (journal §34: DAS · Homebrew's workshop, a pack) still shows its precast.
 * With `DAS_CAPTURE_DIR` set, pictures of a precast playing, of the hand-over at the launch and of the window are written there (the bench's GM page, read-only).
 * Put back: the setting, the window closed, the Zombie's hit points.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const MODULE = "darsh-animations";
const CORE = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The shipped defaults (data/precast.mjs), played one by one in step 7. */
const DEFAULTS = {
  "jb2a-strands-evocation": { name: "jb2a.energy_strands.complete.blue.01", category: "spell.evo", recolor: true },
  "jb2a-strands-necromancy": { name: "jb2a.energy_strands.complete.blue.01", category: "spell.nec", recolor: true },
  "jb2a-strands-abjuration": { name: "jb2a.energy_strands.complete.blue.01", category: "spell.abj", recolor: true },
  "blfx-flare": { name: "blfx.spell.cast.light_flare.2.center.color1", category: "spell.evo", recolor: true, overlap: 2000 },
  "jb2a-marker": { name: "jb2a.markers.01.blueyellow", category: "attack.melee" },
  "blfx-wind": { name: "blfx.spell.template.circle.emanating.aura9.loop.air_wind2.color8", category: "attack.melee", overlap: 3000 }
};

/** A PNG of the canvas, and the state of the effect drawn. */
async function shot(ctx, page, token, name) {
  const dir = process.env.DAS_CAPTURE_DIR;
  const r = await page(SHOT, { token: token.id, capture: !!dir });
  if ( dir && r.image ) {
    const file = join(dir, `precast-${name}.png`);
    writeFileSync(file, Buffer.from(r.image.split(",")[1], "base64"));
    ctx.log(`capture: ${file}`);
  }
  delete r.image;
  return r;
}

/** A PNG of the bench's GM page (Page.captureScreenshot: reads the page, changes nothing). */
async function capture(ctx, name) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( !dir ) return;
  try {
    const port = process.env.DAS_CAPTURE_CDP ?? { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
    if ( !port ) return ctx.log(`capture ${name}: no debugging port`);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = targets.find(t => (t.type === "page") && /\/game/.test(t.url));
    if ( !page ) return ctx.log(`capture ${name}: no game page on ${port}`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const data = await new Promise((resolve, reject) => {
      ws.onmessage = event => { const m = JSON.parse(event.data); if ( m.id === 1 ) (m.result ? resolve(m.result.data) : reject(new Error(JSON.stringify(m.error)))); };
      ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png" } }));
    });
    ws.close();
    const file = join(dir, `precast-${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    ctx.log(`capture: ${file}`);
  } catch ( err ) { ctx.log(`capture ${name}: ${err.message}`); }
}

/** The canvas alone (no window over it), centred on the token, and what the precast's effect looks like in the scene. */
const SHOT = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const token = canvas.tokens.get(args.token);
  canvas.pan({ x: token.center.x, y: token.center.y, scale: 1.6 });
  await wait(args.waitMs ?? 300);
  const effect = (globalThis.Sequencer?.EffectManager?.getEffects?.() ?? []).find(e => e.data?.name?.startsWith("${MODULE}.precast."));
  const bounds = effect?.getBounds?.();
  const all = (globalThis.Sequencer?.EffectManager?.getEffects?.() ?? []).filter(e => e.data?.name?.startsWith("${MODULE}.precast."));
  const out = { copies: all.length, file: String(effect?.data?.file ?? "").split("/").pop() || null,
    ratio: (effect && bounds) ? Math.round(bounds.width / (token.w * canvas.stage.scale.x) * 100) / 100 : null,
    filters: (effect?.data?.filters ?? []).map(f => f.className ?? f.type ?? "?"),
    effect: effect ? { visible: effect.visible, worldVisible: effect.worldVisible, worldAlpha: Math.round((effect.worldAlpha ?? 0) * 100) / 100,
    width: Math.round(bounds?.width ?? 0), height: Math.round(bounds?.height ?? 0) } : null };
  if ( args.capture ) {
    canvas.app.renderer.render(canvas.app.stage);
    out.image = canvas.app.renderer.view.toDataURL("image/png");
  }
  return out;`;

/** Starts the use without waiting for it (the aiming holds it), no target chosen; the view centred on the token. */
const AIM = `
  const token = canvas.tokens.get(args.token);
  const items = token.actor.items;
  const item = (args.kind === "spell") ? items.find(i => i.system?.identifier === "fire-bolt")
    : (items.find(i => (i.type === "weapon") && i.system?.equipped && i.system.activities?.some(a => a.type === "attack"))
      ?? items.find(i => (i.type === "weapon") && i.system.activities?.some(a => a.type === "attack")));
  if ( !item ) return { missing: true };
  const activity = item.system.activities.find(a => a.type === "attack");
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  token.control({ releaseOthers: true });
  if ( args.pan ) canvas.pan({ x: token.center.x, y: token.center.y, scale: 1.6 });
  activity.use({}, { configure: false }).catch(() => {});
  return { item: item.name, uuid: item.uuid, school: item.system.school ?? null };`;

/**
 * The launch: clicks the target of the aiming that is open (as the mouse would: the token under the pointer, a left click on the
 * board), then watches the hand-over for `ms` — every 50 ms, which Sequencer effects exist — from the `end` of the use. Returns
 * when the precast was last seen (its fade-out included, `fade`: its opacity over time), when the first other effect appeared,
 * and what those effects were. `shots`: canvas pictures
 * taken that many milliseconds after the end, kept on the page for `SHOTS`.
 */
const LAUNCH = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const round = n => Math.round(n);
  const target = canvas.tokens.get(args.target);
  const source = canvas.tokens.get(args.token);
  // The view on the caster, for the pictures (put back before each: the camera may follow the action).
  const frame = () => canvas.pan({ x: source.center.x, y: source.center.y, scale: args.scale ?? 1.6 });
  frame();
  await wait(300);
  let endAt = null, reason = null;
  const hook = Hooks.on("${CORE}.usage", e => { if ( e?.phase === "end" ) { endAt = performance.now(); reason = e.reason; } });
  const manager = globalThis.Sequencer?.EffectManager;
  const isPrecast = e => e.data?.name?.startsWith("${MODULE}.precast.");
  // The precast's effect is kept in hand: Sequencer takes it off its list as soon as it is ended, and destroys it after the fade-out.
  const held = (manager?.getEffects?.() ?? []).filter(isPrecast);
  const before = held.length + game.modules.get("${MODULE}").api.precastState().drawings;
  // The click: the target under the pointer, pressed and released on the board.
  const at = canvas.clientCoordinatesFromCanvas(target.center);
  const board = canvas.app.view;
  const init = { bubbles: true, cancelable: true, button: 0, clientX: at.x, clientY: at.y, pointerType: "mouse", pointerId: 1, isPrimary: true };
  board.dispatchEvent(new PointerEvent("pointermove", init));
  canvas.tokens.hover = target;
  board.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
  board.dispatchEvent(new PointerEvent("pointerup", init));
  const t0 = performance.now();
  const marks = [...(args.shots ?? [])];
  const shots = globalThis.__precastShots = {};
  const others = new Map();
  let precastLast = null, firstOther = null;
  const fade = [];
  while ( (performance.now() - t0) < (args.ms ?? 4000) ) {
    const now = performance.now();
    const t = endAt === null ? null : round(now - endAt);
    const effects = manager?.getEffects?.() ?? [];
    const drawings = game.modules.get("${MODULE}").api.precastState().drawings;
    const alive = held.some(e => !e.destroyed);
    if ( (alive || drawings) && (t !== null) ) precastLast = t;
    if ( alive && (t !== null) && (fade.length < 12) ) fade.push([t, ...held.map(e => e.destroyed ? null : Math.round((e.effectAlpha ?? e.alpha ?? 1) * 100) / 100)]);
    for ( const e of effects ) {
      if ( isPrecast(e) ) continue;
      const key = e.id ?? e.data?.id;
      if ( !others.has(key) ) {
        const file = String(e.data?.file ?? "");
        others.set(key, { at: t, sinceClick: round(now - t0), name: e.data?.name ?? null, file: file.split("/").slice(-2).join("/"),
          by: e.data?.moduleName ?? null, below: !!e.data?.belowTokens });
        if ( (firstOther === null) && (t !== null) ) firstOther = t;
      }
    }
    if ( (t !== null) && marks.length && (t >= marks[0]) ) {
      const mark = marks.shift();
      frame();
      canvas.app.renderer.render(canvas.app.stage);
      shots[mark] = canvas.app.renderer.view.toDataURL("image/png");
    }
    await wait(40);
  }
  Hooks.off("${CORE}.usage", hook);
  return { before, ended: endAt !== null, reason, endAfterClick: endAt === null ? null : round(endAt - t0), precastLast, fade,
    firstOther, others: [...others.values()], shots: Object.keys(shots) };`;

/** One of the pictures `LAUNCH` kept. */
const SHOTS = `
  const image = globalThis.__precastShots?.[args.mark] ?? null;
  if ( globalThis.__precastShots ) delete globalThis.__precastShots[args.mark];
  return { image };`;

const ESCAPE = `
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return true;`;

const WINDOW = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const api = game.modules.get("${MODULE}").api;
  const find = () => [...foundry.applications.instances.values()].find(a => a.id === "${MODULE}-precast") ?? null;
  let app = find();
  if ( args.open && !app ) { await api.openPrecast(); await wait(600); app = find(); }
  if ( !app ) return { open: false };
  if ( args.theme ) {
    await game.settings.set("${CORE}", "uiThemeUser", args.theme);
    await wait(600);
    await app.close(); await wait(300);
    await api.openPrecast(); await wait(700);
    app = find();
  }
  if ( args.test ) { app.element.querySelector('button[data-action="test"][data-key="' + args.test + '"]').click(); await wait(900); }
  if ( args.choose ) {
    const select = app.element.querySelector('select[data-choice="' + args.choose.field + '"][data-key="' + args.choose.key + '"]');
    select.value = args.choose.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(400);
  }
  if ( args.resetAll ) { app.element.querySelector('button[data-action="resetAll"]').click(); await wait(400); }
  const el = app.element;
  const out = { open: true, classes: [...el.classList], title: el.querySelector(".window-title")?.textContent ?? null,
    tests: el.querySelectorAll('button[data-action="test"]').length, groups: el.querySelectorAll("input[data-group]").length,
    selects: el.querySelectorAll("select[data-choice]").length, changed: el.querySelectorAll(".changed").length,
    natures: [...el.querySelectorAll(".nature strong")].map(n => n.textContent),
    untranslated: [...el.querySelectorAll("*")].some(n => !n.children.length && /DARSHANIM\\./.test(n.textContent)),
    edge: getComputedStyle(el.querySelector(".das-precast")).getPropertyValue("--dpc-edge").trim(),
    scheme: [...el.classList].filter(c => /^theme-|^das-theme/.test(c)), ink: getComputedStyle(el.querySelector(".das-precast")).color,
    paper: getComputedStyle(el.querySelector(".window-content")).backgroundColor,
    lastTest: app.lastTest ?? null, state: api.precastState() };
  if ( args.close ) { await app.close(); await wait(300); out.closed = !find(); }
  return out;`;

export default {
  name: "precast — a loop on the token while its action is prepared, stopped when it ends; the GM's window (§35)",

  async run(ctx) {
    const api = async (fn, args={}) => (await ctx.call("call-module-api", { moduleId: MODULE, fn, args, waitMs: 8000 })).result;
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result ?? {});
    const hook = await page(`return { usages: typeof game.modules.get("${CORE}")?.api?.ui?.usages, sequencer: !!globalThis.Sequence };`);
    if ( hook.usages !== "function" ) { ctx.log("DAS · Core without the usage lifecycle: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const before = await api("precastSetting");
    ctx.restore(() => api("precastSetting", { value: before }));
    ctx.restore(() => page(WINDOW, { close: true }).catch(() => {}));
    ctx.restore(() => page(ESCAPE).catch(() => {}));
    await api("precastSetting", { value: null });

    /** 1–3 for one actor and one kind of action. Returns the nature that played (null: the item is missing). */
    const prepared = async (token, kind, label) => {
      // 1. The aiming: the precast of this nature plays, and goes on.
      const aimed = await page(AIM, { token: token.id, kind, pan: true });
      if ( aimed.missing ) { ctx.expect(false, `${label}: no such item on ${token.name}`); return null; }
      await pause(1200);
      let s = await api("precastState");
      ctx.log(`${label} — ${aimed.item}: ${JSON.stringify({ open: s.open, effects: s.effects, drawings: s.drawings, last: s.last })}`);
      // The precast is independent of whatever animates the action itself: BLFX animating this spell changes nothing.
      const blfx = (kind === "spell") ? !!(await api("aaResolve", { item: aimed.uuid }))?.blfx : false;
      if ( kind === "spell" ) ctx.log(`${label}: BLFX ${blfx ? "animates" : "does not animate"} ${aimed.item} itself`);
      ctx.expect(!s.last?.skipped, `${label}: the use is not skipped${blfx ? ", though BLFX animates the spell" : ""} (${s.last?.skipped ?? "waiting"})`);
      const mine = s.open.find(e => e.token === token.id);
      const category = mine?.category ?? "";
      ctx.expect(category.startsWith(`${kind === "spell" ? "spell" : "attack"}.`), `${label}: a precast is open (${category || "none"})`);
      ctx.expect(!!mine?.playing && ((s.effects.length === 1) || (s.drawings === 1)), `${label}: it plays ${mine?.playing ?? "nothing"}${mine?.sound ? `, ${mine.sound}` : ""}`);
      await pause(1200);
      const seen = await shot(ctx, page, token, `playing-${kind}`);
      if ( !mine?.native ) ctx.expect(!!seen.effect?.worldVisible && (seen.effect.worldAlpha > 0.5) && (seen.effect.width > 20),
        `${label}: the effect is drawn in the scene (${JSON.stringify(seen.effect)})`);
      s = await api("precastState");
      ctx.expect((s.effects.length + s.drawings) === 1, `${label}: still playing two seconds later (a loop, not a one-shot)`);

      // 2. Escape stops it.
      await page(ESCAPE);
      await pause(1200);
      s = await api("precastState");
      ctx.expect(!s.open.length && !s.effects.length && !s.drawings, `${label}: Escape, nothing left (${s.effects.length} effect, ${s.drawings} drawing)`);
      ctx.expect((s.last?.phase === "end") && (s.last?.reason === "cancelled") && s.last?.played, `${label}: ended ${s.last?.reason}, after playing`);
      if ( !category ) return { category: null, blfx };

      // 3. The GM's choices.
      const group = category.split(".")[0];
      await api("precastSetting", { value: { categories: { [category]: { animation: "native", sound: "none", color: "#33ccff" } } } });
      await page(AIM, { token: token.id, kind });
      await pause(1200);
      s = await api("precastState");
      const drawn = s.open.find(e => e.token === token.id);
      ctx.expect(!!drawn?.native && (s.drawings === 1) && !s.effects.length && !drawn?.sound, `${label}: built-in drawing chosen — ${drawn?.playing ?? "nothing"}, silent`);
      await shot(ctx, page, token, `playing-${kind}-drawing`);
      await page(ESCAPE);
      await pause(1000);
      s = await api("precastState");
      ctx.expect(!s.drawings && !s.open.length, `${label}: Escape, the drawing goes`);

      await api("precastSetting", { value: { groups: { [group]: false } } });
      await page(AIM, { token: token.id, kind });
      await pause(1200);
      s = await api("precastState");
      ctx.expect(!s.open.length && /switched off/.test(s.last?.skipped ?? ""), `${label}: group switched off, nothing (${s.last?.skipped ?? JSON.stringify(s.last)})`);
      await page(ESCAPE);
      await pause(500);
      await api("precastSetting", { value: null });
      return { category, blfx };
    };

    const spell = await prepared(sorc, "spell", "spell");
    await prepared(await ctx.token("Guerrier"), "weapon", "weapon attack");
    let s;

    // 4. The launch: the precast plays during the aiming, ends at the use, and hands over to the spell's own animation.
    const dir = process.env.DAS_CAPTURE_DIR;
    const launch = async (label, tag) => {
      const aimed = await page(AIM, { token: sorc.id, kind: "spell" });
      await pause(1500);
      s = await api("precastState");
      const mine = s.open.find(e => e.token === sorc.id);
      ctx.expect(!!mine?.playing && ((s.effects.length + s.drawings) === 1), `${label}: the precast plays during the aiming (${mine?.playing ?? "nothing"})`);
      const h = await page(LAUNCH, { token: sorc.id, target: zombi.id, ms: 4500, shots: dir ? [0, 150, 300, 450, 700, 1200] : [] });
      ctx.log(`${label}: ${JSON.stringify(h)}`);
      if ( dir ) for ( const mark of h.shots ?? [] ) {
        const { image } = await page(SHOTS, { mark });
        if ( !image ) continue;
        const file = join(dir, `precast-handover-${tag}-${String(mark).padStart(4, "0")}ms.png`);
        writeFileSync(file, Buffer.from(image.split(",")[1], "base64"));
        ctx.log(`capture: ${file}`);
      }
      ctx.expect(h.ended && (h.reason === "used"), `${label}: the click launches ${aimed.item} — the use ends ${h.reason ?? "not at all"}`);
      s = await api("precastState");
      ctx.expect((s.last?.phase === "end") && (s.last?.reason === "used") && (s.last?.played === true), `${label}: the precast ended at the use, after playing (${JSON.stringify(s.last)})`);
      ctx.expect((h.precastLast ?? 0) <= 1000, `${label}: the precast is gone ${h.precastLast ?? 0} ms after the launch (fade-out, at most 1000 ms)`);
      ctx.expect(!s.open.length && !s.effects.length && !s.drawings, `${label}: nothing of the precast is left`);
      const own = (h.others ?? []).filter(o => o.at !== null);
      if ( spell?.blfx ) ctx.expect(own.length > 0, `${label}: the spell's own animation plays after the precast (${own.length} effect${own.length > 1 ? "s" : ""}, first ${h.firstOther} ms after the launch)`);
      if ( h.firstOther !== null ) ctx.log(`${label}: hand-over — the spell's first effect ${h.firstOther} ms after the launch, the precast `
        + ((h.precastLast === null) ? "already gone at the launch: one after the other, never together"
          : `last seen at ${h.precastLast} ms: ${Math.max(0, h.precastLast - h.firstOther)} ms together, the precast fading`));
      // The attack resolves on its own (the bench rolls without 3D dice): leave it the time to finish before the next use.
      await pause(2500);
    };
    await launch("launch", "library");
    // The same with the built-in drawing: it fades on every client by the module's socket.
    if ( spell?.category ) {
      await api("precastSetting", { value: { categories: { [spell.category]: { animation: "native", sound: "none" } } } });
      await launch("launch, built-in drawing", "drawing");
      await api("precastSetting", { value: null });
    }

    // 5. A use that leaves at once.
    const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
    await ctx.settle(used.usageMessageId);
    await pause(1500);
    s = await api("precastState");
    ctx.log(`use on the Zombie: ${JSON.stringify(s.last)}`);
    ctx.expect(!s.open.length && !s.effects.length && !s.drawings, "a use that left: nothing playing, nothing open");
    ctx.expect((s.last?.phase === "end") && (s.last?.reason === "used"), `ended ${s.last?.reason ?? "?"}`);

    // 6. The window.
    let w = await page(WINDOW, { open: true });
    if ( !ctx.expect(w.open, "the window opens") ) return;
    ctx.expect(w.classes.includes("dnd5e2") && !!w.edge, `dnd5e look: dnd5e2, the system's colours read (${w.edge})`);
    ctx.expect((w.tests === s.categories.length) && (w.selects === s.categories.length * 2) && (w.groups === 3),
      `${w.tests} natures with a test button, two lists each, ${w.groups} groups`);
    ctx.expect(!w.untranslated && !!w.title && !/DARSHANIM/.test(w.title), `texts translated (« ${w.title} », ${w.natures.slice(0, 3).join(", ")}…)`);
    await page(`canvas.tokens.get(args.token)?.control({ releaseOthers: true }); return true;`, { token: sorc.id });
    w = await page(WINDOW, { test: "spell.abj" });
    ctx.expect(!!w.lastTest && (w.lastTest.token === sorc.id) && (!!w.lastTest.animation || !!w.lastTest.sound),
      `test button: ${w.lastTest?.animation ?? "no animation"}${w.lastTest?.sound ? `, ${w.lastTest.sound}` : ""} on the selected token`);
    ctx.expect((w.state.effects.length + w.state.drawings) >= 1, "the test plays on this screen");
    await capture(ctx, "window");
    const theme = (await page(`return { theme: game.settings.get("${CORE}", "uiThemeUser") };`)).theme;
    ctx.restore(() => page(`await game.settings.set("${CORE}", "uiThemeUser", args.theme); return true;`, { theme }));
    const light = await page(WINDOW, { theme: "dnd5e-light" });
    await capture(ctx, "window-light");
    const dark = await page(WINDOW, { theme: "dnd5e-dark" });
    await capture(ctx, "window-dark");
    ctx.expect(light.scheme.includes("theme-light") && dark.scheme.includes("theme-dark") && (light.ink !== dark.ink),
      `light then dark: the text follows (${light.scheme.join(" ")} ${light.ink} | ${dark.scheme.join(" ")} ${dark.ink})`);
    await page(`await game.settings.set("${CORE}", "uiThemeUser", args.theme); return true;`, { theme });
    await page(WINDOW, { close: true });
    await page(WINDOW, { open: true });
    w = await page(WINDOW, { choose: { key: "attack.melee", field: "animation", value: "none" } });
    ctx.expect(w.changed === 1, `a change marks its row (${w.changed})`);
    w = await page(WINDOW, { resetAll: true });
    ctx.expect(w.changed === 0, "« reset all » takes it back");
    w = await page(WINDOW, { choose: { key: "attack.melee", field: "animation", value: "none" } });
    w = await page(WINDOW, { close: true });
    const after = await api("precastSetting");
    ctx.expect(w.closed && !Object.keys(after.categories ?? {}).length, "closed without « Save »: nothing written");
    await pause(3200);
    s = await api("precastState");
    ctx.expect(!s.effects.length && !s.drawings, "the test stopped by itself");

    // 7. The shipped defaults, each played as the test button plays it (on this screen only).
    const names = await page(`
      const db = globalThis.Sequencer?.Database;
      return Object.fromEntries(args.names.map(n => [n, !!db?.entryExists?.(n)]));`, { names: Object.values(DEFAULTS).map(d => d.name) });
    const fighter = await ctx.token("Guerrier");
    for ( const [tag, d] of Object.entries(DEFAULTS) ) {
      if ( !names[d.name] ) { ctx.log(`${tag}: ${d.name} is not installed on this bench — not played`); continue; }
      const token = d.category.startsWith("attack.") ? fighter : sorc;
      const value = { categories: { [d.category]: { animation: d.name, sound: "none" } } };
      const played = await api("previewPrecast", { tokenId: token.id, category: d.category, ms: 5200, value });
      await pause(d.overlap ? (d.overlap / 2) + 900 : 1500);
      const seen = await shot(ctx, page, token, `default-${tag}`);
      ctx.log(`${tag}: ${JSON.stringify({ played, ...seen })}`);
      ctx.expect(played?.animation === d.name, `${tag}: ${d.category} plays ${played?.animation ?? "nothing"}`);
      ctx.expect(!!seen.effect?.worldVisible && (seen.effect.width > 20), `${tag}: drawn in the scene (${seen.file})`);
      // A filter widens the bounds read (its padding): the size is only measured on an unfiltered effect.
      if ( !seen.filters.length ) ctx.expect((seen.ratio ?? 0) > 1.9 && (seen.ratio ?? 9) < 2.2, `${tag}: about 2.04 times the token (${seen.ratio})`);
      ctx.expect(seen.copies === (d.overlap ? 2 : 1), `${tag}: ${seen.copies} cop${seen.copies > 1 ? "ies" : "y"}${d.overlap ? " (not a seamless loop: a second one half a cycle later)" : ""}`);
      if ( d.recolor ) ctx.expect(seen.filters.length > 0, `${tag}: recoloured to the nature's colour (${seen.filters.join(", ") || "no filter"})`);
      else ctx.expect(!seen.filters.length, `${tag}: the file's own colours`);
      // A second picture a little later: the token is never bare between two cycles.
      if ( d.overlap ) {
        await pause(d.overlap / 2);
        const later = await shot(ctx, page, token, `default-${tag}-later`);
        ctx.expect(later.copies === 2, `${tag}: still two copies half a cycle later`);
      }
      await pause(4200);
      s = await api("precastState");
      ctx.expect(!s.effects.length && !s.copies, `${tag}: the test stopped by itself (${s.copies} left)`);
    }

    // A launch with the flare of light (what a world without JB2A plays): both copies fade at the use.
    if ( names[DEFAULTS["blfx-flare"].name] && spell?.category ) {
      await api("precastSetting", { value: { categories: { [spell.category]: { animation: DEFAULTS["blfx-flare"].name } } } });
      await page(AIM, { token: sorc.id, kind: "spell" });
      await pause(2200);
      s = await api("precastState");
      ctx.expect((s.effects.length === 1) && (s.copies === 2), `launch with the flare: ${s.copies} copies during the aiming`);
      const h = await page(LAUNCH, { token: sorc.id, target: zombi.id, ms: 4500, shots: dir ? [0, 300, 700] : [] });
      ctx.log(`launch with the flare: ${JSON.stringify(h)}`);
      if ( dir ) for ( const mark of h.shots ?? [] ) {
        const { image } = await page(SHOTS, { mark });
        if ( image ) writeFileSync(join(dir, `precast-handover-flare-${String(mark).padStart(4, "0")}ms.png`), Buffer.from(image.split(",")[1], "base64"));
      }
      s = await api("precastState");
      ctx.expect(h.ended && (h.reason === "used") && ((h.precastLast ?? 0) <= 1000) && !s.copies && !s.effects.length,
        `launch with the flare: gone ${h.precastLast ?? 0} ms after the launch, nothing left (${s.copies})`);
      await api("precastSetting", { value: null });
      await pause(2500);
    }

    // 8. A per-item choice « no animation » silences the item's own animations, not its precast.
    const SOURCE = "das-precast-scenario";
    ctx.restore(() => page(`return game.modules.get("${MODULE}").api.unregister(args.source);`, { source: SOURCE }).catch(() => {}));
    const muted = await page(`
      const api = game.modules.get("${MODULE}").api;
      const r = api.register(args.source, { items: { "fire-bolt": { none: true } } });
      return { errors: r.errors, choice: api.itemChoices?.()?.["fire-bolt"] ?? null };`, { source: SOURCE });
    ctx.expect(!muted.errors?.length, `Fire Bolt set to « no animation » by a per-item choice (${JSON.stringify(muted)})`);
    await page(AIM, { token: sorc.id, kind: "spell" });
    await pause(1500);
    s = await api("precastState");
    const still = s.open.find(e => e.token === sorc.id);
    ctx.expect(!s.last?.skipped && !!still?.playing && (s.effects.length === 1), `the silenced item still shows its precast (${still?.playing ?? s.last?.skipped ?? "nothing"})`);
    await shot(ctx, page, sorc, "silenced-item");
    await page(ESCAPE);
    await pause(1200);
    s = await api("precastState");
    ctx.expect(!s.open.length && !s.effects.length, "Escape, nothing left");
    await page(`return game.modules.get("${MODULE}").api.unregister(args.source);`, { source: SOURCE });
  }
};
