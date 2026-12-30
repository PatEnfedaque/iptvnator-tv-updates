// node make-shell.mjs <staged app> <update URL> <commit time>   Adds the updater to a staged app.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readStagedApp } from './staged-app.mjs';

const [dir, url, time] = process.argv.slice(2);
if (!/^https?:\/\/.+\/$/.test(url ?? '') || !Number(time))
    throw new Error('Usage: make-shell.mjs <staged app> <update URL ending in /> <commit time>');
const { html, bundle, bundleTag, shell } = readStagedApp(dir);
const loader = readFileSync(new URL('../loader/update-loader.js', import.meta.url), 'utf8');
const config = JSON.stringify({ url, shell, time: Number(time), bundle });
writeFileSync(join(dir, 'update-loader.js'), loader.replace('__UPDATE_CONFIG__', () => config));
writeFileSync(join(dir, 'index.html'), html.replace(bundleTag, '<script defer src="./update-loader.js"></script>'));
