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
    CONSUMED_WARN_PCT,
    CONSUMED_CRIT_PCT,
    barDisplay,
    consumptionLevel,
    tightestWindow,
    tooltipText,
    backoffDelayMs,
    BACKOFF_MAX_MS,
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

// --- sprint-004 S1: display helpers (thresholds, barDisplay, levels) ---

check('consumption-thresholds-70-90',
    [CONSUMED_WARN_PCT, CONSUMED_CRIT_PCT], [70, 90]);

// Minimal usage-window fixture (the exact parseUsage shape).
function win(percent, status = 'ok', resetsAt = '2026-11-21T15:00:00.000Z') {
    return {status, percent, resetsAt};
}

// --- barDisplay: consumption vs remaining, 0/100 edges, fractional passthrough ---

check('barDisplay-consumption-30',
    barDisplay(win(30), true), {fillFraction: 0.3, suffix: '30% used'});
check('barDisplay-remaining-30',
    barDisplay(win(30), false), {fillFraction: 0.7, suffix: '70% left'});
check('barDisplay-consumption-100',
    barDisplay(win(100), true), {fillFraction: 1, suffix: '100% used'});
check('barDisplay-remaining-100',
    barDisplay(win(100), false), {fillFraction: 0, suffix: '0% left'});
check('barDisplay-consumption-0',
    barDisplay(win(0), true), {fillFraction: 0, suffix: '0% used'});
check('barDisplay-remaining-0',
    barDisplay(win(0), false), {fillFraction: 1, suffix: '100% left'});
check('barDisplay-consumption-fractional-unrounded',
    barDisplay(win(69.5), true), {fillFraction: 0.695, suffix: '69.5% used'});
check('barDisplay-remaining-fractional-unrounded',
    barDisplay(win(69.5), false), {fillFraction: 0.305, suffix: '30.5% left'});
check('barDisplay-remaining-clamps-above-100',
    barDisplay(win(120), false), {fillFraction: 0, suffix: '0% left'});

// --- consumptionLevel: exact 70/90 boundaries, rate-limited always crit ---

check('consumptionLevel-69_9-normal',
    consumptionLevel(win(69.9)), 'normal');
check('consumptionLevel-70-warn',
    consumptionLevel(win(70)), 'warn');
check('consumptionLevel-89_9-warn',
    consumptionLevel(win(89.9)), 'warn');
check('consumptionLevel-90-crit',
    consumptionLevel(win(90)), 'crit');
check('consumptionLevel-100-crit',
    consumptionLevel(win(100)), 'crit');
check('consumptionLevel-0-normal',
    consumptionLevel(win(0)), 'normal');
check('consumptionLevel-rate-limited-at-0-crit',
    consumptionLevel(win(0, 'rate-limited')), 'crit');
check('consumptionLevel-rate-limited-at-100-crit',
    consumptionLevel(win(100, 'rate-limited')), 'crit');

// --- tightestWindow: highest percent, rate-limited outranks, tie-break order ---

check('tightestWindow-highest-percent',
    tightestWindow({
        rolling: win(30),
        weekly: win(100, 'ok', '2026-11-23T00:00:00.000Z'),
        monthly: win(50),
    }),
    {key: 'weekly', label: 'Weekly', percent: 100, status: 'ok',
        resetsAt: '2026-11-23T00:00:00.000Z'});
check('tightestWindow-monthly-when-highest',
    tightestWindow({
        rolling: win(10),
        weekly: win(20),
        monthly: win(50),
    }),
    {key: 'monthly', label: 'Monthly', percent: 50, status: 'ok',
        resetsAt: '2026-11-21T15:00:00.000Z'});
check('tightestWindow-rate-limited-outranks-90-ok',
    tightestWindow({
        rolling: win(5, 'rate-limited', '2026-11-21T15:00:00.000Z'),
        weekly: win(90),
        monthly: win(20),
    }),
    {key: 'rolling', label: '5-hour', percent: 5, status: 'rate-limited',
        resetsAt: '2026-11-21T15:00:00.000Z'});
check('tightestWindow-tie-rolling-first',
    tightestWindow({
        rolling: win(70),
        weekly: win(70),
        monthly: win(30),
    }),
    {key: 'rolling', label: '5-hour', percent: 70, status: 'ok',
        resetsAt: '2026-11-21T15:00:00.000Z'});
check('tightestWindow-tie-weekly-before-monthly',
    tightestWindow({
        rolling: win(40),
        weekly: win(70),
        monthly: win(70),
    }),
    {key: 'weekly', label: 'Weekly', percent: 70, status: 'ok',
        resetsAt: '2026-11-21T15:00:00.000Z'});
check('tightestWindow-missing-model',
    tightestWindow(null), null);

// --- sprint-004 S4: tooltipText — the exact decision-5 string, fixed clock ---

