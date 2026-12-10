// Prefs "OpenCode account" suite (sprint-003 S9): the pure row model, the
// GSettings token store's commit order, the prefs-side sign-in/sign-out wiring
// and a source self-check of extension/prefs.js.
//   gjs -m tests/prefs-account-test.js
//
// Fully offline: one loopback Soup.Server plays /console/auth/device/code,
// /console/auth/device/token and /console/auth/oauth/revoke (the S3-of-002
// pause()-correct pattern), the real UsageClient does the HTTP, and a fake
// clock + fake timer queue make the poll waits exact. prefs.js itself cannot be
// imported under bare gjs (its ExtensionPreferences base only resolves inside
// the prefs process — verified 2026-12-10), so its state mapping lives in
// lib/signin.js's accountUiModel and its wiring is checked against the source.
//
// Every credential here is an obviously fake literal (`dummy-…-m3`); nothing
// real is read or printed. Prints "PASS <name>" per case, "FAIL <name>: …" per
// failure, and "ALL PASS" only when nothing failed (otherwise throws so the
// exit code is non-zero).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {UsageClient} from '../extension/lib/client.js';
import {
    ACCOUNT_PHASE,
    ACCOUNT_STRINGS,
    SignInFlow,
    accountUiModel,
} from '../extension/lib/signin.js';
import {makeGsettingsTokenStore, TokenManager} from '../extension/lib/oauth.js';

// Fixed start of the fake clock (epoch seconds).
const CLOCK_START = 1765000000;

// Obviously fake credential/display literals (safe by construction).
const DEVICE_CODE = 'dummy-device-code-m3';
const USER_CODE = 'dummy-usercode';
const DUMMY_ACCESS_TOKEN = 'dummy-access-token-m3';
const DUMMY_REFRESH_TOKEN = 'dummy-refresh-token-m3';
const WAITING_URI = `https://opencode.ai/console/device?code=${USER_CODE}`;

// S1 live-observed device-code shape: server-relative verification URIs.
const DEVICE_CODE_BODY = JSON.stringify({
    device_code: DEVICE_CODE,
    user_code: USER_CODE,
    verification_uri: 'device',
    verification_uri_complete: `device?code=${USER_CODE}`,
    expires_in: 600,
    interval: 5,
});

// Source-verified token schema and the S1 error shape.
const OK_BODY = JSON.stringify({
    access_token: DUMMY_ACCESS_TOKEN,
    refresh_token: DUMMY_REFRESH_TOKEN,
    expires_in: 3600,
});
const PENDING_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'authorization_pending',
    error_description: 'The authorization request is still pending.',
});
const INVALID_GRANT_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'invalid_grant',
    error_description: 'Unknown device code.',
});

let failures = 0;

function check(name, cond, detail = '') {
    if (cond) {
        print(`PASS ${name}`);
        return;
    }
    failures += 1;
    printerr(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
}

function checkJson(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    check(name, a === e, `expected ${e}, got ${a}`);
}

function delay(ms) {
    return new Promise(resolve => {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        });
    });
}

async function waitFor(predicate, label) {
    for (let i = 0; i < 400; i++) {
        if (predicate())
            return;
        await delay(5);
    }
    throw new Error(`tests: timed out waiting for ${label}`);
}

// --- mock Gio.Settings -----------------------------------------------------
//
// Duck-typed: makeGsettingsTokenStore only uses these four methods, and every
// call is recorded in order so the commit-marker rules are asserted literally.

function makeMockSettings(initial = {}) {
    const values = {
        'oauth-access-token': '',
        'oauth-refresh-token': '',
        'oauth-expires-at': 0,
        ...initial,
    };
    const log = [];
    return {
        log,
        values,
        get_string(key) {
            log.push(['get_string', key]);
            return values[key] ?? '';
        },
        set_string(key, value) {
            log.push(['set_string', key, value]);
            values[key] = value;
        },
        get_int64(key) {
            log.push(['get_int64', key]);
            return values[key] ?? 0;
        },
        set_int64(key, value) {
            log.push(['set_int64', key, value]);
            values[key] = value;
        },
    };
}

const writes = log => log.filter(entry => entry[0].startsWith('set_'));

