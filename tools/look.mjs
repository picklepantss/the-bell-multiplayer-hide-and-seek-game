// node tools/look.mjs out.jpg "x,y,z,tx,ty,tz" ...   contact sheet of the garden from given cameras
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright'); const [out, ...cams] = process.argv.slice(2), root = path.resolve('.');
const M = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { const f = path.join(root, new URL(q.url, 'http://x').pathname); fs.readFile(f, (e, b) => e ? r.writeHead(404).end() : r.writeHead(200, { 'content-type': M[path.extname(f)] || 'application/octet-stream' }).end(b)); }).listen(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), W = +(process.env.W || 720), H = +(process.env.H || 420), p = await b.newPage({ viewport: { width: W, height: H } });
p.on('console', m => m.type() === 'error' && console.log(m.text())); p.on('pageerror', e => console.log('ERR', e.message)); await p.goto(`http://localhost:${srv.address().port}/tools/look.html`); await p.waitForFunction('window.ready', null, { timeout: 60000 });
if (process.env.POSE) await p.evaluate(a => pose(a), JSON.parse(process.env.POSE));
const imgs = []; for (const c of cams) { const i = await p.evaluate(a => shot(...a), c.split(',').map(Number)); console.log(c, i.join(' ')); imgs.push((await p.screenshot({ type: 'jpeg', quality: 88 })).toString('base64')); }
const q = await b.newPage({ viewport: { width: W * Math.min(2, imgs.length), height: H * Math.ceil(imgs.length / 2) } }); await q.setContent(`<body style="margin:0;display:flex;flex-wrap:wrap">${imgs.map(i => `<img style="display:block" src="data:image/jpeg;base64,${i}">`).join('')}`); await q.screenshot({ path: out, type: 'jpeg', quality: 88 }); await b.close(); srv.close();
