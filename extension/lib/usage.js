// Copyright (C) 2026 Ilya Malyshev
// SPDX-License-Identifier: GPL-3.0-or-later

// Pure usage model for the OpenCode Go /usage endpoint: parsing, formatting,
// response classification, and the display helpers the popup/panel renderers
// share. No introspection imports and no output of any kind, so the module
// runs under bare `gjs -m` (fixture tests) as well as in the shell.

// Bar track width in em; fill widths are fractions of it (M1 convention:
// "width: 7em", with the trailing ".0" trimmed — see fillWidthStyle below).
const TRACK_WIDTH_EM = 10;

const WINDOW_KEYS = ['rolling', 'weekly', 'monthly'];

// Consumption thresholds for the bar fill / panel icon colours (sprint-004
// decision 2: hardcoded named constants, not settings — 70 % used is a
// warning, 90 % used is critical). The level always keys on consumption
// (`window.percent`) regardless of whether the bars display used or left.
export const CONSUMED_WARN_PCT = 70;
export const CONSUMED_CRIT_PCT = 90;

// Ceiling for the consecutive-failure poll backoff (sprint-004 decision 10):
// no matter how long an outage lasts, the extension keeps retrying at least
// every 30 minutes.
export const BACKOFF_MAX_MS = 30 * 60 * 1000;

// Display labels for the three limit windows (sprint-004 decision 5).
const WINDOW_LABELS = {
    rolling: '5-hour',
    weekly: 'Weekly',
    monthly: 'Monthly',
};

/**
 * Parse a /usage response body (JSON string or already-parsed object) into
 * {rolling, weekly, monthly}, each {status, percent, resetsAt}.
 * Throws a plain Error on the wrong shape (missing `usage`, a missing window,
 * or a non-numeric `percent`). Messages never echo body content.
 */
export function parseUsage(json) {
    let data = json;
    if (typeof json === 'string') {
        try {
            data = JSON.parse(json);
        } catch {
            throw new Error('parseUsage: body is not valid JSON');
        }
    }
    if (data === null || typeof data !== 'object' || Array.isArray(data))
        throw new Error('parseUsage: body is not an object');

    const usage = data.usage;
    if (usage === null || typeof usage !== 'object' || Array.isArray(usage))
        throw new Error('parseUsage: missing usage object');

    const out = {};
    for (const name of WINDOW_KEYS) {
        const w = usage[name];
        if (w === null || typeof w !== 'object' || Array.isArray(w))
            throw new Error(`parseUsage: missing window ${name}`);
        const {status, percent, resetsAt} = w;
        if (typeof percent !== 'number' || !Number.isFinite(percent))
            throw new Error(`parseUsage: non-numeric percent in ${name}`);
        out[name] = {status, percent, resetsAt};
    }
    return out;
}

/**
 * Remaining percent to display: `percent` is used, bars show what is left,
 * clamped to 0–100 (the API can report >100 while rate-limited).
 */
export function remainingPercent(percent) {
    return Math.min(100, Math.max(0, 100 - percent));
}

/**
 * Countdown to a reset time: "2d 22h" | "2h 15m" | "45m" | "<1m" | "now" |
 * "unknown" (missing/unparseable). Zero components are dropped ("2d 22h",
 * not "2d 22h 0m"). `nowMs` is injected so tests run on a fixed clock.
 */
export function formatCountdown(isoString, nowMs) {
    const t = Date.parse(isoString);
    if (Number.isNaN(t))
        return 'unknown';
    const deltaMs = t - nowMs;
    if (deltaMs <= 0)
        return 'now';
    const totalMinutes = Math.floor(deltaMs / 60000);
    if (totalMinutes < 1)
        return '<1m';
    const d = Math.floor(totalMinutes / 1440);
    const h = Math.floor((totalMinutes % 1440) / 60);
    const m = totalMinutes % 60;
    if (d > 0)
        return h > 0 ? `${d}d ${h}h` : `${d}d`;
    if (h > 0)
        return m > 0 ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
}

