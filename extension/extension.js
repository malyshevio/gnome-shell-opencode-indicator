// Copyright (C) 2026 Ilya Malyshev
// SPDX-License-Identifier: GPL-3.0-or-later

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {UsageClient} from './lib/client.js';
import {resolveKey, SOURCES} from './lib/keys.js';
import {
    DEVICE_TOKEN_URL,
    REVOCATION_URL,
    TokenManager,
    makeGsettingsTokenStore,
} from './lib/oauth.js';
import {
    backoffDelayMs,
    barDisplay,
    consumptionLevel,
    fillWidthStyle,
    formatCountdown,
    statusHint,
    tightestWindow,
    tooltipText,
} from './lib/usage.js';

// API window names in popup order, with the display titles from M1.
const WINDOWS = [
    {key: 'rolling', title: '5-hour'},
    {key: 'weekly', title: 'Weekly'},
    {key: 'monthly', title: 'Monthly'},
];

// Primary status-row labels per error state (exact strings from the sprint
// plan; the matching hints come from usage.statusHint). Unknown states fall
// back to the generic service-error label.
const STATUS_LABELS = {
    'none': 'No API key configured',
    'auth-expired': 'Key expired or invalid',
    'entitlement': 'OpenCode Go subscription required',
    'network-error': 'Network error',
    'http-error': 'Service error',
    'bad-payload': 'Unexpected server response',
};

// The signed-in session has its own auth-expired row: the remedy is a new
// sign-in, not a new pasted key (sprint-003 design decision 3). Every other
// OAuth-source error keeps its sprint-002 strings verbatim, so only this pair
// is overridden — and it stays here rather than in usage.statusHint, which
// stays a pure kind-based module (sprint-003 risk 14's preferred option).
const OAUTH_STATUS_LABELS = {
    'auth-expired': 'Sign-in expired or invalid',
};
const OAUTH_STATUS_HINTS = {
    'auth-expired': 'Sign in again in Preferences',
};

// Popup-open refreshes are throttled to at most one per minute: opening the
// menu must never turn into a polling loop, and AGENTS sets one minute as the
// hard floor for any request cadence.
const REFRESH_THROTTLE_MS = 60000;

// Panel-icon threshold modifiers (sprint-004 S3). The icon shows the tightest
// window's consumption level, so the panel warns before the popup is opened.
// They are exclusive and layered on top of the stock `system-status-icon`
// class, which the base (theme-color) state keeps alone.
const ICON_BASE_CLASS = 'system-status-icon';
const ICON_WARN_CLASS = 'opencode-limits-icon-warn';
const ICON_CRIT_CLASS = 'opencode-limits-icon-crit';

// Panel tooltip (sprint-004 S4). St has no tooltip API at all (verified on the
// 51 typelib), so this mirrors the shell's hand-rolled hover tooltip: an
// St.Label in uiGroup shown from the button's notify::hover after a short
// delay. The tooltip is supplementary only — it repeats the popup's numbers.
const TOOLTIP_STYLE_CLASS = 'opencode-limits-tooltip';
const TOOLTIP_DELAY_MS = 300;
const TOOLTIP_GAP_PX = 6;
const TOOLTIP_FADE_MS = 100;

// The schema's range starts at 60, but the networking floor is a code
// invariant too: a value from a stale/edited schema must not poll faster.
const MIN_POLL_INTERVAL = 60;

// GLib-backed readFile seam for the key resolver: file text or null.
function readTextFile(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? new TextDecoder().decode(bytes) : null;
    } catch {
        return null;
    }
}

// Auto-detect is on unless the user explicitly turned it off. The schema
// existence check keeps a stale installed schema from silently disabling the
// resolver: GLib's get_boolean on a missing key returns false, which would
// mean "off" instead of the intended default.
function autoDetectEnabled(settings) {
    try {
        if (!settings.settings_schema.has_key('key-auto-detect'))
            return true;
        return settings.get_boolean('key-auto-detect');
    } catch {
        return true;
    }
}

// Consumption is the default display mode (sprint-004 decision 1); same stale-
// schema guard as autoDetectEnabled, because a missing key would read as false
// and silently flip the popup back to the pre-004 remaining view.
function showConsumptionEnabled(settings) {
    try {
        if (!settings.settings_schema.has_key('show-consumption'))
            return true;
        return settings.get_boolean('show-consumption');
    } catch {
        return true;
    }
}

// The stored OAuth access token, as '' when the session is empty. A stale
// installed schema (no oauth keys yet) reads as "signed out" instead of
// throwing on every refresh.
function readStoredAccessToken(settings) {
    if (!settings)
        return '';
    try {
        return settings.get_string('oauth-access-token');
    } catch {
        return '';
    }
}

