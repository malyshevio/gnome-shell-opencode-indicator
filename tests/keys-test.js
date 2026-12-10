// Fixture tests for extension/lib/keys.js — the key resolver priority chain.
// No shell, no secrets:
//   gjs -m tests/keys-test.js          fixture suite (dummy keys only)
//   gjs -m tests/keys-test.js --live   read-only live spot-check on the real
//                                      key files; prints source + key length
//                                      ONLY (never the key itself)
// Prints "PASS <name>" per assertion and "ALL PASS" at the end; any failure
// prints source/length info only and exits non-zero.

import GLib from 'gi://GLib';

import {resolveKey, SOURCES} from '../extension/lib/keys.js';
import {statusHint} from '../extension/lib/usage.js';

// Fixture root next to this test file (import.meta.url is a file:// URI).
const SELF_PATH = decodeURIComponent(import.meta.url.replace(/^file:\/\//, ''));
const TESTS_DIR = SELF_PATH.split('/').slice(0, -1).join('/');
const FIXTURES = `${TESTS_DIR}/fixtures/keys`;

// Precomputed with an independent encoder from the fixture password
// (non-circular check of the Basic header); never printed at runtime.
const EXPECTED_BASIC = 'Basic b3BlbmNvZGU6Zml4dHVyZS1zZXJ2aWNlLXBhc3N3b3Jk';

// Live-store mirror (5 entries, dummy keys): two cloud_ru entries (duplicate
// integrationID, different active), an oauth entry with an empty key, an
// openrouter entry, and the real opencode-go key entry the rule must pick.
const CREDENTIALS_5 = `{"data":[
  {"id":"cred-1","integrationID":"cloud_ru","label":"API key","active":true,"value":{"type":"key","key":"fixture-dup-cloudru-1"}},
  {"id":"cred-2","integrationID":"cloud_ru","label":"API key","active":false,"value":{"type":"key","key":"fixture-dup-cloudru-2"}},
  {"id":"cred-3","integrationID":"opencode","label":"OAuth","active":true,"value":{"type":"oauth","key":""}},
  {"id":"cred-4","integrationID":"openrouter","label":"API key","active":true,"value":{"type":"key","key":"fixture-key-openrouter-cred"}},
  {"id":"cred-5","integrationID":"opencode-go","label":"API key","active":true,"value":{"type":"key","key":"fixture-key-service"}}
]}`;

const CREDENTIALS_GO_INACTIVE =
    '{"data":[{"id":"cred-1","integrationID":"opencode-go","label":"API key","active":false,"value":{"type":"key","key":"fixture-inactive-go"}}]}';

const CREDENTIALS_GO_EMPTY_KEY =
    '{"data":[{"id":"cred-1","integrationID":"opencode-go","label":"API key","active":true,"value":{"type":"key","key":""}}]}';

const CREDENTIALS_NOT_AN_ARRAY = '{"data":"not-an-array"}';

const BODY_CF_1010 = 'error code: 1010\n';

// --- helpers (failures print sources/lengths/counts only, never values) ---

function check(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e)
        throw new Error(`FAIL ${name}: expected ${e}, got ${a}`);
    console.log(`PASS ${name}`);
}

function checkKey(name, result, expectedSource, expectedKey) {
    const src = result?.source;
    const key = result?.key;
    const len = typeof key === 'string' ? key.length : 0;
    const expectedLen = typeof expectedKey === 'string' ? expectedKey.length : 0;
    if (src !== expectedSource || key !== expectedKey)
        throw new Error(`FAIL ${name}: expected source=${expectedSource} keylen=${expectedLen}, got source=${src} keylen=${len}`);
    console.log(`PASS ${name} (source=${src}, keylen=${len})`);
}

async function checkThrows(name, fn) {
    try {
        await fn();
    } catch (e) {
        if (!(e instanceof Error))
            throw new Error(`FAIL ${name}: threw non-Error ${e}`);
        console.log(`PASS ${name}`);
        return;
    }
    throw new Error(`FAIL ${name}: expected a throw`);
}

// File-IO seam: null on missing/unreadable files (the resolver must skip).
function glibReadFile(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? new TextDecoder().decode(bytes) : null;
    } catch {
        return null;
    }
}

function countingReadFile() {
    const fn = path => {
        fn.calls.push(path);
        return glibReadFile(path);
    };
    fn.calls = [];
    return fn;
}

