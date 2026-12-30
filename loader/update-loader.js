/*
 * Starts IPTVnator TV from the newest downloaded update, or from the version
 * packaged in the app. Updates come from this repository's `tv-updates` branch.
 * Runs on Chromium 69 (Tizen 5.5) and newer: ES2017 only, no dependencies.
 *
 * An update is used only when it is newer than the running version, needs the
 * same app shell, and matches its SHA-256. One that fails to start is dropped.
 */
(function () {
    'use strict';
    var CONFIG = __UPDATE_CONFIG__; // { url, shell, time, bundle }
    var STATE = 'iptvnator-updater';
    var DATABASE = 'iptvnator-updater';
    var MAX_TRIES = 3;
    var READY_MS = 5000;
    var CHECK_AFTER_MS = 15000;
    var CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

    function readState() {
        try {
            return JSON.parse(localStorage.getItem(STATE)) || {};
        } catch (error) {
            return {};
        }
    }
    function writeState(state) {
        localStorage.setItem(STATE, JSON.stringify(state));
    }
    var running = { id: 'packaged', time: CONFIG.time };

    /* Downloaded code */
    function store(mode, work) {
        return new Promise(function (resolve, reject) {
            var opening = indexedDB.open(DATABASE, 1);
            opening.onupgradeneeded = function () {
                opening.result.createObjectStore('code');
            };
            opening.onerror = function () { reject(opening.error); };
            opening.onsuccess = function () {
                var db = opening.result;
                var transaction = db.transaction('code', mode);
                var request = work(transaction.objectStore('code'));
                transaction.oncomplete = function () {
                    db.close();
                    resolve(request && request.result);
                };
                transaction.onabort = transaction.onerror = function () {
                    db.close();
                    reject(transaction.error);
                };
            };
        });
    }
    function within(promise, ms) {
        return Promise.race([
            promise,
            new Promise(function (_, reject) {
                setTimeout(function () { reject(new Error('Timed out')); }, ms);
            }),
        ]);
    }

    function message(text) {
        var box = document.createElement('div');
        box.setAttribute('role', 'status');
        box.textContent = text;
        box.style.cssText =
            'position:fixed;right:48px;bottom:48px;z-index:99999;max-width:800px;' +
            'padding:20px 28px;border-radius:12px;background:#202c28;color:#fff;' +
            'font:24px sans-serif;pointer-events:none';
        document.body.appendChild(box);
        setTimeout(function () { box.remove(); }, 9000);
    }

    /* Start */
    function startPackaged() {
        var script = document.createElement('script');
        script.src = CONFIG.bundle;
        document.head.appendChild(script);
        setTimeout(checkForUpdate, CHECK_AFTER_MS);
    }
    function drop(id) {
        var state = readState();
        state.bad = (state.bad || []).filter(function (b) { return b !== id; }).concat(id).slice(-20);
        state.current = state.previous && state.previous.id !== id ? state.previous : null;
        state.previous = null;
        writeState(state);
    }
    function startUpdate(update, code) {
        var state = readState();
        var firstStart = !state.current.good;
        running = update;
        if (firstStart) {
            // Counted before starting: an update that freezes the TV never reports back.
            state.current.tries = (state.current.tries || 0) + 1;
            writeState(state);
        }
        var failed = false;
        function onError() { failed = true; }
        window.addEventListener('error', onError);
        var script = document.createElement('script');
        script.textContent = code;
        document.head.appendChild(script);
        if (!firstStart) {
            window.removeEventListener('error', onError);
            setTimeout(checkForUpdate, CHECK_AFTER_MS);
            return;
        }
        // An error counts only if it left the screen empty.
        setTimeout(function () {
            window.removeEventListener('error', onError);
            var app = document.getElementById('app');
            if (!app || !app.childElementCount) {
                console.warn('[updater] update did not start', update.id, failed);
                drop(update.id);
                location.reload();
                return;
            }
            var now = readState();
            if (now.current && now.current.id === update.id) {
                now.current.good = true;
                writeState(now);
            }
            message('IPTVnator TV updated to ' + update.name);
            setTimeout(checkForUpdate, CHECK_AFTER_MS);
        }, READY_MS);
    }
    function start() {
        var update;
        try {
            var state = readState();
            // A newly installed app can be newer than, or differ from, saved updates.
            if (state.current && (state.current.time <= CONFIG.time || state.current.shell !== CONFIG.shell)) {
                state.current = state.previous = null;
                writeState(state);
            }
            if (state.current && !state.current.good && (state.current.tries || 0) >= MAX_TRIES) {
                drop(state.current.id);
                state = readState();
            }
            update = state.current;
        } catch (error) {
            update = null;
        }
        if (!update) return startPackaged();
        within(store('readonly', function (s) { return s.get(update.id); }), 4000).then(
            function (code) {
                if (typeof code !== 'string' || !code) {
                    var state = readState();
                    state.current = state.previous = null;
                    writeState(state);
                    startPackaged();
                } else startUpdate(update, code);
            },
            startPackaged
        );
    }

    /* Check and download */
    var checking = false;
    function get(path) {
        return fetch(CONFIG.url + path, { cache: 'no-store' }).then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.arrayBuffer();
        });
    }
    function text(buffer) {
        return new TextDecoder('utf-8').decode(buffer);
    }
    async function checkForUpdate() {
        if (checking) return;
        checking = true;
        try {
            var update = JSON.parse(text(await get('update.json')));
            var state = readState();
            var known = Math.max(CONFIG.time, running.time, state.current ? state.current.time : 0);
            if (update.format !== 1 || !(update.time > known)) return;
            if ((state.bad || []).indexOf(update.id) >= 0) return;
            if (update.shell !== CONFIG.shell) {
                if (state.told !== update.id) {
                    state.told = update.id;
                    writeState(state);
                    message('IPTVnator TV ' + update.name + ' is out, but it must be installed from your computer.');
                }
                return;
            }
            var data = await get(update.file);
            if (sha256(new Uint8Array(data)) !== update.sha256) throw new Error('Checksum mismatch');
            var code = text(data);
            await store('readwrite', function (s) { return s.put(code, update.id); });
            state = readState();
            // Keep the last version that worked, to return to if this one fails.
            var previous = state.current && state.current.good ? state.current : state.previous || null;
            state.previous = previous;
            state.current = { id: update.id, name: update.name, time: update.time, shell: update.shell };
            writeState(state);
            await store('readwrite', function (s) {
                var keys = s.getAllKeys();
                keys.onsuccess = function () {
                    keys.result.forEach(function (key) {
                        if (key !== update.id && !(previous && key === previous.id)) s.delete(key);
                    });
                };
            });
        } catch (error) {
            console.warn('[updater]', error && error.message);
        } finally {
            checking = false;
        }
    }
    setInterval(checkForUpdate, CHECK_EVERY_MS);

    /* Web Crypto is unavailable to some packaged apps, so hash in JavaScript. */
    function sha256(bytes) {
        var k = [], h = [], n = 2, i, j;
        function fraction(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
        while (k.length < 64) {
            for (j = 2; j * j <= n && n % j; j++);
            if (j * j > n) {
                if (h.length < 8) h.push(fraction(Math.pow(n, 1 / 2)));
                k.push(fraction(Math.pow(n, 1 / 3)));
            }
            n++;
        }
        var size = ((bytes.length + 72) >> 6) << 6;
        var padded = new Uint8Array(size);
        padded.set(bytes);
        padded[bytes.length] = 0x80;
        var view = new DataView(padded.buffer);
        view.setUint32(size - 8, Math.floor(bytes.length / 536870912));
        view.setUint32(size - 4, (bytes.length << 3) >>> 0);
        var w = new Int32Array(64);
        function rotate(x, c) { return (x >>> c) | (x << (32 - c)); }
        for (var at = 0; at < size; at += 64) {
            for (i = 0; i < 64; i++) {
                if (i < 16) w[i] = view.getInt32(at + i * 4);
                else {
                    var a15 = w[i - 15], a2 = w[i - 2];
                    w[i] = w[i - 16] + w[i - 7] +
                        (rotate(a15, 7) ^ rotate(a15, 18) ^ (a15 >>> 3)) +
                        (rotate(a2, 17) ^ rotate(a2, 19) ^ (a2 >>> 10));
                }
            }
            var v = h.slice();
            for (i = 0; i < 64; i++) {
                var t1 = (v[7] + (rotate(v[4], 6) ^ rotate(v[4], 11) ^ rotate(v[4], 25)) +
                    ((v[4] & v[5]) ^ (~v[4] & v[6])) + k[i] + w[i]) | 0;
                var t2 = ((rotate(v[0], 2) ^ rotate(v[0], 13) ^ rotate(v[0], 22)) +
                    ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) | 0;
                v = [(t1 + t2) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
            }
            for (i = 0; i < 8; i++) h[i] = (h[i] + v[i]) | 0;
        }
        return h.map(function (x) { return ('0000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
    }

    start();
})();
