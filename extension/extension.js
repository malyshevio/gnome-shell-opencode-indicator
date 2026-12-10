import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {UsageClient} from './lib/client.js';
import {resolveKey} from './lib/keys.js';
import {
    fillWidthStyle,
    formatCountdown,
    remainingPercent,
    statusHint,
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

// Popup-open refreshes are throttled to at most one per minute: opening the
// menu must never turn into a polling loop, and AGENTS sets one minute as the
// hard floor for any request cadence.
const REFRESH_THROTTLE_MS = 60000;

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

export default class OpenCodeLimitsExtension extends Extension {
    enable() {
        const log = this.getLogger ? this.getLogger() : console;

        this._settings = this.getSettings();
        this._client = new UsageClient();
        this._cancellable = new Gio.Cancellable();
        this._rows = [];
        this._lastModel = null;
        this._lastFetchAt = 0;
        this._fetchCount = 0;
        this._state = {kind: 'loading', source: 'none'};
        this._statusRow = null;
        this._statusPrimary = null;
        this._statusHint = null;
        this._pollInterval = 0;
        this._timerId = null;
        this._settingsChangedId = null;
        this._apiKeyChangedId = null;
        this._autoDetectChangedId = null;
        this._menuOpenId = null;
        this._inFlight = false;

        this._indicator = new PanelMenu.Button(0.0, 'OpenCode Limits', false);
        this._indicator.add_child(new St.Icon({
            icon_name: 'utilities-system-monitor-symbolic',
            style_class: 'system-status-icon',
        }));

        // Render seams callable from the unsafe-mode Eval harness (Eval code
        // cannot import modules, so the indicator carries the entry points).
        this._indicator._renderUsage = model => this._renderUsage(model);
        this._indicator._renderError = (kind, source, httpStatus) =>
            this._renderError(kind, source, httpStatus);

        this._indicator._barFills = [];
        this._indicator._barSuffixes = [];
        this._indicator._barCountdowns = [];
        for (const {key, title} of WINDOWS) {
            const row = new PopupMenu.PopupBaseMenuItem({reactive: false});
            row.add_child(new St.Label({text: title}));

            const track = new St.Bin({style_class: 'opencode-limits-bar-track'});
            const fill = new St.Bin({
                style_class: 'opencode-limits-bar-fill',
                style: fillWidthStyle(0),
                x_expand: true,
                x_align: Clutter.ActorAlign.START,
                y_expand: true,
                y_align: Clutter.ActorAlign.FILL,
            });
            track.set_child(fill);
            row.add_child(track);

            const suffix = new St.Label({text: ''});
            row.add_child(suffix);
            const countdown = new St.Label({text: ''});
            row.add_child(countdown);

            this._indicator.menu.addMenuItem(row);
            this._rows.push({key, fill, suffix, countdown});
            this._indicator._barFills.push(fill);
            this._indicator._barSuffixes.push(suffix);
            this._indicator._barCountdowns.push(countdown);
        }

        this._indicator.menu.addAction('Preferences', () => this.openPreferences());

        Main.panel.addToStatusArea(this.uuid, this._indicator);

        // Poll timer + live settings wiring. The timer callback refreshes and
        // keeps running; a settings edit re-arms it (no double sources).
        this._armTimer();
        this._settingsChangedId = this._settings.connect(
            'changed::polling-interval', () => this._armTimer());
        this._apiKeyChangedId = this._settings.connect(
            'changed::api-key', () => this._refresh().catch(() => {}));
        this._autoDetectChangedId = this._settings.connect(
            'changed::key-auto-detect', () => this._refresh().catch(() => {}));

        // Opening the popup refreshes, throttled to one request per minute.
        this._menuOpenId = this._indicator.menu.connect(
            'open-state-changed', (menu, open) => {
                if (open)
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

        if (this._settings) {
            if (this._settingsChangedId !== null)
                this._settings.disconnect(this._settingsChangedId);
            if (this._apiKeyChangedId !== null)
                this._settings.disconnect(this._apiKeyChangedId);
            if (this._autoDetectChangedId !== null)
                this._settings.disconnect(this._autoDetectChangedId);
            this._settings = null;
        }
        this._settingsChangedId = null;
        this._apiKeyChangedId = null;
        this._autoDetectChangedId = null;

        // The menu handler would die with the menu, but disconnect explicitly
        // while the emitter is alive (EGO: every connect has a disconnect).
        if (this._indicator && this._menuOpenId !== null)
            this._indicator.menu.disconnect(this._menuOpenId);
        this._menuOpenId = null;

        if (this._cancellable) {
            this._cancellable.cancel();
            this._cancellable = null;
        }
        if (this._client) {
            this._client.destroy();
            this._client = null;
        }

        this._inFlight = false;
        this._pollInterval = 0;
        this._rows = [];
        this._lastModel = null;
        this._lastFetchAt = 0;
        this._fetchCount = 0;
        this._state = {kind: 'loading', source: 'none'};
        this._statusRow = null;
        this._statusPrimary = null;
        this._statusHint = null;

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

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
        this._timerId = GLib.timeout_add_seconds(
            GLib.PRIORITY_DEFAULT, interval, () => {
                this._refresh().catch(() => {});
                return GLib.SOURCE_CONTINUE;
            });
    }

    _clearTimer() {
        if (this._timerId !== null) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
    }

    // Refresh-on-open with a one-minute throttle; a running fetch always wins.
    _maybeRefresh() {
        if (this._inFlight)
            return;
        if (Date.now() - this._lastFetchAt < REFRESH_THROTTLE_MS)
            return;
        this._refresh().catch(() => {});
    }

    // Resolve the key, fetch, render. The indicator captured at entry is the
    // liveness token: disable() nulls it, and every await re-checks it before
    // touching actors or fields. The in-flight flag makes concurrent callers
    // (timer + popup open + settings edit) share one request.
    async _refresh() {
        const ind = this._indicator;
        const client = this._client;
        const cancellable = this._cancellable;
        if (!ind || !client || !this._settings || this._inFlight)
            return;
        this._inFlight = true;
        const settings = this._settings;

        try {
            const {key, source} = await resolveKey({
                getSettingsValue: () => settings.get_string('api-key'),
                getAutoDetect: () => autoDetectEnabled(settings),
                dataDir: GLib.get_user_data_dir(),
                stateDir: GLib.get_user_state_dir(),
                readFile: readTextFile,
                fetchJson: (url, opts) => client.fetchJson(url, opts),
                cancellable,
            });
            if (this._indicator !== ind)
                return;

            if (key === null) {
                this._renderError('none', source);
                return;
            }

            const result = await client.fetchUsage(key, cancellable);
            if (this._indicator !== ind || result.kind === 'cancelled')
                return;

            this._fetchCount += 1;
            this._lastFetchAt = Date.now();
            if (result.kind === 'ok')
                this._renderUsage(result.usage, source);
            else
                this._renderError(result.kind, source, result.httpStatus);
        } finally {
            // A late continuation from a previous enable() lifetime must not
            // clear the current lifetime's flag.
            if (this._indicator === ind)
                this._inFlight = false;
        }
    }

    // Render a parsed usage model: remaining fraction per bar (percent is
    // used, so remaining = 100 - percent), suffix label, reset countdown and
    // the status color class. Any error status row is hidden again.
    _renderUsage(model, source = 'none') {
        if (!this._indicator)
            return;

        for (const row of this._rows) {
            const window = model[row.key];
            if (!window)
                continue;
            const remaining = remainingPercent(window.percent);
            row.fill.style = fillWidthStyle(remaining / 100);
            row.fill.set_style_class_name(
                `opencode-limits-bar-fill ${window.status === 'rate-limited'
                    ? 'opencode-limits-status-limited'
                    : 'opencode-limits-status-ok'}`);
            row.suffix.set_text(`${remaining}% left`);
            row.countdown.set_text(
                `resets in ${formatCountdown(window.resetsAt, Date.now())}`);
        }

        if (this._statusRow)
            this._statusRow.visible = false;

        this._lastModel = model;
        this._state = {kind: 'ok', source};
        this._syncDebug();
    }

    // Error states: show the status row (primary label + hint) above the bars
    // and keep-or-zero the bar data. Bars are kept only when a previous fetch
    // succeeded (countdown keeps rendering); otherwise they are zeroed. The
    // two are never mixed.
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

        const row = this._ensureStatusRow();
        const hint = statusHint(kind, source, httpStatus, hasCachedData);
        this._statusPrimary.set_text(STATUS_LABELS[kind] ?? 'Service error');
        this._statusHint.set_text(hint);
        this._statusHint.visible = hint !== '';
        row.visible = true;

        this._state = {kind, source};
        this._syncDebug();
    }

    // The status row is created on first use and reused; it sits at position 0
    // so it renders above the three bar rows.
    _ensureStatusRow() {
        if (this._statusRow)
            return this._statusRow;

        const row = new PopupMenu.PopupBaseMenuItem({reactive: false});
        row.add_style_class_name('opencode-limits-status-row');
        const primary = new St.Label({
            text: '',
            style_class: 'opencode-limits-status-row-error',
        });
        const hint = new St.Label({
            text: '',
            style_class: 'opencode-limits-status-row-hint',
        });
        row.add_child(primary);
        row.add_child(hint);
        this._indicator.menu.addMenuItem(row, 0);

        this._statusRow = row;
        this._statusPrimary = primary;
        this._statusHint = hint;
        this._indicator._statusRow = row;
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
    }
}
