// Fixture tests for the Console device-flow sign-in (lib/signin.js, sprint-003
// S4). Fully offline: two loopback Soup.Server fixtures stand in for
// /console/auth/device/code and /console/auth/device/token (the S3-of-002
// pause()-correct pattern, scripted per request), the real UsageClient does the
// HTTP, a fake clock + fake timer queue make every wait exact (no real 5 s
// sleeps) and openUrl is recorded instead of launching a browser.
//   gjs -m tests/signin-test.js
//
// Covered: happy path (device code → pending ×2 → slow_down → ok, wait
// durations 5/5/5/10 and poll gaps 5/5/10, resolved URI + user_code handed to
// the seams, request bodies/headers), openUrl failure (manual fallback, flow
// still succeeds), device-code 4xx/5xx and transport failure, terminal poll
// errors (invalid_grant/expired_token, no further polls), the expires_in
// deadline (no overshoot, zero polls when the TTL is shorter than one
// interval), cancel mid-wait and cancel mid-POST (in-flight request aborted,
// no further polls), and teardown (no pending timer, not running) on every
// resolution path.
//
// Every credential here is an obviously fake literal (`dummy-…-m3`); nothing
// real is read or printed. Prints "PASS <name>" per case, "FAIL <name>: …" per
// failure, and "ALL PASS" only when nothing failed (otherwise throws so the
// exit code is non-zero).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {UsageClient} from '../extension/lib/client.js';
import {SignInFlow} from '../extension/lib/signin.js';

// Fixed start of the fake clock (epoch seconds).
const CLOCK_START = 1765000000;

// The explicit descriptive UA of client.js (CF 1010 rule) — asserted on every
// fixture request; the string itself is not a secret.
const EXPECTED_UA = 'opencode-limits/0.1 (gnome-shell-extension)';

// Obviously fake credential/display literals (safe by construction).
const DEVICE_CODE = 'dummy-device-code-m3';
const USER_CODE = 'dummy-usercode';
const DUMMY_ACCESS_TOKEN = 'dummy-access-token-m3';
const DUMMY_REFRESH_TOKEN = 'dummy-refresh-token-m3';

// S1 live-observed device-code shape: server-relative verification URIs,
// expires_in 600, interval 5.
const DEVICE_CODE_BODY = JSON.stringify({
    device_code: DEVICE_CODE,
    user_code: USER_CODE,
    verification_uri: 'device',
    verification_uri_complete: `device?code=${USER_CODE}`,
    expires_in: 600,
    interval: 5,
});

// A device code whose whole TTL is a few seconds (deadline cases).
const shortDeviceCodeBody = (expiresIn, interval) => JSON.stringify({
    device_code: DEVICE_CODE,
    user_code: USER_CODE,
    verification_uri: 'device',
    verification_uri_complete: `device?code=${USER_CODE}`,
    expires_in: expiresIn,
    interval,
});