// ===========================================================================
// accountUiModel: the plan's six rows, by exact string equality
// ===========================================================================

checkJson('strings-table', {...ACCOUNT_STRINGS}, {
    groupTitle: 'OpenCode account',
    rowTitle: 'OpenCode account',
    signInLabel: 'Sign in with OpenCode…',
    signOutLabel: 'Sign out',
    notSignedIn: 'Not signed in',
    signedIn: 'Signed in',
    waitingForBrowser: 'Waiting for browser…',
    waitingForApproval: 'Waiting for approval…',
    signInFailed: 'Sign-in failed',
    signInTimedOut: 'Sign-in timed out',
});

// The plan fixes the ellipsis character (U+2026), not three dots.
check('strings-ellipsis-is-u2026',
    ACCOUNT_STRINGS.signInLabel.includes('\u2026') &&
    ACCOUNT_STRINGS.waitingForBrowser.includes('\u2026') &&
    ACCOUNT_STRINGS.waitingForApproval.includes('\u2026') &&
    !ACCOUNT_STRINGS.signInLabel.includes('...'));

const rowTable = [
    ['row-signed-out', {phase: ACCOUNT_PHASE.SIGNED_OUT}, {
        subtitle: 'Not signed in',
        hint: '',
        signInVisible: true,
        signInSensitive: true,
        signOutVisible: false,
    }],
    ['row-waiting-browser', {
        phase: ACCOUNT_PHASE.WAITING,
        verificationUriComplete: WAITING_URI,
        userCode: USER_CODE,
        launchFailed: false,
    }, {
        subtitle: 'Waiting for browser…',
        hint: `Approval code: ${USER_CODE}`,
        signInVisible: true,
        signInSensitive: false,
        signOutVisible: false,
    }],
    ['row-waiting-approval', {
        phase: ACCOUNT_PHASE.WAITING,
        verificationUriComplete: WAITING_URI,
        userCode: USER_CODE,
        launchFailed: true,
    }, {
        subtitle: 'Waiting for approval…',
        hint: `${WAITING_URI} (code ${USER_CODE})`,
        signInVisible: true,
        signInSensitive: false,
        signOutVisible: false,
    }],
    ['row-signed-in', {phase: ACCOUNT_PHASE.SIGNED_IN}, {
        subtitle: 'Signed in',
        hint: '',
        signInVisible: false,
        signInSensitive: false,
        signOutVisible: true,
    }],
    ['row-failed', {phase: ACCOUNT_PHASE.FAILED}, {
        subtitle: 'Sign-in failed',
        hint: '',
        signInVisible: true,
        signInSensitive: true,
        signOutVisible: false,
    }],
    ['row-timed-out', {phase: ACCOUNT_PHASE.TIMEOUT}, {
        subtitle: 'Sign-in timed out',
        hint: '',
        signInVisible: true,
        signInSensitive: true,
        signOutVisible: false,
    }],
];

for (const [name, state, expected] of rowTable) {
    checkJson(name, accountUiModel(state), expected);
    const model = accountUiModel(state);
    // Only one button is ever visible (the plan pins two suffix buttons).
    check(`${name}-one-button`,
        !(model.signInVisible && model.signOutVisible));
}

// No-argument/nulled state is the idle signed-out row.
checkJson('row-default', accountUiModel(), rowTable[0][2]);
checkJson('row-null-state', accountUiModel(null), rowTable[0][2]);
checkJson('row-unknown-phase', accountUiModel({phase: 'bogus'}), rowTable[0][2]);

// The flow is running but has not reported its approval URL yet: the row keeps
// the idle text, and the sign-in button is already insensitive (the plan
// requires insensitivity while the flow runs, not only after onWaiting).
checkJson('row-running-before-waiting',
    accountUiModel({phase: ACCOUNT_PHASE.SIGNED_OUT, running: true}), {
        subtitle: 'Not signed in',
        hint: '',
        signInVisible: true,
        signInSensitive: false,
        signOutVisible: false,
    });

