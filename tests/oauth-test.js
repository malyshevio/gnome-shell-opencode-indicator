// Fixture tests for extension/lib/oauth.js — the pure device-flow protocol
// core. No shell, no network, no timers:
//   gjs -m tests/oauth-test.js
// Fixtures use the S1 live-observed shapes (sprint-003 Context: device/code
// 200, `{_tag, error, error_description}` errors, server-relative verification
// URIs) and the source-verified token schema `{access_token, refresh_token,
// expires_in, org_id?}`. Every credential in here is an obviously fake literal
// (`dummy-…-m3`); nothing real is read or printed. Prints "PASS <name>" per
// case, "FAIL <name>: …" per failure, and "ALL PASS" only when nothing failed
// (otherwise throws at the end so the exit code is non-zero).

import Gio from 'gi://Gio';

import {
    OAUTH_CLIENT_ID,
    CONSOLE_BASE,
    DEVICE_CODE_URL,
    DEVICE_TOKEN_URL,
    REVOCATION_URL,
    TOKEN_HINT_ACCESS,
    TOKEN_HINT_REFRESH,
    buildDeviceCodeRequest,
    parseDeviceCodeResponse,
    resolveVerificationUri,
    buildDevicePollRequest,
    buildRefreshRequest,
    buildRevocationBody,
    classifyTokenResponse,
    nextPollStep,
    needsRefresh,
} from '../extension/lib/oauth.js';

// Fixed clock (epoch seconds) for every deadline computation.
const NOW = 1765000000;

// Obviously fake credential/display literals (safe by construction).
const DUMMY_DEVICE_CODE = 'dummy-device-code-m3';
const DUMMY_USER_CODE = 'DUMMY-CODE-M3';
const DUMMY_ACCESS_TOKEN = 'dummy-access-token-m3';
const DUMMY_REFRESH_TOKEN = 'dummy-refresh-token-m3';
const ROTATED_REFRESH_TOKEN = 'dummy-refresh-token-m3-rotated';
const DUMMY_CODE_COMPLETE = 'device?code=DUMMY-CODE-M3';

// S1 live-observed device/code body: server-relative verification URIs,
// expires_in 600, interval 5.
const DEVICE_CODE_BODY = JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    user_code: DUMMY_USER_CODE,
    verification_uri: '/console/device',
    verification_uri_complete: DUMMY_CODE_COMPLETE,
    expires_in: 600,
    interval: 5,
});

// S1 live-observed error shape (device grant with a bogus/expired code).
const pendingBody = JSON.stringify({
    _tag: 'BadRequest',
    error: 'authorization_pending',
    error_description: 'The authorization request is still pending.',
});
const slowDownBody = JSON.stringify({
    _tag: 'BadRequest',
    error: 'slow_down',
    error_description: 'Polling too fast.',
});
const invalidGrantBody = JSON.stringify({
    _tag: 'BadRequest',
    error: 'invalid_grant',
    error_description: 'Unknown or already used device code',
});
const expiredTokenBody = JSON.stringify({
    _tag: 'BadRequest',
    error: 'expired_token',
    error_description: 'The device code has expired.',
});

// Source-verified success schema (official CLI token type).
const TOKEN_BODY = JSON.stringify({
    access_token: DUMMY_ACCESS_TOKEN,
    refresh_token: DUMMY_REFRESH_TOKEN,
    expires_in: 3600,
    org_id: 'org_dummy_m3',
});

let failures = 0;

// Order-independent deep comparison: sort object keys before serialising so a
// builder's literal key order is not part of the contract.
function stable(value) {
    if (Array.isArray(value))
        return value.map(stable);
    if (value !== null && typeof value === 'object') {
        const out = {};
        for (const key of Object.keys(value).sort())
            out[key] = stable(value[key]);
        return out;
    }
    return value;
}

function check(name, actual, expected) {
    const a = JSON.stringify(stable(actual));
    const e = JSON.stringify(stable(expected));
    if (a === e) {
        print(`PASS ${name}`);
        return;
    }
    failures += 1;
    printerr(`FAIL ${name}: expected ${e}, got ${a}`);
}

