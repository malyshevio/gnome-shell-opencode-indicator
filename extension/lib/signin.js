// Copyright (C) 2026 Ilya Malyshev
// SPDX-License-Identifier: GPL-3.0-or-later

// Device-flow sign-in for the OpenCode Console (sprint-003 S4).
//
// The Console sign-in is an RFC 8628 device flow on custom endpoints with a
// fixed public client id (S1-verified; no listener, no redirect URI, no PKCE):
// request a device code, hand the human the approval URL (and the user code as
// the manual fallback), then poll the token endpoint until the human approves
// or the device code's TTL runs out. This module owns only the orchestration —
// the timers, the cancellation, the browser launch and the wiring of the
// protocol helpers from ./oauth.js (which stay pure).
//
// Everything the outside world provides is injected, so `gjs -m
// tests/signin-test.js` drives the whole flow headlessly against loopback
// fixtures with a fake clock and fake timers:
//   postJson(url, bodyObj, {timeoutMs, cancellable}) -> {status, bodyText}
//   openUrl(uri) -> void|Promise (throws/rejects when the launch fails)
//   nowSec() -> epoch seconds
//   setTimer(forSec, callback) -> id / clearTimer(id)
//   deviceCodeEndpoint / deviceTokenEndpoint / timeoutMs
//   onWaiting({verificationUriComplete, userCode, launchFailed}) — optional
//
// Every exit path (success, terminal error, deadline, cancel) clears the poll
// timer and cancels the flow's Cancellable, so no source or request outlives
// run()'s result. A browser launch failure is NOT an abort: the human can open
// the reported URI manually and enter the user code.
//
// Credential discipline: `device_code` and the returned tokens are secret
// material — they are carried here and never printed (this module has no output
// statements at all). `user_code` is display material by design and is handed
// to onWaiting.
//
// This file also owns the prefs account row's pure state→row mapping
// (ACCOUNT_STRINGS / ACCOUNT_PHASE / accountUiModel, sprint-003 S9) because
// prefs.js itself cannot be imported outside the prefs process.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    DEVICE_CODE_URL,
    DEVICE_TOKEN_URL,
    buildDeviceCodeRequest,
    buildDevicePollRequest,
    classifyTokenResponse,
    nextPollStep,
    parseDeviceCodeResponse,
} from './oauth.js';

// Device-code and poll exchanges are small JSON round trips that a human is
// waiting on: a hung request must not stall the sign-in UI for the
// session-wide 30 s network timeout (same reasoning as TokenManager).
const DEFAULT_TIMEOUT_MS = 15000;

// --- Preferences account row (sprint-003 S9) -------------------------------
//
// The prefs dialog cannot be imported under bare `gjs -m` (its
// ExtensionPreferences base resolves only inside the prefs process), so the
// plan's exact state→row mapping lives here as a pure function and
// `tests/prefs-account-test.js` asserts it by exact string equality. `prefs.js`
// only applies the result to its widgets.
//
// The strings are final and binary (sprint-003 "Prefs UI (exact strings)"; `…`
// is U+2026). The plan's `%s` placeholders are formatted by the model:
//   waiting, browser opened → `Approval code: <user_code>`
//   waiting, launch failed  → `<verification_uri_complete> (code <user_code>)`
// Both substituted values are display material (the approval URL and the user
// code are meant for the human). The device code and every token stay out of
// this model entirely.

export const ACCOUNT_STRINGS = Object.freeze({
    groupTitle: 'OpenCode account',
    rowTitle: 'OpenCode account',
    signInLabel: 'Sign in with OpenCode…',
    signOutLabel: 'Sign out',
    notSignedIn: 'Not signed in',
    signedIn: 'Signed in',
    waitingForBrowser: 'Waiting for browser…',
    waitingForApproval: 'Waiting for approval…',
    signInFailed: 'Sign-in failed',
    signInTimedOut: 'Sign-in timed out',
});

// The row phases of the plan's table. `WAITING` covers both waiting rows
// (`launchFailed` picks between them); FAILED/TIMEOUT are the two error rows.
export const ACCOUNT_PHASE = Object.freeze({
    SIGNED_OUT: 'signed-out',
    WAITING: 'waiting',
    SIGNED_IN: 'signed-in',
    FAILED: 'failed',
    TIMEOUT: 'timeout',
});

/**
 * Map an account state to the row the prefs dialog shows:
 *   {subtitle, hint, signInVisible, signInSensitive, signOutVisible}
 *
 * state = {phase, running?, launchFailed?, verificationUriComplete?, userCode?}
 * - phase: one of ACCOUNT_PHASE (unknown phases fall back to the idle
 *   signed-out row so the dialog can never end up blank).
 * - running: the flow has started but has not reported an approval URL yet
 *   (the device-code request is in flight). The row keeps its normal text, and
 *   the sign-in button is already insensitive — the plan requires the button to
 *   be insensitive while the flow runs, not only once `onWaiting` arrived.
 * - launchFailed/verificationUriComplete/userCode: the `onWaiting` payload.
 *
 * `hint` is a separate value so callers can lay it out as they like (prefs
 * shows it as a second subtitle line). Empty means "no hint".
 */