// Transition walk: the subtitle sequence a real session produces.
{
    const sequence = [
        ACCOUNT_PHASE.SIGNED_OUT,
        ACCOUNT_PHASE.WAITING,
        ACCOUNT_PHASE.SIGNED_IN,
        ACCOUNT_PHASE.SIGNED_OUT,
        ACCOUNT_PHASE.WAITING,
        ACCOUNT_PHASE.FAILED,
        ACCOUNT_PHASE.SIGNED_OUT,
        ACCOUNT_PHASE.WAITING,
        ACCOUNT_PHASE.TIMEOUT,
    ];
    const subtitles = sequence.map(phase => accountUiModel({
        phase,
        verificationUriComplete: WAITING_URI,
        userCode: USER_CODE,
    }).subtitle);
    checkJson('model-transition-subtitles', subtitles, [
        'Not signed in',
        'Waiting for browser…',
        'Signed in',
        'Not signed in',
        'Waiting for browser…',
        'Sign-in failed',
        'Not signed in',
        'Waiting for browser…',
        'Sign-in timed out',
    ]);

    // Hint is only ever non-empty on the two waiting rows.
    const hints = sequence.map(phase => accountUiModel({
        phase,
        verificationUriComplete: WAITING_URI,
        userCode: USER_CODE,
    }).hint);
    checkJson('model-transition-hints', hints, [
        '',
        `Approval code: ${USER_CODE}`,
        '',
        '',
        `Approval code: ${USER_CODE}`,
        '',
        '',
        `Approval code: ${USER_CODE}`,
        '',
    ]);
}

// ===========================================================================
// makeGsettingsTokenStore: commit-last order in both directions
// ===========================================================================

{
    const settings = makeMockSettings();
    const store = makeGsettingsTokenStore(settings);

    checkJson('store-get-empty',
        store.getTokens(),
        {accessToken: '', refreshToken: '', expiresAt: 0});

    settings.log.length = 0;
    store.setTokens({
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: CLOCK_START + 3600,
    });
    checkJson('store-set-order', settings.log, [
        ['set_int64', 'oauth-expires-at', CLOCK_START + 3600],
        ['set_string', 'oauth-refresh-token', DUMMY_REFRESH_TOKEN],
        ['set_string', 'oauth-access-token', DUMMY_ACCESS_TOKEN],
    ]);
    check('store-set-access-token-last',
        settings.log[settings.log.length - 1][1] === 'oauth-access-token');
    check('store-set-writes-only-three-keys',
        writes(settings.log).length === 3 &&
        writes(settings.log).every(([, key]) => key.startsWith('oauth-')));

    checkJson('store-get-roundtrip', store.getTokens(), {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: CLOCK_START + 3600,
    });

    settings.log.length = 0;
    store.clearTokens();
    checkJson('store-clear-order', settings.log, [
        ['set_string', 'oauth-refresh-token', ''],
        ['set_int64', 'oauth-expires-at', 0],
        ['set_string', 'oauth-access-token', ''],
    ]);
    check('store-clear-access-token-last',
        settings.log[settings.log.length - 1][1] === 'oauth-access-token');
    checkJson('store-get-after-clear',
        store.getTokens(),
        {accessToken: '', refreshToken: '', expiresAt: 0});

    // Missing values are never written as undefined/null into GSettings, and a
    // fractional expiry is rounded to the int64 the schema stores.
    const defaults = makeMockSettings();
    makeGsettingsTokenStore(defaults).setTokens({
        expiresAt: CLOCK_START + 0.6,
    });
    checkJson('store-set-defaults', writes(defaults.log), [
        ['set_int64', 'oauth-expires-at', CLOCK_START + 1],
        ['set_string', 'oauth-refresh-token', ''],
        ['set_string', 'oauth-access-token', ''],
    ]);
    check('store-set-defaults-strings',
        defaults.values['oauth-refresh-token'] === '' &&
        defaults.values['oauth-access-token'] === '');

    // A stale installed schema (missing keys throw) reads as an empty session
    // instead of breaking the dialog.
    const broken = {
        get_string() {
            throw new Error('key not found');
        },
        set_string() {},
        get_int64() {
            throw new Error('key not found');
        },
        set_int64() {},
    };
    checkJson('store-stale-schema-empty',
        makeGsettingsTokenStore(broken).getTokens(),
        {accessToken: '', refreshToken: '', expiresAt: 0});
}

