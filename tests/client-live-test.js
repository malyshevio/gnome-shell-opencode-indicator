// Live + local checks for extension/lib/client.js (S3): the five cases of the
// sprint plan — live 200, live 401 (legacy expired key), network error,
// cancellation (+ destroy leaves no pending), and the explicit User-Agent.
//
//   gjs -m tests/client-live-test.js
//
// Secrets: real keys are read in memory via the resolver (lib/keys.js) and the
// legacy account.json extraction below; only lengths are ever printed. Output
// is limited to statuses, kinds and usage percents (not secrets) and the UA
// string. Prints "PASS <name>" per assertion, five "RESULT ..." lines, and
// "ALL PASS"; any failure exits non-zero at the end.

import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

import {UsageClient} from '../extension/lib/client.js';
import {parseUsage, remainingPercent, classifyResponse} from '../extension/lib/usage.js';
import {resolveKey} from '../extension/lib/keys.js';

const EXPECTED_UA = 'opencode-limits/0.1 (gnome-shell-extension)';
const DUMMY_KEY = 'dummy-key-client-test'; // safe literal, never leaves the box

let failures = 0;

function check(name, cond, detail = '') {
    if (cond) {
        print(`PASS ${name}${detail ? ' ' + detail : ''}`);
    } else {
        failures += 1;
        print(`FAIL ${name}${detail ? ' ' + detail : ''}`);
    }
}

