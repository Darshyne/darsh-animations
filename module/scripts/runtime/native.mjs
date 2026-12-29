/**
 * The standalone rendering (SPEC §14): when neither BLFX nor Token Magic FX is there, a ring pulsing around the token, in the mood's
 * color (green positive, red negative, blue neutral). Nothing is written to a document: the active GM draws it at their end and
 * broadcasts it through the module's socket (`module.json`, `socket: true`); each client draws it on its canvas, above the tokens
 * (`canvas.interface`), and only on a token it sees.
 *
 * Not `canvas.ping`: it goes through the user's activity (`game.user.broadcastActivity`, client/canvas/board.mjs:1871-1895),
 * which also moves the GM's cursor on every player's screen.
 */

import { MODULE_ID } from "./shared.mjs";
import { NATIVE } from "../data/consumables.mjs";

const SOCKET = `module.${MODULE_ID}`;

/** Draws the rings on this client. `tokens`: token uuids; `color`: 0xRRGGBB. */
function draw({ tokens=[], color=0x40a0ff }={}) {
  if ( !canvas?.ready || !canvas.interface ) return 0;
  let drawn = 0;
  for ( const uuid of tokens ) {
    const token = fromUuidSync(uuid, { strict: false })?.object;
    if ( !token || (token.scene !== canvas.scene) || !token.visible ) continue;
    pulse(token, color);
    drawn++;
  }
  return drawn;
}

/** A ring that widens and fades, `NATIVE.rings` times, around the token. */
function pulse(token, color) {
  const g = new PIXI.Graphics();
  const { x, y } = token.center;
  g.position.set(x, y);
  canvas.interface.addChild(g);
  const size = Math.max(token.w, token.h);
  const start = performance.now();
  const total = NATIVE.duration * NATIVE.rings;
  const tick = () => {
    const elapsed = performance.now() - start;
    g.clear();
    if ( (elapsed >= total) || g.destroyed ) {
      canvas.app.ticker.remove(tick);
      if ( !g.destroyed ) g.destroy();
      return;
    }
    const t = (elapsed % NATIVE.duration) / NATIVE.duration;   // 0 → 1 in each ring
    const radius = size * (NATIVE.from + ((NATIVE.to - NATIVE.from) * t));
    const alpha = Math.sin(Math.PI * t);                       // appears, then fades
    g.beginFill(color, 0.18 * alpha).drawCircle(0, 0, radius).endFill();
    g.lineStyle(NATIVE.width, color, 0.9 * alpha).drawCircle(0, 0, radius);
  };
  canvas.app.ticker.add(tick);
}

/** On the active GM: draws at home and on all other clients. Returns the number of rings drawn here. */
export function playNative(tokens, color) {
  const payload = { action: "pulse", tokens: tokens.map(t => t.document?.uuid ?? t.uuid).filter(Boolean), color };
  game.socket.emit(SOCKET, payload);
  return draw(payload);
}

export function registerNative() {
  game.socket.on(SOCKET, payload => {
    if ( payload?.action === "pulse" ) draw(payload);
  });
}
