// Fixture tests for the OAuth session lifecycle: TokenManager (lib/oauth.js)
// driven through the real UsageClient (lib/client.js) against a loopback
// Soup.Server acting as the Console AS (device-flow token endpoint +
// discovery revocation endpoint). No shell, no live traffic:
//   gjs -m tests/oauth-manager-test.js
//
// Covered (sprint-003 S3): happy refresh (request shape + headers + rotation
// persisted), refresh without rotation (stored refresh token kept),
// invalid_grant / expired_token (wipe + auth-expired), transport / 500 /
// malformed / pending / slow_down (network-error, tokens kept), single-flight
// (two concurrent callers → one POST), sign-out (two ordered revocation POSTs,
// unconditional wipe even when the server answers 500, is down or times out),
// fresh token (zero requests) and postJson's own contract (JSON content type,
// descriptive User-Agent, no Authorization header, destroyed client rejects).
// Sprint-004 S8 adds the forceRefresh cases: a forced call refreshes a
// still-valid token exactly once, a session without a refresh token resolves
// `none` without traffic, a forced dead grant wipes, and the single-flight
// guard holds under force (a forced call joins an in-flight refresh; two
// concurrent forced calls share one POST).
//
// Every credential here is an obviously fake literal (`dummy-…-m3`); nothing
// real is read. Prints "PASS <name>" per case, "FAIL <name>: …" per failure,
// and "ALL PASS" only when nothing failed (otherwise throws so the exit code
// is non-zero).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {UsageClient} from '../extension/lib/client.js';
import {TokenManager} from '../extension/lib/oauth.js';

// Fixed clock (epoch seconds) for every expiry computation.
const NOW = 1765000000;

// The explicit descriptive UA of client.js (CF 1010 rule) — asserted on every
// fixture request; the string itself is not a secret.
const EXPECTED_UA = 'opencode-limits/0.1 (gnome-shell-extension)';

// Obviously fake credential literals (safe by construction).
const DUMMY_ACCESS_TOKEN = 'dummy-access-token-m3';
const DUMMY_REFRESH_TOKEN = 'dummy-refresh-token-m3';
const ROTATED_ACCESS_TOKEN = 'dummy-access-token-m3-rotated';
const ROTATED_REFRESH_TOKEN = 'dummy-refresh-token-m3-rotated';

// A stored session past its expiry: any use must refresh first.
const EXPIRED = {
    accessToken: DUMMY_ACCESS_TOKEN,
    refreshToken: DUMMY_REFRESH_TOKEN,
    expiresAt: NOW - 100,
};