// ===========================================================================
// Loopback fixtures: device/code, device/token and the revocation endpoint
// ===========================================================================

const server = new Soup.Server();
let requests = [];
let scripts = {};
const paused = [];

function capture(msg, path) {
    const headers = {};
    msg.get_request_headers().foreach((name, value) => {
        headers[name.toLowerCase()] = value;
    });
    let body = null;
    try {
        const data = msg.get_request_body()?.data;
        if (data)
            body = new TextDecoder().decode(data);
    } catch {
        body = null;
    }
    return {path, method: msg.get_method(), headers, body, atSec: clock.now};
}

function reply(msg, status, bodyText) {
    msg.set_status(status, null);
    msg.set_response('application/json', Soup.MemoryUse.COPY,
        new TextEncoder().encode(bodyText));
}

const handler = (srv, msg, path) => {
    requests.push(capture(msg, path));
    const step = (scripts[path] ?? []).shift();
    if (!step) {
        reply(msg, 500, '{}');
        return;
    }
    if (step.hold) {
        msg.pause();
        paused.push(msg);
        return;
    }
    reply(msg, step.status, step.body);
};

server.add_handler('/console/auth/device/code', handler);
server.add_handler('/console/auth/device/token', handler);
server.add_handler('/console/auth/oauth/revoke', handler);
server.listen_local(0, 0);

const port = server.get_uris().find(u => u.get_host() === '127.0.0.1').get_port();
const AS = `http://127.0.0.1:${port}`;
const CODE_PATH = '/console/auth/device/code';
const TOKEN_PATH = '/console/auth/device/token';
const REVOKE_PATH = '/console/auth/oauth/revoke';
const CODE_URL = `${AS}${CODE_PATH}`;
const TOKEN_URL = `${AS}${TOKEN_PATH}`;
const REVOKE_URL = `${AS}${REVOKE_PATH}`;

function reset() {
    requests = [];
    scripts = {};
    paused.length = 0;
    clock.now = CLOCK_START;
}

function script(path, ...steps) {
    scripts[path] = steps;
}

const codeRequests = () => requests.filter(r => r.path === CODE_PATH);
const tokenRequests = () => requests.filter(r => r.path === TOKEN_PATH);
const revokeRequests = () => requests.filter(r => r.path === REVOKE_PATH);

// --- fake clock + fake timers ----------------------------------------------

const clock = {now: CLOCK_START};

function makeTimers() {
    let seq = 0;
    const queue = [];
    const timers = {
        waits: [],
        setTimer(forSec, callback) {
            const id = ++seq;
            queue.push({id, atSec: clock.now + forSec, callback});
            timers.waits.push(forSec);
            return id;
        },
        clearTimer(id) {
            const index = queue.findIndex(entry => entry.id === id);
            if (index >= 0)
                queue.splice(index, 1);
        },
        pending() {
            return queue.length;
        },
        fireNext() {
            queue.sort((a, b) => a.atSec - b.atSec || a.id - b.id);
            const job = queue.shift();
            clock.now = Math.max(clock.now, job.atSec);
            job.callback();
            return job;
        },
    };
    return timers;
}

function track(promise) {
    const state = {settled: false, result: null};
    promise.then(result => {
        state.result = result;
        state.settled = true;
    }, error => {
        state.result = {kind: 'threw', error: String(error)};
        state.settled = true;
    });
    return state;
}

async function drive(runPromise, timers) {
    const state = track(runPromise);
    for (let step = 0; step < 40 && !state.settled; step++) {
        if (timers.pending() > 0)
            timers.fireNext();
        await delay(10);
    }
    for (let i = 0; i < 40 && !state.settled; i++)
        await delay(5);
    if (!state.settled)
        throw new Error('tests: the sign-in flow never resolved');
    return state.result;
}

// --- the prefs process, as both files compose it ----------------------------
//
// prefs.js is not importable here, so this factory repeats its composition
// verbatim (store + client + TokenManager + SignInFlow with only postJson and
// onWaiting injected), and the source self-check below pins prefs.js to exactly
// these seams and calls.

