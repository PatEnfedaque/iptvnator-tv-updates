// node make-update.mjs <staged app> <output> <name> <commit> <commit time>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readStagedApp, selfContainedBundle, sha256 } from './staged-app.mjs';

const [dir, output, name, commit, time] = process.argv.slice(2);
if (!Number(time)) throw new Error('Usage: make-update.mjs <staged app> <output> <name> <commit> <commit time>');
const { bundle, shell } = readStagedApp(dir);
const code = selfContainedBundle(dir, bundle);
const hash = sha256(code);
const file = `app-${hash.slice(0, 16)}.js`;
mkdirSync(output, { recursive: true });
writeFileSync(join(output, file), code);
const update = { format: 1, id: hash.slice(0, 16), name, commit, time: Number(time), shell, file, sha256: hash };
writeFileSync(join(output, 'update.json'), JSON.stringify(update, null, 4) + '\n');
console.log(update);