export default class OpenCodeLimitsExtension extends Extension {
    enable() {
        const log = this.getLogger ? this.getLogger() : console;

        this._settings = this.getSettings();
        this._client = new UsageClient();
        // The OAuth session store/manager read and refresh the device-flow
        // session; the resolver consumes it as source 'oauth'. The store is the
        // shared lib/oauth.js factory (architecture A8, sprint-004 S7): one
        // implementation for the shell and the prefs process, with the commit
        // order — access token written last, cleared last — documented there.
        // Test-only endpoint seams live on the manager's fields (no production
        // hook).
        this._tokenStore = makeGsettingsTokenStore(this._settings);
        this._tokenManager = new TokenManager({
            ...this._tokenStore,
            postJson: (url, body, opts) => this._client.postJson(url, body, opts),
            nowSec: () => Math.floor(Date.now() / 1000),
            deviceTokenEndpoint: DEVICE_TOKEN_URL,
            revocationEndpoint: REVOCATION_URL,
        });
        // Access-token value this lifetime last resolved: the manager's own
        // writes (rotated token, invalid_grant wipe) must not re-trigger a
        // resolution (see _onOauthTokenChanged).
        this._oauthTokenSnapshot = readStoredAccessToken(this._settings);
        this._cancellable = new Gio.Cancellable();
        this._rows = [];
        this._lastModel = null;
        this._lastFetchAt = 0;
        this._fetchCount = 0;
        this._state = {kind: 'loading', source: 'none'};
        this._statusRow = null;
        this._statusHintRow = null;
        this._statusPrimary = null;
        this._statusHint = null;
        this._pollInterval = 0;
        // Consecutive-failure counter for the poll backoff (sprint-004 S9):
        // growth applies to transport/429/5xx failures only and any successful
        // fetch resets it. `_nextPollDelayMs` is the effective delay the armed
        // source uses (a harness mirror; production never reads it).
        this._consecutiveFailures = 0;
        this._nextPollDelayMs = 0;
        this._nextPollAtMs = 0;
        this._timerId = null;
        this._settingsChangedId = null;
        this._apiKeyChangedId = null;
        this._autoDetectChangedId = null;
        this._oauthTokenChangedId = null;
        this._showConsumptionChangedId = null;
        this._menuOpenId = null;
        this._hoverId = null;
        this._tooltip = null;
        this._tooltipTimeoutId = null;
        // Hover delay seam for the headless harness (defaults to the pinned
        // 300 ms); production never changes it.
        this._tooltipDelayMs = TOOLTIP_DELAY_MS;
        this._inFlight = false;

        this._indicator = new PanelMenu.Button(0.0, 'OpenCode Limits', false);
        this._icon = new St.Icon({
            icon_name: 'utilities-system-monitor-symbolic',
            style_class: ICON_BASE_CLASS,
        });
        this._indicator.add_child(this._icon);

        // Render seams callable from the unsafe-mode Eval harness (Eval code
        // cannot import modules, so the indicator carries the entry points).
        this._indicator._renderUsage = model => this._renderUsage(model);
        this._indicator._renderError = (kind, source, httpStatus) =>
            this._renderError(kind, source, httpStatus);
        // The panel icon is read by the harness/tests through this mirror.
        this._indicator._icon = this._icon;

        this._indicator._barFills = [];
        this._indicator._barSuffixes = [];
        this._indicator._barCountdowns = [];
        // S6 geometry mirrors: the wrapper box and the track it centers (the
        // harness measures both against the row height).
        this._indicator._barTrackBoxes = [];
        this._indicator._barTracks = [];
        for (const {key, title} of WINDOWS) {
            const row = new PopupMenu.PopupBaseMenuItem({reactive: false});
            row.add_child(new St.Label({text: title}));

            // Thinner bars (sprint-004 S6). The row is a horizontal box layout
            // and stretches its children cross-axis unconditionally
            // (sprint-001 finding B), so a track that IS the row's child is
            // always as tall as the row and its CSS `height: 0.6em` is only a
            // floor. The wrapper box is therefore what the row stretches; it
            // does not expand horizontally, so the row's preferred width (and
            // hence the popup width) is unchanged. Inside the wrapper,
            // St.Bin's ClutterBinLayout centers the non-expanding track at its
            // natural size (sprint-001 finding A) — the CSS height finally
            // applies. `x_align: START` keeps the track/suffix/countdown
            // alignment of the old direct-child layout (Bin centers by
            // default); `y_align: CENTER` is stated explicitly because the
            // whole point of the wrapper is the vertical alignment.
            const trackBox = new St.Bin({x_expand: false, y_expand: false});
            const track = new St.Bin({
                style_class: 'opencode-limits-bar-track',
                x_align: Clutter.ActorAlign.START,
                y_expand: false,
                y_align: Clutter.ActorAlign.CENTER,
            });
            const fill = new St.Bin({
                style_class: 'opencode-limits-bar-fill',
                style: fillWidthStyle(0),
                x_expand: true,
                x_align: Clutter.ActorAlign.START,
                y_expand: true,
                y_align: Clutter.ActorAlign.FILL,
            });
            track.set_child(fill);
            trackBox.set_child(track);
            row.add_child(trackBox);

            const suffix = new St.Label({text: ''});
            row.add_child(suffix);
            const countdown = new St.Label({text: ''});
            row.add_child(countdown);

            this._indicator.menu.addMenuItem(row);
            this._rows.push({key, trackBox, track, fill, suffix, countdown});
            this._indicator._barFills.push(fill);
            this._indicator._barSuffixes.push(suffix);
            this._indicator._barCountdowns.push(countdown);
            this._indicator._barTrackBoxes.push(trackBox);
            this._indicator._barTracks.push(track);
        }

        this._indicator.menu.addAction('Preferences', () => this.openPreferences());

        Main.panel.addToStatusArea(this.uuid, this._indicator);

        // Panel tooltip: a plain St.Label above everything in uiGroup (St has
        // no tooltip API — sprint-004 S4); it must be destroyed explicitly in
        // disable(), because it is not a child of the indicator.
        this._tooltip = new St.Label({
            style_class: TOOLTIP_STYLE_CLASS,
            visible: false,
            opacity: 0,
        });
        Main.layoutManager.uiGroup.add_child(this._tooltip);

        // Render/tooltip seams callable from the unsafe-mode Eval harness
        // (Eval code cannot import modules, so the indicator carries them).
        this._indicator._tooltip = this._tooltip;
        this._indicator._tooltipText = () => this._tooltipText();
        this._indicator._tooltipHover = hover => this._applyHover(hover === true);
        this._indicator._tooltipShow = () => this._showTooltip();
        this._indicator._tooltipHide = () => this._hideTooltip();
        this._indicator._tooltipAnimationsEnabled = () =>
            this._animationsEnabled();

        // Hover in starts the delayed show; hover out hides at once. The id is
        // paired with an explicit disconnect in disable().
        this._hoverId = this._indicator.connect('notify::hover', () => {
            this._applyHover(this._indicator ? this._indicator.hover : false);
        });

        // Poll timer + live settings wiring. The timer callback refreshes and
        // keeps running; a settings edit re-arms it (no double sources).
        this._armTimer();
        this._settingsChangedId = this._settings.connect(
            'changed::polling-interval', () => this._armTimer());
        this._apiKeyChangedId = this._settings.connect(
            'changed::api-key', () => this._refresh().catch(() => {}));
        this._autoDetectChangedId = this._settings.connect(
            'changed::key-auto-detect', () => this._refresh().catch(() => {}));
        // Sign-in/sign-out from prefs writes the session keys; the access token
        // is the commit marker and therefore the one trigger. Same guarded
        // refresh as the other settings handlers.
        this._oauthTokenChangedId = this._settings.connect(
            'changed::oauth-access-token', () => this._onOauthTokenChanged());
        // The consumption/remaining switch is presentation only: it re-renders
        // the cached model and never fetches (sprint-004 S2 note 3).
        this._showConsumptionChangedId = this._settings.connect(
            'changed::show-consumption', () => this._onShowConsumptionChanged());

        // Opening the popup refreshes, throttled to one request per minute.
        // The tooltip is hidden first so it can never sit over the popup.
        this._menuOpenId = this._indicator.menu.connect(
            'open-state-changed', (menu, open) => {
                if (!open)
                    return;
                this._hideTooltip();
                this._maybeRefresh();
            });

        // Fire-and-forget first refresh: an unexpected rejection must render
        // the network state, never become an unhandled rejection.
        this._refresh().catch(() => this._renderError('network-error', 'none'));

        log.log(`${this.uuid}: enabled`);
    }