const client = new UsageClient();

function makePrefsAccount({mockSettings = makeMockSettings()} = {}) {
    const store = makeGsettingsTokenStore(mockSettings);
    const tokenManager = new TokenManager({
        ...store,
        postJson: (url, body, opts) => client.postJson(url, body, opts),
        nowSec: () => clock.now,
        deviceTokenEndpoint: TOKEN_URL,
        revocationEndpoint: REVOKE_URL,
    });
    const waiting = [];
    const timers = makeTimers();
    const opened = [];

    const makeFlow = () => new SignInFlow({
        postJson: (url, body, opts) => client.postJson(url, body, opts),
        openUrl: uri => opened.push(uri),
        nowSec: () => clock.now,
        setTimer: (forSec, callback) => timers.setTimer(forSec, callback),
        clearTimer: id => timers.clearTimer(id),
        deviceCodeEndpoint: CODE_URL,
        deviceTokenEndpoint: TOKEN_URL,
        onWaiting: payload => waiting.push(payload),
    });

    return {mockSettings, store, tokenManager, waiting, timers, opened, makeFlow};
}

// What prefs.js does with a terminal result: `ok` persists, error/timeout/
// cancelled persist nothing.
function applyResult(store, result) {
    if (result.kind === 'ok') {
        store.setTokens(result.tokens);
        return accountUiModel({phase: ACCOUNT_PHASE.SIGNED_IN});
    }
    if (result.kind === 'timeout')
        return accountUiModel({phase: ACCOUNT_PHASE.TIMEOUT});
    if (result.kind === 'error')
        return accountUiModel({phase: ACCOUNT_PHASE.FAILED});
    return null;   // cancelled: the window is closing, nothing is updated
}

// ===========================================================================
// Sign-in happy path: tokens persisted in the commit order, row flips
// ===========================================================================

{
    reset();
    const prefs = makePrefsAccount();
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH,
        {status: 400, body: PENDING_BODY},
        {status: 200, body: OK_BODY});

    const flow = prefs.makeFlow();
    const result = await drive(flow.run(), prefs.timers);

    check('flow-happy-ok', result.kind === 'ok', JSON.stringify(result.kind));
    checkJson('flow-happy-tokens', result.tokens, {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: CLOCK_START + 10 + 3600,
    });
    checkJson('flow-happy-waiting-payload', prefs.waiting, [{
        verificationUriComplete: WAITING_URI,
        userCode: USER_CODE,
        launchFailed: false,
    }]);
    checkJson('flow-happy-open-url', prefs.opened, [WAITING_URI]);

    // The row while waiting, then the persistence step prefs performs.
    checkJson('flow-happy-row-waiting', accountUiModel({
        phase: ACCOUNT_PHASE.WAITING,
        ...prefs.waiting[0],
    }), {
        subtitle: 'Waiting for browser…',
        hint: `Approval code: ${USER_CODE}`,
        signInVisible: true,
        signInSensitive: false,
        signOutVisible: false,
    });

    prefs.mockSettings.log.length = 0;
    checkJson('flow-happy-row-after-result',
        applyResult(prefs.store, result),
        rowTable[3][2]);
    checkJson('flow-happy-persist-order', prefs.mockSettings.log, [
        ['set_int64', 'oauth-expires-at', CLOCK_START + 10 + 3600],
        ['set_string', 'oauth-refresh-token', DUMMY_REFRESH_TOKEN],
        ['set_string', 'oauth-access-token', DUMMY_ACCESS_TOKEN],
    ]);
    checkJson('flow-happy-stored-tokens', prefs.store.getTokens(), {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: CLOCK_START + 10 + 3600,
    });
    // Credential discipline: the row model never carries a token/device code.
    const row = JSON.stringify(accountUiModel({phase: ACCOUNT_PHASE.SIGNED_IN}));
    check('flow-happy-row-has-no-credentials',
        !row.includes(DUMMY_ACCESS_TOKEN) &&
        !row.includes(DUMMY_REFRESH_TOKEN) &&
        !row.includes(DEVICE_CODE));
}

// ===========================================================================
// Sign-in failures persist nothing: error row, timeout row
// ===========================================================================

