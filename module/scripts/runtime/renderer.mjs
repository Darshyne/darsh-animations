/**
 * The rendering of consumables: the source of the "consumables" domain in the "Animation sources" window (runtime/sources.mjs,
 * SPEC §23), by default BLFX > JB2A + PSFX > Token Magic FX > standalone rendering (user decisions, 2026-10-13 and 2026-10-18). The
 * other domains read their own source (`pick(domain)`). The old `renderer` setting remains declared, hidden: it is only used to
 * draw the window's starting value.
 */

import { MODULE_ID, blfxActive, jb2aActive } from "./shared.mjs";
import { pickBackend } from "../core/consumables.mjs";
import { pick, sourcesSetting } from "./sources.mjs";

export const TOKENMAGIC = "tokenmagic";

export const tokenMagicActive = () => !!(game.modules.get(TOKENMAGIC)?.active && globalThis.TokenMagic);

/** The consumables renderer: "blfx", "jb2a", "tokenmagic", "native", or null (domain switched off). `setting`: an old name, to force. */
export function renderer(setting=null) {
  if ( setting ) return pickBackend(setting, { blfx: blfxActive(), jb2a: jb2aActive(), tokenmagic: tokenMagicActive() });
  return pick("consumables");
}

export function registerRenderer() {
  game.settings.register(MODULE_ID, "renderer", {
    name: "DARSHANIM.Settings.Renderer.Name", hint: "DARSHANIM.Settings.Renderer.Hint",
    scope: "world", config: false, type: String, default: "auto",
    choices: {
      auto: "DARSHANIM.Settings.Renderer.Auto",
      blfx: "DARSHANIM.Settings.Renderer.Blfx",
      jb2a: "DARSHANIM.Settings.Renderer.Jb2a",
      tokenmagic: "DARSHANIM.Settings.Renderer.TokenMagic",
      native: "DARSHANIM.Settings.Renderer.Native",
      none: "DARSHANIM.Settings.Renderer.None"
    }
  });
}

/**
 * For the scenarios: without argument, returns the sources value; with `value` (an old renderer name, "auto", "blfx"…, or a value
 * returned earlier), applies it and returns the old one (runtime/sources.mjs).
 */
export const rendererSetting = args => sourcesSetting(args);
