/**
 * A few numbers in a corner, to find out from afar why the game is slow on somebody's phone: they open it with `?stats`
 * in the address, play a little, and send a picture of the screen.
 */
import type { Stage } from '../game3d/stage';
import { h } from './dom';

/** How often the server is asked for a sign of life (ms). */
const PING_EVERY = 4000;

export function showStats(stage: Stage) {
  const box = h('pre', {
    style: {
      position: 'fixed',
      left: '8px',
      top: 'calc(64px + var(--safe-top))',
      zIndex: '9',
      margin: '0',
      padding: '6px 9px',
      borderRadius: '9px',
      background: 'rgba(10, 14, 36, 0.82)',
      color: '#fff',
      font: '11px/1.45 ui-monospace, monospace',
      pointerEvents: 'none',
    },
  });
  document.body.appendChild(box);

  let [asked, drawn, longest, last] = [0, 0, 0, performance.now()];
  /** The longest gap since the game was opened, joining a table included. */
  let ever = 0;
  let server = '…';
  stage.onFrame(() => void drawn++);
  const tick = (now: number) => {
    // (A hidden page is not asked for frames at all.)
    if (!document.hidden && now - last < 5000) longest = Math.max(longest, now - last);
    last = now;
    asked++;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const ping = async () => {
    const start = performance.now();
    const ok = await fetch('/api/health', { cache: 'no-store' }).then(
      (r) => r.ok,
      () => false,
    );
    server = ok ? `${Math.round(performance.now() - start)} ms` : 'no answer';
  };
  void ping();
  setInterval(() => void ping(), PING_EVERY);

  setInterval(() => {
    const { width, height } = stage.renderer.domElement;
    ever = Math.max(ever, longest);
    box.textContent = [
      // 30 a second here means that the phone itself holds back: Low Power Mode, or it is hot.
      `screen   ${asked}/s`,
      `drawn    ${drawn}/s`,
      `longest  ${Math.round(longest)} ms (ever ${Math.round(ever)})`,
      `picture  ${stage.tier} ${width}×${height}`,
      `server   ${server}`,
    ].join('\n');
    asked = drawn = longest = 0;
  }, 1000);
}