export function accountUiModel(state = {}) {
    const input = state ?? {};
    const phase = input.phase ?? ACCOUNT_PHASE.SIGNED_OUT;
    const running = input.running === true || phase === ACCOUNT_PHASE.WAITING;
    const base = {
        subtitle: ACCOUNT_STRINGS.notSignedIn,
        hint: '',
        signInVisible: true,
        signInSensitive: !running,
        signOutVisible: false,
    };

    switch (phase) {
    case ACCOUNT_PHASE.WAITING: {
        const userCode = input.userCode ?? '';
        if (input.launchFailed === true) {
            return {
                ...base,
                subtitle: ACCOUNT_STRINGS.waitingForApproval,
                hint: `${input.verificationUriComplete ?? ''} (code ${userCode})`,
            };
        }
        return {
            ...base,
            subtitle: ACCOUNT_STRINGS.waitingForBrowser,
            hint: `Approval code: ${userCode}`,
        };
    }
    case ACCOUNT_PHASE.SIGNED_IN:
        return {
            ...base,
            subtitle: ACCOUNT_STRINGS.signedIn,
            signInVisible: false,
            signInSensitive: false,
            signOutVisible: true,
        };
    case ACCOUNT_PHASE.FAILED:
        return {...base, subtitle: ACCOUNT_STRINGS.signInFailed};
    case ACCOUNT_PHASE.TIMEOUT:
        return {...base, subtitle: ACCOUNT_STRINGS.signInTimedOut};
    case ACCOUNT_PHASE.SIGNED_OUT:
    default:
        return base;
    }
}

/**
 * Sign-in flow of the Console device grant.
 *
 * `run()` resolves (it never rejects for protocol failures) with
 *   {kind:'ok', tokens:{accessToken, refreshToken|null, expiresAt, orgId?}}
 * | {kind:'error', error}     — short code: an OAuth `error` value,
 *                              `http-<status>`, `invalid_response`, or
 *                              `network-error` for a transport failure
 * | {kind:'timeout'}          — the device code's deadline passed unapproved
 * | {kind:'cancelled'}        — cancel() was called
 *
 * One instance runs one sign-in attempt at a time (concurrent run() calls are
 * rejected); after a resolution the same instance may run again.
 */
export class SignInFlow {
    constructor({
        postJson = null,
        openUrl = defaultOpenUrl,
        nowSec = () => Math.floor(Date.now() / 1000),
        setTimer = defaultSetTimer,
        clearTimer = defaultClearTimer,
        deviceCodeEndpoint = DEVICE_CODE_URL,
        deviceTokenEndpoint = DEVICE_TOKEN_URL,
        onWaiting = null,
        timeoutMs = DEFAULT_TIMEOUT_MS,
    } = {}) {
        this._postJson = postJson;
        this._openUrl = openUrl;
        this._nowSec = nowSec;
        this._setTimer = setTimer;
        this._clearTimer = clearTimer;
        this._deviceCodeEndpoint = deviceCodeEndpoint;
        this._deviceTokenEndpoint = deviceTokenEndpoint;
        this._onWaiting = onWaiting;
        this._timeoutMs = timeoutMs;

        this._cancelled = false;
        this._running = false;
        this._cancellable = null;
        this._timerId = null;
        // Resolver of the interval currently being awaited (see _waitSeconds).
        this._resolveWait = null;
    }

