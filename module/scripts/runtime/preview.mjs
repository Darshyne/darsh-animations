/**
 * Play an animation of the table without going through a roll: to choose it and check it in game (GM, or MCP connector through
 * `call-module-api`). Same scope as the one BLFX gives a custom Auto-Rec macro
 * (BlfxMacroExecutor.executeMacro: a temporary script macro, the context keys as variables).
 *
 * An area animation (`createTemplate`) plays on a region: the preview places a temporary one of the template's shape (circle
 * around the source, cone or line towards the first target), then removes it. What is actually played is recorded
 * (runtime/recorder.mjs).
 */

import { aliasCommand, applyParams } from "../core/blfx.mjs";
import { animations } from "./registry.mjs";
import { loadTemplates } from "./sync.mjs";
import { startRecording, stopRecording } from "./recorder.mjs";
import { loc } from "./shared.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A token by uuid, id or name, on the viewed scene. */
function tokenOf(ref) {
  if ( !ref ) return null;
  if ( ref instanceof foundry.canvas.placeables.Token ) return ref;
  const byUuid = String(ref).includes(".") ? fromUuidSync(ref)?.object : null;
  return byUuid ?? canvas.tokens.get(ref) ?? canvas.tokens.placeables.find(t => t.name === ref) ?? null;
}

/** The temporary region of an area animation: the template's shape, from the source towards the target. */
async function temporaryRegion(template, sourceToken, target) {
  const size = canvas.grid.size;
  const { x, y } = sourceToken.center;
  const to = target?.center ?? { x: x + size, y };
  const rotation = Math.toDegrees(Math.atan2(to.y - y, to.x - x));
  const shapes = {
    circle: [{ type: "circle", x, y, radius: size * 2 }],
    square: [{ type: "rectangle", x: x - size, y: y - size, width: size * 2, height: size * 2 }],
    cone: [{ type: "cone", x, y, radius: size * 6, angle: 53.13, rotation }],
    line: [{ type: "line", x, y, length: size * 6, width: size, rotation }]
  }[template];
  if ( !shapes ) return null;
  const ft = canvas.scene.grid.distance;
  const [region] = await canvas.scene.createEmbeddedDocuments("Region", [{
    name: loc("Preview.Region"), shapes, visibility: CONST.REGION_VISIBILITY.ALWAYS,
    ...(canvas.level?.id ? { levels: [canvas.level.id] } : {}),
    flags: { dnd5e: { dimensions: { size: (template === "circle" ? 2 : 6) * ft, width: ft, units: canvas.scene.grid.units } } }
  }]);
  return region ?? null;
}

/**
 * @param {object} args
 * @param {string} args.identifier         A key of the table.
 * @param {number} [args.index=0]          The animation of the list to play.
 * @param {string} args.source             The token the animation starts from.
 * @param {string[]} [args.targets=[]]     The targeted tokens.
 * @returns {Promise<object>}  What was played (effect and sound files), or the error.
 */
export async function preview({ identifier, index=0, source, targets=[] }={}) {
  const animation = animations()[identifier]?.[index];
  if ( !animation ) return { error: `no animation ${index} for "${identifier}"` };
  const sourceToken = tokenOf(source);
  if ( !sourceToken ) return { error: `source token not found: ${source}` };
  const targetTokens = targets.map(tokenOf).filter(Boolean);
  let region = null;
  startRecording();
  try {
    const command = animation.alias
      ? aliasCommand(animation.alias, animation.aliasTrigger ?? animation.trigger)
      : applyParams((await loadTemplates())[animation.template], animation.params);
    // The real item (on the source actor, otherwise the first actor of the world that has it): BLFX macros read the item or the
    // activity (`playOnlyForActivityType`).
    const own = actor => actor?.items.find(i => i.system.identifier === identifier);
    const item = own(sourceToken.actor) ?? game.actors.find(own)?.items.find(i => i.system.identifier === identifier) ?? null;
    const activity = item?.system.activities?.find(a => (!animation.activity || (a.type === animation.activity))
      && (!animation.activityId || (a.id === animation.activityId))) ?? null;
    if ( animation.trigger === "createTemplate" ) region = await temporaryRegion(animation.template ?? "circle", sourceToken, targetTokens[0]);
    const macro = new CONFIG.Macro.documentClass({ name: "darsh-animations preview", type: "script",
      command: `return await (async () => {\n${command}\n})();` });
    await macro.execute({ sourceToken, targetTokens, templateDocument: region, item, roll: undefined, activity, effect: null, data: null });
    await pause(400);
    return { played: identifier, index, trigger: animation.trigger, source: sourceToken.name, targets: targetTokens.map(t => t.name),
      ...stopRecording() };
  } catch(err) {
    return { identifier, index, error: err.message, ...stopRecording() };
  } finally {
    if ( region && canvas.scene.regions.has(region.id) ) await region.delete().catch(() => null);
  }
}

/** The whole table, entry by entry: what was played, or the error. */
export async function previewAll({ source, targets=[], only=null, gap=600 }={}) {
  const report = [];
  for ( const [identifier, list] of Object.entries(animations()) ) {
    if ( only && !only.some(o => identifier.includes(o)) ) continue;
    for ( let index = 0; index < list.length; index++ ) {
      const r = await preview({ identifier, index, source, targets });
      report.push({ identifier, index, trigger: list[index].trigger, effects: r.effects?.length ?? 0, sounds: r.sounds?.length ?? 0,
        files: [...(r.effects ?? []), ...(r.sounds ?? [])].filter(Boolean).map(f => String(f).split("/").pop()).slice(0, 4), error: r.error ?? null });
      await pause(gap);
    }
  }
  return report;
}
