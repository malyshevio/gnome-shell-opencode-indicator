// Pure protocol core for the OpenCode Console device flow (the mechanism the
// official CLI uses; S1-verified 2026-12-10, sprint-003 Context): request
// builders, response parsers, the RFC 8628 poll state machine and the token
// refresh rule. No introspection imports, no I/O, no timers and no output, so
// the same file runs under bare `gjs -m` fixture tests and in the shell.
//
// Credential discipline: `device_code`, `access_token` and `refresh_token` are
// secret material. They are only carried through this module; error results are
// short machine codes that never embed a value or the response body.
//
// Known-unverified rows of the contract (marked inline): the revocation body
// shape (the CLI never calls that endpoint) and the token response schema's
// rotation behaviour (source-verified at S1, live answer recorded in S7).

// Fixed public client id of the Console device flow — not a secret, and the
// flow needs no client secret at all (S1: registration is unnecessary).
export const OAUTH_CLIENT_ID = 'opencode-cli';

// Console app base: server-relative verification URIs resolve against this
// directory (RFC 3986 base for a relative-path reference).
export const CONSOLE_BASE = 'https://opencode.ai/console/';

// Origin half of CONSOLE_BASE: base for an absolute-path reference ("/x").
const CONSOLE_ORIGIN = 'https://opencode.ai';

export const DEVICE_CODE_URL = 'https://opencode.ai/console/auth/device/code';
export const DEVICE_TOKEN_URL = 'https://opencode.ai/console/auth/device/token';

// Discovery-document revocation endpoint, best-effort hardening on sign-out.
// Its body shape is unverified — the CLI only deletes local credentials.
export const REVOCATION_URL = 'https://opencode.ai/console/auth/oauth/revoke';

// RFC 7009 token type hints (order matters on sign-out: refresh first — a
// server that cascades invalidates the matching access token with it).
export const TOKEN_HINT_REFRESH = 'refresh_token';
export const TOKEN_HINT_ACCESS = 'access_token';

// RFC 8628 values the Console answers with (S1: device code TTL 600 s,
// poll interval 5 s; absent fields fall back to these).
const DEFAULT_DEVICE_CODE_TTL_SEC = 600;
const DEFAULT_POLL_INTERVAL_SEC = 5;
const SLOW_DOWN_INCREMENT_SEC = 5;

// Refresh the access token this long before it expires (clock-skew margin).
const REFRESH_SKEW_SEC = 60;

const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';
const REFRESH_GRANT_TYPE = 'refresh_token';

const ABSOLUTE_URI = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/**
 * Body of the device-code request (POST DEVICE_CODE_URL).
 * `supports_org_scope` follows the CLI; the org scope itself is unused in M3.
 */
export function buildDeviceCodeRequest() {
    return {client_id: OAUTH_CLIENT_ID, supports_org_scope: true};
}

/**
 * Parse a device-code response into
 *   {kind:'ok', deviceCode, userCode, verificationUri, verificationUriComplete,
 *    expiresAt, intervalSec}
 * or {kind:'error', error} with a short code (OAuth `error` when the body has
 * one, else `http-<status>` / `invalid_response`). `expiresAt` is the poll
 * deadline: now + `expires_in` (absent → now + 600 s); `intervalSec` defaults
 * to 5 s. `device_code`, `user_code` and a resolvable
 * `verification_uri_complete` are mandatory (S1 observed all of them).
 * `verificationUri` falls back to the complete URI when the plain field is
 * missing. `nowSec` is injected (epoch seconds) so tests run on a fixed clock.
 */