// The code is kept only when the body parses and error.code is a string;
// unreadable bodies just lose the optional errorCode, never the kind.
function readErrorCode(bodyText) {
    try {
        const code = JSON.parse(bodyText)?.error?.code;
        return typeof code === 'string' ? code : undefined;
    } catch {
        return undefined;
    }
}

// A 403 is an entitlement problem only with a JSON EntitlementError body;
// anything else (e.g. Cloudflare's text "error code: 1010") is a plain
// HTTP error and must never be shown as a subscription problem.
function isEntitlementBody(bodyText) {
    try {
        return JSON.parse(bodyText)?.error?.type === 'EntitlementError';
    } catch {
        return false;
    }
}

/**
 * Classify an HTTP response as {kind, httpStatus, errorCode?}:
 *   200 + valid usage JSON   -> ok
 *   200 + anything else      -> bad-payload
 *   401 (+ any body)         -> auth-expired (errorCode when readable)
 *   403 + EntitlementError   -> entitlement
 *   403 + any other body     -> http-error (incl. CF "error code: 1010")
 *   429 / other 4xx / 5xx    -> http-error
 * Transport failures are classified separately via classifyTransportError.
 */
export function classifyResponse(status, bodyText) {
    if (status === 200) {
        try {
            parseUsage(bodyText);
            return {kind: 'ok', httpStatus: status};
        } catch {
            return {kind: 'bad-payload', httpStatus: status};
        }
    }
    if (status === 401) {
        const out = {kind: 'auth-expired', httpStatus: status};
        const code = readErrorCode(bodyText);
        if (code !== undefined)
            out.errorCode = code;
        return out;
    }
    if (status === 403 && isEntitlementBody(bodyText))
        return {kind: 'entitlement', httpStatus: status};
    return {kind: 'http-error', httpStatus: status};
}

/**
 * Classify a transport failure: 'cancelled' (render nothing) or
 * 'network-error'. Cancellation is decided by the caller (the Gio error
 * checks stay at the call site); the error object is carried for signature
 * symmetry only.
 */
export function classifyTransportError(e, cancelled) {
    return cancelled ? 'cancelled' : 'network-error';
}

/**
 * Exact hint string for the popup status row: statusHint(kind, source,
 * httpStatus, hasCachedData) -> string. `hasCachedData` selects the two
 * network-error variants. Empty string when the row has no hint.
 */
export function statusHint(kind, source, httpStatus, hasCachedData) {
    switch (kind) {
    case 'none':
        return 'Set an API key in Preferences';
    case 'auth-expired':
        return source === 'account-json'
            ? 'Legacy OpenCode login key expired — create a new key'
            : 'Create a new key in the OpenCode Console';
    case 'network-error':
        return hasCachedData ? 'Showing last data' : 'Will retry automatically';
    case 'http-error':
        return `HTTP ${httpStatus}`;
    case 'entitlement':
    case 'bad-payload':
    default:
        return '';
    }
}

/**
 * Bar fill inline style for a 0–1 fraction of the track, matching M1's exact
 * strings ("width: 7em", not "width: 7.0em" — the trailing ".0" is trimmed).
 * Shared with the popup renderer (extension.js) so render output and test
 * oracles compare byte-identical strings.
 */
export function fillWidthStyle(fraction) {
    const em = (fraction * TRACK_WIDTH_EM).toFixed(1).replace(/\.0$/, '');
    return `width: ${em}em`;
}

/**
 * What one bar of the popup displays for a usage window, as
 * {fillFraction, suffix}. `showConsumption` picks the mode (the
 * `show-consumption` setting, default true):
 *   consumption -> fill = percent used, suffix "<percent>% used"
 *   remaining   -> fill = percent left (clamped 0–100), suffix "<left>% left"
 * Numeric rendering is identical to the pre-sprint-004 suffixes: no rounding
 * is applied, a fractional percent passes through as reported.
 */
