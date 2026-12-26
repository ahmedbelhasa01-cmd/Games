import { boot, run } from './boot';
import { parts } from './parts';
import { HitDebug } from './combat/debug';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
try {
  const k = await boot(canvas, document.body, parts); const dbg = new HitDebug(k.game); k.game.systems.push({ update: () => dbg.update() });
  // debug keys, documented in the README
  addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); dbg.toggle(); } else if (e.code === 'F4') { e.preventDefault(); k.game.player.god = !k.game.player.god; k.ui.toast({ title: k.game.player.god ? 'Debug: cannot be hurt' : 'Debug: mortal again' }); } });
  run(k);
} catch (e) {
  console.error(e); const m = document.createElement('p'); m.textContent = 'KNELL could not start. It needs a browser with WebGL 2 and hardware acceleration switched on.'; m.style.cssText = 'position:fixed;inset:auto 0 45%;text-align:center;color:#d9d3c2;font:20px Georgia,serif'; document.body.append(m);
}