function checkCond(name, cond, detail = '') {
    if (cond) {
        print(`PASS ${name}`);
        return;
    }
    failures += 1;
    printerr(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
}

// --- constants: the device-flow contract table -----------------------------

check('constants-client-id', OAUTH_CLIENT_ID, 'opencode-cli');
check('constants-endpoints', {
    deviceCode: DEVICE_CODE_URL,
    deviceToken: DEVICE_TOKEN_URL,
    revocation: REVOCATION_URL,
    consoleBase: CONSOLE_BASE,
}, {
    deviceCode: 'https://opencode.ai/console/auth/device/code',
    deviceToken: 'https://opencode.ai/console/auth/device/token',
    revocation: 'https://opencode.ai/console/auth/oauth/revoke',
    consoleBase: 'https://opencode.ai/console/',
});
check('constants-token-hints', {
    access: TOKEN_HINT_ACCESS,
    refresh: TOKEN_HINT_REFRESH,
}, {access: 'access_token', refresh: 'refresh_token'});

// --- request builders: exact bodies ---------------------------------------

check('build-device-code-request', buildDeviceCodeRequest(), {
    client_id: 'opencode-cli',
    supports_org_scope: true,
});
check('build-device-poll-request', buildDevicePollRequest(DUMMY_DEVICE_CODE), {
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    device_code: DUMMY_DEVICE_CODE,
    client_id: 'opencode-cli',
});
check('build-refresh-request', buildRefreshRequest(DUMMY_REFRESH_TOKEN), {
    grant_type: 'refresh_token',
    refresh_token: DUMMY_REFRESH_TOKEN,
    client_id: 'opencode-cli',
});
check('build-revocation-body-refresh-hint',
    buildRevocationBody(DUMMY_REFRESH_TOKEN, TOKEN_HINT_REFRESH), {
        token: DUMMY_REFRESH_TOKEN,
        token_type_hint: 'refresh_token',
    });
check('build-revocation-body-access-hint',
    buildRevocationBody(DUMMY_ACCESS_TOKEN, TOKEN_HINT_ACCESS), {
        token: DUMMY_ACCESS_TOKEN,
        token_type_hint: 'access_token',
    });

// --- resolveVerificationUri: the observed relative shapes -----------------

check('resolve-relative-path',
    resolveVerificationUri(DUMMY_CODE_COMPLETE),
    'https://opencode.ai/console/device?code=DUMMY-CODE-M3');
check('resolve-absolute-path',
    resolveVerificationUri('/console/device?code=DUMMY-CODE-M3'),
    'https://opencode.ai/console/device?code=DUMMY-CODE-M3');
check('resolve-absolute-uri-passthrough',
    resolveVerificationUri('https://opencode.ai/console/device?code=X'),
    'https://opencode.ai/console/device?code=X');
check('resolve-external-absolute-passthrough',
    resolveVerificationUri('http://example.invalid/device?code=X'),
    'http://example.invalid/device?code=X');
check('resolve-protocol-relative',
    resolveVerificationUri('//opencode.ai/console/device'),
    'https://opencode.ai/console/device');
check('resolve-empty-null', resolveVerificationUri(''), null);
check('resolve-missing-null', resolveVerificationUri(undefined), null);

// --- parseDeviceCodeResponse ----------------------------------------------

check('device-code-s1-shape', parseDeviceCodeResponse(200, DEVICE_CODE_BODY, NOW), {
    kind: 'ok',
    deviceCode: DUMMY_DEVICE_CODE,
    userCode: DUMMY_USER_CODE,
    verificationUri: 'https://opencode.ai/console/device',
    verificationUriComplete: 'https://opencode.ai/console/device?code=DUMMY-CODE-M3',
    expiresAt: NOW + 600,
    intervalSec: 5,
});

check('device-code-expires-interval-fallbacks', parseDeviceCodeResponse(200, JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    user_code: DUMMY_USER_CODE,
    verification_uri_complete: DUMMY_CODE_COMPLETE,
}), NOW), {
    kind: 'ok',
    deviceCode: DUMMY_DEVICE_CODE,
    userCode: DUMMY_USER_CODE,
    verificationUri: 'https://opencode.ai/console/device?code=DUMMY-CODE-M3',
    verificationUriComplete: 'https://opencode.ai/console/device?code=DUMMY-CODE-M3',
    expiresAt: NOW + 600,
    intervalSec: 5,
});