// Source-verified token schema and the S1 `{_tag, error, error_description}`
// error shape.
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
const SLOW_DOWN_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'slow_down',
    error_description: 'Polling too fast.',
});
const INVALID_GRANT_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'invalid_grant',
    error_description: 'Unknown device code.',
});
const EXPIRED_TOKEN_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'expired_token',
    error_description: 'The device code has expired.',
});
const INVALID_CLIENT_BODY = JSON.stringify({
    _tag: 'Unauthorized',
    error: 'invalid_client',
    error_description: 'Unknown client.',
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

// Wait (in real time) until a test-observable condition holds — the driver's
// way of yielding to the loopback round trips between fake-timer steps.
async function waitFor(predicate, label) {
    for (let i = 0; i < 400; i++) {
        if (predicate())
            return;
        await delay(5);
    }
    throw new Error(`tests: timed out waiting for ${label}`);
}

// --- loopback AS fixture ---------------------------------------------------
//
// The S3-of-002 handler rule applies: a handler that returns without pause()
// lets the message finalize immediately, so a deliberately held answer is
// produced by pause()-ing the message and never releasing it.

const server = new Soup.Server();
let requests = [];          // captured requests, in arrival order
let scripts = {};           // path -> [{status, body, hold}] consumed in order
const paused = [];          // held ServerMessages (never answered)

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
server.listen_local(0, 0);

const port = server.get_uris().find(u => u.get_host() === '127.0.0.1').get_port();
const AS = `http://127.0.0.1:${port}`;
const CODE_PATH = '/console/auth/device/code';
const TOKEN_PATH = '/console/auth/device/token';
const CODE_URL = `${AS}${CODE_PATH}`;
const TOKEN_URL = `${AS}${TOKEN_PATH}`;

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
const tokenGaps = () => {
    const times = tokenRequests().map(r => r.atSec);
    return times.slice(1).map((t, i) => t - times[i]);
};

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

// --- driver ----------------------------------------------------------------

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

// Drive the flow to completion: fire each scheduled interval (jumping the fake
// clock to its wake-up) and wait for the resulting POST to be answered. No real
// sleep ever matches a poll interval — the only real delays are the loopback
// round trips.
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

// Every run() exit path must leave nothing scheduled and no run in progress.
function checkTeardown(name, timers, flow) {
    check(`${name}-teardown-no-timer`,
        timers.pending() === 0 && flow._timerId === null,
        `pending=${timers.pending()} timerId=${flow._timerId}`);
    check(`${name}-teardown-not-running`, flow._running === false);
}

// --- flow factory ----------------------------------------------------------

const client = new UsageClient();

// One flow per case: records the seam traffic (posted bodies/opts, opened URIs,
// onWaiting payloads) and uses the injected fake clock/timers.
function makeFlow({launch = null, codeEndpoint = CODE_URL,
    tokenEndpoint = TOKEN_URL} = {}) {
    const timers = makeTimers();
    const opened = [];
    const waiting = [];
    const posted = [];

    const flow = new SignInFlow({
        postJson: (url, body, opts) => {
            posted.push({url, body, opts});
            return client.postJson(url, body, opts);
        },
        openUrl: uri => {
            opened.push(uri);
            if (launch)
                return launch(uri);
            return undefined;
        },
        nowSec: () => clock.now,
        setTimer: (forSec, callback) => timers.setTimer(forSec, callback),
        clearTimer: id => timers.clearTimer(id),
        deviceCodeEndpoint: codeEndpoint,
        deviceTokenEndpoint: tokenEndpoint,
        onWaiting: payload => waiting.push(payload),
    });

    return {flow, timers, opened, waiting, posted};
}

// ===========================================================================
// Happy path: pending, pending, slow_down, ok
// ===========================================================================

{
    reset();
    const {flow, timers, opened, waiting, posted} = makeFlow();
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH,
        {status: 400, body: PENDING_BODY},
        {status: 400, body: PENDING_BODY},
        {status: 400, body: SLOW_DOWN_BODY},
        {status: 200, body: OK_BODY});

    const result = await drive(flow.run(), timers);

    // Four polls at +5, +10, +15 (slow_down answer) and +25 (token); the
    // success classification runs at the last poll's clock.
    check('happy-result-ok', result.kind === 'ok', JSON.stringify(result.kind));
    checkJson('happy-tokens', result.tokens, {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: CLOCK_START + 25 + 3600,
    });
    check('happy-one-device-code-request', codeRequests().length === 1,
        `code=${codeRequests().length}`);
    check('happy-four-polls', tokenRequests().length === 4,
        `polls=${tokenRequests().length}`);
    check('happy-no-extra-requests', requests.length === 5,
        `requests=${requests.length}`);

    const code = codeRequests()[0];
    check('happy-device-code-path-and-method',
        code.path === CODE_PATH && code.method === 'POST',
        `path=${code.path} method=${code.method}`);
    checkJson('happy-device-code-body', JSON.parse(code.body ?? 'null'),
        {client_id: 'opencode-cli', supports_org_scope: true});
    check('happy-device-code-headers',
        code.headers['content-type'] === 'application/json' &&
        code.headers['user-agent'] === EXPECTED_UA,
        `ct=${code.headers['content-type']} ua=${code.headers['user-agent']}`);

    const pollBodies = tokenRequests().map(r => JSON.parse(r.body ?? 'null'));
    check('happy-poll-bodies', pollBodies.every(body =>
        JSON.stringify(body) === JSON.stringify({
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
            device_code: DEVICE_CODE,
            client_id: 'opencode-cli',
        })), JSON.stringify(pollBodies.slice(0, 1)));

    // The human-facing seam: resolved absolute URI (the fixture answers a
    // server-relative one) plus the manual user code.
    checkJson('happy-open-url-resolved',
        opened, [`https://opencode.ai/console/device?code=${USER_CODE}`]);
    checkJson('happy-on-waiting-payload', waiting, [{
        verificationUriComplete:
            `https://opencode.ai/console/device?code=${USER_CODE}`,
        userCode: USER_CODE,
        launchFailed: false,
    }]);

    // Wait durations: one interval before the first poll, then the
    // nextPollStep waits — slow_down raises the interval to 10 and it persists.
    checkJson('happy-waits', timers.waits, [5, 5, 5, 10]);
    checkJson('happy-poll-gaps', tokenGaps(), [5, 5, 10]);

    // Every request carried the flow's cancellable and the per-request timeout
    // (no request without a timeout — AGENTS networking rule).
    check('happy-requests-cancellable-and-timeout', posted.length === 5 &&
        posted.every(entry =>
            typeof entry.opts?.cancellable?.cancel === 'function' &&
            typeof entry.opts?.timeoutMs === 'number'));

    checkTeardown('happy', timers, flow);
    await delay(40);
    check('happy-no-polls-after-resolution', tokenRequests().length === 4,
        `polls=${tokenRequests().length}`);
}

// ===========================================================================
// openUrl throws: manual fallback, polling continues and still succeeds
// ===========================================================================

{
    reset();
    const {flow, timers, opened, waiting} = makeFlow({
        launch: () => {
            throw new Error('no browser available');
        },
    });
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH,
        {status: 400, body: PENDING_BODY},
        {status: 200, body: OK_BODY});

    const result = await drive(flow.run(), timers);

    check('open-url-failure-still-ok', result.kind === 'ok',
        JSON.stringify(result.kind));
    check('open-url-failure-launch-failed',
        waiting.length === 1 && waiting[0].launchFailed === true,
        JSON.stringify(waiting));
    check('open-url-failure-user-code-still-reported',
        waiting[0]?.userCode === USER_CODE);
    checkJson('open-url-failure-uri-still-attempted', opened,
        [`https://opencode.ai/console/device?code=${USER_CODE}`]);
    check('open-url-failure-two-polls', tokenRequests().length === 2,
        `polls=${tokenRequests().length}`);
    checkTeardown('open-url-failure', timers, flow);
}