export function parseDeviceCodeResponse(status, bodyText, nowSec) {
    const data = parseJsonObject(bodyText);
    if (status !== 200)
        return {kind: 'error', error: errorCodeOf(data) ?? `http-${status}`};
    if (data === null)
        return {kind: 'error', error: 'invalid_response'};

    const deviceCode = data.device_code;
    const userCode = data.user_code;
    const verificationUriComplete = resolveVerificationUri(data.verification_uri_complete);
    if (!isNonEmptyString(deviceCode) || !isNonEmptyString(userCode) ||
        verificationUriComplete === null)
        return {kind: 'error', error: 'invalid_response'};

    const verificationUri = resolveVerificationUri(data.verification_uri) ??
        verificationUriComplete;

    return {
        kind: 'ok',
        deviceCode,
        userCode,
        verificationUri,
        verificationUriComplete,
        expiresAt: nowSec + readPositiveSeconds(data.expires_in, DEFAULT_DEVICE_CODE_TTL_SEC),
        intervalSec: readPositiveSeconds(data.interval, DEFAULT_POLL_INTERVAL_SEC),
    };
}

/**
 * Resolve a verification URI to an absolute URL. The Console may answer with
 * server-relative values (S1): an absolute URI (`scheme:`) passes through
 * unchanged, a protocol-relative one ("//host/…") gets the https scheme, a
 * leading "/" resolves against the origin, and anything else against the
 * Console directory (RFC 3986). Returns null for an empty/unusable value — the
 * caller treats that as a failed sign-in, never as a crash.
 */
export function resolveVerificationUri(uri) {
    if (!isNonEmptyString(uri))
        return null;
    if (ABSOLUTE_URI.test(uri))
        return uri;
    if (uri.startsWith('//'))
        return `https:${uri}`;
    if (uri.startsWith('/'))
        return `${CONSOLE_ORIGIN}${uri}`;
    return `${CONSOLE_BASE}${uri}`;
}

/** Body of a device-grant poll (POST DEVICE_TOKEN_URL). */
export function buildDevicePollRequest(deviceCode) {
    return {
        grant_type: DEVICE_GRANT_TYPE,
        device_code: deviceCode,
        client_id: OAUTH_CLIENT_ID,
    };
}

/** Body of a refresh grant (POST DEVICE_TOKEN_URL). */
export function buildRefreshRequest(refreshToken) {
    return {
        grant_type: REFRESH_GRANT_TYPE,
        refresh_token: refreshToken,
        client_id: OAUTH_CLIENT_ID,
    };
}

/**
 * Body of a best-effort revocation POST(REVOCATION_URL). Shape unverified:
 * the plan sends the RFC 7009 pair and tolerates any outcome, so a wrong shape
 * can only weaken the hardening — the local wipe is unconditional.
 */
export function buildRevocationBody(token, hint) {
    return {token, token_type_hint: hint};
}

/**
 * Classify a token endpoint response (device grant or refresh grant):
 *   {kind:'ok', tokens:{accessToken, refreshToken|null, expiresAt, orgId?}}
 * | {kind:'pending'}      — 400 `authorization_pending` (device grant only)
 * | {kind:'slow_down'}    — 400 `slow_down` (device grant only)
 * | {kind:'error', error} — any other answer, `error` = the OAuth error code
 *                          when readable, else `http-<status>` /
 *                          `invalid_response`.
 * `expiresAt` = now + `expires_in` (absent → now + 600 s). A missing
 * `refresh_token` yields null (the caller keeps the stored one: rotation is
 * optional server-side). `org_id` is surfaced only when present; M3 ignores it.
 */
export function classifyTokenResponse(status, bodyText, nowSec) {
    const data = parseJsonObject(bodyText);

    if (status === 200) {
        if (data === null || !isNonEmptyString(data.access_token))
            return {kind: 'error', error: 'invalid_response'};
        return {kind: 'ok', tokens: tokensOf(data, nowSec)};
    }

    const code = errorCodeOf(data);
    if (status === 400 && code === 'authorization_pending')
        return {kind: 'pending'};
    if (status === 400 && code === 'slow_down')
        return {kind: 'slow_down'};
    return {kind: 'error', error: code ?? `http-${status}`};
}