const ABSOLUTE_URIS_BODY = JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    user_code: DUMMY_USER_CODE,
    verification_uri: 'https://opencode.ai/console/device',
    verification_uri_complete: 'https://opencode.ai/console/device?code=DUMMY-CODE-M3',
    expires_in: 900,
    interval: 7,
});
check('device-code-absolute-uris', parseDeviceCodeResponse(200, ABSOLUTE_URIS_BODY, NOW), {
    kind: 'ok',
    deviceCode: DUMMY_DEVICE_CODE,
    userCode: DUMMY_USER_CODE,
    verificationUri: 'https://opencode.ai/console/device',
    verificationUriComplete: 'https://opencode.ai/console/device?code=DUMMY-CODE-M3',
    expiresAt: NOW + 900,
    intervalSec: 7,
});

check('device-code-missing-device-code', parseDeviceCodeResponse(200, JSON.stringify({
    user_code: DUMMY_USER_CODE,
    verification_uri_complete: DUMMY_CODE_COMPLETE,
}), NOW), {kind: 'error', error: 'invalid_response'});
check('device-code-missing-user-code', parseDeviceCodeResponse(200, JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    verification_uri_complete: DUMMY_CODE_COMPLETE,
}), NOW), {kind: 'error', error: 'invalid_response'});
check('device-code-missing-complete-uri', parseDeviceCodeResponse(200, JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    user_code: DUMMY_USER_CODE,
    verification_uri: '/console/device',
}), NOW), {kind: 'error', error: 'invalid_response'});
check('device-code-empty-complete-uri', parseDeviceCodeResponse(200, JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    user_code: DUMMY_USER_CODE,
    verification_uri_complete: '',
}), NOW), {kind: 'error', error: 'invalid_response'});
check('device-code-malformed-json', parseDeviceCodeResponse(200, '{"device_code":', NOW),
    {kind: 'error', error: 'invalid_response'});
check('device-code-non-200-error-code', parseDeviceCodeResponse(400, JSON.stringify({
    _tag: 'BadRequest',
    error: 'invalid_request',
    error_description: 'Malformed device code request.',
}), NOW), {kind: 'error', error: 'invalid_request'});
check('device-code-non-200-no-body', parseDeviceCodeResponse(502, '', NOW),
    {kind: 'error', error: 'http-502'});

// An error result must never echo credential material (device_code is the
// grant bearer). Rejected bodies keep their values inside the module only.
const missingUserCodeResult = parseDeviceCodeResponse(200, JSON.stringify({
    device_code: DUMMY_DEVICE_CODE,
    verification_uri_complete: DUMMY_CODE_COMPLETE,
}), NOW);
checkCond('device-code-error-no-credential-echo',
    !JSON.stringify(missingUserCodeResult).includes(DUMMY_DEVICE_CODE));

// --- classifyTokenResponse ------------------------------------------------

check('classify-pending', classifyTokenResponse(400, pendingBody, NOW), {kind: 'pending'});
check('classify-slow-down', classifyTokenResponse(400, slowDownBody, NOW),
    {kind: 'slow_down'});
check('classify-ok-with-rotation-schema', classifyTokenResponse(200, TOKEN_BODY, NOW), {
    kind: 'ok',
    tokens: {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 3600,
        orgId: 'org_dummy_m3',
    },
});
check('classify-ok-without-refresh-token', classifyTokenResponse(200, JSON.stringify({
    access_token: DUMMY_ACCESS_TOKEN,
    expires_in: 3600,
}), NOW), {
    kind: 'ok',
    tokens: {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: null,
        expiresAt: NOW + 3600,
    },
});
check('classify-ok-without-expires-in', classifyTokenResponse(200, JSON.stringify({
    access_token: DUMMY_ACCESS_TOKEN,
    refresh_token: DUMMY_REFRESH_TOKEN,
}), NOW), {
    kind: 'ok',
    tokens: {
        accessToken: DUMMY_ACCESS_TOKEN,
        refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: NOW + 600,
    },
});
check('classify-invalid-grant', classifyTokenResponse(400, invalidGrantBody, NOW),
    {kind: 'error', error: 'invalid_grant'});
