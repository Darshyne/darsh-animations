/**
 * The « Precast » window (journal §35), opened by a menu button of the module's settings (GM only): for each nature of an action
 * being prepared — the eight schools of magic, melee and ranged attacks, heals, features, items — the animation and the sound that
 * play on the token, the colour, a test button (played on this screen only, on the selected token) and a way back to the default.
 * Nothing is written before « Save ». The window wears the dnd5e system's look (`dnd5e2`, `--dnd5e-*` variables).
 */

import { MODULE_ID } from "../runtime/shared.mjs";
import { known } from "../runtime/sequencer.mjs";
import { precastValue, previewPrecast, resolvePlan, savePrecast } from "../runtime/precast.mjs";
import { GROUPS, PRECAST, SCHOOL_CIRCLES, SUGGESTED } from "../data/precast.mjs";
import { defaultPrecast, normalizePrecast, precastPlan, resetPrecastEntry, setPrecastChoice } from "../core/precast.mjs";

const t = (key, data) => data ? game.i18n.format(`DARSHANIM.Precast.${key}`, data) : game.i18n.localize(`DARSHANIM.Precast.${key}`);
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

// Colours and fonts: the dnd5e system's variables only (set by `dnd5e2`, light and dark), each with a plain fallback.
const STYLE = `
.das-precast { display: flex; flex-direction: column; gap: 0.75rem; font-family: var(--dnd5e-font-roboto, sans-serif);
  --dpc-edge: var(--dnd5e-color-gold, #9f9275); --dpc-row: var(--dnd5e-background-5, rgb(0 0 0 / 5%));
  --dpc-field: var(--dnd5e-background-10, rgb(0 0 0 / 10%)); --dpc-head-1: var(--dnd5e-color-hd-1, #401f25);
  --dpc-head-2: var(--dnd5e-color-hd-2, #741b2b); }
.das-precast .hint { margin: 0; font-size: var(--font-size-12, 12px); opacity: 0.85; }
.das-precast .top { display: flex; align-items: center; gap: 0.75rem; padding: 0.4rem 0.6rem; border: 1px solid var(--dpc-edge);
  border-radius: 6px; background: var(--dpc-row); }
.das-precast .top label { display: flex; align-items: center; gap: 0.5rem; font-weight: bold; white-space: nowrap; }
.das-precast .top input[type=range] { width: 10rem; }
.das-precast .top .hint { flex: 1; }
.das-precast section { border: 1px solid var(--dpc-edge); border-radius: 6px; overflow: hidden; }
.das-precast section > header { display: flex; align-items: center; gap: 0.5rem; padding: 0.3rem 0.6rem; color: #fff;
  background: linear-gradient(to right, var(--dpc-head-1), var(--dpc-head-2));
  font-family: var(--dnd5e-font-roboto-slab, serif); font-weight: bold; }
.das-precast section > header label { display: flex; align-items: center; gap: 0.4rem; flex: 1; cursor: pointer; }
.das-precast section > header small { font-family: var(--dnd5e-font-roboto, sans-serif); font-weight: normal; opacity: 0.85; }
.das-precast section.off .rows { opacity: 0.45; }
.das-precast .rows { display: grid; grid-template-columns: minmax(8.5rem, 1fr) 2fr 2fr auto; }
.das-precast .rows > div { padding: 0.3rem 0.5rem; border-top: 1px solid var(--dpc-field); display: flex; flex-direction: column;
  justify-content: center; gap: 0.2rem; min-width: 0; }
.das-precast .rows > .th { border-top: none; font-family: var(--dnd5e-font-roboto-condensed, sans-serif); font-size: var(--font-size-11, 11px);
  text-transform: uppercase; opacity: 0.75; padding-bottom: 0.1rem; }
.das-precast .nature { flex-direction: row !important; align-items: center; justify-content: flex-start !important; gap: 0.4rem !important; }
.das-precast .nature input[type=color] { width: 1.5rem; height: 1.5rem; padding: 0; border: 1px solid var(--dpc-edge); border-radius: 50%;
  background: none; cursor: pointer; flex: none; }
.das-precast .nature strong { font-family: var(--dnd5e-font-roboto-slab, serif); font-size: var(--font-size-13, 13px); }
.das-precast .nature .changed { color: var(--dnd5e-color-gold, #9f9275); font-size: 0.7em; }
.das-precast select, .das-precast input[type=text] { width: 100%; }
.das-precast .custom { display: flex; gap: 0.25rem; }
.das-precast .custom button { flex: none; width: 2rem; padding: 0; }
.das-precast .plays { font-size: var(--font-size-11, 11px); opacity: 0.7; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.das-precast .acts { flex-direction: row !important; align-items: center; gap: 0.25rem !important; }
.das-precast .acts button { width: 2rem; height: 2rem; padding: 0; line-height: 1; }
.das-precast footer { display: flex; gap: 0.5rem; }
.das-precast footer button { flex: 1; }
`;

const CUSTOM = "__custom__";