{
    reset();
    const prefs = makePrefsAccount();
    prefs.mockSettings.log.length = 0;
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH, {status: 400, body: INVALID_GRANT_BODY});

    const flow = prefs.makeFlow();
    const result = await drive(flow.run(), prefs.timers);

    checkJson('flow-error-result', result, {kind: 'error', error: 'invalid_grant'});
    checkJson('flow-error-row',
        applyResult(prefs.store, result),
        rowTable[4][2]);
    check('flow-error-writes-nothing', writes(prefs.mockSettings.log).length === 0,
        JSON.stringify(writes(prefs.mockSettings.log)));
}

{
    reset();
    const prefs = makePrefsAccount();
    prefs.mockSettings.log.length = 0;
    // expires_in shorter than one interval: the flow times out with no poll.
    script(CODE_PATH, {status: 200, body: JSON.stringify({
        device_code: DEVICE_CODE,
        user_code: USER_CODE,
        verification_uri: 'device',
        verification_uri_complete: `device?code=${USER_CODE}`,
        expires_in: 2,
        interval: 5,
    })});

    const flow = prefs.makeFlow();
    const result = await drive(flow.run(), prefs.timers);

    checkJson('flow-timeout-result', result, {kind: 'timeout'});
    checkJson('flow-timeout-row',
        applyResult(prefs.store, result),
        rowTable[5][2]);
    check('flow-timeout-writes-nothing',
        writes(prefs.mockSettings.log).length === 0,
        JSON.stringify(writes(prefs.mockSettings.log)));
    check('flow-timeout-no-polls', tokenRequests().length === 0);
}

// ===========================================================================
// Window close mid-flow: cancel(), nothing written, no source left behind
// ===========================================================================

{
    reset();
    const prefs = makePrefsAccount();
    prefs.mockSettings.log.length = 0;
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH,
        {status: 400, body: PENDING_BODY},
        {status: 400, body: PENDING_BODY});

    const flow = prefs.makeFlow();
    const runPromise = flow.run();
    await waitFor(() => prefs.timers.pending() === 1, 'the first poll timer');

    // The prefs close-request handler: flow.cancel() on the running flow.
    flow.cancel();
    const result = await runPromise;

    checkJson('flow-cancel-result', result, {kind: 'cancelled'});
    check('flow-cancel-row-unchanged',
        applyResult(prefs.store, result) === null);
    check('flow-cancel-writes-nothing',
        writes(prefs.mockSettings.log).length === 0);
    check('flow-cancel-timer-removed',
        prefs.timers.pending() === 0 && flow._timerId === null,
        `pending=${prefs.timers.pending()}`);
    check('flow-cancel-not-running', flow._running === false);
    await delay(40);
    check('flow-cancel-no-poll-after', tokenRequests().length === 0,
        `polls=${tokenRequests().length}`);
}

// ===========================================================================
// Sign out: two ordered revocation POSTs, then the unconditional wipe
// ===========================================================================

{
    reset();
    const prefs = makePrefsAccount({mockSettings: makeMockSettings({
        'oauth-access-token': DUMMY_ACCESS_TOKEN,
        'oauth-refresh-token': DUMMY_REFRESH_TOKEN,
        'oauth-expires-at': CLOCK_START + 3600,
    })});
    script(REVOKE_PATH,
        {status: 200, body: '{}'},
        {status: 200, body: '{}'});

    checkJson('signout-row-before',
        accountUiModel({phase: ACCOUNT_PHASE.SIGNED_IN}),
        rowTable[3][2]);

    prefs.mockSettings.log.length = 0;
    await prefs.tokenManager.revokeAndWipe();

    check('signout-two-requests', revokeRequests().length === 2,
        `requests=${revokeRequests().length}`);
    checkJson('signout-request-bodies',
        revokeRequests().map(r => JSON.parse(r.body ?? 'null')), [
            {token: DUMMY_REFRESH_TOKEN, token_type_hint: 'refresh_token'},
            {token: DUMMY_ACCESS_TOKEN, token_type_hint: 'access_token'},
        ]);
    check('signout-requests-json-and-ua',
        revokeRequests().every(r =>
            r.method === 'POST' &&
            r.headers['content-type'] === 'application/json' &&
            typeof r.headers['user-agent'] === 'string'),
        JSON.stringify(revokeRequests().map(r => r.headers)));
    checkJson('signout-wipe-order',
        prefs.mockSettings.log.filter(entry => entry[0].startsWith('set_')), [
            ['set_string', 'oauth-refresh-token', ''],
            ['set_int64', 'oauth-expires-at', 0],
            ['set_string', 'oauth-access-token', ''],
        ]);
    checkJson('signout-stored-empty',
        prefs.store.getTokens(),
        {accessToken: '', refreshToken: '', expiresAt: 0});
    checkJson('signout-row-after',
        accountUiModel({
            phase: prefs.store.getTokens().refreshToken !== ''
                ? ACCOUNT_PHASE.SIGNED_IN
                : ACCOUNT_PHASE.SIGNED_OUT,
        }),
        rowTable[0][2]);
}