check('classify-expired-token', classifyTokenResponse(400, expiredTokenBody, NOW),
    {kind: 'error', error: 'expired_token'});
check('classify-refresh-grant-bogus-token', classifyTokenResponse(400, invalidGrantBody, NOW),
    {kind: 'error', error: 'invalid_grant'});
check('classify-pending-requires-400',
    classifyTokenResponse(403, pendingBody, NOW),
    {kind: 'error', error: 'authorization_pending'});
check('classify-junk-body', classifyTokenResponse(400, 'error code: 1010\n', NOW),
    {kind: 'error', error: 'http-400'});
check('classify-200-missing-access-token',
    classifyTokenResponse(200, JSON.stringify({refresh_token: DUMMY_REFRESH_TOKEN}), NOW),
    {kind: 'error', error: 'invalid_response'});
check('classify-200-non-string-access-token',
    classifyTokenResponse(200, JSON.stringify({access_token: 42}), NOW),
    {kind: 'error', error: 'invalid_response'});
check('classify-500-empty', classifyTokenResponse(500, '', NOW),
    {kind: 'error', error: 'http-500'});

const errorResult = classifyTokenResponse(400, invalidGrantBody, NOW);
const errorResultJson = JSON.stringify(errorResult);
checkCond('classify-error-no-token-echo',
    !errorResultJson.includes(DUMMY_ACCESS_TOKEN) &&
    !errorResultJson.includes(DUMMY_REFRESH_TOKEN) &&
    !errorResultJson.includes('error_description'));

// --- nextPollStep: the poll-loop table ------------------------------------

const DEADLINE = NOW + 600;

check('poll-pending-waits-interval',
    nextPollStep({deadlineAt: DEADLINE, intervalSec: 5}, {kind: 'pending'}, NOW),
    {action: 'wait', forSec: 5, intervalSec: 5, deadlineAt: DEADLINE});

const slowDownStep = nextPollStep({deadlineAt: DEADLINE, intervalSec: 5},
    {kind: 'slow_down'}, NOW);
check('poll-slow-down-adds-5s', slowDownStep,
    {action: 'wait', forSec: 10, intervalSec: 10, deadlineAt: DEADLINE});

// The raised interval persists: the caller feeds the result back as state.
check('poll-slow-down-interval-persists',
    nextPollStep({deadlineAt: slowDownStep.deadlineAt, intervalSec: slowDownStep.intervalSec},
        {kind: 'pending'}, NOW + 10),
    {action: 'wait', forSec: 10, intervalSec: 10, deadlineAt: DEADLINE});

check('poll-ok-done', nextPollStep({deadlineAt: DEADLINE, intervalSec: 5},
    classifyTokenResponse(200, TOKEN_BODY, NOW), NOW), {
        action: 'done',
        tokens: {
            accessToken: DUMMY_ACCESS_TOKEN,
            refreshToken: DUMMY_REFRESH_TOKEN,
            expiresAt: NOW + 3600,
            orgId: 'org_dummy_m3',
        },
    });

check('poll-terminal-error-fails', nextPollStep({deadlineAt: DEADLINE, intervalSec: 5},
    {kind: 'error', error: 'invalid_grant'}, NOW),
    {action: 'fail', error: 'invalid_grant'});

// Never sleep past the deadline: 3 s of ttl left, the next pending wait is 5 s.
check('poll-pending-near-deadline-expires',
    nextPollStep({deadlineAt: NOW + 3, intervalSec: 5}, {kind: 'pending'}, NOW),
    {action: 'fail', error: 'expired'});

// Deadline already reached (no poll may be scheduled at all).
check('poll-deadline-reached-expires',
    nextPollStep({deadlineAt: NOW, intervalSec: 5}, {kind: 'pending'}, NOW),
    {action: 'fail', error: 'expired'});
check('poll-past-deadline-expires',
    nextPollStep({deadlineAt: NOW - 1, intervalSec: 5}, {kind: 'slow_down'}, NOW),
    {action: 'fail', error: 'expired'});