export function barDisplay(window, showConsumption) {
    const percent = window.percent;
    if (showConsumption)
        return {fillFraction: percent / 100, suffix: `${percent}% used`};
    const left = remainingPercent(percent);
    return {fillFraction: left / 100, suffix: `${left}% left`};
}

/**
 * Colour level of a usage window: 'normal' | 'warn' | 'crit'.
 * A `rate-limited` window is always 'crit'; otherwise the level follows
 * consumption only — >= CONSUMED_CRIT_PCT is 'crit', >= CONSUMED_WARN_PCT is
 * 'warn', anything below is 'normal' (display mode does not matter).
 */
export function consumptionLevel(window) {
    if (window.status === 'rate-limited')
        return 'crit';
    if (window.percent >= CONSUMED_CRIT_PCT)
        return 'crit';
    if (window.percent >= CONSUMED_WARN_PCT)
        return 'warn';
    return 'normal';
}

/**
 * The window that is closest to its limit, as
 * {key, label, percent, status, resetsAt} — the highest `percent` wins, a
 * `rate-limited` window outranks any non-rate-limited one, and ties go to the
 * shorter window (iteration order rolling -> weekly -> monthly). Returns null
 * for a missing model or one without a single usable window.
 */
export function tightestWindow(model) {
    if (model === null || typeof model !== 'object')
        return null;
    let best = null;
    for (const key of WINDOW_KEYS) {
        const w = model[key];
        if (w === null || typeof w !== 'object')
            continue;
        if (best === null || outranks(w, best)) {
            best = {
                key,
                label: WINDOW_LABELS[key],
                percent: w.percent,
                status: w.status,
                resetsAt: w.resetsAt,
            };
        }
    }
    return best;
}

/**
 * Panel-tooltip text for a usage model (sprint-004 decision 5), or null when
 * there is no usable window (the caller then falls back to the status row's
 * primary label / hides the tooltip):
 *   "Tightest limit — <label>: <percent>% used · resets in <countdown>"
 * `percent` is the raw consumption of the tightest window (the icon level is
 * keyed on the same value); the absolute reset time is appended by the shell
 * layer, which owns the locale-safe Intl formatting. `nowMs` is injected so
 * tests run on a fixed clock.
 */
export function tooltipText(model, nowMs) {
    const tightest = tightestWindow(model);
    if (tightest === null)
        return null;
    return `Tightest limit — ${tightest.label}: ${tightest.percent}% used · ` +
        `resets in ${formatCountdown(tightest.resetsAt, nowMs)}`;
}

/**
 * Delay before the next poll after `failCount` consecutive failed fetches:
 *   min(pollingIntervalMs × 2^(failCount-1), BACKOFF_MAX_MS)
 * The FIRST failure keeps the base interval (one blip must not slow polling),
 * the second doubles it, the third quadruples it, and the 30-minute ceiling
 * caps the growth. `failCount` 0 (no failures) is the base interval too.
 * `Retry-After` is deliberately not read: the server behaviour is unverified
 * and must not become an invented contract (sprint-004 decision 10).
 */
export function backoffDelayMs(pollingIntervalMs, failCount) {
    const interval = Number.isFinite(pollingIntervalMs) && pollingIntervalMs > 0
        ? pollingIntervalMs
        : 0;
    const failures = Number.isFinite(failCount)
        ? Math.max(0, Math.floor(failCount))
        : 0;
    return Math.min(interval * Math.pow(2, Math.max(0, failures - 1)),
        BACKOFF_MAX_MS);
}

// A rate-limited window outranks a non-rate-limited one; within the same
// rate-limited-ness the higher consumption wins. Strict ">" keeps the first
// (shorter) window on a tie.
function outranks(candidate, current) {
    const candidateLimited = candidate.status === 'rate-limited';
    const currentLimited = current.status === 'rate-limited';
    if (candidateLimited !== currentLimited)
        return candidateLimited;
    return candidate.percent > current.percent;
}