/**
 * One step of the RFC 8628 poll loop, as a pure function:
 *   nextPollStep({deadlineAt, intervalSec}, classification, nowSec)
 *     -> {action:'wait', forSec, intervalSec, deadlineAt}
 *      | {action:'done', tokens}
 *      | {action:'fail', error}
 * `classification` is a classifyTokenResponse result. A pending poll waits one
 * `intervalSec`; slow_down waits and returns `intervalSec + 5`, which the
 * caller must feed back as the state's `intervalSec` (the raised interval
 * persists for the rest of the flow). The machine never schedules a sleep past
 * the device code's deadline: if the deadline is reached or the next wake-up
 * would land beyond it, the flow fails with `expired` (the sign-in timed-out
 * path). A terminal error or a token resolves immediately, deadline or not.
 * The wait result echoes `deadlineAt` so the caller can rebuild its state
 * without keeping a second copy.
 */
export function nextPollStep(state, classification, nowSec) {
    const kind = classification?.kind;

    if (kind === 'ok')
        return {action: 'done', tokens: classification.tokens};
    if (kind === 'error')
        return {action: 'fail', error: classification.error ?? 'invalid_response'};
    if (kind !== 'pending' && kind !== 'slow_down')
        return {action: 'fail', error: 'invalid_response'};

    const deadlineAt = Number.isFinite(state?.deadlineAt) ? state.deadlineAt : Infinity;
    const intervalSec = readPositiveSeconds(state?.intervalSec, DEFAULT_POLL_INTERVAL_SEC);
    const nextIntervalSec = kind === 'slow_down'
        ? intervalSec + SLOW_DOWN_INCREMENT_SEC
        : intervalSec;

    if (nowSec + nextIntervalSec > deadlineAt || nowSec >= deadlineAt)
        return {action: 'fail', error: 'expired'};

    return {
        action: 'wait',
        forSec: nextIntervalSec,
        intervalSec: nextIntervalSec,
        deadlineAt,
    };
}

/**
 * Whether the session needs a refresh before use: true when a refresh token
 * exists and either no access token is stored, or the access token is within
 * the 60 s skew of its expiry (`nowSec >= expiresAt - 60`, expired included).
 * `expiresAt === 0` means "no expiry information" — a stored access token is
 * used as is; only a missing access token triggers the refresh then. A session
 * without a refresh token can never be refreshed here.
 */
export function needsRefresh(tokens, nowSec) {
    const accessToken = tokens?.accessToken;
    const refreshToken = tokens?.refreshToken;
    if (!isNonEmptyString(refreshToken))
        return false;
    if (!isNonEmptyString(accessToken))
        return true;
    const expiresAt = tokens?.expiresAt;
    if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt === 0)
        return false;
    return nowSec >= expiresAt - REFRESH_SKEW_SEC;
}

// --- helpers --------------------------------------------------------------

function isNonEmptyString(value) {
    return typeof value === 'string' && value !== '';
}

// Parsed JSON object, or null for a missing/unparseable/non-object body.
function parseJsonObject(bodyText) {
    if (typeof bodyText !== 'string' || bodyText === '')
        return null;
    try {
        const data = JSON.parse(bodyText);
        if (data === null || typeof data !== 'object' || Array.isArray(data))
            return null;
        return data;
    } catch {
        return null;
    }
}

// The observed error body shape is {_tag, error, error_description}; only the
// short `error` code is ever surfaced (never the description or `_tag`).
function errorCodeOf(data) {
    return isNonEmptyString(data?.error) ? data.error : null;
}

function readPositiveSeconds(value, fallback) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
        ? value
        : fallback;
}

function tokensOf(data, nowSec) {
    const tokens = {
        accessToken: data.access_token,
        refreshToken: isNonEmptyString(data.refresh_token) ? data.refresh_token : null,
        expiresAt: nowSec + readPositiveSeconds(data.expires_in, DEFAULT_DEVICE_CODE_TTL_SEC),
    };
    if (isNonEmptyString(data.org_id))
        tokens.orgId = data.org_id;
    return tokens;
}