// ===========================================================================
// Device-code request failures: no poll, no browser, no waiting callback
// ===========================================================================

for (const [name, status, body, error] of [
    ['http-500', 500, '{}', 'http-500'],
    ['error-body', 400, INVALID_CLIENT_BODY, 'invalid_client'],
    ['missing-user-code', 200,
        JSON.stringify({
            device_code: DEVICE_CODE,
            verification_uri_complete: `device?code=${USER_CODE}`,
        }), 'invalid_response'],
]) {
    reset();
    const {flow, timers, opened, waiting} = makeFlow();
    script(CODE_PATH, {status, body});

    const result = await drive(flow.run(), timers);

    checkJson(`device-code-${name}-error`, result, {kind: 'error', error});
    check(`device-code-${name}-no-poll`, tokenRequests().length === 0,
        `polls=${tokenRequests().length}`);
    check(`device-code-${name}-no-wait`, timers.waits.length === 0,
        `waits=${JSON.stringify(timers.waits)}`);
    check(`device-code-${name}-no-browser`, opened.length === 0);
    check(`device-code-${name}-no-on-waiting`, waiting.length === 0);
    // Credential discipline: the error never echoes the code, the human code or
    // the response body.
    check(`device-code-${name}-no-echo`,
        !JSON.stringify(result).includes(DEVICE_CODE) &&
        !JSON.stringify(result).includes(USER_CODE) &&
        !JSON.stringify(result).includes('error_description'));
    checkTeardown(`device-code-${name}`, timers, flow);
}

