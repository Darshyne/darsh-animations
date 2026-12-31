/**
 * Page-side code of the scenarios on the BLFX macros that act on the game: one use of an item on the client that runs it (the GM's
 * through `run-script`, a player's through `ctx.asPlayer`), its destination given up or clicked with real key and pointer events, then
 * a plain left click on the scene — the click that made a picker left armed move the caster.
 *
 * `args`: `scene`, `token`, `item`, `slot` ("spell2"…, or null), `to` (where to click while a destination is asked, null: Escape),
 * `aim` (false: no destination is expected, nothing is waited for), `aimWait` (ms, for an aim that comes after attacks), `click` (the plain
 * click), `targets`, `settle` (ms after it), `right` (a right click there before giving up), `vanilla` (used « without DAS »), `hand` (then the
 * token is moved there by hand, as a drag does), `watch` (other tokens whose moves are told), `refused` (a space DAS · Core refuses, clicked
 * first: its window is answered « give up », the aim then opens again; `out.refusal`: what was seen).
 * Returns the moves of the caster, its slots, what Sequencer created on this client, and what was left open (`left`: the windows opened since
 * and still there); `writes`: each movement mode and each light written on the token; `state`: the token once the use is over.
 */
export const USE = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const anim = game.modules.get("darsh-animations").api;
if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene)?.view(); await pause(4000); }
const tok = canvas.tokens.get(args.token);
const actor = tok?.actor;
if ( !actor?.isOwner ) return { error: "token not owned by this client" };
for ( let i = 0; (i < 20) && !actor.items.get(args.item); i++ ) await pause(250);
const item = actor.items.get(args.item);
if ( !item ) return { error: "item missing" };
const view = canvas.app.view;
const send = (type, at, o={}) => view.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y,
  pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...o }));
const click = async p => {
  const at = canvas.clientCoordinatesFromCanvas(p);
  send("pointermove", { x: 5, y: 5 }); await pause(120);
  send("pointermove", at); await pause(250);
  send("pointermove", { x: at.x + 1, y: at.y }); await pause(300);
  send("pointerdown", at, { button: 0, buttons: 1 }); await pause(60);
  send("pointerup", at, { button: 0, buttons: 0 }); await pause(500);
};
const rightClick = async p => {
  const at = canvas.clientCoordinatesFromCanvas(p);
  send("pointermove", at); await pause(250);
  send("pointerdown", at, { button: 2, buttons: 2 }); await pause(60);
  send("pointerup", at, { button: 2, buttons: 0 }); await pause(60);
  view.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, button: 2 }));
  await pause(700);
};
const press = async key => {
  for ( const type of ["keydown", "keyup"] ) { document.body.dispatchEvent(new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true })); await pause(80); }
  await pause(400);
};
// A picker of BLFX's own: its right click handler, put on the view itself.
const picker = () => (typeof view.oncontextmenu === "function") && !canvas.tokens._placementContext;
const disarm = async () => { if ( picker() ) await Promise.race([Promise.resolve(view.oncontextmenu(new MouseEvent("contextmenu", { cancelable: true }))).catch(() => null), pause(1500)]); };
// The window of a refusal: the one with both « do it anyway » and « give up ». Answered as a click on « give up ».
const refusal = () => {
  for ( const app of foundry.applications.instances.values() ) {
    const buttons = [...(app.element?.querySelectorAll?.("button") ?? [])];
    const text = b => (b.textContent ?? "").trim();
    if ( !buttons.some(b => /anyway|quand m[eê]me/i.test(text(b))) ) continue;
    const no = buttons.find(b => /give up|renoncer|cancel|annuler/i.test(text(b)));
    if ( no ) return { title: app.title, no };
  }
  return null;
};
const uses = () => item.system.uses?.spent ?? null;
const slots = () => Object.fromEntries(Object.entries(actor.system.spells ?? {}).filter(([, s]) => s?.max).map(([k, s]) => [k, s.value]));
await disarm();
canvas.tokens._cancelMovementPlanning?.();
tok.control({ releaseOthers: true });
canvas.tokens.setTargets(args.targets ?? []);
await canvas.animatePan({ x: tok.center.x + (4 * canvas.grid.size), y: tok.center.y, scale: 0.4, duration: 0 });
await pause(300);
const known = new Set(game.messages.contents.map(m => m.id));
const windows = () => [...foundry.applications.instances.values(), ...Object.values(ui.windows ?? {})].filter(a => a.rendered && (a.hasFrame ?? true));
const former = new Set(windows());
const place = () => tok.document._source.x + "," + tok.document._source.y;
const out = { user: game.user.name, gm: game.user.isGM, from: place(), slots: slots(), uses: uses(), moves: [], steps: [], writes: [] };
const written = Hooks.on("updateToken", (doc, changes) => { if ( doc.id !== tok.id ) return;
  if ( "movementAction" in changes ) out.writes.push("mode " + changes.movementAction); if ( "light" in changes ) out.writes.push("light " + JSON.stringify(changes.light)); });
