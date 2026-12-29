/**
 * SPEC §21, lot 3 bis: a JB2A loop on the token as long as a condition lasts (Frightened, Charmed, Poisoned, Stunned, Paralyzed,
 * Restrained…), removed with the condition. Table: data/conditions.mjs; choice: core/conditions.mjs.
 *
 * The active GM sets and stops the loops: **persistent** Sequencer effects (`persist()`), attached to the token and named
 * `darsh-condition-<status>` — Sequencer broadcasts them to all clients and keeps them on reload. On each change of an actor's
 * active effect, and on each scene display, the actor's statuses are compared with the loops running on its tokens.
 * BLFX's own setting decides for the conditions it animates (`blfx: true`): with BLFX active and « BLFX Status Condition Animation » on,
 * they are left to it; off, this module plays them (runtime/blfxmap.mjs, `blfxPlaysConditions`).
 * Sequencer hides an effect according to the viewer's vision, like the rest.
 */
import { BLFX, MODULE_ID, jb2aActive, log } from "./shared.mjs";
import { known } from "./sequencer.mjs";
import { chain, domainOn } from "./sources.mjs";
import { BLFX_CONDITION_SETTING, blfxPlaysConditions } from "./blfxmap.mjs";
import { CONDITIONS, CONDITION_OPACITY } from "../data/conditions.mjs";
import { conditionDiff, conditionName, wantedConditions } from "../core/conditions.mjs";

const isExecutor = () => game.users.activeGM?.isSelf === true;
const pending = new Map();

/** The conditions whose loop is already running on this token. */
function playingOn(token) {
  const manager = globalThis.Sequencer?.EffectManager;
  if ( !manager ) return [];
  return Object.keys(CONDITIONS).filter(status => manager.getEffects({ object: token, name: conditionName(status) }).length);
}

/** Brings a token's loops in line with its actor's statuses. Returns `{ add, remove }` (what changed). */
export async function reconcile(token, { force=false }={}) {
  if ( !token?.actor || (token.scene !== canvas.scene) ) return { add: [], remove: [] };
  // « Animation sources » window: domain « conditions » on and JB2A usable. The conditions BLFX animates follow its own setting.
  const on = force || domainOn("conditions");
  const jb2a = force ? jb2aActive() : chain("conditions").includes("jb2a");
  const wanted = (on && jb2a) ? wantedConditions(token.actor.statuses, { blfx: blfxPlaysConditions() }) : [];
  const diff = conditionDiff(wanted, playingOn(token));
  for ( const status of diff.remove ) await Sequencer.EffectManager.endEffects({ object: token, name: conditionName(status) });
  const added = [];
  for ( const status of diff.add ) {
    const w = wanted.find(x => x.status === status);
    const file = w.animation.find(known);
    if ( !file ) continue;
    new Sequence({ moduleName: MODULE_ID }).effect().file(file).name(conditionName(status))
      .attachTo(token, { bindVisibility: true }).scaleToObject(w.scale).opacity(CONDITION_OPACITY).persist().fadeIn(400).fadeOut(400)
      .play();
    added.push(status);
  }
  if ( added.length || diff.remove.length ) log(`conditions on ${token.name}: +${added.join(", ") || "—"} −${diff.remove.join(", ") || "—"}`);
  return { add: added, remove: diff.remove };
}

/** After an active effect change: the actor's tokens on the viewed scene, once (grouped). */
function schedule(actor) {
  if ( !actor || !isExecutor() || !canvas.ready ) return;
  const key = actor.uuid;
  clearTimeout(pending.get(key));
  pending.set(key, setTimeout(() => {
    pending.delete(key);
    for ( const token of actor.getActiveTokens(false, false).filter(t => t.scene === canvas.scene) ) {
      reconcile(token).catch(err => console.error(`${MODULE_ID} | condition animation`, err));
    }
  }, 250));
}

const actorOf = effect => ((effect?.parent?.documentName === "Actor") ? effect.parent : effect?.parent?.actor) ?? null;

/** The whole viewed scene (on load, and when a setting changes). */
export async function reconcileScene() {
  if ( !isExecutor() || !canvas.ready ) return;
  for ( const token of canvas.tokens.placeables ) await reconcile(token).catch(() => {});
}

/** To check in game: sets the condition then removes it, or says what is running. `previewCondition({ token, status })`. */
export async function previewCondition({ token, status=null }={}) {
  const t = canvas.scene?.tokens.find(d => (d.id === token) || (d.name === token))?.object ?? null;
  if ( !t ) throw new Error(`token not found: ${token}`);
  if ( status ) await t.actor.toggleStatusEffect(status);
  await new Promise(r => setTimeout(r, 400));
  return { statuses: [...t.actor.statuses], playing: playingOn(t), result: await reconcile(t) };
}

export function registerConditions() {
  game.settings.register(MODULE_ID, "conditions", {
    name: "DARSHANIM.Settings.Conditions.Name", hint: "DARSHANIM.Settings.Conditions.Hint",
    scope: "world", config: false, type: Boolean, default: true, onChange: () => reconcileScene()
  });
  // BLFX's condition setting changed: who plays those conditions changed too.
  const blfxKey = `${BLFX}.${BLFX_CONDITION_SETTING}`;
  for ( const hook of ["createSetting", "updateSetting"] ) {
    Hooks.on(hook, s => { if ( s?.key === blfxKey ) reconcileScene().catch(err => console.error(`${MODULE_ID} | condition animations`, err)); });
  }
  for ( const hook of ["createActiveEffect", "deleteActiveEffect", "updateActiveEffect"] ) {
    Hooks.on(hook, effect => schedule(actorOf(effect)));
  }
  Hooks.on("canvasReady", () => setTimeout(() => reconcileScene().catch(err => console.error(`${MODULE_ID} | condition animations`, err)), 1000));
}