// --- device-code transport failure (connection refused) ---------------------

{
    reset();
    const {flow, timers, waiting} = makeFlow({
        codeEndpoint: 'http://127.0.0.1:1/console/auth/device/code',
    });

    const result = await drive(flow.run(), timers);

    checkJson('device-code-transport-error', result,
        {kind: 'error', error: 'network-error'});
    check('device-code-transport-no-fixture-request', requests.length === 0);
    check('device-code-transport-no-waiting', waiting.length === 0);
    checkTeardown('device-code-transport', timers, flow);
}

// ===========================================================================
// Terminal poll errors: exactly one poll, then a classified error
// ===========================================================================

for (const [name, body, error] of [
    ['invalid-grant', INVALID_GRANT_BODY, 'invalid_grant'],
    ['expired-token', EXPIRED_TOKEN_BODY, 'expired_token'],
]) {
    reset();
    const {flow, timers} = makeFlow();
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH, {status: 400, body});

    const result = await drive(flow.run(), timers);

    checkJson(`poll-${name}-error`, result, {kind: 'error', error});
    check(`poll-${name}-one-poll`, tokenRequests().length === 1,
        `polls=${tokenRequests().length}`);
    checkJson(`poll-${name}-waits`, timers.waits, [5]);
    check(`poll-${name}-no-echo`,
        !JSON.stringify(result).includes(DEVICE_CODE) &&
        !JSON.stringify(result).includes(DUMMY_ACCESS_TOKEN) &&
        !JSON.stringify(result).includes('error_description'));
    checkTeardown(`poll-${name}`, timers, flow);
    await delay(40);
    check(`poll-${name}-no-poll-after-error`, tokenRequests().length === 1,
        `polls=${tokenRequests().length}`);
}

// ===========================================================================
// Deadline: expires_in 2, interval 1, always pending → timeout at 2 s
// ===========================================================================

{
    reset();
    const {flow, timers} = makeFlow();
    script(CODE_PATH, {status: 200, body: shortDeviceCodeBody(2, 1)});
    // No fourth answer is scripted: an overshooting poll would get a 500 and
    // fail the case loudly instead of looking like a timeout.
    script(TOKEN_PATH,
        {status: 400, body: PENDING_BODY},
        {status: 400, body: PENDING_BODY},
        {status: 400, body: PENDING_BODY});

    const result = await drive(flow.run(), timers);

    checkJson('deadline-timeout', result, {kind: 'timeout'});
    check('deadline-two-polls', tokenRequests().length === 2,
        `polls=${tokenRequests().length}`);
    checkJson('deadline-waits', timers.waits, [1, 1]);
    check('deadline-never-overshoots',
        clock.now - CLOCK_START === 2,
        `elapsed=${clock.now - CLOCK_START}`);
    checkTeardown('deadline', timers, flow);
    await delay(40);
    check('deadline-no-poll-after-expiry', tokenRequests().length === 2,
        `polls=${tokenRequests().length}`);
}

// --- deadline shorter than one interval: timeout without polling -----------

{
    reset();
    const {flow, timers} = makeFlow();
    script(CODE_PATH, {status: 200, body: shortDeviceCodeBody(2, 5)});

    const result = await drive(flow.run(), timers);

    checkJson('deadline-short-ttl-timeout', result, {kind: 'timeout'});
    check('deadline-short-ttl-zero-polls', tokenRequests().length === 0,
        `polls=${tokenRequests().length}`);
    check('deadline-short-ttl-no-wait', timers.waits.length === 0,
        `waits=${JSON.stringify(timers.waits)}`);
    check('deadline-short-ttl-elapsed-zero', clock.now === CLOCK_START);
    checkTeardown('deadline-short-ttl', timers, flow);
}

// ===========================================================================
// cancel() mid-wait: cancelled, timer removed, no further polls
// ===========================================================================