// Fixture bodies in the contract shapes: the source-verified success schema
// and the S1 live-observed `{_tag, error, error_description}` errors.
const OK_ROTATED_BODY = JSON.stringify({
    access_token: ROTATED_ACCESS_TOKEN,
    refresh_token: ROTATED_REFRESH_TOKEN,
    expires_in: 3600,
});
const OK_NO_ROTATION_BODY = JSON.stringify({
    access_token: ROTATED_ACCESS_TOKEN,
    expires_in: 1800,
});
const INVALID_GRANT_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'invalid_grant',
    error_description: 'Unknown or already used refresh token',
});
const EXPIRED_TOKEN_BODY = JSON.stringify({
    _tag: 'BadRequest',
    error: 'expired_token',
    error_description: 'The refresh token has expired.',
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

// --- loopback AS fixture ---------------------------------------------------
//
// The S3-of-002 handler rule applies: a handler that returns without pause()
// lets the message finalize immediately, so a deliberately slow answer is
// produced by pause()-ing the message and releasing it from the test.

const server = new Soup.Server();
let requests = [];          // captured requests, in arrival order
let responder = null;       // (entry, msg) => void; null → generic 500
const paused = [];          // {msg, status, body} held by a responder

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
    return {path, method: msg.get_method(), headers, body};
}

function reply(msg, status, bodyText) {
    msg.set_status(status, null);
    msg.set_response('application/json', Soup.MemoryUse.COPY,
        new TextEncoder().encode(bodyText));
}

const handler = (srv, msg, path) => {
    const entry = capture(msg, path);
    requests.push(entry);
    if (responder)
        responder(entry, msg);
    else
        reply(msg, 500, '{}');
};

server.add_handler('/console/auth/device/token', handler);
server.add_handler('/console/auth/oauth/revoke', handler);
server.listen_local(0, 0);

const port = server.get_uris().find(u => u.get_host() === '127.0.0.1').get_port();
const AS = `http://127.0.0.1:${port}`;
const TOKEN_URL = `${AS}/console/auth/device/token`;
const REVOKE_URL = `${AS}/console/auth/oauth/revoke`;
const UNREACHABLE_URL = 'http://127.0.0.1:1/console/auth/device/token';

function reset() {
    requests = [];
    responder = null;
}

const respondWith = (status, bodyText) => (entry, msg) => reply(msg, status, bodyText);

// A responder that pauses the request and answers only when the test releases
// it — the deterministic way to keep a refresh in flight.
const holdAnswer = (status, bodyText) => (entry, msg) => {
    msg.pause();
    paused.push({msg, status, bodyText});
};

function releaseNextPaused() {
    const held = paused.shift();
    reply(held.msg, held.status, held.bodyText);
    held.msg.unpause();
}

// --- TokenManager wiring ---------------------------------------------------

const client = new UsageClient();
const postJson = (url, body, opts) => client.postJson(url, body, opts);

// In-memory persistence seam recording every write and wipe.
function makeStore(initial = {}) {
    const store = {
        tokens: {accessToken: '', refreshToken: '', expiresAt: 0, ...initial},
        writes: [],
        wipes: 0,
    };
    store.seams = {
        getTokens: () => ({...store.tokens}),
        setTokens: next => {
            store.writes.push({...next});
            store.tokens = {...store.tokens, ...next};
        },
        clearTokens: () => {
            store.wipes += 1;
            store.tokens = {accessToken: '', refreshToken: '', expiresAt: 0};
        },
    };
    return store;
}

function makeManager(store, overrides = {}) {
    return new TokenManager({
        ...store.seams,
        postJson,
        nowSec: () => NOW,
        deviceTokenEndpoint: TOKEN_URL,
        revocationEndpoint: REVOKE_URL,
        ...overrides,
    });
}

// --- refresh: happy path, request shape, rotation-aware persist ------------

{
    reset();
    const store = makeStore(EXPIRED);
    responder = respondWith(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    checkJson('refresh-happy-result', result,
        {kind: 'ok', token: ROTATED_ACCESS_TOKEN});
    check('refresh-happy-one-request', requests.length === 1,
        `requests=${requests.length}`);

    const req = requests[0];
    check('refresh-happy-path-and-method',
        req.path === '/console/auth/device/token' && req.method === 'POST',
        `path=${req.path} method=${req.method}`);
    checkJson('refresh-happy-body', JSON.parse(req.body ?? 'null'), {
        grant_type: 'refresh_token',
        refresh_token: DUMMY_REFRESH_TOKEN,
        client_id: 'opencode-cli',
    });
    check('refresh-happy-content-type',
        req.headers['content-type'] === 'application/json',
        `got ${req.headers['content-type']}`);
    check('refresh-happy-user-agent',
        req.headers['user-agent'] === EXPECTED_UA,
        `got ${req.headers['user-agent']}`);
    // The token POST carries no Authorization header (the grant body is the
    // credential) and nothing about it is ever logged.
    check('refresh-happy-no-authorization-header',
        req.headers['authorization'] === undefined);

    check('refresh-happy-rotation-persisted',
        store.tokens.accessToken === ROTATED_ACCESS_TOKEN &&
        store.tokens.refreshToken === ROTATED_REFRESH_TOKEN &&
        store.tokens.expiresAt === NOW + 3600,
        `tokens=${JSON.stringify({
            access: store.tokens.accessToken,
            refresh: store.tokens.refreshToken,
            expiresAt: store.tokens.expiresAt,
        })}`);
    check('refresh-happy-one-write', store.writes.length === 1,
        `writes=${store.writes.length}`);
    check('refresh-happy-no-wipe', store.wipes === 0);
}

// --- refresh: server does not rotate → stored refresh token kept -----------

{
    reset();
    const store = makeStore(EXPIRED);
    responder = respondWith(200, OK_NO_ROTATION_BODY);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    check('refresh-no-rotation-result',
        result.kind === 'ok' && result.token === ROTATED_ACCESS_TOKEN);
    check('refresh-no-rotation-keeps-stored-refresh',
        store.tokens.refreshToken === DUMMY_REFRESH_TOKEN,
        `got ${store.tokens.refreshToken}`);
    check('refresh-no-rotation-expiry-advanced',
        store.tokens.expiresAt === NOW + 1800,
        `got ${store.tokens.expiresAt}`);
    check('refresh-no-rotation-single-write', store.writes.length === 1);
}

// --- refresh: a dead grant wipes the session ------------------------------

for (const [name, bodyText] of [
    ['invalid-grant', INVALID_GRANT_BODY],
    ['expired-token', EXPIRED_TOKEN_BODY],
]) {
    reset();
    const store = makeStore(EXPIRED);
    responder = respondWith(400, bodyText);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    checkJson(`refresh-${name}-auth-expired`, result, {kind: 'auth-expired'});
    check(`refresh-${name}-wipes`, store.wipes === 1, `wipes=${store.wipes}`);
    check(`refresh-${name}-tokens-empty`,
        store.tokens.accessToken === '' && store.tokens.refreshToken === '',
        JSON.stringify(store.tokens));
    check(`refresh-${name}-no-write`, store.writes.length === 0);
    // Credential discipline: the result never echoes a token or the body.
    check(`refresh-${name}-no-token-echo`,
        !JSON.stringify(result).includes(DUMMY_REFRESH_TOKEN) &&
        !JSON.stringify(result).includes(DUMMY_ACCESS_TOKEN) &&
        !JSON.stringify(result).includes('error_description'));
}

// --- refresh: retryable failures keep the tokens ---------------------------

for (const [name, status, bodyText] of [
    ['http-500', 500, '{}'],
    ['malformed-body', 200, 'not json at all'],
    ['pending-on-refresh', 400, PENDING_BODY],
    ['slow-down-on-refresh', 400, SLOW_DOWN_BODY],
]) {
    reset();
    const store = makeStore(EXPIRED);
    responder = respondWith(status, bodyText);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    checkJson(`refresh-${name}-network-error`, result, {kind: 'network-error'});
    check(`refresh-${name}-no-wipe`, store.wipes === 0, `wipes=${store.wipes}`);
    check(`refresh-${name}-tokens-kept`,
        store.tokens.accessToken === EXPIRED.accessToken &&
        store.tokens.refreshToken === EXPIRED.refreshToken &&
        store.tokens.expiresAt === EXPIRED.expiresAt);
    check(`refresh-${name}-no-write`, store.writes.length === 0);
    check(`refresh-${name}-one-request`, requests.length === 1,
        `requests=${requests.length}`);
}

// --- refresh: transport failure (connection refused) keeps the tokens ------

{
    reset();
    const store = makeStore(EXPIRED);
    const manager = makeManager(store, {deviceTokenEndpoint: UNREACHABLE_URL});

    const result = await manager.getValidAccessToken();

    checkJson('refresh-transport-error-network-error', result, {kind: 'network-error'});
    check('refresh-transport-error-no-wipe', store.wipes === 0);
    check('refresh-transport-error-tokens-kept',
        store.tokens.refreshToken === DUMMY_REFRESH_TOKEN);
    check('refresh-transport-error-no-fixture-request', requests.length === 0);
}

// --- single-flight: two concurrent callers → one refresh POST --------------

{
    reset();
    const store = makeStore(EXPIRED);
    responder = holdAnswer(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const first = manager.getValidAccessToken();
    const second = manager.getValidAccessToken();

    // Give the one request time to reach the paused fixture: a second one
    // would have been logged by now.
    await delay(150);
    check('single-flight-one-request', requests.length === 1,
        `requests=${requests.length}`);
    check('single-flight-response-held', paused.length === 1);

    releaseNextPaused();
    const [r1, r2] = await Promise.all([first, second]);

    checkJson('single-flight-both-ok', {r1, r2}, {
        r1: {kind: 'ok', token: ROTATED_ACCESS_TOKEN},
        r2: {kind: 'ok', token: ROTATED_ACCESS_TOKEN},
    });
    check('single-flight-still-one-request', requests.length === 1,
        `requests=${requests.length}`);
    check('single-flight-one-write', store.writes.length === 1,
        `writes=${store.writes.length}`);
    check('single-flight-no-wipe', store.wipes === 0);
}

// --- no refresh needed: zero requests --------------------------------------

for (const [name, tokens] of [
    ['fresh-token', {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 3600,
    }],
    ['expires-at-zero', {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: 0,
    }],
]) {
    reset();
    const store = makeStore(tokens);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    checkJson(`no-refresh-${name}-ok`, result,
        {kind: 'ok', token: DUMMY_ACCESS_TOKEN});
    check(`no-refresh-${name}-zero-requests`, requests.length === 0,
        `requests=${requests.length}`);
    check(`no-refresh-${name}-no-write`, store.writes.length === 0);
}

// --- forceRefresh (sprint-004 S8): the 401 retry's token escape hatch ------
//
// The shell calls getValidAccessToken({forceRefresh: true}) when /usage
// answered 401 for a token that still looks valid by the clock. The option
// must bypass the needsRefresh skew check, issue exactly one refresh grant,
// and still honour the single-flight guard (a forced call during an in-flight
// refresh joins that promise — never two refreshes in flight).
// Omitting the option (and an explicit false) stays behaviour-identical.

const FRESH = {
    accessToken: DUMMY_ACCESS_TOKEN,
    refreshToken: DUMMY_REFRESH_TOKEN,
    expiresAt: NOW + 3600,
};

{
    // A fresh (non-expired) token: the default path makes no request at all,
    // the forced path refreshes exactly once and persists the rotation.
    reset();
    const store = makeStore(FRESH);
    responder = respondWith(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const plain = await manager.getValidAccessToken();
    checkJson('force-baseline-no-refresh-result', plain,
        {kind: 'ok', token: DUMMY_ACCESS_TOKEN});
    check('force-baseline-zero-requests', requests.length === 0,
        `requests=${requests.length}`);

    const explicitFalse = await manager.getValidAccessToken({forceRefresh: false});
    checkJson('force-false-no-refresh-result', explicitFalse,
        {kind: 'ok', token: DUMMY_ACCESS_TOKEN});
    check('force-false-zero-requests', requests.length === 0,
        `requests=${requests.length}`);

    const forced = await manager.getValidAccessToken({forceRefresh: true});
    checkJson('force-fresh-token-refreshes', forced,
        {kind: 'ok', token: ROTATED_ACCESS_TOKEN});
    check('force-fresh-token-one-request', requests.length === 1,
        `requests=${requests.length}`);
    checkJson('force-fresh-token-grant-body',
        JSON.parse(requests[0]?.body ?? 'null'), {
            grant_type: 'refresh_token',
            refresh_token: DUMMY_REFRESH_TOKEN,
            client_id: 'opencode-cli',
        });
    check('force-fresh-token-rotation-persisted',
        store.tokens.accessToken === ROTATED_ACCESS_TOKEN &&
        store.tokens.refreshToken === ROTATED_REFRESH_TOKEN &&
        store.tokens.expiresAt === NOW + 3600,
        JSON.stringify({
            access: store.tokens.accessToken,
            refresh: store.tokens.refreshToken,
            expiresAt: store.tokens.expiresAt,
        }));
    check('force-fresh-token-one-write', store.writes.length === 1,
        `writes=${store.writes.length}`);
    check('force-fresh-token-no-wipe', store.wipes === 0);
}

{
    // A session without a refresh token cannot be forced: `none`, no request,
    // nothing written or wiped (the caller renders its own row).
    reset();
    const store = makeStore({
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: '',
        expiresAt: NOW + 3600,
    });
    responder = respondWith(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken({forceRefresh: true});

    checkJson('force-no-refresh-token-none', result, {kind: 'none'});
    check('force-no-refresh-token-zero-requests', requests.length === 0,
        `requests=${requests.length}`);
    check('force-no-refresh-token-no-write', store.writes.length === 0);
    check('force-no-refresh-token-no-wipe', store.wipes === 0);
}

{
    // A forced refresh that hits the dead-grant answer wipes exactly like the
    // default path: the shell then renders the sign-in-expired row and does
    // not retry the usage fetch.
    reset();
    const store = makeStore(FRESH);
    responder = respondWith(400, INVALID_GRANT_BODY);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken({forceRefresh: true});

    checkJson('force-invalid-grant-auth-expired', result, {kind: 'auth-expired'});
    check('force-invalid-grant-one-request', requests.length === 1,
        `requests=${requests.length}`);
    check('force-invalid-grant-wipes', store.wipes === 1, `wipes=${store.wipes}`);
    check('force-invalid-grant-tokens-empty',
        store.tokens.accessToken === '' && store.tokens.refreshToken === '',
        JSON.stringify(store.tokens));
    check('force-invalid-grant-no-write', store.writes.length === 0);
    check('force-invalid-grant-no-token-echo',
        !JSON.stringify(result).includes(DUMMY_REFRESH_TOKEN) &&
        !JSON.stringify(result).includes(DUMMY_ACCESS_TOKEN) &&
        !JSON.stringify(result).includes('error_description'));
}

{
    // Single-flight under force, case 1: a normal refresh is already in flight
    // (expired session, held token POST) when the forced call arrives — the
    // forced call joins it, so there is exactly one POST and one write.
    reset();
    const store = makeStore(EXPIRED);
    responder = holdAnswer(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const normal = manager.getValidAccessToken();
    const forced = manager.getValidAccessToken({forceRefresh: true});

    await delay(150);
    check('force-single-flight-normal-one-request', requests.length === 1,
        `requests=${requests.length}`);
    check('force-single-flight-normal-held', paused.length === 1);

    releaseNextPaused();
    const [r1, r2] = await Promise.all([normal, forced]);

    checkJson('force-single-flight-normal-both-ok', {r1, r2}, {
        r1: {kind: 'ok', token: ROTATED_ACCESS_TOKEN},
        r2: {kind: 'ok', token: ROTATED_ACCESS_TOKEN},
    });
    check('force-single-flight-normal-still-one-request',
        requests.length === 1, `requests=${requests.length}`);
    check('force-single-flight-normal-one-write', store.writes.length === 1,
        `writes=${store.writes.length}`);
    check('force-single-flight-normal-no-wipe', store.wipes === 0);
}

{
    // Single-flight under force, case 2: two concurrent forced calls share one
    // POST — on a session the clock considers fresh, so neither call takes the
    // needsRefresh path.
    reset();
    const store = makeStore(FRESH);
    responder = holdAnswer(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const first = manager.getValidAccessToken({forceRefresh: true});
    const second = manager.getValidAccessToken({forceRefresh: true});

    await delay(150);
    check('force-single-flight-forced-one-request', requests.length === 1,
        `requests=${requests.length}`);
    check('force-single-flight-forced-held', paused.length === 1);

    releaseNextPaused();
    const [r1, r2] = await Promise.all([first, second]);

    checkJson('force-single-flight-forced-both-ok', {r1, r2}, {
        r1: {kind: 'ok', token: ROTATED_ACCESS_TOKEN},
        r2: {kind: 'ok', token: ROTATED_ACCESS_TOKEN},
    });
    check('force-single-flight-forced-still-one-request',
        requests.length === 1, `requests=${requests.length}`);
    check('force-single-flight-forced-one-write', store.writes.length === 1,
        `writes=${store.writes.length}`);
}

{
    // The flag is per call and leaves no state behind: a second forced call
    // after the first completed refreshes again (one POST each), so a stuck
    // promise can never suppress or multiply refreshes.
    reset();
    const store = makeStore(FRESH);
    responder = respondWith(200, OK_NO_ROTATION_BODY);
    const manager = makeManager(store);

    const first = await manager.getValidAccessToken({forceRefresh: true});
    const second = await manager.getValidAccessToken({forceRefresh: true});

    check('force-sequential-both-ok',
        first.kind === 'ok' && second.kind === 'ok',
        JSON.stringify([first.kind, second.kind]));
    check('force-sequential-two-requests', requests.length === 2,
        `requests=${requests.length}`);
    check('force-sequential-two-writes', store.writes.length === 2,
        `writes=${store.writes.length}`);
}

// --- no session at all -----------------------------------------------------

{
    reset();
    const store = makeStore();
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    checkJson('no-session-none', result, {kind: 'none'});
    check('no-session-zero-requests', requests.length === 0);
}

// --- access token missing, refresh token present → refresh happens ---------

{
    reset();
    const store = makeStore({
        accessToken: '',
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: 0,
    });
    responder = respondWith(200, OK_ROTATED_BODY);
    const manager = makeManager(store);

    const result = await manager.getValidAccessToken();

    checkJson('no-access-token-refreshes', result,
        {kind: 'ok', token: ROTATED_ACCESS_TOKEN});
    check('no-access-token-one-request', requests.length === 1);
}

// --- sign-out: two ordered best-effort revocations, then the wipe ----------

{
    reset();
    const store = makeStore({
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 3600,
    });
    responder = respondWith(200, '{}');
    const manager = makeManager(store);

    await manager.revokeAndWipe();

    check('revoke-two-posts', requests.length === 2, `requests=${requests.length}`);
    const [first, second] = requests;
    check('revoke-both-target-revocation-endpoint',
        first?.path === '/console/auth/oauth/revoke' &&
        second?.path === '/console/auth/oauth/revoke');
    checkJson('revoke-first-is-refresh-hint', JSON.parse(first?.body ?? 'null'), {
        token: DUMMY_REFRESH_TOKEN,
        token_type_hint: 'refresh_token',
    });
    checkJson('revoke-second-is-access-hint', JSON.parse(second?.body ?? 'null'), {
        token: DUMMY_ACCESS_TOKEN,
        token_type_hint: 'access_token',
    });
    check('revoke-content-type-and-user-agent',
        first?.headers['content-type'] === 'application/json' &&
        second?.headers['content-type'] === 'application/json' &&
        first?.headers['user-agent'] === EXPECTED_UA &&
        second?.headers['user-agent'] === EXPECTED_UA);
    check('revoke-wipes-once', store.wipes === 1, `wipes=${store.wipes}`);
    check('revoke-tokens-empty',
        store.tokens.accessToken === '' && store.tokens.refreshToken === '' &&
        store.tokens.expiresAt === 0);
}

// --- sign-out tolerates a failed server (500) and still wipes --------------

{
    reset();
    const store = makeStore({
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 3600,
    });
    responder = respondWith(500, '{}');
    const manager = makeManager(store);

    let threw = false;
    try {
        await manager.revokeAndWipe();
    } catch {
        threw = true;
    }

    check('revoke-500-no-throw', !threw);
    check('revoke-500-two-posts', requests.length === 2);
    check('revoke-500-wipes', store.wipes === 1);
    check('revoke-500-tokens-empty', store.tokens.refreshToken === '');
}

// --- sign-out with the revocation endpoint down still wipes ----------------

{
    reset();
    const store = makeStore({
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 3600,
    });
    const manager = makeManager(store, {
        revocationEndpoint: 'http://127.0.0.1:1/console/auth/oauth/revoke',
    });

    let threw = false;
    try {
        await manager.revokeAndWipe();
    } catch {
        threw = true;
    }

    check('revoke-unreachable-no-throw', !threw);
    check('revoke-unreachable-wipes', store.wipes === 1);
    check('revoke-unreachable-tokens-empty',
        store.tokens.accessToken === '' && store.tokens.refreshToken === '');
}

// --- sign-out with a hanging server: the per-request timeout still wipes ---
// The fixture pauses both revocation messages and never answers; the manager's
// injected timeout (120 ms here, 15 s in production) aborts each POST and the
// wipe happens anyway.

{
    reset();
    const store = makeStore({
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 3600,
    });
    responder = holdAnswer(200, '{}');
    const manager = makeManager(store, {timeoutMs: 120});

    let threw = false;
    try {
        await manager.revokeAndWipe();
    } catch {
        threw = true;
    }

    check('revoke-timeout-no-throw', !threw);
    check('revoke-timeout-two-posts', requests.length === 2,
        `requests=${requests.length}`);
    check('revoke-timeout-wipes', store.wipes === 1);
    check('revoke-timeout-tokens-empty', store.tokens.refreshToken === '');
    // The paused server messages belong to cancelled client requests; drop
    // them without answering (the connection is already gone).
    paused.length = 0;
}

// --- postJson on a destroyed client ---------------------------------------

{
    reset();
    const doomed = new UsageClient();
    doomed.destroy();
    let threw = false;
    try {
        await doomed.postJson(TOKEN_URL, {grant_type: 'refresh_token'});
    } catch {
        threw = true;
    }
    check('post-json-destroyed-rejects', threw);
    check('post-json-destroyed-sends-nothing', requests.length === 0);
}

// --- module hygiene: no logging statements in the token path --------------
// GJS has no global URL, so walk the source tree with Gio (tests/.. is the
// repo root). Only the module sources are read.

{
    const repoRoot = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();
    const libDir = repoRoot.get_child('extension').get_child('lib');
    const sources = {};
    for (const name of ['client.js', 'oauth.js']) {
        const [loaded, bytes] = libDir.get_child(name).load_contents(null);
        sources[name] = loaded ? new TextDecoder().decode(bytes) : '';
        check(`purity-${name.replace('.js', '')}-source-loaded`,
            loaded && sources[name].length > 0);
    }
    const combined = `${sources['client.js']}\n${sources['oauth.js']}`;
    check('purity-no-logging', !/console\.|\.log\(|print\(/.test(combined));
}

// --- teardown --------------------------------------------------------------

client.destroy();
server.disconnect();

if (failures > 0)
    throw new Error(`${failures} test case(s) failed`);

print('ALL PASS');