// slow_down's raised interval (10 s) also must fit before the deadline.
check('poll-slow-down-near-deadline-expires',
    nextPollStep({deadlineAt: NOW + 9, intervalSec: 5}, {kind: 'slow_down'}, NOW),
    {action: 'fail', error: 'expired'});

// A wake-up exactly at the deadline is still scheduled (the plan's rule is
// strictly "now + forSec > deadlineAt"); the following step then fails because
// the deadline has been reached.
const boundaryStep = nextPollStep({deadlineAt: NOW + 5, intervalSec: 5},
    {kind: 'pending'}, NOW);
check('poll-wait-at-exact-deadline-boundary', boundaryStep,
    {action: 'wait', forSec: 5, intervalSec: 5, deadlineAt: NOW + 5});
check('poll-step-after-boundary-expires',
    nextPollStep({deadlineAt: boundaryStep.deadlineAt, intervalSec: boundaryStep.intervalSec},
        {kind: 'pending'}, NOW + 5),
    {action: 'fail', error: 'expired'});

// A token or a terminal error resolves even when the deadline has passed.
check('poll-ok-wins-over-deadline', nextPollStep({deadlineAt: NOW - 1, intervalSec: 5},
    classifyTokenResponse(200, TOKEN_BODY, NOW), NOW).action, 'done');
check('poll-error-wins-over-deadline', nextPollStep({deadlineAt: NOW - 1, intervalSec: 5},
    {kind: 'error', error: 'expired_token'}, NOW),
    {action: 'fail', error: 'expired_token'});

check('poll-unknown-classification-fails',
    nextPollStep({deadlineAt: DEADLINE, intervalSec: 5}, null, NOW),
    {action: 'fail', error: 'invalid_response'});

// --- needsRefresh: the skew boundary table --------------------------------

const FRESH = {
    accessToken: DUMMY_ACCESS_TOKEN,
    refreshToken: DUMMY_REFRESH_TOKEN,
    expiresAt: NOW + 3600,
};
check('refresh-fresh', needsRefresh(FRESH, NOW), false);
check('refresh-at-skew-minus-1s',
    needsRefresh({...FRESH, expiresAt: NOW + 61}, NOW), false);
check('refresh-at-skew-boundary',
    needsRefresh({...FRESH, expiresAt: NOW + 60}, NOW), true);
check('refresh-expired',
    needsRefresh({...FRESH, expiresAt: NOW - 1}, NOW), true);
check('refresh-no-access-token',
    needsRefresh({accessToken: '', refreshToken: DUMMY_REFRESH_TOKEN, expiresAt: NOW + 3600}, NOW),
    true);
check('refresh-no-tokens', needsRefresh({accessToken: '', refreshToken: '', expiresAt: 0}, NOW),
    false);
check('refresh-no-args', needsRefresh(undefined, NOW), false);
check('refresh-expires-at-zero-keeps-token',
    needsRefresh({accessToken: DUMMY_ACCESS_TOKEN, refreshToken: DUMMY_REFRESH_TOKEN,
        expiresAt: 0}, NOW), false);
check('refresh-expires-at-zero-no-access',
    needsRefresh({accessToken: '', refreshToken: DUMMY_REFRESH_TOKEN, expiresAt: 0}, NOW), true);
check('refresh-without-refresh-token',
    needsRefresh({accessToken: DUMMY_ACCESS_TOKEN, refreshToken: '', expiresAt: NOW - 1}, NOW),
    false);

// --- module purity: no introspection, no output statements ----------------

// GJS has no global URL, so walk the source tree with Gio (tests/.. is the
// repo root; the suite only reads the module source, nothing else).
const REPO_ROOT = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent();
const MODULE_FILE = REPO_ROOT.get_child('extension').get_child('lib')
    .get_child('oauth.js');
const [loaded, bytes] = MODULE_FILE.load_contents(null);
const source = loaded ? new TextDecoder().decode(bytes) : '';
checkCond('purity-source-loaded', loaded && source.length > 0);
checkCond('purity-no-gi-imports', !/gi:\/\//.test(source));
checkCond('purity-no-logging', !/console\.|\.log\(|print\(/.test(source));

if (failures > 0)
    throw new Error(`${failures} test case(s) failed`);

print('ALL PASS');
