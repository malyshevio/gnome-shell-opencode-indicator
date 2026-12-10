// Pure usage model for the OpenCode Go /usage endpoint: parsing, formatting,
// and response classification. No introspection imports and no output of any
// kind, so the module runs under bare `gjs -m` (fixture tests) as well as in
// the shell.

// Bar track width in em; fill widths are fractions of it (M1 convention:
// "width: 7em", with the trailing ".0" trimmed — see fillWidthStyle below).
const TRACK_WIDTH_EM = 10;

const WINDOW_KEYS = ['rolling', 'weekly', 'monthly'];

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