/** The names offered in a list for an entry: its own shipped ones, then the suggested ones — installed only, no doubles. */
function offered(key, field) {
  const own = (field === "animation") ? PRECAST[key].animations.map(a => a.name) : PRECAST[key].sounds;
  // A school's own circle comes right after the defaults of its row.
  const all = [...own, ...((field === "animation") ? [SCHOOL_CIRCLES[key], ...SUGGESTED.animations] : SUGGESTED.sounds)].filter(Boolean);
  return [...new Set(all)].filter(name => (name !== "native") && known(name));
}

/** One list (animation or sound) of an entry, with its free field when the choice is the GM's own name or file. */
function choiceField(value, key, field, custom) {
  const chosen = value.categories[key]?.[field] ?? "auto";
  const names = offered(key, field);
  const isCustom = custom.has(`${key}|${field}`) || !["auto", "none", "native", ...names].includes(chosen);
  const option = (v, label) => `<option value="${esc(v)}" ${(!isCustom && (chosen === v)) ? "selected" : ""}>${esc(label)}</option>`;
  const fixed = [option("auto", t("Choice.Auto")), option("none", t("Choice.None"))];
  if ( field === "animation" ) fixed.push(option("native", t("Choice.Native")));
  const free = isCustom ? `<div class="custom">
      <input type="text" data-custom="${field}" data-key="${key}" value="${esc(["auto", "none", "native"].includes(chosen) ? "" : chosen)}"
        placeholder="${esc(t("Choice.CustomHint"))}">
      <button type="button" data-action="browse" data-key="${key}" data-field="${field}" data-tooltip="${esc(t("Browse"))}">
        <i class="fa-solid fa-file-import"></i></button>
    </div>` : "";
  return `<select data-choice="${field}" data-key="${key}">
      ${fixed.join("")}
      ${names.length ? `<optgroup label="${esc(t("Choice.Installed"))}">${names.map(n => option(n, n)).join("")}</optgroup>` : ""}
      <option value="${CUSTOM}" ${isCustom ? "selected" : ""}>${esc(t("Choice.Custom"))}</option>
    </select>${free}`;
}

function renderBody(value, custom) {
  const v = normalizePrecast(value);
  const sections = GROUPS.map(group => {
    const rows = Object.keys(PRECAST).filter(key => PRECAST[key].group === group).map(key => {
      const plan = precastPlan(v, key);
      const plays = resolvePlan(plan);
      const changed = plan.custom.animation || plan.custom.sound || plan.custom.color;
      const playsAnimation = !plays.animation ? t("Plays.Nothing")
        : (plays.animation.name === "native" ? t("Choice.Native") : plays.animation.name);
      return `<div class="nature">
          <input type="color" data-color="${key}" value="${esc(plan.color)}" data-tooltip="${esc(t("Color"))}">
          <strong>${esc(t(`Nature.${key}`))}</strong>${changed ? `<i class="fa-solid fa-circle changed" data-tooltip="${esc(t("Changed"))}"></i>` : ""}
        </div>
        <div>${choiceField(v, key, "animation", custom)}<span class="plays" data-tooltip="${esc(playsAnimation)}">${esc(t("Plays.Now", { name: playsAnimation }))}</span></div>
        <div>${choiceField(v, key, "sound", custom)}<span class="plays" data-tooltip="${esc(plays.sound ?? t("Plays.Silent"))}">${esc(t("Plays.Now", { name: plays.sound ?? t("Plays.Silent") }))}</span></div>
        <div class="acts">
          <button type="button" data-action="test" data-key="${key}" data-tooltip="${esc(t("Test"))}"><i class="fa-solid fa-play"></i></button>
          <button type="button" data-action="resetEntry" data-key="${key}" ${changed ? "" : "disabled"} data-tooltip="${esc(t("ResetEntry"))}"><i class="fa-solid fa-rotate-left"></i></button>
        </div>`;
    }).join("");
    return `<section class="${v.groups[group] ? "" : "off"}">
      <header><label><input type="checkbox" data-group="${group}" ${v.groups[group] ? "checked" : ""}> ${esc(t(`Group.${group}`))}</label>
        <small>${esc(t(`GroupHint.${group}`))}</small></header>
      <div class="rows">
        <div class="th">${esc(t("Column.Nature"))}</div><div class="th">${esc(t("Column.Animation"))}</div>
        <div class="th">${esc(t("Column.Sound"))}</div><div class="th"></div>
        ${rows}
      </div>
    </section>`;
  }).join("");
  return `<style>${STYLE}</style>
  <div class="das-precast">
    <p class="hint">${esc(t("Intro"))}</p>
    <div class="top">
      <label>${esc(t("Volume"))} <input type="range" data-volume min="0" max="1" step="0.05" value="${v.volume}">
        <span data-volume-label>${Math.round(v.volume * 100)} %</span></label>
      <p class="hint">${esc(t("TestHint"))}</p>
    </div>
    ${sections}
    <footer>
      <button type="button" data-action="resetAll"><i class="fa-solid fa-rotate-left"></i> ${esc(t("ResetAll"))}</button>
      <button type="submit"><i class="fa-solid fa-floppy-disk"></i> ${esc(t("Save"))}</button>
    </footer>
  </div>`;
}