function delay(ms) {
    return new Promise(resolve => {
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
}

// GLib-backed file read seam for the resolver (contents never printed).
function readFile(path) {
    try {
        const [, bytes] = GLib.file_get_contents(path);
        return new TextDecoder().decode(bytes);
    } catch {
        return null;
    }
}

// Legacy key extraction per keys.js's account.json rule
// (accounts[active["opencode-go"]].credential.key) — needed directly because
// resolveKey would stop at the auth.json source first.
function readLegacyAccountKey() {
    const doc = JSON.parse(readFile(`${GLib.get_user_data_dir()}/opencode/account.json`));
    const id = doc?.active?.['opencode-go'];
    const key = doc?.accounts?.[id]?.credential?.key;
    return typeof key === 'string' && key !== '' ? key : null;
}

// --- local one-shot server: UA echo + a held (never-answered) slow endpoint --
let slowMsg = null;
let slowHit = false;

const server = new Soup.Server();
server.add_handler('/echo-ua', (srv, msg) => {
    const ua = msg.get_request_headers().get_one('User-Agent') ?? '';
    msg.set_response('application/json', Soup.MemoryUse.COPY,
        new TextEncoder().encode(JSON.stringify({ua})));
    msg.set_status(200, null);
});
server.add_handler('/slow', (srv, msg) => {
    // pause() holds the response open so the request stays in flight until
    // the test destroys the client (an unpause would finalize it immediately)
    msg.pause();
    slowMsg = msg;
    slowHit = true;
});
server.listen_local(0, 0);
const port = server.get_uris().find(u => u.get_host() === '127.0.0.1').get_port();
const localBase = `http://127.0.0.1:${port}`;

const results = {};

// --- 1. resolve the real key via lib/keys.js (in memory; length only) --------
const client = new UsageClient();
const resolved = await resolveKey({
    getSettingsValue: () => '',          // no manual key: exercise auto-detect
    getAutoDetect: () => true,
    dataDir: GLib.get_user_data_dir(),
    stateDir: GLib.get_user_state_dir(),
    readFile,
    fetchJson: (url, opts) => client.fetchJson(url, opts),
});
check('resolve-key', resolved.source === 'auth-json' && resolved.key.length === 51,
    `(source=${resolved.source} keylen=${resolved.key === null ? 0 : resolved.key.length})`);

// --- 2. live 200: one request to the documented endpoint --------------------
const r200 = await client.fetchUsage(resolved.key);
results.case200 = r200;
check('live-200-kind', r200.kind === 'ok' && r200.httpStatus === 200,
    `(kind=${r200.kind} http=${r200.httpStatus})`);
if (r200.kind === 'ok') {
    const u = r200.usage;
    const windows = ['rolling', 'weekly', 'monthly'].map(k => u[k]);
    check('live-200-shape', windows.every(w =>
        w && typeof w.status === 'string' && Number.isFinite(w.percent) &&
        !Number.isNaN(Date.parse(w.resetsAt))));
    check('live-200-range', windows.every(w => w.percent >= 0 && w.percent <= 100),
        `(${windows.map(w => w.percent).join('/')})`);
    check('live-200-remaining', windows.every(w => {
        const r = remainingPercent(w.percent);
        return r >= 0 && r <= 100;
    }));
    // cross-check against the pure model: the payload round-trips through
    // parseUsage unchanged and classifies as 'ok'
    const body = JSON.stringify({usage: u});
    check('live-200-roundtrip', JSON.stringify(parseUsage(body)) === JSON.stringify(u));
    check('live-200-classify', classifyResponse(200, body).kind === 'ok');
}

// --- 3. live 401: legacy account.json key (known expired) -------------------
const legacyKey = readLegacyAccountKey();
check('legacy-key-present', typeof legacyKey === 'string',
    `(keylen=${legacyKey === null ? 0 : legacyKey.length})`);
const r401 = await client.fetchUsage(legacyKey);
results.case401 = r401;
check('live-401', r401.kind === 'auth-expired' && r401.httpStatus === 401 &&
    r401.errorCode === 'api_key_expired',
    `(kind=${r401.kind} http=${r401.httpStatus} code=${r401.errorCode})`);

// --- 4. network error: instant refusal on localhost -------------------------
const bad = new UsageClient({baseUrl: 'http://127.0.0.1:1'});
const rNet = await bad.fetchUsage(DUMMY_KEY);
results.caseNetwork = rNet;
check('network-error', rNet.kind === 'network-error', `(kind=${rNet.kind})`);
bad.destroy();

// --- 5. UA check: local echo proves the wire request carries it -------------
const rUa = await client.fetchJson(`${localBase}/echo-ua`, {});
let echoedUa = '';
try {
    echoedUa = JSON.parse(rUa.bodyText).ua;
} catch {
    echoedUa = '';
}
results.caseUa = echoedUa;
check('ua-check', rUa.status === 200 && echoedUa === EXPECTED_UA, `(ua=${echoedUa})`);

// --- 6. cancellation + destroy leaves no pending ----------------------------
const cd = new Gio.Cancellable();
const pCancel = client.fetchUsage(resolved.key, cd);
cd.cancel(); // synchronously, before the loop can deliver anything
const rCancel = await pCancel;
results.caseCancel = rCancel;
check('cancel-kind', rCancel.kind === 'cancelled', `(kind=${rCancel.kind})`);

// in-flight request at destroy time (local slow endpoint, confirmed hit)
const pSlow = client.fetchJson(`${localBase}/slow`, {});
const settled = pSlow.then(
    () => ({outcome: 'resolved'}),
    e => ({
        outcome: 'rejected',
        cancelled: e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED),
    }));
const slowStart = Date.now();
while (!slowHit && Date.now() - slowStart < 10000)
    await delay(20);
check('destroy-inflight-hit', slowHit);
client.destroy();
const s = await settled;
check('destroy-settles-inflight', s.outcome === 'rejected' && s.cancelled === true,
    `(outcome=${s.outcome} cancelled=${s.cancelled})`);
client.destroy(); // idempotence
check('destroy-idempotent', true);
const rPost = await client.fetchUsage(DUMMY_KEY);
check('destroy-post-cancelled', rPost.kind === 'cancelled', `(kind=${rPost.kind})`);
results.caseDestroy = s.outcome === 'rejected' && slowHit ? 'no-pending' : 'PENDING';

if (slowMsg) {
    // release the held message so nothing lingers; the client side is aborted
    slowMsg.set_response('application/json', Soup.MemoryUse.COPY,
        new TextEncoder().encode('{}'));
    slowMsg.set_status(200, null);
    slowMsg.unpause();
    slowMsg = null;
}
server.disconnect();

// --- five RESULT lines, acceptance order ------------------------------------
const u = results.case200.kind === 'ok' ? results.case200.usage : null;
print(`RESULT 200-case: http=${results.case200.httpStatus} kind=${results.case200.kind}` +
    (u ? ` rolling=${u.rolling.percent} weekly=${u.weekly.percent} monthly=${u.monthly.percent}` : ''));
print(`RESULT 401-case: http=${results.case401.httpStatus} kind=${results.case401.kind} code=${results.case401.errorCode}`);
print(`RESULT network-case: kind=${results.caseNetwork.kind}`);
print(`RESULT cancel-case: kind=${results.caseCancel.kind} destroy=${results.caseDestroy}`);
print(`RESULT ua-check: kind=${rUa.status === 200 && echoedUa === EXPECTED_UA ? 'ok' : 'MISMATCH'} ua=${echoedUa}`);

if (failures > 0)
    throw new Error(`${failures} assertion(s) failed`);
print('ALL PASS');