{
    reset();
    const {flow, timers} = makeFlow();
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    script(TOKEN_PATH,
        {status: 400, body: PENDING_BODY},
        {status: 400, body: PENDING_BODY});

    const runPromise = flow.run();
    await waitFor(() => timers.pending() === 1, 'the first poll timer');
    timers.fireNext();
    await waitFor(() => tokenRequests().length === 1 && timers.pending() === 1,
        'the second poll timer');

    flow.cancel();
    const result = await runPromise;

    checkJson('cancel-wait-cancelled', result, {kind: 'cancelled'});
    check('cancel-wait-polls', tokenRequests().length === 1,
        `polls=${tokenRequests().length}`);
    check('cancel-wait-timer-removed', timers.pending() === 0 &&
        flow._timerId === null, `pending=${timers.pending()}`);
    check('cancel-wait-not-running', flow._running === false);
    // cancel() is idempotent: a second call (e.g. prefs close after the flow
    // already ended) is a no-op, not an error.
    let secondCancelThrew = false;
    try {
        flow.cancel();
        flow.cancel();
    } catch {
        secondCancelThrew = true;
    }
    check('cancel-wait-cancel-idempotent', !secondCancelThrew);
    await delay(40);
    check('cancel-wait-no-poll-after-cancel', tokenRequests().length === 1,
        `polls=${tokenRequests().length}`);
}

// ===========================================================================
// cancel() mid-POST: the in-flight poll is aborted, no further polls
// ===========================================================================

{
    reset();
    const {flow, timers} = makeFlow();
    script(CODE_PATH, {status: 200, body: DEVICE_CODE_BODY});
    // The first poll is held by the fixture and never answered: only the
    // flow's Cancellable can end that request.
    script(TOKEN_PATH, {status: 200, body: OK_BODY, hold: true});

    const runPromise = flow.run();
    // run() creates the flow's Cancellable synchronously before its first await.
    const cancellable = flow._cancellable;
    check('cancel-inflight-cancellable-live',
        cancellable !== null && !cancellable.is_cancelled());

    await waitFor(() => timers.pending() === 1, 'the first poll timer');
    timers.fireNext();
    await waitFor(() => paused.length === 1, 'the held poll answer');
    check('cancel-inflight-request-in-flight', tokenRequests().length === 1,
        `polls=${tokenRequests().length}`);

    flow.cancel();
    const result = await runPromise;

    checkJson('cancel-inflight-cancelled', result, {kind: 'cancelled'});
    check('cancel-inflight-cancellable-cancelled', cancellable.is_cancelled());
    check('cancel-inflight-no-pending-timer',
        timers.pending() === 0 && flow._timerId === null,
        `pending=${timers.pending()}`);
    check('cancel-inflight-not-running', flow._running === false);
    await delay(40);
    check('cancel-inflight-no-further-poll', tokenRequests().length === 1,
        `polls=${tokenRequests().length}`);
    // The held message's peer is gone (aborted request); drop it unanswered.
    paused.length = 0;
}

// ===========================================================================
// Module hygiene: no output, no listener
// ===========================================================================

{
    const repoRoot = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();
    const file = repoRoot.get_child('extension').get_child('lib')
        .get_child('signin.js');
    const [loaded, bytes] = file.load_contents(null);
    const source = loaded ? new TextDecoder().decode(bytes) : '';

    check('purity-signin-source-loaded', loaded && source.length > 0);
    // Zero logging statements (the token/device-code path must never print).
    check('purity-signin-no-logging',
        !/console\.|\.log\(|print\(/.test(source));
    // The flow has no listener: the only sockets in this sprint are the S3/S4
    // test fixtures (importing Soup at all would already be a review smell).
    check('purity-signin-no-listener', !/Soup/.test(source));
    check('purity-signin-no-server-hooks',
        !/add_handler|listen_local|pause\(\)/.test(source));
}

// --- teardown --------------------------------------------------------------

client.destroy();
server.disconnect();

if (failures > 0)
    throw new Error(`${failures} test case(s) failed`);

print('ALL PASS');