// --- sign out with a failing revocation endpoint: the wipe still happens -----

{
    reset();
    const prefs = makePrefsAccount({mockSettings: makeMockSettings({
        'oauth-access-token': DUMMY_ACCESS_TOKEN,
        'oauth-refresh-token': DUMMY_REFRESH_TOKEN,
        'oauth-expires-at': CLOCK_START + 3600,
    })});
    script(REVOKE_PATH,
        {status: 500, body: '{}'},
        {status: 500, body: '{}'});

    prefs.mockSettings.log.length = 0;
    let threw = false;
    try {
        await prefs.tokenManager.revokeAndWipe();
    } catch {
        threw = true;
    }

    check('signout-500-does-not-throw', !threw);
    check('signout-500-two-requests', revokeRequests().length === 2,
        `requests=${revokeRequests().length}`);
    checkJson('signout-500-wipe-order',
        prefs.mockSettings.log.filter(entry => entry[0].startsWith('set_')), [
            ['set_string', 'oauth-refresh-token', ''],
            ['set_int64', 'oauth-expires-at', 0],
            ['set_string', 'oauth-access-token', ''],
        ]);
    checkJson('signout-500-stored-empty',
        prefs.store.getTokens(),
        {accessToken: '', refreshToken: '', expiresAt: 0});
}

// --- sign out with the revocation endpoint down: still wipes ----------------

{
    reset();
    const store = makeGsettingsTokenStore(makeMockSettings({
        'oauth-access-token': DUMMY_ACCESS_TOKEN,
        'oauth-refresh-token': DUMMY_REFRESH_TOKEN,
        'oauth-expires-at': CLOCK_START + 3600,
    }));
    const tokenManager = new TokenManager({
        ...store,
        postJson: (url, body, opts) => client.postJson(url, body, opts),
        nowSec: () => clock.now,
        deviceTokenEndpoint: TOKEN_URL,
        revocationEndpoint: 'http://127.0.0.1:1/console/auth/oauth/revoke',
        timeoutMs: 500,
    });

    let threw = false;
    try {
        await tokenManager.revokeAndWipe();
    } catch {
        threw = true;
    }

    check('signout-down-does-not-throw', !threw);
    checkJson('signout-down-stored-empty',
        store.getTokens(),
        {accessToken: '', refreshToken: '', expiresAt: 0});
    check('signout-down-zero-fixture-requests', requests.length === 0,
        `requests=${requests.length}`);
}

// ===========================================================================
// Source self-check: prefs.js wiring + the exact strings it displays
// ===========================================================================

