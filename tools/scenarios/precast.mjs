/**
 * Precast (journal §35): what plays on a token while its action is being prepared, and the window where the GM chooses it.
 * Needs DAS · Core with the `dnd5e-combat.usage` hook. Test arena, the Sorcerer:
 *  1. Fire Bolt used without a target (the engine aims): after the short delay a precast of the evocation school plays on the
 *     Sorcerer — or nothing when BLFX animates this spell itself (its own casting); the same with the Fighter's weapon, which
 *     BLFX never keeps (a pulse);
 *  2. Escape: the precast stops;
 *  3. the GM's choices are followed: the built-in drawing chosen for evocation plays as a drawing; the spell group switched off
 *     plays nothing;
 *  4. a use that leaves at once (target given, confirmed) ends with the card and leaves nothing playing;
 *  5. the window: one row per nature with its test and reset buttons, the dnd5e look, the test button plays on this screen, a
 *     change marks its row, « reset all » takes it back, closing without « Save » writes nothing.
 * With `DAS_CAPTURE_DIR` set, pictures of a precast playing and of the window are written there (the bench's GM page, read-only).
 * Put back: the setting, the window closed, the Zombie's hit points.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const MODULE = "darsh-animations";
const CORE = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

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
  const out = { effect: effect ? { visible: effect.visible, worldVisible: effect.worldVisible, worldAlpha: Math.round((effect.worldAlpha ?? 0) * 100) / 100,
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
  return { item: item.name, school: item.system.school ?? null };`;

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

    /**
     * 1–3 for one actor and one kind of action. Returns false when BLFX keeps this action for itself (nothing to check).
     */
    const prepared = async (token, kind, label) => {
      // 1. The aiming: the precast of this nature plays, and goes on.
      const aimed = await page(AIM, { token: token.id, kind, pan: true });
      if ( aimed.missing ) { ctx.log(`${label}: no such item on ${token.name}`); return false; }
      await pause(1200);
      let s = await api("precastState");
      ctx.log(`${label} — ${aimed.item}: ${JSON.stringify({ open: s.open, effects: s.effects, drawings: s.drawings, last: s.last })}`);
      if ( /BLFX/.test(s.last?.skipped ?? "") ) {
        ctx.log(`${label}: BLFX animates ${aimed.item} itself — its own casting plays, no precast (by design)`);
        await page(ESCAPE);
        await pause(1200);
        s = await api("precastState");
        ctx.expect(!s.open.length && !s.effects.length && !s.drawings, `${label}: Escape, nothing left`);
        return false;
      }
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
      if ( !category ) return true;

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
      return true;
    };

    const spell = await prepared(sorc, "spell", "spell");
    const weapon = await prepared(await ctx.token("Guerrier"), "weapon", "weapon attack");
    ctx.expect(spell || weapon, "at least one action showed its precast");
    const blfx = !spell;
    let s;

    // 4. A use that leaves at once.
    const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
    await ctx.settle(used.usageMessageId);
    await pause(1500);
    s = await api("precastState");
    ctx.log(`use on the Zombie: ${JSON.stringify(s.last)}`);
    ctx.expect(!s.open.length && !s.effects.length && !s.drawings, "a use that left: nothing playing, nothing open");
    if ( !blfx ) ctx.expect((s.last?.phase === "end") && (s.last?.reason === "used"), `ended ${s.last?.reason ?? "?"}`);

    // 5. The window.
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

    // A picture of a school's circle, played as the test button plays it (BLFX keeps the real casts of its spells).
    if ( process.env.DAS_CAPTURE_DIR ) {
      await api("previewPrecast", { tokenId: sorc.id, category: "spell.evo", ms: 4000 });
      await pause(1500);
      const circle = await shot(ctx, page, sorc, "circle-evocation");
      ctx.log(`evocation circle: ${JSON.stringify(circle.effect)}`);
      await pause(2200);
    }
  }
};
