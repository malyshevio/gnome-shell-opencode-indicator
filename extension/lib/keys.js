// Copyright (C) 2026 Ilya Malyshev
// SPDX-License-Identifier: GPL-3.0-or-later

// API key resolver for OpenCode Go: manual settings key, then the extension's
// own OAuth session, then (when auto-detect is on) auth.json, the local
// background service, and the legacy account.json. Every environment access is
// injected (settings getters, credential getter, file reads, HTTP), so the
// module runs under bare `gjs -m` fixture tests as well as inside the shell.
// Security: the key, the service password and the Authorization header are
// never echoed — this module contains no output statements of any kind.

const BASIC_USERNAME = 'opencode';

// Service calls are local and short: a hung service must not stall the chain.
const DEFAULT_SERVICE_TIMEOUT_MS = 2000;

const UNRECOGNIZED_OAUTH_RESULT =
    'resolveKey: getOauthCredential returned an unrecognized result';

// Result source tags, in priority order. 'account-json' is the legacy marker
// (usage.statusHint renders the "legacy key expired" variant for it);
// 'oauth' marks the extension's own signed-in session.
export const SOURCES = Object.freeze({
    SETTINGS: 'settings',
    OAUTH: 'oauth',
    AUTH_JSON: 'auth-json',
    SERVICE: 'service',
    ACCOUNT_JSON: 'account-json',
    NONE: 'none',
});

/**
 * Resolve the API key by priority. Dependencies are all injected:
 * - getSettingsValue(): string — the manual `api-key` GSettings value.
 * - getOauthCredential(): Promise|null — the extension's OAuth session, if any:
 *     `{key}`                    an access token is available;
 *     `{error: kind}`            a session exists but cannot be used
 *                                (`auth-expired` | `network-error`);
 *     `null`                     there is no session.
 *   The TokenManager result (`{kind:'ok', token}` | `{kind:'auth-expired'}` |
 *   `{kind:'network-error'}` | `{kind:'none'}`) is accepted as is, so the
 *   extension can inject the manager call unchanged. A missing injection
 *   behaves as `null`, i.e. pre-S5 callers keep the old chain.
 * - getAutoDetect(): boolean — false disables the auto-detected file sources
 *   (3–5) only; the OAuth session is an explicit user action and is never
 *   gated by it. Missing/throwing/non-boolean counts as ON (the getter must
 *   return undefined while the schema lacks the key, because a missing-key
 *   getter silently yields false in GLib).
 * - dataDir / stateDir: XDG dirs (GLib.get_user_data_dir() /
 *   GLib.get_user_state_dir() in the extension; fixture dirs in tests).
 * - readFile(path): string | null — the single file-IO seam (returns the file
 *   text, or null/throws when missing). The extension passes a GLib-backed
 *   reader; tests pass a fixture reader.
 * - fetchJson(url, {headers, timeoutMs, cancellable}): {status, bodyText} —
 *   HTTP seam for the local service (S3's UsageClient.fetchJson).
 * - timeoutMs: service request timeout (default 2 s).
 * - cancellable: forwarded to fetchJson when given.
 * Returns {key, source}, or {key: null, source: 'oauth', errorKind} when the
 * OAuth session exists but cannot be used (the chain stops there: falling
 * through would silently switch identity to a local installation's key),
 * or {key: null, source: 'none'}. Never throws on missing/malformed files,
 * bad responses or transport failures — those just fall through to the next
 * source; only missing injections and an unrecognized credential result throw.
 */
export async function resolveKey({
    getSettingsValue,
    getOauthCredential,
    getAutoDetect,
    dataDir,
    stateDir,
    fetchJson,
    timeoutMs,
    readFile,
    cancellable,
} = {}) {
    // 1. Manual settings key wins over everything.
    const manual = readSettingsKey(getSettingsValue);
    if (manual !== null)
        return {key: manual, source: SOURCES.SETTINGS};

    // 2. OAuth session (explicit "Sign in with OpenCode"). Resolved before the
    // auto-detect gate: the toggle governs the local-installation file sources
    // below, not a session the user created on purpose.
    const oauth = await readOauthCredential(getOauthCredential);
    if (oauth !== null) {
        return oauth.error !== undefined
            ? {key: null, source: SOURCES.OAUTH, errorKind: oauth.error}
            : {key: oauth.key, source: SOURCES.OAUTH};
    }

    if (!autoDetectEnabled(getAutoDetect))
        return {key: null, source: SOURCES.NONE};

    if (typeof readFile !== 'function')
        throw new Error('resolveKey: readFile seam is required');
    if (typeof fetchJson !== 'function')
        throw new Error('resolveKey: fetchJson seam is required');

    // 3. auth.json -> "opencode-go".key
    const authKey = readAuthJsonKey(readFile, dataDir);
    if (authKey !== null)
        return {key: authKey, source: SOURCES.AUTH_JSON};

    // 4. Local service: service.json -> GET <url>/api/credential (Basic auth).
    const serviceKey = await readServiceKey(
        readFile, stateDir, fetchJson, timeoutMs ?? DEFAULT_SERVICE_TIMEOUT_MS,
        cancellable);
    if (serviceKey !== null)
        return {key: serviceKey, source: SOURCES.SERVICE};

    // 5. Legacy account.json (last resort; known stale).
    const accountKey = readAccountJsonKey(readFile, dataDir);
    if (accountKey !== null)
        return {key: accountKey, source: SOURCES.ACCOUNT_JSON};

    return {key: null, source: SOURCES.NONE};
}

// --- source readers -------------------------------------------------------

function readSettingsKey(getSettingsValue) {
    try {
        const v = getSettingsValue?.();
        return typeof v === 'string' && v !== '' ? v : null;
    } catch {
        return null;
    }
}

