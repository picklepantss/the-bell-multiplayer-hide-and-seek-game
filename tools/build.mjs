// npm run build  ->  dist/, a folder any static host can serve from any address.
// There is nothing to compile: this copies what the browser needs, and refuses to
// finish if anything the game asks for is missing (letter case included, since
// GitHub Pages cares about it and a Mac or Windows disk doesn't).
//   BELL_SERVER=wss://example.com/ws   where friends meet; leave unset for bots only
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.join(ROOT, 'dist'), DIRS = ['client', 'shared', 'vendor', 'assets'];
const server = (process.env.BELL_SERVER || '').trim(); if (server && !/^wss:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(server)) { console.error(`BELL_SERVER should look like wss://example.com/ws, not "${server}"`); process.exit(1); }
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT);
for (const d of DIRS) fs.cpSync(path.join(ROOT, d), path.join(OUT, d), { recursive: true });
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), slot = '<meta name="bell-server" content="">'; if (!html.includes(slot)) throw new Error('index.html lost its bell-server tag');
fs.writeFileSync(path.join(OUT, 'index.html'), html.replace(slot, `<meta name="bell-server" content="${server || 'none'}">`)); fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

const files = new Set(fs.readdirSync(OUT, { recursive: true }).map(f => f.split(path.sep).join('/'))), bad = [], read = f => fs.readFileSync(path.join(OUT, f), 'utf8');
const need = (from, ref) => { if (/^(data:|#|https?:)/.test(ref)) return; if (ref.startsWith('/')) return bad.push(`${from}: "${ref}" starts at the domain root, which breaks under a sub-path`); const f = path.posix.normalize(path.posix.join(path.posix.dirname(from), ref)); if (!files.has(f)) bad.push(`${from}: missing ${f}`); };
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) need('index.html', m[1]); need('index.html', JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports.three);
for (const f of files) { if (/^(client|shared)\/.*\.js$/.test(f)) for (const m of read(f).matchAll(/\bfrom '([^']+)'/g)) { if (m[1] !== 'three') need(f, m[1]); } if (f.endsWith('.css')) for (const m of read(f).matchAll(/url\(([^)]+)\)/g)) need(f, m[1]); }
// textures are asked for by name, from inside the models
const has = n => files.has(`assets/tex/${n}.png`) || files.has(`assets/tex/${n}.jpg`), mats = new Set(JSON.parse(read('assets/world.json')).chunks.map(c => c.m)); for (const n of ['glow', 'spray']) mats.delete(n);
for (const n of [...mats, 'ground', 'groundlight', 'detail', 'sky', ...Object.keys(JSON.parse(read('assets/people.json'))).flatMap(n => n === 'mask' ? [n] : [n, 'face_' + n])]) if (!has(n)) bad.push(`models: missing texture ${n}`);
if (bad.length) { console.error('The build is not complete:\n  ' + bad.join('\n  ')); process.exit(1); }
const all = [...files].filter(f => fs.statSync(path.join(OUT, f)).isFile()); console.log(`dist/ is ready: ${all.length} files, ${(all.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) / 1e6).toFixed(1)} MB, friends meet at: ${server || 'nowhere (bots only)'}`);
