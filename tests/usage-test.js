// Fixture tests for extension/lib/usage.js — pure, no shell, no network:
//   gjs -m tests/usage-test.js
// Prints "PASS <name>" per assertion and "ALL PASS" at the end; any failure
// throws (non-zero exit). Fixtures are synthetic/anonymized: no real key
// material appears here (the response bodies are key-free by construction).

import {
    parseUsage,
    remainingPercent,
    formatCountdown,
    classifyResponse,
    classifyTransportError,
    statusHint,
    fillWidthStyle,
} from '../extension/lib/usage.js';

// Fixed clock for formatCountdown (sprint-002 S1 contract).
const NOW = Date.parse('2026-12-10T12:00:00Z');

// Exact research 200 sample (docs/research/opencode-api.md).
const BODY_200 = `{
  "usage": {
    "rolling":  { "status": "ok", "percent": 30,  "resetsAt": "2026-11-21T15:00:00.000Z" },
    "weekly":   { "status": "rate-limited", "percent": 100, "resetsAt": "2026-11-23T00:00:00.000Z" },
    "monthly":  { "status": "ok", "percent": 50,  "resetsAt": "2026-12-01T00:00:00.000Z" }
  }
}`;

// Exact research-doc 401 body, kept verbatim (the doc elides trailing fields
// with "...", so it is not strict JSON — only the kind is asserted on it).
const BODY_401_RESEARCH =
    '{"error":{"type":"authentication_error","code":"api_key_expired",...}}';

// Complete 401 body (same shape, no elision) — errorCode must be kept.
const BODY_401_FULL =
    '{"error":{"type":"authentication_error","code":"api_key_expired","message":"API key expired."}}';

// Exact research 403 EntitlementError body.
const BODY_403_ENTITLEMENT =
    '{"type":"error","error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}';

// Literal Cloudflare bot-block body (text/plain).
const BODY_CF_1010 = 'error code: 1010\n';

// Malformed body (unparseable).
const BODY_MALFORMED = '{"usage": {rolling';

function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e)
        throw new Error(`FAIL ${name}: expected ${e}, got ${a}`);
    console.log(`PASS ${name}`);
}

function checkThrows(name, fn) {
    try {
        fn();
    } catch (e) {
        if (!(e instanceof Error))
            throw new Error(`FAIL ${name}: threw non-Error ${e}`);
        console.log(`PASS ${name}`);
        return;
    }
    throw new Error(`FAIL ${name}: expected a throw`);
}

// --- formatCountdown: the 6 exact-string cases (fixed clock) ---

check('formatCountdown-2h15m',
    formatCountdown('2026-12-10T14:15:00Z', NOW), '2h 15m');
check('formatCountdown-45m',
    formatCountdown('2026-12-10T12:45:00Z', NOW), '45m');
check('formatCountdown-lt1m',
    formatCountdown('2026-12-10T12:00:30Z', NOW), '<1m');
check('formatCountdown-past-now',
    formatCountdown('2026-12-10T11:59:00Z', NOW), 'now');
check('formatCountdown-2d22h',
    formatCountdown('2026-12-13T10:00:00Z', NOW), '2d 22h');
check('formatCountdown-missing',
    formatCountdown(undefined, NOW), 'unknown');
check('formatCountdown-unparseable',
    formatCountdown('not-a-date', NOW), 'unknown');

// --- remainingPercent: the 5 exact outputs (clamp 0..100) ---

check('remainingPercent-30', remainingPercent(30), 70);
check('remainingPercent-100', remainingPercent(100), 0);
check('remainingPercent-0', remainingPercent(0), 100);
check('remainingPercent-150-clamped', remainingPercent(150), 0);
check('remainingPercent-neg5-clamped', remainingPercent(-5), 100);

// --- parseUsage: research sample + malformed shapes ---

check('parseUsage-research-200', parseUsage(BODY_200), {
    rolling: {status: 'ok', percent: 30, resetsAt: '2026-11-21T15:00:00.000Z'},
    weekly: {status: 'rate-limited', percent: 100, resetsAt: '2026-11-23T00:00:00.000Z'},
    monthly: {status: 'ok', percent: 50, resetsAt: '2026-12-01T00:00:00.000Z'},
});
checkThrows('parseUsage-missing-usage-throws',
    () => parseUsage('{"foo": 1}'));