    /**
     * Run the flow. The device-code request and every poll carry the flow's
     * Cancellable, so cancel() aborts a request that is in flight.
     */
    async run() {
        if (this._running)
            throw new Error('SignInFlow: run() is already in progress');
        if (typeof this._postJson !== 'function')
            throw new Error('SignInFlow: postJson seam is required');

        this._running = true;
        this._cancelled = false;
        this._cancellable = new Gio.Cancellable();

        try {
            // Step 1: device code.
            const code = await this._post(this._deviceCodeEndpoint, buildDeviceCodeRequest());
            if (code.cancelled)
                return {kind: 'cancelled'};
            if (code.error)
                return {kind: 'error', error: code.error};

            const parsed = parseDeviceCodeResponse(code.response.status,
                code.response.bodyText, this._nowSec());
            if (parsed.kind !== 'ok')
                return {kind: 'error', error: parsed.error};

            // Step 2: hand the human the approval URL. The URI is already
            // absolute (parseDeviceCodeResponse resolves the server-relative
            // shapes S1 observed); a launch failure only flips launchFailed so
            // prefs can show the manual URL + user code, and polling continues.
            const launchFailed = !await this._launchBrowser(parsed.verificationUriComplete);
            if (this._cancelled)
                return {kind: 'cancelled'};
            if (typeof this._onWaiting === 'function') {
                this._onWaiting({
                    verificationUriComplete: parsed.verificationUriComplete,
                    userCode: parsed.userCode,
                    launchFailed,
                });
            }

            // Step 3: poll loop. The first poll also goes through the S2 state
            // machine (as a pending answer) so a device code whose TTL is
            // shorter than one interval can never be polled past its deadline.
            let state = {deadlineAt: parsed.expiresAt, intervalSec: parsed.intervalSec};
            let step = nextPollStep(state, {kind: 'pending'}, this._nowSec());
            if (step.action !== 'wait')
                return {kind: 'timeout'};
            state = {deadlineAt: step.deadlineAt, intervalSec: step.intervalSec};
            let waitForSec = step.forSec;

            for (;;) {
                if (!await this._waitSeconds(waitForSec))
                    return {kind: 'cancelled'};

                const poll = await this._post(this._deviceTokenEndpoint,
                    buildDevicePollRequest(parsed.deviceCode));
                if (poll.cancelled)
                    return {kind: 'cancelled'};
                if (poll.error)
                    return {kind: 'error', error: poll.error};

                const now = this._nowSec();
                const classification = classifyTokenResponse(poll.response.status,
                    poll.response.bodyText, now);
                step = nextPollStep(state, classification, now);
                if (step.action === 'done')
                    return {kind: 'ok', tokens: step.tokens};
                if (step.action === 'fail') {
                    return step.error === 'expired'
                        ? {kind: 'timeout'}
                        : {kind: 'error', error: step.error};
                }
                state = {deadlineAt: step.deadlineAt, intervalSec: step.intervalSec};
                waitForSec = step.forSec;
            }
        } finally {
            this._teardown();
        }
    }

    /**
     * Abort the sign-in (prefs dialog closed, extension disabled, a new
     * attempt started): removes the pending poll timer, aborts the in-flight
     * request through the flow's Cancellable and lets run() resolve
     * `{kind:'cancelled'}`. Idempotent; a no-op once the flow has resolved.
     */
    cancel() {
        if (!this._running)
            return;
        this._cancelled = true;
        this._stopTimer();
        this._cancellable?.cancel();
        const resolveWait = this._resolveWait;
        this._resolveWait = null;
        if (resolveWait)
            resolveWait(false);
    }

    // --- internals ----------------------------------------------------------

    // One JSON POST with the flow's cancellable and per-request timeout.
    // Transport failures (including the timeout) become a short
    // `network-error` code; a cancellation is reported separately so the caller
    // resolves `cancelled` instead of a bogus failure. The response body is
    // returned verbatim to the pure parsers and never inspected here.
    async _post(url, body) {
        let res;
        try {
            res = await this._postJson(url, body, {
                timeoutMs: this._timeoutMs,
                cancellable: this._cancellable,
            });
        } catch {
            return this._cancelled ? {cancelled: true} : {error: 'network-error'};
        }
        if (this._cancelled)
            return {cancelled: true};
        if (res === null || typeof res !== 'object' ||
            typeof res.status !== 'number' || typeof res.bodyText !== 'string')
            return {error: 'network-error'};
        return {response: res};
    }

    // The production browser launch (default openUrl). Gio throws (or warns
    // when there is no handler) if no browser is available; _launchBrowser
    // turns that into launchFailed.
    async _launchBrowser(uri) {
        if (typeof this._openUrl !== 'function')
            return false;
        try {
            await this._openUrl(uri);
            return true;
        } catch {
            return false;
        }
    }

    // One poll interval, driven by the injected timer. Resolves true when the
    // timer fired, false when cancel() got there first (cancel removes the
    // source, so nothing survives the cancelled path).
    _waitSeconds(forSec) {
        if (this._cancelled)
            return Promise.resolve(false);
        return new Promise(resolve => {
            this._resolveWait = resolve;
            this._timerId = this._setTimer(forSec, () => {
                this._timerId = null;
                this._resolveWait = null;
                resolve(true);
            });
        });
    }

    _stopTimer() {
        if (this._timerId === null)
            return;
        this._clearTimer(this._timerId);
        this._timerId = null;
    }

    // Every run() exit path: no timer, no in-flight request, no wait left
    // behind (the caller may inspect the result and drop the object).
    _teardown() {
        this._running = false;
        this._stopTimer();
        this._resolveWait = null;
        this._cancellable?.cancel();
        this._cancellable = null;
    }
}

// --- production defaults ----------------------------------------------------

// Default browser launch: open the approval URL in the user's browser. A
// failure must not abort the sign-in (the human can use the same URL and the
// user code manually), so the caller only records it in onWaiting.
function defaultOpenUrl(uri) {
    Gio.AppInfo.launch_default_for_uri(uri, null);
}

// Default timer seam: whole seconds (nextPollStep yields integer seconds),
// one-shot.
function defaultSetTimer(forSec, callback) {
    return GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, forSec, () => {
        callback();
        return GLib.SOURCE_REMOVE;
    });
}

function defaultClearTimer(id) {
    GLib.source_remove(id);
}