// Tightest window = weekly 95 % (2026-12-13T10:00Z is 2d 22h after NOW).
const TIP_MODEL = {
    rolling: win(65, 'ok', '2026-12-10T14:15:00Z'),
    weekly: win(95, 'ok', '2026-12-13T10:00:00Z'),
    monthly: win(70, 'ok', '2026-12-20T12:00:00Z'),
};

check('tooltipText-tightest-weekly',
    tooltipText(TIP_MODEL, NOW),
    'Tightest limit — Weekly: 95% used · resets in 2d 22h');
check('tooltipText-rate-limited-outranks',
    tooltipText({
        rolling: win(5, 'rate-limited', '2026-12-10T12:45:00Z'),
        weekly: win(90, 'ok', '2026-12-13T10:00:00Z'),
        monthly: win(20, 'ok', '2026-12-20T12:00:00Z'),
    }, NOW),
    'Tightest limit — 5-hour: 5% used · resets in 45m');
check('tooltipText-fractional-percent-passthrough',
    tooltipText({
        rolling: win(69.5, 'ok', '2026-12-10T12:00:30Z'),
        weekly: win(10, 'ok', '2026-12-13T10:00:00Z'),
        monthly: win(5, 'ok', '2026-12-20T12:00:00Z'),
    }, NOW),
    'Tightest limit — 5-hour: 69.5% used · resets in <1m');
check('tooltipText-unparseable-reset-unknown',
    tooltipText({
        rolling: win(10, 'ok', 'not-a-date'),
        weekly: win(5, 'ok', '2026-12-13T10:00:00Z'),
        monthly: win(5, 'ok', '2026-12-20T12:00:00Z'),
    }, NOW),
    'Tightest limit — 5-hour: 10% used · resets in unknown');
check('tooltipText-missing-model-null',
    tooltipText(null, NOW), null);
check('tooltipText-empty-model-null',
    tooltipText({}, NOW), null);

// --- sprint-004 S9: consecutive-failure poll backoff (pure table) ---
//
// backoffDelayMs(pollingIntervalMs, failCount) =
//   min(interval × 2^(failCount-1), 30 min)
// The first failure keeps the base interval; growth only starts with the
// second consecutive failure. `Retry-After` is never read (decision 10).

const POLL_5MIN = 300000;
const POLL_1MIN = 60000;

check('backoff-cap-30min', BACKOFF_MAX_MS, 1800000);
check('backoff-0-failures-base', backoffDelayMs(POLL_5MIN, 0), POLL_5MIN);
check('backoff-1-failure-base', backoffDelayMs(POLL_5MIN, 1), POLL_5MIN);
check('backoff-2-failures-2x', backoffDelayMs(POLL_5MIN, 2), 600000);
check('backoff-3-failures-4x', backoffDelayMs(POLL_5MIN, 3), 1200000);
// 4 failures would be 8× = 40 min: the 30-minute ceiling wins.
check('backoff-4-failures-capped', backoffDelayMs(POLL_5MIN, 4), BACKOFF_MAX_MS);
check('backoff-5-failures-capped', backoffDelayMs(POLL_5MIN, 5), BACKOFF_MAX_MS);
check('backoff-10-failures-capped', backoffDelayMs(POLL_5MIN, 10), BACKOFF_MAX_MS);
// The fastest allowed cadence (60 s) grows further before saturating:
// 16× = 16 min is still under the cap, 32× = 32 min is not.
check('backoff-1min-2-failures-2x', backoffDelayMs(POLL_1MIN, 2), 120000);
check('backoff-1min-5-failures-16x', backoffDelayMs(POLL_1MIN, 5), 960000);
check('backoff-1min-6-failures-capped', backoffDelayMs(POLL_1MIN, 6), BACKOFF_MAX_MS);
check('backoff-1min-10-failures-capped', backoffDelayMs(POLL_1MIN, 10), BACKOFF_MAX_MS);
// Exact cap boundary: 225000 × 8 lands exactly on the ceiling.
check('backoff-exact-cap-boundary', backoffDelayMs(225000, 4), 1800000);
check('backoff-just-below-cap', backoffDelayMs(225000, 3), 900000);
// Reset semantics: back to the base interval the moment a streak ends.
check('backoff-reset-to-base', backoffDelayMs(POLL_5MIN, 0), POLL_5MIN);
check('backoff-reset-monotonic-step', backoffDelayMs(POLL_5MIN, 1), POLL_5MIN);
// Defensive inputs: no negative/NaN growth, no NaN delay.
check('backoff-negative-failures-base', backoffDelayMs(POLL_5MIN, -3), POLL_5MIN);
check('backoff-nan-failures-base', backoffDelayMs(POLL_5MIN, NaN), POLL_5MIN);
check('backoff-zero-interval', backoffDelayMs(0, 5), 0);

console.log('ALL PASS');
