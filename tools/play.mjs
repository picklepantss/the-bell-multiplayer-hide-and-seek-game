// Opens the real game in a real browser against the real server and takes pictures.
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
export async function launch(port = 8099, n = 1, vp = { width: 960, height: 540 }, ctx = {}) {
  const srv = spawn('node', ['server/server.js'], { env: { ...process.env, PORT: port }, stdio: 'inherit' }); process.on('exit', () => srv.kill()); await new Promise(r => setTimeout(r, 700)); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), pages = [];
  for (let i = 0; i < n; i++) { const c = await b.newContext({ viewport: vp, ...ctx }), p = await c.newPage(); p.on('console', m => m.type() === 'error' && console.log('console:', m.text())); p.on('pageerror', e => console.log('PAGE ERROR', e.message, e.stack?.split('\n')[1])); p.setDefaultTimeout(25000); const boom = new Promise((_, j) => p.on('pageerror', e => j(e))); boom.catch(() => {}); await p.goto(`http://localhost:${port}/?debug`); await Promise.race([boom, p.waitForFunction('window.ready')]).catch(async e => { await b.close(); srv.kill(); throw e; }); pages.push(p); }
  return { pages, b, close: async () => { await b.close(); srv.kill(); } };
}