const moved = Hooks.on("moveToken", (doc, movement, _op, user) => { if ( args.watch?.includes(doc.id) ) (out.others ??= []).push(doc.name + " → " + doc._source.x + "," + doc._source.y); if ( doc.id === tok.id ) out.moves.push({ to: doc._source.x + "," + doc._source.y,
  action: movement.passed.waypoints.at(-1)?.action ?? null, by: user?.name ?? null }); });
anim.startRecording();
try {
  const activity = item.system.activities.contents[0];
  out.activity = activity.name + " (" + activity.type + ")";
  Promise.resolve(activity.use({ event: new MouseEvent("click"), ...(args.slot ? { spell: { slot: args.slot } } : {}), "dnd5e-combat": args.vanilla ? { vanilla: true } : { confirmed: true } }, { configure: false },
    args.vanilla ? { data: { flags: { "dnd5e-combat": { vanilla: true } } } } : {}))
    .then(r => { out.returned = r ? "used" : "nothing"; }, err => { out.returned = "error: " + String(err?.message ?? err).slice(0, 200); });
  if ( args.aim !== false ) {
    const aiming = () => !!canvas.tokens._movementPlanningContext;
    for ( const stop = Date.now() + (args.aimWait ?? 12000); !aiming() && (Date.now() < stop); ) await pause(150);
    out.steps.push(aiming() ? "destination asked" : "no destination asked");
    await pause(900);
    if ( args.refused ) {
      await click(args.refused);
      let seen = null;
      for ( const stop = Date.now() + 8000; !(seen = refusal()) && (Date.now() < stop); ) await pause(150);
      out.refusal = { window: seen?.title ?? null, moves: out.moves.length, place: place() };
      out.steps.push(seen ? "refused, given up" : "NOT refused");
      seen?.no.click();
      for ( const stop = Date.now() + 6000; !aiming() && (Date.now() < stop); ) await pause(150);
      out.steps.push(aiming() ? "destination asked again" : "not asked again");
      await pause(900);
    }
    if ( args.to ) {
      await click(args.to);
      out.steps.push("destination clicked");
      // BLFX moves the token in the middle of its images, a few seconds after the click.
      for ( const stop = Date.now() + 8000; !out.moves.length && !out.others?.length && (Date.now() < stop); ) await pause(150);
    }
    else {
      if ( args.right ) {
        await rightClick(args.right);
        out.steps.push(aiming() ? "right click: still asked" : "right click: closed");
        out.pickerRight = picker();
      }
      if ( aiming() ) await press("Escape");
      if ( aiming() ) { canvas.tokens._cancelMovementPlanning(); out.steps.push("Escape played as the end of the planning"); }
      out.steps.push("given up");
    }
  } else await pause(args.wait ?? 4000);
  await pause(2500);
  if ( args.hand ) {
    out.before = anim.awaitedTeleports?.() ?? null;
    await tok.document.move([{ x: args.hand.x, y: args.hand.y, action: "walk" }], { constrainOptions: { ignoreWalls: true } });
    out.steps.push("moved by hand");
    await pause(2000);
  }
  out.after1 = place();
  out.picker = picker();
  // Those of tokens the scenario has deleted since are no longer of interest: they expire by themselves.
  out.awaited = anim.awaitedTeleports?.().filter(w => String(w.token).includes(".") ? fromUuidSync(w.token) : canvas.scene.tokens.has(w.token)) ?? null;
  if ( args.click ) { await click(args.click); out.steps.push("plain click"); await pause(args.settle ?? 4000); }
} finally { Hooks.off("moveToken", moved); Hooks.off("updateToken", written); }
const played = anim.stopRecording();
out.effects = played.effects; out.sounds = played.sounds; out.places = played.places;
out.after2 = place();
out.slotsAfter = slots();
out.usesAfter = uses();
out.cards = game.messages.contents.filter(m => !known.has(m.id)).map(m => m.type);
out.state = { mode: tok.document.movementAction, elevation: tok.document._source.elevation, light: tok.document.light.bright + "/" + tok.document.light.dim };
out.left = windows().filter(a => !former.has(a)).map(a => String(a.title || a.constructor.name));
out.crosshair = !!globalThis.Sequencer?.Crosshair && !!canvas.controls?.children?.some?.(c => /crosshair/i.test(c?.constructor?.name ?? ""));
await disarm();
canvas.tokens._cancelMovementPlanning?.();
canvas.tokens.setTargets([]);
return out;`;