    disable() {
        // must stay synchronous: async disable() throws on Shell 51
        const log = this.getLogger ? this.getLogger() : console;

        // Remove the timer first: no new fetch may start during teardown.
        this._clearTimer();
        // A pending tooltip-show one-shot must die with the lifetime too.
        this._clearTooltipTimeout();

        if (this._settings) {
            if (this._settingsChangedId !== null)
                this._settings.disconnect(this._settingsChangedId);
            if (this._apiKeyChangedId !== null)
                this._settings.disconnect(this._apiKeyChangedId);
            if (this._autoDetectChangedId !== null)
                this._settings.disconnect(this._autoDetectChangedId);
            if (this._oauthTokenChangedId !== null)
                this._settings.disconnect(this._oauthTokenChangedId);
            if (this._showConsumptionChangedId !== null)
                this._settings.disconnect(this._showConsumptionChangedId);
            this._settings = null;
        }
        this._settingsChangedId = null;
        this._apiKeyChangedId = null;
        this._autoDetectChangedId = null;
        this._oauthTokenChangedId = null;
        this._showConsumptionChangedId = null;

        // The menu and hover handlers would die with the indicator, but
        // disconnect explicitly while the emitter is alive (EGO: every connect
        // has a disconnect).
        if (this._indicator && this._menuOpenId !== null)
            this._indicator.menu.disconnect(this._menuOpenId);
        this._menuOpenId = null;
        if (this._indicator && this._hoverId !== null)
            this._indicator.disconnect(this._hoverId);
        this._hoverId = null;

        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        // The TokenManager holds no sources of its own (the device flow's
        // timers live in the prefs process), so teardown is a reference drop:
        // destroy() below aborts a refresh that is still on the wire, and the
        // liveness token in _refresh() drops its continuation.
        this._tokenManager = null;
        this._tokenStore = null;
        this._oauthTokenSnapshot = '';
        if (this._client) {
            this._client.destroy();
            this._client = null;
        }

        this._inFlight = false;
        this._pollInterval = 0;
        this._consecutiveFailures = 0;
        this._nextPollDelayMs = 0;
        this._nextPollAtMs = 0;
        this._rows = [];
        this._lastModel = null;
        this._lastFetchAt = 0;
        this._fetchCount = 0;
        this._state = {kind: 'loading', source: 'none'};
        this._statusRow = null;
        this._statusHintRow = null;
        this._statusPrimary = null;
        this._statusHint = null;

        // The tooltip is an uiGroup sibling, not an indicator child: destroy it
        // explicitly (actor leak if this ever goes missing).
        if (this._indicator)
            this._indicator._tooltip = null;
        if (this._tooltip) {
            this._tooltip.destroy();
            this._tooltip = null;
        }
        this._tooltipTimeoutId = null;
        this._tooltipDelayMs = TOOLTIP_DELAY_MS;

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }
        // The icon actor died with the indicator; drop the mirror so a late
        // render can never touch a destroyed actor.
        this._icon = null;

