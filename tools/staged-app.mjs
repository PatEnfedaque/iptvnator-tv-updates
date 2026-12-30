// Reads the staged Samsung app that IPTVnator's `tv:verify-build` writes to dist/tv-tizen-input.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const bundleTag = /<script defer src="(\.\/assets\/[^"]+\.js)"><\/script>/;

export function readStagedApp(dir) {
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    const bundle = html.match(bundleTag)?.[1];
    const scripts = html.match(/<script/g).length;
    if (!bundle || scripts !== 2 || /<link/.test(html))
        throw new Error('IPTVnator changed how the TV app starts; the updater needs changes.');
    const config = readFileSync(join(dir, 'config.xml'), 'utf8');
    // What an update cannot change: the page and the app's permissions. Its version may differ.
    const shell = sha256(
        (html.replace(bundleTag, '') + config.replace(/(<widget[^>]*?\sversion=")[^"]*/, '$1'))
            .replace(/\s+/g, '')
    );
    return { html, bundle, bundleTag, shell };
}

const types = { woff2: 'font/woff2', woff: 'font/woff', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

/** The app's JavaScript with its fonts and images embedded, so an update is one file. */
export function selfContainedBundle(dir, bundle) {
    let code = readFileSync(join(dir, bundle), 'utf8');
    const files = [
        ...readdirSync(dir).filter((f) => !['assets', 'index.html', 'config.xml', 'icon.png'].includes(f)),
        ...readdirSync(join(dir, 'assets')).filter((f) => !bundle.endsWith('/' + f)).map((f) => 'assets/' + f),
    ];
    for (const file of files) {
        const name = file.split('/').pop();
        const type = types[name.split('.').pop()];
        if (!type) throw new Error(`Cannot embed ${file} in an update`);
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const data = `data:${type};base64,${readFileSync(join(dir, file)).toString('base64')}`;
        code = code.replace(
            new RegExp('([`\'"(])(?:\\./)?(?:assets/)?' + escaped + '(?=[`\'")])', 'g'),
            (_, quote) => quote + data
        );
        if (code.includes(name)) throw new Error(`Cannot embed ${file} in an update`);
    }
    return code;
}
