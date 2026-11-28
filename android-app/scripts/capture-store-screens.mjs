/* capture-store-screens.mjs — ambil ulang screenshot Play Store (1080x1920).
   Pakai Chrome headless lewat DevTools Protocol, viewport ponsel 432x768 @2.5x.

   Pemakaian:
     node scripts/capture-store-screens.mjs                     # semua screenshot
     node scripts/capture-store-screens.mjs beranda             # satu screenshot

   Situs statis harus sudah dilayani, misal: python -m http.server 8099
   lalu set BASE_URL=http://127.0.0.1:8099 (default di bawah).
*/
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8099';
const OUT_DIR = path.resolve(import.meta.dirname, '../play-store');
const WIDTH = 432;
const HEIGHT = 768;
const SCALE = 2.5;
const PORT = 9333;

const SHOTS = {
    beranda: {
        file: 'screenshot-01-beranda.png',
        url: `${BASE_URL}/index.html`,
        // tunggu angka armada terisi (bukan placeholder "–")
        ready: `document.getElementById('statUnit') && document.getElementById('statUnit').textContent.trim() !== '–'`
    },
    jenazah: {
        file: 'screenshot-02-form-jenazah.png',
        url: `${BASE_URL}/index.html`,
        ready: `document.getElementById('statUnit') && document.getElementById('statUnit').textContent.trim() !== '–'`,
        // pilih formulir jenazah, lalu gulir ke bagian tanggal meninggal
        before: `document.querySelector('.choice[data-type="jenazah"]')?.click();`,
        scrollTo: `document.getElementById('jDeathWrap')`
    },
    login: {
        file: 'screenshot-03-login.png',
        url: `${BASE_URL}/login.html`
    }
};

const CHROME = process.env.CHROME_PATH ||
    'C:/Program Files/Google/Chrome/Application/chrome.exe';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchJson(url, options) {
    const res = await fetch(url, options);
    return res.json();
}

async function main() {
    const only = process.argv[2];
    const targets = only ? [only] : Object.keys(SHOTS);
    for (const name of targets) {
        if (!SHOTS[name]) throw new Error(`Screenshot tidak dikenal: ${name}`);
    }

    await mkdir(OUT_DIR, { recursive: true });

    const chrome = spawn(CHROME, [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        `--remote-debugging-port=${PORT}`,
        `--user-data-dir=${path.join(process.env.TEMP || '/tmp', 'chrome-store-shots')}`,
        'about:blank'
    ], { stdio: 'ignore' });

    try {
        let version;
        for (let i = 0; i < 40; i++) {
            try {
                version = await fetchJson(`http://127.0.0.1:${PORT}/json/version`);
                break;
            } catch {
                await sleep(250);
            }
        }
        if (!version) throw new Error('Chrome DevTools tidak merespons.');

        const ws = new WebSocket(version.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            ws.onopen = resolve;
            ws.onerror = reject;
        });

        let id = 0;
        const pending = new Map();
        ws.onmessage = event => {
            const msg = JSON.parse(event.data);
            if (msg.id && pending.has(msg.id)) {
                const { resolve, reject } = pending.get(msg.id);
                pending.delete(msg.id);
                msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
            }
        };
        const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
            const msgId = ++id;
            pending.set(msgId, { resolve, reject });
            ws.send(JSON.stringify({ id: msgId, method, params, sessionId }));
        });

        for (const name of targets) {
            const shot = SHOTS[name];
            const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
            const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
            const call = (method, params) => send(method, params, sessionId);

            await call('Page.enable');
            await call('Runtime.enable');
            await call('Emulation.setDeviceMetricsOverride', {
                width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: true
            });
            await call('Page.navigate', { url: shot.url });
            await sleep(2500);

            if (shot.ready) {
                for (let i = 0; i < 30; i++) {
                    const { result } = await call('Runtime.evaluate', {
                        expression: shot.ready, returnByValue: true
                    });
                    if (result.value) break;
                    await sleep(500);
                }
            }
            if (shot.before) {
                await call('Runtime.evaluate', { expression: shot.before });
                await sleep(500);
            }
            if (shot.scrollTo) {
                await call('Runtime.evaluate', {
                    expression: `(${shot.scrollTo})?.scrollIntoView({block:'start'});`
                });
                await sleep(500);
            }

            const { data } = await call('Page.captureScreenshot', { format: 'png' });
            const out = path.join(OUT_DIR, shot.file);
            await writeFile(out, Buffer.from(data, 'base64'));
            console.log(`✔ ${shot.file}`);

            await send('Target.closeTarget', { targetId });
        }

        ws.close();
    } finally {
        chrome.kill();
    }
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