/** The window, built on demand (Foundry's classes exist only once loaded). */
let AppClass = null;
function PrecastApp() {
  if ( AppClass ) return AppClass;
  const { ApplicationV2 } = foundry.applications.api;
  AppClass = class extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-precast`,
      tag: "form",
      classes: ["dnd5e2", "titlebar", "das-themed", "das-precast-window"],
      window: { title: "DARSHANIM.Precast.Title", icon: "fa-solid fa-wand-sparkles", resizable: true, contentClasses: ["standard-form"] },
      position: { width: 860, height: 720 },
      form: { handler: this.onSubmit, closeOnSubmit: true },
      actions: {
        test: function(event, target) { this.test(target.dataset.key); },
        resetEntry: function(event, target) {
          for ( const field of ["animation", "sound"] ) this.custom.delete(`${target.dataset.key}|${field}`);
          this.value = resetPrecastEntry(this.value, target.dataset.key);
          this.render();
        },
        resetAll: function() { this.custom.clear(); this.value = defaultPrecast(); this.render(); },
        browse: function(event, target) { this.browse(target.dataset.key, target.dataset.field); }
      }
    };

    /** The value being edited; saved by « Save » only. */
    value = precastValue();
    /** The lists left on « my own… » while their field is still empty (`key|field`). */
    custom = new Set();

    static async onSubmit() {
      await savePrecast(this.value);
      ui.notifications.info(t("Saved"));
    }

    /** Plays the entry as edited, on the selected token, on this screen only. */
    async test(key) {
      const played = await previewPrecast({ category: key, value: this.value, local: true });
      if ( played?.error ) return ui.notifications.warn(t("NoToken"));
      if ( !played.animation && !played.sound ) ui.notifications.info(t("NothingPlays"));
      this.lastTest = played;
    }

    browse(key, field) {
      const FilePicker = foundry.applications.apps.FilePicker.implementation;
      new FilePicker({
        type: (field === "sound") ? "audio" : "imagevideo",
        current: this.value.categories[key]?.[field] ?? "",
        callback: path => { this.value = setPrecastChoice(this.value, key, field, path); this.render(); }
      }).render({ force: true });
    }

    async _renderHTML() {
      return renderBody(this.value, this.custom);
    }

    _replaceHTML(result, content) {
      const scroll = content.scrollTop;
      content.innerHTML = result;
      content.scrollTop = scroll;
    }

    _onRender(context, options) {
      super._onRender?.(context, options);
      const root = this.element;
      root.querySelectorAll("select[data-choice]").forEach(select => select.addEventListener("change", () => {
        const { key, choice: field } = select.dataset;
        const slot = `${key}|${field}`;
        if ( select.value === CUSTOM ) this.custom.add(slot);
        else { this.custom.delete(slot); this.value = setPrecastChoice(this.value, key, field, select.value); }
        this.render();
      }));
      root.querySelectorAll("input[data-custom]").forEach(input => input.addEventListener("change", () => {
        this.value = setPrecastChoice(this.value, input.dataset.key, input.dataset.custom, input.value);
        this.render();
      }));
      root.querySelectorAll("input[data-color]").forEach(input => input.addEventListener("change", () => {
        this.value = setPrecastChoice(this.value, input.dataset.color, "color", input.value);
        this.render();
      }));
      root.querySelectorAll("input[data-group]").forEach(input => input.addEventListener("change", () => {
        this.value = normalizePrecast({ ...this.value, groups: { ...this.value.groups, [input.dataset.group]: input.checked } });
        this.render();
      }));
      const volume = root.querySelector("input[data-volume]");
      volume?.addEventListener("input", () => {
        root.querySelector("[data-volume-label]").textContent = `${Math.round(Number(volume.value) * 100)} %`;
      });
      volume?.addEventListener("change", () => { this.value = normalizePrecast({ ...this.value, volume: Number(volume.value) }); });
    }
  };
  return AppClass;
}

/** Opens the window (GM). Returns it. */
export function openPrecast() {
  return new (PrecastApp())().render({ force: true });
}

/** The menu button of the module's settings (also a tool of the DAS settings window). */
export function registerPrecastMenu() {
  game.settings.registerMenu(MODULE_ID, "precastMenu", {
    name: "DARSHANIM.Precast.Menu.Name", label: "DARSHANIM.Precast.Menu.Label", hint: "DARSHANIM.Precast.Menu.Hint",
    icon: "fa-solid fa-wand-sparkles", restricted: true,
    type: class extends foundry.applications.api.ApplicationV2 {
      // Foundry instantiates the menu's type: the real window opens instead.
      render() { openPrecast(); return this; }
    }
  });
}
