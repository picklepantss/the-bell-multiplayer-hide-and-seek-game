import fs from 'node:fs'; import { GARDEN } from '../shared/garden.js';
fs.writeFileSync(new URL('../blender/map.json', import.meta.url), JSON.stringify(GARDEN, (k, v) => typeof v === 'number' ? +v.toFixed(4) : v)); console.log('map.json written');