{
    const repoRoot = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();
    const read = path => {
        const file = repoRoot.get_child('extension').get_child(path);
        const [loaded, bytes] = file.load_contents(null);
        return loaded ? new TextDecoder().decode(bytes) : '';
    };
    const prefs = read('prefs.js');
    const signin = read('lib/signin.js');

    check('source-prefs-loaded', prefs.length > 0);
    check('source-signin-loaded', signin.length > 0);

    // No logging at all in the token/sign-in path (M2 grep standard).
    check('source-prefs-no-logging',
        !/console\.|\.log\(|print\(/.test(prefs));
    check('source-signin-no-logging',
        !/console\.|\.log\(|print\(/.test(signin));

    // Window close: a close-request handler that cancels the flow, disconnects
    // the settings handler and destroys the HTTP client.
    check('source-prefs-close-request-connected',
        /\.connect\(\s*'close-request'/.test(prefs));
    check('source-prefs-close-request-cancels',
        /flow\.cancel\(\)/.test(prefs));
    check('source-prefs-close-request-destroys-client',
        /client\.destroy\(\)/.test(prefs));

    // External session re-derivation: changed::oauth-refresh-token connected
    // and the same id disconnected on close.
    check('source-prefs-refresh-signal-connected',
        /settings\.connect\(\s*'changed::oauth-refresh-token'/.test(prefs));
    check('source-prefs-refresh-signal-disconnected',
        /settings\.disconnect\(refreshChangedId\)/.test(prefs));

    // The flow/store/manager composition of the plan.
    check('source-prefs-signin-flow', /new SignInFlow\(/.test(prefs));
    check('source-prefs-on-waiting', /\bonWaiting\b/.test(prefs));
    check('source-prefs-post-json', /\.postJson\(/.test(prefs));
    check('source-prefs-shared-store', /makeGsettingsTokenStore\(settings\)/.test(prefs));
    check('source-prefs-persists-result', /store\.setTokens\(result\.tokens\)/.test(prefs));
    check('source-prefs-signout-revokes', /revokeAndWipe\(\)/.test(prefs));
    check('source-prefs-uses-row-model', /accountUiModel\(/.test(prefs));
    check('source-prefs-uses-string-table', /ACCOUNT_STRINGS/.test(prefs));

    // Portable widgets only: suffix buttons, no Adw.ButtonRow (libadwaita 1.6).
    check('source-prefs-suffix-buttons',
        /add_suffix\(signInButton\)/.test(prefs) &&
        /add_suffix\(signOutButton\)/.test(prefs));
    check('source-prefs-no-button-row-widget', !/new\s+Adw\.ButtonRow/.test(prefs));

    // prefs.js is a prefs-only process: no shell-side modules.
    check('source-prefs-no-shell-imports',
        !/gi:\/\/St\b|gi:\/\/Clutter|gi:\/\/Meta|resource:\/\/\/org\/gnome\/shell\/ui\//.test(prefs));

    // Display safety: no device code, no token values in the dialog source.
    check('source-prefs-no-device-code',
        !/device_code|deviceCode/.test(prefs));
    check('source-prefs-no-token-widgets',
        !/\baccessToken\b|\brefreshToken\b/.test(prefs));
    check('source-prefs-no-json-stringify', !/JSON\.stringify/.test(prefs));

    // The exact plan strings: the six row texts live in the pure model
    // (lib/signin.js); the group/row titles and the two button labels live in
    // the string table and are applied by prefs.js.
    const combined = `${prefs}\n${signin}`;
    for (const [name, literal] of [
        ['group-title', 'OpenCode account'],
        ['not-signed-in', 'Not signed in'],
        ['waiting-for-browser', 'Waiting for browser…'],
        ['waiting-for-approval', 'Waiting for approval…'],
        ['signed-in', 'Signed in'],
        ['sign-in-failed', 'Sign-in failed'],
        ['sign-in-timed-out', 'Sign-in timed out'],
        ['sign-in-button', 'Sign in with OpenCode…'],
        ['sign-out-button', 'Sign out'],
    ]) {
        check(`source-string-${name}`, combined.includes(literal));
    }
    // The row texts are asserted where the model lives.
    for (const [name, literal] of [
        ['not-signed-in', 'Not signed in'],
        ['waiting-for-browser', 'Waiting for browser…'],
        ['waiting-for-approval', 'Waiting for approval…'],
        ['signed-in', 'Signed in'],
        ['sign-in-failed', 'Sign-in failed'],
        ['sign-in-timed-out', 'Sign-in timed out'],
    ]) {
        check(`source-row-string-in-model-${name}`, signin.includes(literal));
    }
}

// --- teardown --------------------------------------------------------------

client.destroy();
server.disconnect();

if (failures > 0)
    throw new Error(`${failures} test case(s) failed`);

print('ALL PASS');
