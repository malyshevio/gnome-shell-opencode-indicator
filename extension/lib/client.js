// Copyright (C) 2026 Ilya Malyshev
// SPDX-License-Identifier: GPL-3.0-or-later

// HTTP client for the OpenCode Go /usage endpoint. One Soup 3 session for the
// whole extension lifetime, an explicit descriptive User-Agent (Cloudflare in
// front of opencode.ai rejects script-library user agents with a plain-text
// "error code: 1010" body), and all interpretation delegated to the pure
// usage.js model. Runs under bare `gjs -m` (fixture/live tests) as well as in
// the shell process. This module produces no output: no header, key or body
// content may ever reach a log.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {parseUsage, classifyResponse, classifyTransportError} from './usage.js';

// Promise wrapper for the session API; applied once at module load.
Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

const DEFAULT_BASE_URL = 'https://opencode.ai';
const DEFAULT_USER_AGENT = 'opencode-limits/0.1 (gnome-shell-extension)';
const DEFAULT_TIMEOUT_SEC = 30;
const USAGE_PATH = '/inference/go/v1/usage';

export class UsageClient {
    /**
     * @param {object} [opts]
     * @param {string} [opts.baseUrl] origin only; the /usage path is appended
     * @param {string} [opts.userAgent] explicit descriptive UA (required —
     *   libsoup's default must not be relied upon, see module comment)
     * @param {number} [opts.timeoutSec] network IO timeout in seconds
     */
    constructor({baseUrl = DEFAULT_BASE_URL, userAgent = DEFAULT_USER_AGENT,
        timeoutSec = DEFAULT_TIMEOUT_SEC} = {}) {
        this._baseUrl = String(baseUrl).replace(/\/+$/, '');
        this._userAgent = userAgent;
        this._session = new Soup.Session({timeout: timeoutSec});
        this._cancellable = new Gio.Cancellable();
        this._destroyed = false;
    }

    /**
     * Fetch and classify usage: {kind: 'ok', httpStatus, usage} where usage is
     * parseUsage's {rolling, weekly, monthly} model, or {kind, httpStatus,
     * errorCode?} for HTTP-level failures (classifyResponse) and {kind:
     * 'network-error' | 'cancelled'} for transport failures
     * (classifyTransportError). The key travels in memory only.
     */
    async fetchUsage(key, cancellable) {
        if (typeof key !== 'string' || key === '')
            throw new Error('fetchUsage: a non-empty key is required');
        if (this._destroyed)
            return {kind: 'cancelled'};

        let res;
        try {
            res = await this._request('GET', `${this._baseUrl}${USAGE_PATH}`, {
                headers: {Authorization: `Bearer ${key}`},
                cancellable,
            });
        } catch (e) {
            return {kind: classifyTransportError(e, this._isCancelled(e, cancellable))};
        }

        const cls = classifyResponse(res.status, res.bodyText);
        if (cls.kind !== 'ok')
            return cls;
        // classifyResponse already validated the shape, so this cannot throw.
        return {kind: 'ok', httpStatus: res.status, usage: parseUsage(res.bodyText)};
    }

    /**
     * Small generic GET returning {status, bodyText} verbatim (interpretation
     * is the caller's problem) — used by keys.js for the local service call.
     * Throws on transport failure / invalid URL; per-request timeoutMs is
     * enforced by cancelling just that request.
     */
    async fetchJson(url, {headers, timeoutMs, cancellable} = {}) {
        if (this._destroyed)
            throw new Error('UsageClient: client is destroyed');
        return this._request('GET', url, {headers, timeoutMs, cancellable});
    }

    /**
     * Small generic JSON POST returning {status, bodyText} verbatim — the
     * OAuth token/revocation traffic of lib/oauth.js. The body is
     * JSON.stringify(bodyObj) with `Content-Type: application/json` and the
     * same explicit User-Agent as every other request (CF 1010 rule). Nothing
     * about the request or the body is ever logged: bodies carry refresh
     * tokens. Throws on transport failure / timeout / invalid URL; the
     * per-request timeoutMs and `destroy()` semantics match fetchJson.
     */
    async postJson(url, bodyObj, {timeoutMs, cancellable} = {}) {
        if (this._destroyed)
            throw new Error('UsageClient: client is destroyed');
        return this._request('POST', url, {
            bodyText: JSON.stringify(bodyObj),
            contentType: 'application/json',
            timeoutMs,
            cancellable,
        });
    }

    /**
     * Abort everything in flight and reject further work. Idempotent.
     */
    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        this._session.abort();
        this._cancellable.cancel();
    }

    // --- internals ----------------------------------------------------------

    // One request through the shared session: caller headers + the explicit
    // User-Agent, an optional JSON/other body, and per-request cancellation
    // (caller, client lifetime, timeout) that never disturbs other requests.
    async _request(method, url, {headers = null, bodyText = null, contentType = null,
        timeoutMs = null, cancellable = null} = {}) {
        const msg = Soup.Message.new(method, url);
        if (msg === null)
            throw new Error('UsageClient: invalid URL');
        if (headers) {
            for (const name of Object.keys(headers))
                msg.request_headers.append(name, headers[name]);
        }
        msg.request_headers.append('User-Agent', this._userAgent);
        if (bodyText !== null) {
            msg.set_request_body_from_bytes(contentType ?? 'application/json',
                new GLib.Bytes(new TextEncoder().encode(bodyText)));
        }

        // Per-request cancellable: the caller's cancellable, the client-
        // lifetime one (cancelled by destroy()) and the optional timeout each
        // abort this request without disturbing the others.
        const req = new Gio.Cancellable();
        const disconnects = [];
        const link = parent => {
            const id = parent.connect(() => req.cancel());
            disconnects.push(() => parent.disconnect(id));
        };
        if (cancellable)
            link(cancellable);
        link(this._cancellable);

        let timeoutId = 0;
        if (timeoutMs !== null && timeoutMs > 0) {
            timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeoutMs, () => {
                timeoutId = 0;
                req.cancel();
                return GLib.SOURCE_REMOVE;
            });
        }

        try {
            const bytes = await this._session.send_and_read_async(
                msg, GLib.PRIORITY_DEFAULT, req);
            return {status: msg.status_code, bodyText: new TextDecoder().decode(bytes.get_data())};
        } finally {
            if (timeoutId !== 0)
                GLib.source_remove(timeoutId);
            for (const disconnect of disconnects)
                disconnect();
        }
    }

    // A failure counts as "cancelled" (render nothing) when any of the
    // relevant cancellables fired or the GLib error says so.
    _isCancelled(e, cancellable) {
        if (this._destroyed || this._cancellable.is_cancelled())
            return true;
        if (cancellable && cancellable.is_cancelled())
            return true;
        try {
            return e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
        } catch {
            return false;
        }
    }
}