checkThrows('parseUsage-missing-window-throws',
    () => parseUsage('{"usage":{"rolling":{"status":"ok","percent":1,"resetsAt":"x"},"weekly":{"status":"ok","percent":1,"resetsAt":"x"}}}'));
checkThrows('parseUsage-non-numeric-percent-throws',
    () => parseUsage('{"usage":{"rolling":{"status":"ok","percent":"30","resetsAt":"x"},"weekly":{"status":"ok","percent":1,"resetsAt":"x"},"monthly":{"status":"ok","percent":1,"resetsAt":"x"}}}'));
checkThrows('parseUsage-invalid-json-throws',
    () => parseUsage(BODY_MALFORMED));

// --- classifyResponse: one kind per mapping-table row ---

check('classify-200-valid-ok',
    classifyResponse(200, BODY_200), {kind: 'ok', httpStatus: 200});
check('classify-200-other-json-bad-payload',
    classifyResponse(200, '{"foo":1}'), {kind: 'bad-payload', httpStatus: 200});
check('classify-200-malformed-bad-payload',
    classifyResponse(200, BODY_MALFORMED), {kind: 'bad-payload', httpStatus: 200});
check('classify-401-research-body-auth-expired',
    classifyResponse(401, BODY_401_RESEARCH), {kind: 'auth-expired', httpStatus: 401});
check('classify-401-full-body-error-code',
    classifyResponse(401, BODY_401_FULL),
    {kind: 'auth-expired', httpStatus: 401, errorCode: 'api_key_expired'});
check('classify-401-non-json-auth-expired',
    classifyResponse(401, BODY_CF_1010), {kind: 'auth-expired', httpStatus: 401});
check('classify-403-entitlement',
    classifyResponse(403, BODY_403_ENTITLEMENT),
    {kind: 'entitlement', httpStatus: 403});
check('classify-403-cf-1010-http-error',
    classifyResponse(403, BODY_CF_1010), {kind: 'http-error', httpStatus: 403});
check('classify-403-other-json-http-error',
    classifyResponse(403, '{"type":"error","error":{"type":"forbidden_error","message":"nope"}}'),
    {kind: 'http-error', httpStatus: 403});
check('classify-429-http-error',
    classifyResponse(429, BODY_CF_1010), {kind: 'http-error', httpStatus: 429});
check('classify-500-http-error',
    classifyResponse(500, ''), {kind: 'http-error', httpStatus: 500});

// --- classifyTransportError: transport rows of the mapping table ---

check('classify-transport-network-error',
    classifyTransportError(new Error('connection refused'), false), 'network-error');
check('classify-transport-cancelled',
    classifyTransportError(new Error('Operation was cancelled'), true), 'cancelled');

// --- statusHint: the exact hint strings from the popup state table ---

check('statusHint-none',
    statusHint('none', 'none', undefined, false),
    'Set an API key in Preferences');
check('statusHint-auth-expired-settings',
    statusHint('auth-expired', 'settings', 401, false),
    'Create a new key in the OpenCode Console');
check('statusHint-auth-expired-auth-json',
    statusHint('auth-expired', 'auth-json', 401, false),
    'Create a new key in the OpenCode Console');
check('statusHint-auth-expired-legacy-account-json',
    statusHint('auth-expired', 'account-json', 401, false),
    'Legacy OpenCode login key expired — create a new key');
check('statusHint-entitlement-empty',
    statusHint('entitlement', 'settings', 403, false), '');
check('statusHint-network-error-cached',
    statusHint('network-error', 'settings', undefined, true),
    'Showing last data');
check('statusHint-network-error-no-cache',
    statusHint('network-error', 'settings', undefined, false),
    'Will retry automatically');
check('statusHint-http-error',
    statusHint('http-error', 'settings', 503, false), 'HTTP 503');
check('statusHint-bad-payload-empty',
    statusHint('bad-payload', 'settings', 200, false), '');

// --- fillWidthStyle: M1's exact "width: 7em" strings ---

check('fillWidthStyle-7em', fillWidthStyle(0.7), 'width: 7em');
check('fillWidthStyle-4em', fillWidthStyle(0.4), 'width: 4em');
check('fillWidthStyle-9_5em', fillWidthStyle(0.95), 'width: 9.5em');
check('fillWidthStyle-0em', fillWidthStyle(0), 'width: 0em');
check('fillWidthStyle-10em', fillWidthStyle(1), 'width: 10em');

console.log('ALL PASS');