// The OAuth credential getter is async (it may refresh the session first).
// `null` means "no session" and lets the chain continue. A throwing getter is
// treated as "no session" too: TokenManager never throws, and a broken seam
// must not take every fallback source down with it.
async function readOauthCredential(getOauthCredential) {
    if (typeof getOauthCredential !== 'function')
        return null;
    let value;
    try {
        value = await getOauthCredential();
    } catch {
        return null;
    }
    return normalizeOauthCredential(value);
}

// Normalize the two accepted shapes into {key} | {error} | null:
// - the resolver contract {key} | {error: kind} | null/undefined;
// - the TokenManager result the extension injects unchanged:
//   {kind:'ok', token} | {kind:'auth-expired'} | {kind:'network-error'} |
//   {kind:'none'}.
// Anything else (and an empty key) is a programming error, like a missing
// seam — the resolver never turns an unusable session into a silent fallback.
function normalizeOauthCredential(value) {
    if (value === null || value === undefined)
        return null;
    if (typeof value !== 'object' || Array.isArray(value))
        throw new Error(UNRECOGNIZED_OAUTH_RESULT);

    if (value.kind === 'ok')
        return isNonEmptyString(value.token) ? {key: value.token} : null;
    if (value.kind === 'auth-expired' || value.kind === 'network-error')
        return {error: value.kind};
    if (value.kind === 'none')
        return null;

    if ('key' in value)
        return isNonEmptyString(value.key) ? {key: value.key} : null;
    if (isNonEmptyString(value.error))
        return {error: value.error};

    throw new Error(UNRECOGNIZED_OAUTH_RESULT);
}

// Only an explicit boolean false turns auto-detect off; a missing schema key
// (getter throws or yields undefined) must behave as ON, or the chain would
// silently die before S5 adds the toggle.
function autoDetectEnabled(getAutoDetect) {
    try {
        return getAutoDetect?.() !== false;
    } catch {
        return true;
    }
}

function readAuthJsonKey(readFile, dataDir) {
    const doc = parseJsonFile(readFile, joinDir(dataDir, 'auth.json'));
    const rec = doc?.['opencode-go'];
    return nonEmptyString(rec?.key);
}

async function readServiceKey(readFile, stateDir, fetchJson, timeoutMs, cancellable) {
    const doc = parseJsonFile(readFile, joinDir(stateDir, 'service.json'));
    const password = nonEmptyString(doc?.password);
    const base = serviceBaseUrl(doc?.url);
    if (password === null || base === null)
        return null;

    let res;
    try {
        res = await fetchJson(`${base}/api/credential`, {
            headers: {
                Authorization: `Basic ${base64Encode(`${BASIC_USERNAME}:${password}`)}`,
            },
            timeoutMs,
            cancellable,
        });
    } catch {
        return null;
    }
    if (!res || res.status !== 200 || typeof res.bodyText !== 'string')
        return null;

    let body;
    try {
        body = JSON.parse(res.bodyText);
    } catch {
        return null;
    }
    const entries = Array.isArray(body?.data) ? body.data : [];
    for (const entry of entries) {
        // First match wins: opencode-go, active, key-typed, non-empty key.
        // Skips same-ID distractors, inactive entries and oauth entries with
        // empty key fields (all present in the live store).
        if (entry?.integrationID === 'opencode-go' &&
            entry.active === true &&
            entry.value?.type === 'key') {
            const key = nonEmptyString(entry.value.key);
            if (key !== null)
                return key;
        }
    }
    return null;
}

function readAccountJsonKey(readFile, dataDir) {
    const doc = parseJsonFile(readFile, joinDir(dataDir, 'account.json'));
    const id = nonEmptyString(doc?.active?.['opencode-go']);
    if (id === null)
        return null;
    const account = doc.accounts?.[id];
    return nonEmptyString(account?.credential?.key);
}

// --- helpers --------------------------------------------------------------

function joinDir(dir, name) {
    return typeof dir === 'string' && dir !== '' ? `${dir}/opencode/${name}` : null;
}

function parseJsonFile(readFile, path) {
    if (path === null)
        return null;
    try {
        const text = readFile(path);
        return typeof text === 'string' && text !== '' ? JSON.parse(text) : null;
    } catch {
        return null;
    }
}

function nonEmptyString(value) {
    return typeof value === 'string' && value !== '' ? value : null;
}

function isNonEmptyString(value) {
    return typeof value === 'string' && value !== '';
}

// The service record is machine-local; the Basic header (service password)
// must never leave the machine. Anything that is not a plain loopback
// http(s) URL is refused outright.
function serviceBaseUrl(url) {
    const m = /^(https?):\/\/(127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?\/?$/
        .exec(nonEmptyString(url) ?? '');
    if (!m)
        return null;
    const port = m[3] ? `:${m[3]}` : '';
    return `${m[1]}://${m[2]}${port}`;
}

const B64_ALPHABET =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64Encode(text) {
    const bytes = utf8Bytes(text);
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i];
        const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
        const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;
        out += B64_ALPHABET[b0 >> 2];
        out += B64_ALPHABET[((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)];
        out += b1 === undefined ? '='
            : B64_ALPHABET[((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)];
        out += b2 === undefined ? '=' : B64_ALPHABET[b2 & 0x3f];
    }
    return out;
}

function utf8Bytes(text) {
    const bytes = [];
    for (const ch of text) {
        const cp = ch.codePointAt(0);
        if (cp < 0x80) {
            bytes.push(cp);
        } else if (cp < 0x800) {
            bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
        } else if (cp < 0x10000) {
            bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f),
                0x80 | (cp & 0x3f));
        } else {
            bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f),
                0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        }
    }
    return bytes;
}