        log.log(`${this.uuid}: disabled`);
    }

    // (Re)arm the poll timer from the clamped polling-interval setting. Every
    // call removes the previous source first, so re-arming cannot leak.
    _armTimer() {
        this._clearTimer();
        if (!this._settings || !this._indicator)
            return;
        const interval = Math.max(
            MIN_POLL_INTERVAL, this._settings.get_int('polling-interval'));
        this._pollInterval = interval;
        this._indicator._pollInterval = interval;
        this._armNextPoll();
    }

    // Arm the one-shot poll source for the effective delay: the configured
    // interval grown exponentially by the consecutive-failure count and capped
    // at BACKOFF_MAX_MS (sprint-004 S9 / decision 10). A one-shot (rather than
    // a repeating source) because the delay itself changes with every
    // resolution; `_pollAttempt` re-arms after each fetch. `Retry-After` is
    // never read (unverified contract).
    _armNextPoll() {
        if (!this._settings || !this._indicator)
            return;
        this._clearTimer();
        const delayMs = backoffDelayMs(
            this._pollInterval * 1000, this._consecutiveFailures);
        this._nextPollDelayMs = delayMs;
        this._nextPollAtMs = Date.now() + delayMs;
        const seconds = Math.max(1, Math.round(delayMs / 1000));
        this._timerId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT, seconds, () => {
                this._timerId = null;
                this._pollAttempt().catch(() => {});
                return GLib.SOURCE_REMOVE;
            });
        this._syncDebug();
    }

    // One poll tick: fetch, then re-arm from the fresh failure count. A tick
    // that lands while another refresh is already in flight re-arms at once;
    // that refresh updates the count for the following tick. After disable()
    // both steps are no-ops (liveness guards), so a late continuation cannot
    // resurrect a source.
    async _pollAttempt() {
        await this._refresh().catch(() => {});
        this._armNextPoll();
    }

    _clearTimer() {
        if (this._timerId !== null) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        this._nextPollDelayMs = 0;
        this._nextPollAtMs = 0;
    }

    // --- Panel tooltip (sprint-004 S4) -------------------------------------
    //
    // St exposes no tooltip API, so this is the shell's own pattern
    // (js/ui/screenshot.js): a label in uiGroup, shown from the button's
    // hover after a short one-shot delay, hidden on hover-out/menu-open.
    // Hover-in and hover-out share one handler; the delay is a source that
    // disable() removes.

    // Reduced-motion gate: St.Settings mirrors the desktop's
    // enable-animations setting (Settings -> Accessibility -> Reduce
    // Animation). When it is off the tooltip appears/disappears instantly;
    // this is the extension's only animation. The false fallback keeps an
    // unreadable setting on the instant path.
    _animationsEnabled() {
        try {
            return St.Settings.get().enable_animations;
        } catch {
            return false;
        }
    }

    // [notify::hover + harness seam] true starts the delayed show, false hides.
    _applyHover(hover) {
        if (!this._indicator || !this._tooltip)
            return;
        if (!hover) {
            this._hideTooltip();
            return;
        }
        // Never schedule a tooltip while the popup is open: it would sit over
        // the menu the hover-through opens.
        if (this._indicator.menu && this._indicator.menu.isOpen)
            return;
        this._clearTooltipTimeout();
        // One-shot via timeout_add + SOURCE_REMOVE, not the convenience
        // GLib.timeout_add_once: gjs only exposes that override since 1.88
        // (GNOME 50), so it is undefined on 45-49 (sprint-004 S10 audit). The
        // id is the same source id source_remove() takes in the teardown.
        this._tooltipTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, this._tooltipDelayMs, () => {
                this._tooltipTimeoutId = null;
                this._showTooltip();
                return GLib.SOURCE_REMOVE;
            });
    }

    _clearTooltipTimeout() {
        if (this._tooltipTimeoutId !== null) {
            GLib.source_remove(this._tooltipTimeoutId);
            this._tooltipTimeoutId = null;
        }
    }

    // Fresh text on every show (countdown must not go stale while idle). In
    // error states the tooltip repeats the status row's primary label, so the
    // icon (no threshold color) and the tooltip agree the row carries the
    // error; an empty label means nothing to say and the tooltip stays hidden.
    _tooltipText() {
        if (this._state.kind !== 'ok')
            return this._statusPrimary ? this._statusPrimary.text : '';
        const text = tooltipText(this._lastModel, Date.now());
        if (text === null)
            return '';
        const tightest = tightestWindow(this._lastModel);
        return `${text} · ${this._formatAbsoluteTime(tightest.resetsAt)}`;
    }

    // Locale-safe absolute reset time (decision 5): the system locale's
    // medium date + short time, never a hand-rolled format. An unparseable
    // timestamp degrades to the same `unknown` the countdown uses.
    _formatAbsoluteTime(resetsAt) {
        const t = Date.parse(resetsAt);
        if (Number.isNaN(t))
            return 'unknown';
        return new Intl.DateTimeFormat(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
        }).format(new Date(t));
    }

    _showTooltip() {
        const ind = this._indicator;
        const label = this._tooltip;
        if (!ind || !label)
            return;
        const text = this._tooltipText();
        if (text === '') {
            label.visible = false;
            return;
        }
        const animate = this._animationsEnabled();
        label.set_text(text);
        label.remove_all_transitions();
        label.opacity = animate ? 0 : 255;
        label.visible = true;
        this._positionTooltip();
        if (animate) {
            label.ease({
                opacity: 255,
                duration: TOOLTIP_FADE_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            });
        }
    }

    _hideTooltip() {
        this._clearTooltipTimeout();
        const label = this._tooltip;
        if (!label)
            return;
        if (!this._animationsEnabled()) {
            label.remove_all_transitions();
            label.opacity = 0;
            label.visible = false;
            return;
        }
        if (!label.visible)
            return;
        label.ease({
            opacity: 0,
            duration: TOOLTIP_FADE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                // A re-show may have happened while the fade ran.
                if (this._tooltip === label && label.opacity === 0)
                    label.visible = false;
            },
        });
    }

    // Below the panel button, horizontally centred on it and clamped to the
    // primary monitor so a narrow/edge panel still shows the whole label.
    _positionTooltip() {
        const ind = this._indicator;
        const label = this._tooltip;
        if (!ind || !label)
            return;
        const extents = ind.get_transformed_extents();
        const [, naturalWidth] = label.get_preferred_width(-1);
        const [naturalHeight] = label.get_preferred_height(naturalWidth);
        let x = Math.round(
            extents.get_x() + (extents.get_width() - naturalWidth) / 2);
        let y = Math.round(
            extents.get_y() + extents.get_height() + TOOLTIP_GAP_PX);
        const monitor = Main.layoutManager.primaryMonitor;
        if (monitor) {
            x = Math.max(monitor.x + TOOLTIP_GAP_PX, Math.min(
                x, monitor.x + monitor.width - naturalWidth - TOOLTIP_GAP_PX));
            y = Math.max(monitor.y + TOOLTIP_GAP_PX, Math.min(
                y, monitor.y + monitor.height - naturalHeight - TOOLTIP_GAP_PX));
        }
        label.set_position(x, y);
    }

    // Refresh-on-open with a one-minute throttle; a running fetch always wins.
    // Allowed during backoff on purpose: opening the popup is explicit user
    // intent, and the throttle is the floor (sprint-004 decision 10).
    _maybeRefresh() {
        if (this._inFlight)
            return;
        if (Date.now() - this._lastFetchAt < REFRESH_THROTTLE_MS)
            return;
        this._refresh().catch(() => {});
    }

    // Consecutive-failure accounting for the poll backoff (sprint-004 S9).
    // Only transient failures grow it: a transport failure or a 429/5xx
    // response. Everything else resets it — an `ok` because the outage ended,
    // and the terminal states (no key, 401, 403 entitlement, unparseable 200
    // payload) because exponential backoff would only delay the user's own
    // fix; those rows already have their own remedy text. Whenever the count
    // changes the armed source is kept in step, so the effective poll delay is
    // always backoffDelayMs(base, count): growth on a failure (including a
    // manual popup-open fetch) and the base cadence again as soon as the
    // streak ends.
    _recordFetchOutcome(kind, httpStatus) {
        let failures;
        if (kind === 'ok') {
            failures = 0;
        } else if (kind === 'network-error' ||
            (kind === 'http-error' && Number.isFinite(httpStatus) &&
                (httpStatus === 429 || httpStatus >= 500))) {
            failures = this._consecutiveFailures + 1;
        } else {
            failures = 0;
        }
        const changed = failures !== this._consecutiveFailures;
        this._consecutiveFailures = failures;
        if (this._indicator)
            this._indicator._consecutiveFailures = failures;
        if (changed)
            this._armNextPoll();
    }

    // Resolve the key, fetch, render. The indicator captured at entry is the
    // liveness token: disable() nulls it, and every await re-checks it before
    // touching actors or fields. The in-flight flag makes concurrent callers
    // (timer + popup open + settings edit) share one request. An OAuth-sourced
    // 401 adds one forced token refresh and exactly one usage retry (S8).
    async _refresh() {
        const ind = this._indicator;
        const client = this._client;
        const cancellable = this._cancellable;
        const tokenManager = this._tokenManager;
        if (!ind || !client || !this._settings || this._inFlight)
            return;
        this._inFlight = true;
        const settings = this._settings;

        try {
            // Step 2 of the resolver chain: the signed-in session, refreshed
            // before use by the manager's single-flight logic. A null manager
            // (disabled mid-flight) reads as "no session" and lets the chain
            // continue; the liveness check below drops the render either way.
            const {key, source, errorKind} = await resolveKey({
                getSettingsValue: () => settings.get_string('api-key'),
                getOauthCredential: () => tokenManager
                    ? tokenManager.getValidAccessToken()
                    : null,
                getAutoDetect: () => autoDetectEnabled(settings),
                dataDir: GLib.get_user_data_dir(),
                stateDir: GLib.get_user_state_dir(),
                readFile: readTextFile,
                fetchJson: (url, opts) => client.fetchJson(url, opts),
                cancellable,
            });
            if (this._indicator !== ind)
                return;

            // A session error must be rendered before the generic `key ===
            // null` branch: an existing session never falls through to the
            // auto-detected sources (it would switch identity silently), so
            // its failure is its own popup row, not "No API key configured".
            if (errorKind !== undefined) {
                this._recordFetchOutcome(
                    errorKind === 'network-error' ? 'network-error' : 'auth-expired');
                this._renderError(
                    errorKind === 'network-error' ? 'network-error' : 'auth-expired',
                    source);
                return;
            }

            if (key === null) {
                this._recordFetchOutcome('none');
                this._renderError('none', source);
                return;
            }

            let result = await client.fetchUsage(key, cancellable);
            if (this._indicator !== ind || result.kind === 'cancelled')
                return;

            // A 401 means the server rejected a token the clock still calls
            // valid — for the signed-in session the remedy is one forced
            // refresh (bypassing the skew check), then exactly ONE retry of
            // the usage fetch (sprint-004 S8). This block is not a loop and
            // the retry's own 401 is rendered directly, so the retry count is
            // bounded at one per _refresh() invocation. A pasted/detected key
            // cannot be refreshed: those sources keep the immediate row.
            if (result.kind === 'auth-expired' &&
                source === SOURCES.OAUTH && tokenManager) {
                const refreshed =
                    await tokenManager.getValidAccessToken({forceRefresh: true});
                if (this._indicator !== ind)
                    return;
                if (refreshed.kind !== 'ok') {
                    // The refresh itself failed: an invalid session wipes and
                    // renders the sign-in-expired row, an unreachable server
                    // the network row — the existing strings, no new ones.
                    this._fetchCount += 1;
                    this._lastFetchAt = Date.now();
                    this._recordFetchOutcome(
                        refreshed.kind === 'network-error'
                            ? 'network-error'
                            : 'auth-expired');
                    this._renderError(
                        refreshed.kind === 'network-error'
                            ? 'network-error'
                            : 'auth-expired',
                        source);
                    return;
                }
                result = await client.fetchUsage(refreshed.token, cancellable);
                if (this._indicator !== ind || result.kind === 'cancelled')
                    return;
            }

            this._fetchCount += 1;
            this._lastFetchAt = Date.now();
            this._recordFetchOutcome(result.kind, result.httpStatus);
            if (result.kind === 'ok')
                this._renderUsage(result.usage, source);
            else
                this._renderError(result.kind, source, result.httpStatus);
        } finally {
            // A late continuation from a previous enable() lifetime must not
            // clear the current lifetime's flag.
            if (this._indicator === ind) {
                this._inFlight = false;
                // Remember what this resolution ended with, so the changed::
                // signal for the manager's own writes is recognised as a no-op.
                this._oauthTokenSnapshot = readStoredAccessToken(settings);
            }
        }
    }

    // changed::oauth-access-token → one guarded refresh, with one extra rule on
    // top of the settings-change policy: the manager persists a rotated token
    // and wipes an invalid session itself, and both writes signal this handler
    // after the fetch that produced them. Re-resolving a value this lifetime
    // already resolved could only repeat that outcome — and right after a wipe
    // it would replace the sign-in-expired row with the generic "no key" row.
    // A genuine external write (prefs sign-in/sign-out) differs from the
    // snapshot and refreshes once.
    _onOauthTokenChanged() {
        if (this._inFlight || !this._settings)
            return;
        if (readStoredAccessToken(this._settings) === this._oauthTokenSnapshot)
            return;
        this._refresh().catch(() => {});
    }

    // changed::show-consumption -> re-render from the cached model only. No
    // fetch: the mode is presentation. An error row is mode-independent and
    // its bars are keep-or-zero, so nothing is re-derived while one is shown;
    // the next successful render picks the new mode up.
    _onShowConsumptionChanged() {
        if (!this._indicator || this._state.kind !== 'ok' ||
            this._lastModel === null)
            return;
        this._renderUsage(this._lastModel, this._state.source);
    }

    // Render a parsed usage model: one bar per window in the display mode the
    // show-consumption setting selects (default: percent used), with the reset
    // countdown and the consumption threshold colour class. Any error status
    // row is hidden again.
    _renderUsage(model, source = 'none') {
        if (!this._indicator)
            return;

        const showConsumption = showConsumptionEnabled(this._settings);
        for (const row of this._rows) {
            const window = model[row.key];
            if (!window)
                continue;
            const display = barDisplay(window, showConsumption);
            // barDisplay keeps a >100 % report literal (fillFraction > 1 by
            // design, e.g. while rate-limited). The RENDER clamps the fill
            // width at the track width; only the suffix keeps the literal
            // percent ("120% used").
            const fillFraction = Math.min(display.fillFraction, 1);
            row.fill.style = fillWidthStyle(fillFraction);
            const level = consumptionLevel(window);
            const levelClass = level === 'warn'
                ? 'opencode-limits-bar-fill-warn'
                : level === 'crit' ? 'opencode-limits-bar-fill-crit' : '';
            const statusClass = window.status === 'rate-limited'
                ? 'opencode-limits-status-limited'
                : 'opencode-limits-status-ok';
            const classes = ['opencode-limits-bar-fill', statusClass];
            if (levelClass !== '')
                classes.push(levelClass);
            row.fill.set_style_class_name(classes.join(' '));
            row.suffix.set_text(display.suffix);
            row.countdown.set_text(
                `resets in ${formatCountdown(window.resetsAt, Date.now())}`);
        }

        if (this._statusRow)
            this._statusRow.visible = false;
        if (this._statusHintRow)
            this._statusHintRow.visible = false;

        // The panel icon reflects the tightest window (sprint-004 S3): its
        // level keys on consumption only, so this is identical in both display
        // modes and the show-consumption re-render is a no-op for the icon.
        this._applyIconLevel(model);

        this._lastModel = model;
        this._state = {kind: 'ok', source};
        this._syncDebug();
    }

    // Set the panel icon's threshold modifier from the tightest window of the
    // model. Exclusive modifiers layered on the stock base class; anything
    // normal (or an unusable model) leaves the icon in the theme color.
    _applyIconLevel(model) {
        const ind = this._indicator;
        if (!ind || !this._icon)
            return;
        const tightest = tightestWindow(model);
        const level = tightest === null ? 'normal' : consumptionLevel(tightest);
        const classes = [ICON_BASE_CLASS];
        if (level === 'warn')
            classes.push(ICON_WARN_CLASS);
        else if (level === 'crit')
            classes.push(ICON_CRIT_CLASS);
        this._icon.set_style_class_name(classes.join(' '));
    }

    // Error states: show the status rows (primary label, then the hint on its
    // own row below) above the bars and keep-or-zero the bar data. Bars are
    // kept only when a previous fetch succeeded (countdown keeps rendering);
    // otherwise they are zeroed. The two are never mixed.
    _renderError(kind, source = 'none', httpStatus) {
        if (!this._indicator)
            return;

        const hasCachedData = this._lastModel !== null;

        if (!hasCachedData) {
            for (const row of this._rows) {
                row.fill.style = fillWidthStyle(0);
                row.fill.set_style_class_name('opencode-limits-bar-fill');
                row.suffix.set_text('–');
                row.countdown.set_text('–');
            }
        }

        // The panel icon carries no threshold modifier in an error state: the
        // status row below (and, once S4 lands, the tooltip) carries the
        // message, so the icon returns to the theme color.
        this._applyIconLevel(null);

        const row = this._ensureStatusRow();
        // The signed-in session's auth-expired row is its own exact string pair
        // (sprint-003 decision 3); every other state keeps the sprint-002
        // labels and hints verbatim.
        const isOauthRow = source === 'oauth';
        const label = (isOauthRow ? OAUTH_STATUS_LABELS[kind] : undefined) ??
            STATUS_LABELS[kind] ?? 'Service error';
        const hint = (isOauthRow ? OAUTH_STATUS_HINTS[kind] : undefined) ??
            statusHint(kind, source, httpStatus, hasCachedData);
        this._statusPrimary.set_text(label);
        this._statusHint.set_text(hint);
        this._statusHint.visible = hint !== '';
        row.visible = true;
        // The hint has its own stacked row (sprint-004 S5): an empty hint
        // hides the row instead of leaving a blank menu item behind.
        if (this._statusHintRow)
            this._statusHintRow.visible = hint !== '';

        this._state = {kind, source};
        this._syncDebug();
    }

    // The status area is two stacked menu rows, created on first use and
    // reused: the primary row at index 0 and the hint row right below it. They
    // sit above the three bar rows. Two sibling menu items — not a vertical
    // St.BoxLayout — because St dropped the `vertical` construct in 51 and the
    // menu stacks rows for free (no version gate needed).
    _ensureStatusRow() {
        if (this._statusRow)
            return this._statusRow;

        const row = new PopupMenu.PopupBaseMenuItem({reactive: false});
        row.add_style_class_name('opencode-limits-status-row');
        const primary = new St.Label({
            text: '',
            style_class: 'opencode-limits-status-row-error',
        });
        row.add_child(primary);
        this._indicator.menu.addMenuItem(row, 0);

        // The hint gets its own row so it can never push the primary label
        // sideways. It wraps at the class's width cap instead of widening the
        // popup (sprint-002 S5 note c: the side-by-side row did widen it).
        //
        // The label must NOT expand horizontally (sprint-004 S11 line 4): an
        // expanding child is asked for its height at the expanded row width
        // (345 px in the real popup), which is wider than the 18em cap, so the
        // height request is one line and the row allocates 17 px — then Pango
        // ellipsizes the rendered two-line text. Keeping the natural
        // (max-width-capped) width makes the row ask for the height at 216 px,
        // so it allocates every wrapped line box: 34 px for the legacy hint,
        // more for longer hints.
        const hintRow = new PopupMenu.PopupBaseMenuItem({reactive: false});
        hintRow.add_style_class_name('opencode-limits-status-row-hint-row');
        const hint = new St.Label({
            text: '',
            style_class: 'opencode-limits-status-row-hint',
            x_align: Clutter.ActorAlign.START,
        });
        hint.clutter_text.line_wrap = true;
        hintRow.add_child(hint);
        this._indicator.menu.addMenuItem(hintRow, 1);

        this._statusRow = row;
        this._statusHintRow = hintRow;
        this._statusPrimary = primary;
        this._statusHint = hint;
        this._indicator._statusRow = row;
        this._indicator._statusHintRow = hintRow;
        this._indicator._statusPrimary = primary;
        this._indicator._statusHint = hint;
        return row;
    }

    // Debug mirrors on the indicator for the headless Eval harness; they die
    // with the indicator, so they cannot go stale after disable().
    _syncDebug() {
        const ind = this._indicator;
        if (!ind)
            return;
        ind._lastModel = this._lastModel;
        ind._lastFetchAt = this._lastFetchAt;
        ind._fetchCount = this._fetchCount;
        ind._state = this._state;
        ind._pollInterval = this._pollInterval;
        // S9 backoff mirrors (harness reads the effective delay / armed time).
        ind._consecutiveFailures = this._consecutiveFailures;
        ind._nextPollDelayMs = this._nextPollDelayMs;
        ind._nextPollAtMs = this._nextPollAtMs;
    }
}