// HTTP seam: canned response or transport throw; records calls (url +
// non-secret options only, the Authorization value is checked but never kept).
function stubFetch({status = 200, bodyText = '', error = false, checkBasic = false} = {}) {
    const fn = async (url, opts = {}) => {
        const auth = opts.headers?.Authorization;
        fn.calls.push({
            url,
            timeoutMs: opts.timeoutMs,
            hasAuthorization: typeof auth === 'string',
        });
        if (checkBasic && auth !== EXPECTED_BASIC)
            throw new Error('FAIL: Authorization header mismatch (value withheld)');
        if (error)
            throw new Error('stub transport failure');
        return {status, bodyText};
    };
    fn.calls = [];
    return fn;
}

// OAuth credential seam: async (as the real getter is), records call count,
// and throws when given an Error (a broken seam). Dummy literals only.
function stubOauth(result) {
    const fn = async () => {
        fn.calls += 1;
        if (result instanceof Error)
            throw result;
        return result;
    };
    fn.calls = 0;
    return fn;
}

// Resolve against a fixture tree under tests/fixtures/keys/<fixture>/.
function resolveIn(fixture, {
    settings = '',
    autoDetect = true,
    fetchJson,
    readFile,
    timeoutMs,
    oauth,
} = {}) {
    return resolveKey({
        getSettingsValue: typeof settings === 'function' ? settings : () => settings,
        getAutoDetect: typeof autoDetect === 'function' ? autoDetect : () => autoDetect,
        getOauthCredential: oauth,
        dataDir: `${FIXTURES}/${fixture}/data`,
        stateDir: `${FIXTURES}/${fixture}/state`,
        fetchJson: fetchJson ?? stubFetch(),
        readFile: readFile ?? glibReadFile,
        timeoutMs,
    });
}

// --- fixture suite --------------------------------------------------------

async function runFixtures() {
    // Priority chain (plan S2 note 4, bullet 1).
    const readFile1 = countingReadFile();
    const fetch1 = stubFetch();
    checkKey('priority-settings-wins',
        await resolveIn('full', {
            settings: 'fixture-key-settings', fetchJson: fetch1, readFile: readFile1,
        }), 'settings', 'fixture-key-settings');
    check('settings-wins-chain-untouched-reads', readFile1.calls.length, 0);
    check('settings-wins-chain-untouched-fetches', fetch1.calls.length, 0);

    const fetch2 = stubFetch();
    checkKey('priority-auth-json',
        await resolveIn('full', {fetchJson: fetch2}), 'auth-json', 'fixture-key-authjson');
    check('auth-json-no-service-call', fetch2.calls.length, 0);

    const fetch3 = stubFetch({bodyText: CREDENTIALS_5, checkBasic: true});
    checkKey('priority-service',
        await resolveIn('no-auth', {fetchJson: fetch3}), 'service', 'fixture-key-service');
    check('service-called-once', fetch3.calls.length, 1);
    check('service-url-normalized',
        fetch3.calls[0].url, 'http://127.0.0.1:43123/api/credential');
    check('service-auth-header-present', fetch3.calls[0].hasAuthorization, true);
    check('service-timeout-default', fetch3.calls[0].timeoutMs, 2000);

    checkKey('priority-account-json',
        await resolveIn('only-account'), 'account-json', 'fixture-key-account');

    // Missing files everywhere (fixture root intentionally nonexistent).
    checkKey('priority-none-missing-files',
        await resolveIn('missing'), 'none', null);

    // key-auto-detect gate (note 4, bullet 2).
    checkKey('autodetect-off-with-settings',
        await resolveIn('full', {settings: 'fixture-key-settings', autoDetect: false}),
        'settings', 'fixture-key-settings');

    const readFileOff = countingReadFile();
    const fetchOff = stubFetch({bodyText: CREDENTIALS_5});
    checkKey('autodetect-off-skips-chain',
        await resolveIn('full', {
            autoDetect: false, fetchJson: fetchOff, readFile: readFileOff,
        }), 'none', null);
    check('autodetect-off-no-file-reads', readFileOff.calls.length, 0);
    check('autodetect-off-no-fetches', fetchOff.calls.length, 0);

    checkKey('autodetect-getter-throws-means-on',
        await resolveIn('full', {
            autoDetect: () => {
                throw new Error('no such key');
            },
        }), 'auth-json', 'fixture-key-authjson');
    checkKey('autodetect-undefined-means-on',
        await resolveIn('full', {autoDetect: () => undefined}),
        'auth-json', 'fixture-key-authjson');

    // Local service selection (note 4, bullet 3): the 5-entry store with two
    // cloud_ru entries (duplicate integrationID, different active), an oauth
    // entry with empty key and an openrouter entry must be skipped for the
    // opencode-go active key entry.
    checkKey('service-skips-distractors',
        await resolveIn('no-auth', {fetchJson: stubFetch({bodyText: CREDENTIALS_5})}),
        'service', 'fixture-key-service');

    checkKey('service-go-inactive-falls-through',
        await resolveIn('no-auth', {
            fetchJson: stubFetch({bodyText: CREDENTIALS_GO_INACTIVE}),
        }), 'account-json', 'fixture-key-account');

    checkKey('service-go-empty-key-falls-through',
        await resolveIn('no-auth', {
            fetchJson: stubFetch({bodyText: CREDENTIALS_GO_EMPTY_KEY}),
        }), 'account-json', 'fixture-key-account');

    checkKey('service-non200-falls-through',
        await resolveIn('no-auth', {fetchJson: stubFetch({status: 401, bodyText: BODY_CF_1010})}),
        'account-json', 'fixture-key-account');

    checkKey('service-transport-throw-falls-through',
        await resolveIn('no-auth', {fetchJson: stubFetch({error: true})}),
        'account-json', 'fixture-key-account');

    checkKey('service-non-json-body-falls-through',
        await resolveIn('no-auth', {fetchJson: stubFetch({bodyText: BODY_CF_1010})}),
        'account-json', 'fixture-key-account');

    checkKey('service-bad-data-shape-falls-through',
        await resolveIn('no-auth', {fetchJson: stubFetch({bodyText: CREDENTIALS_NOT_AN_ARRAY})}),
        'account-json', 'fixture-key-account');

    // Security: a corrupted service record must not send the Basic header to
    // a non-loopback host — the request is never made.
    const fetchLoop = stubFetch({bodyText: CREDENTIALS_5, checkBasic: true});
    checkKey('service-nonloopback-refused',
        await resolveIn('service-nonloopback', {fetchJson: fetchLoop}),
        'account-json', 'fixture-key-account');
    check('service-nonloopback-no-request', fetchLoop.calls.length, 0);

    // Custom timeout is passed through to the fetch seam.
    const fetchTimeout = stubFetch({bodyText: CREDENTIALS_5});
    await resolveIn('no-auth', {fetchJson: fetchTimeout, timeoutMs: 1234});
    check('service-timeout-custom', fetchTimeout.calls[0].timeoutMs, 1234);

    // Legacy account.json (note 4, bullet 4): active pointer picks the right
    // account; a dangling pointer falls through.
    checkKey('account-active-pointer-selects-account',
        await resolveIn('only-account'), 'account-json', 'fixture-key-account');
    checkKey('account-dangling-pointer-falls-through',
        await resolveIn('account-dangling'), 'none', null);

    // The account-json source is the legacy flag: statusHint renders the
    // em-dash legacy variant for it (sprint-002 popup state table).
    check('account-json-is-legacy-source',
        statusHint('auth-expired', 'account-json', 401, false),
        'Legacy OpenCode login key expired — create a new key');

    // Malformed JSON in each file: fall through silently (note 4, bullet 5).
    checkKey('malformed-auth-falls-through',
        await resolveIn('malformed-auth', {fetchJson: stubFetch({bodyText: CREDENTIALS_5})}),
        'service', 'fixture-key-service');
    checkKey('malformed-service-falls-through',
        await resolveIn('malformed-service'), 'account-json', 'fixture-key-account');
    checkKey('malformed-account-clean-failure',
        await resolveIn('malformed-account'), 'none', null);

    // Wrong types / empty key strings skip the source too.
    checkKey('auth-empty-key-falls-through',
        await resolveIn('empty-key-auth'), 'account-json', 'fixture-key-account');
    checkKey('auth-wrong-type-key-falls-through',
        await resolveIn('wrong-type-auth'), 'account-json', 'fixture-key-account');
    checkKey('settings-getter-throws-falls-through',
        await resolveIn('full', {
            settings: () => {
                throw new Error('no such key');
            },
        }), 'auth-json', 'fixture-key-authjson');

    // --- OAuth session source (sprint-003 S5) ---------------------------

    // The resolver tags an OAuth session with this source.
    check('sources-oauth-tag', SOURCES.OAUTH, 'oauth');

    // An OAuth session wins over every auto-detected source: no file read and
    // no request happens after step 2.
    const readOauth = countingReadFile();
    const fetchOauth = stubFetch({bodyText: CREDENTIALS_5});
    const oauthGetter = stubOauth({key: 'fixture-key-oauth'});
    checkKey('oauth-beats-auth-json',
        await resolveIn('full', {
            fetchJson: fetchOauth, readFile: readOauth, oauth: oauthGetter,
        }), 'oauth', 'fixture-key-oauth');
    check('oauth-beats-auth-json-no-reads', readOauth.calls.length, 0);
    check('oauth-beats-auth-json-no-fetches', fetchOauth.calls.length, 0);
    check('oauth-getter-called-once', oauthGetter.calls, 1);

    const fetchOauth2 = stubFetch({bodyText: CREDENTIALS_5});
    checkKey('oauth-beats-service-and-account',
        await resolveIn('no-auth', {
            fetchJson: fetchOauth2, oauth: stubOauth({key: 'fixture-key-oauth'}),
        }), 'oauth', 'fixture-key-oauth');
    check('oauth-beats-service-no-fetches', fetchOauth2.calls.length, 0);

    // The explicit settings key stays above the session, and the credential
    // getter is not even consulted then.
    const oauthBelowSettings = stubOauth({key: 'fixture-key-oauth'});
    checkKey('settings-beats-oauth',
        await resolveIn('full', {settings: 'fixture-key-settings', oauth: oauthBelowSettings}),
        'settings', 'fixture-key-settings');
    check('settings-beats-oauth-getter-untouched', oauthBelowSettings.calls, 0);

    // key-auto-detect gates the file chain only — never the OAuth session,
    // which is an explicit user action (design decision 3).
    const readOauthOff = countingReadFile();
    checkKey('oauth-ignores-autodetect-off',
        await resolveIn('full', {
            autoDetect: false, readFile: readOauthOff,
            oauth: stubOauth({key: 'fixture-key-oauth'}),
        }), 'oauth', 'fixture-key-oauth');
    check('oauth-autodetect-off-no-file-reads', readOauthOff.calls.length, 0);

    // A session that cannot refresh is reported, never skipped — falling
    // through would switch identity to a local installation's key.
    const readExpired = countingReadFile();
    const fetchExpired = stubFetch({bodyText: CREDENTIALS_5});
    check('oauth-auth-expired-propagates',
        await resolveIn('full', {
            fetchJson: fetchExpired, readFile: readExpired,
            oauth: stubOauth({error: 'auth-expired'}),
        }), {key: null, source: 'oauth', errorKind: 'auth-expired'});
    check('oauth-auth-expired-no-reads', readExpired.calls.length, 0);
    check('oauth-auth-expired-no-fetches', fetchExpired.calls.length, 0);

    check('oauth-network-error-propagates',
        await resolveIn('full', {oauth: stubOauth({error: 'network-error'})}),
        {key: null, source: 'oauth', errorKind: 'network-error'});
    check('oauth-error-propagates-with-autodetect-off',
        await resolveIn('full', {autoDetect: false, oauth: stubOauth({error: 'network-error'})}),
        {key: null, source: 'oauth', errorKind: 'network-error'});

    // No session (null / missing injection / broken seam): the pre-existing
    // chain behaves exactly as before S5.
    checkKey('oauth-null-chain-unchanged',
        await resolveIn('full', {oauth: stubOauth(null)}),
        'auth-json', 'fixture-key-authjson');
    checkKey('oauth-null-autodetect-off',
        await resolveIn('full', {autoDetect: false, oauth: stubOauth(null)}),
        'none', null);
    checkKey('oauth-missing-injection-chain-unchanged',
        await resolveIn('full'), 'auth-json', 'fixture-key-authjson');
    checkKey('oauth-getter-throws-chain-unchanged',
        await resolveIn('full', {oauth: stubOauth(new Error('broken seam'))}),
        'auth-json', 'fixture-key-authjson');

    // TokenManager.getValidAccessToken() results are accepted unchanged, so
    // the extension can inject the manager call directly (S6 plan).
    checkKey('oauth-manager-ok',
        await resolveIn('full', {oauth: stubOauth({kind: 'ok', token: 'fixture-key-oauth'})}),
        'oauth', 'fixture-key-oauth');
    checkKey('oauth-manager-none',
        await resolveIn('full', {oauth: stubOauth({kind: 'none'})}),
        'auth-json', 'fixture-key-authjson');
    check('oauth-manager-auth-expired',
        await resolveIn('full', {oauth: stubOauth({kind: 'auth-expired'})}),
        {key: null, source: 'oauth', errorKind: 'auth-expired'});
    check('oauth-manager-network-error',
        await resolveIn('full', {oauth: stubOauth({kind: 'network-error'})}),
        {key: null, source: 'oauth', errorKind: 'network-error'});

    // An empty credential is "signed out" (same convention as `api-key`).
    checkKey('oauth-empty-key-chain-unchanged',
        await resolveIn('full', {oauth: stubOauth({key: ''})}),
        'auth-json', 'fixture-key-authjson');

    // Unrecognized results are programming errors, like missing seams.
    await checkThrows('oauth-unrecognized-result-throws', () =>
        resolveIn('full', {oauth: stubOauth({kind: 'surprise'})}));

    // Missing injections are programming errors, not environment state.
    await checkThrows('missing-readFile-throws', () =>
        resolveKey({
            getSettingsValue: () => '',
            getAutoDetect: () => true,
            dataDir: `${FIXTURES}/full/data`,
            stateDir: `${FIXTURES}/full/state`,
            fetchJson: stubFetch(),
        }));
    await checkThrows('missing-fetchJson-throws', () =>
        resolveKey({
            getSettingsValue: () => '',
            getAutoDetect: () => true,
            dataDir: `${FIXTURES}/full/data`,
            stateDir: `${FIXTURES}/full/state`,
            readFile: glibReadFile,
        }));
}

// --- live read-only spot-check --------------------------------------------

// Resolves against the real key files (read-only, values stay in memory).
// Prints ONLY the matched source and the key length.
async function runLive() {
    const Soup = (await import('gi://Soup?version=3.0')).default;
    const Gio = (await import('gi://Gio')).default;

    const result = await resolveKey({
        // The plan's spot-check runs with the manual key empty and auto-detect
        // on, i.e. exercising the auto-detected file chain.
        getSettingsValue: () => '',
        getAutoDetect: () => true,
        dataDir: GLib.get_user_data_dir(),
        stateDir: GLib.get_user_state_dir(),
        readFile: glibReadFile,
        fetchJson: makeSoupFetchJson(Soup, Gio),
        timeoutMs: 2000,
    });

    const src = result?.source;
    const len = typeof result?.key === 'string' ? result.key.length : 0;
    console.log(`source=${src} keylen=${len}`);
    const okSources = ['auth-json', 'service'];
    if (!okSources.includes(src) || len !== 51) {
        throw new Error(`FAIL live-spot-check: expected one of [${okSources.join(', ')}] with keylen=51, got source=${src} keylen=${len}`);
    }
    console.log(`PASS live-spot-check (source=${src}, keylen=${len})`);
}

// Minimal local-service fetch seam for the live run (loopback GET only; the
// Authorization value is built in memory and never printed).
function makeSoupFetchJson(Soup, Gio) {
    Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');
    const session = new Soup.Session({timeout: 5});
    return async (url, {headers = {}} = {}) => {
        const msg = Soup.Message.new('GET', url);
        for (const [name, value] of Object.entries(headers))
            msg.request_headers.append(name, value);
        msg.request_headers.append('User-Agent', 'opencode-limits/0.1 (gnome-shell-extension)');
        const bytes = await session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null);
        return {
            status: msg.status_code,
            bodyText: new TextDecoder().decode(bytes.get_data()),
        };
    };
}

async function main() {
    if (ARGV.includes('--live')) {
        await runLive();
    } else {
        await runFixtures();
    }
    console.log('ALL PASS');
}

main().catch(e => {
    console.error(String(e?.message ?? e));
    imports.system.exit(1);
});
